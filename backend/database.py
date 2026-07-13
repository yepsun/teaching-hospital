import os
import json
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError, OperationalError
from contextlib import contextmanager
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple
import logging
import time
from functools import wraps

from config import get_settings
from models import CasePoolUpdateRequest

settings = get_settings()
logger = logging.getLogger(__name__)

# 本地 JSON 数据文件路径
DATA_DIR = os.path.join(os.path.dirname(__file__), 'data')
CASES_OUTPATIENT_JSON = os.path.join(DATA_DIR, 'cases_outpatient.json')
CASES_EMERGENCY_JSON = os.path.join(DATA_DIR, 'cases_emergency.json')
EXAMS_JSON = os.path.join(DATA_DIR, 'exams.json')
ADVENTURES_JSON = os.path.join(DATA_DIR, 'adventures.json')


class DatabaseError(Exception):
    """数据库操作异常"""
    pass


def retry_on_db_error(max_retries: int = 3, delay: float = 0.5):
    """数据库操作重试装饰器"""
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            last_exception = None
            for attempt in range(max_retries):
                try:
                    return func(*args, **kwargs)
                except (OperationalError, SQLAlchemyError) as e:
                    last_exception = e
                    logger.warning(f"数据库操作失败 (尝试 {attempt + 1}/{max_retries}): {e}")
                    if attempt < max_retries - 1:
                        time.sleep(delay * (attempt + 1))  # 指数退避
                    else:
                        raise DatabaseError(f"数据库操作失败，已重试{max_retries}次: {e}") from e
                except Exception as e:
                    raise
            return None
        return wrapper
    return decorator


class DatabaseManager:
    """数据库管理器 - 本地文件存储（JSON + SQLite）

    参考 MedKit 模式改造：
    1. 核心病例数据（VSP/Exam/Adventure）存储在本地 JSON 文件
    2. 用户认证数据存储在本地 SQLite 数据库
    3. 历史记录交由前端 localStorage 管理，后端不再持久化
    """
    _instance = None
    _engine = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return

        self._init_engine()
        self._init_data_files()
        self._init_adaptive_tables()
        self._initialized = True

    def _init_engine(self):
        """初始化 SQLite 数据库连接引擎（仅用于用户表）"""
        db_path = os.path.join(os.path.dirname(__file__), settings.sqlite_db_path)
        connection_str = f"sqlite:///{db_path}"

        try:
            self._engine = create_engine(connection_str, echo=False)
            # 测试连接
            with self._engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            logger.info("SQLite 数据库初始化成功")
        except Exception as e:
            logger.error(f"SQLite 数据库初始化失败: {e}")
            raise DatabaseError(f"数据库连接失败: {e}")

    def _init_data_files(self):
        """初始化 JSON 数据文件（如果不存在则创建空结构）"""
        os.makedirs(DATA_DIR, exist_ok=True)
        for path, default in [
            (CASES_OUTPATIENT_JSON, {"cases": []}),
            (CASES_EMERGENCY_JSON, {"cases": []}),
            (EXAMS_JSON, {"cases": []}),
            (ADVENTURES_JSON, {"adventures": []}),
        ]:
            if not os.path.exists(path):
                with open(path, 'w', encoding='utf-8') as f:
                    json.dump(default, f, ensure_ascii=False, indent=2)
                logger.info(f"创建数据文件: {path}")

    # ==================== JSON 文件辅助方法 ====================

    def _load_json(self, path: str) -> Dict[str, Any]:
        """加载 JSON 数据文件"""
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"读取 JSON 文件失败 {path}: {e}")
            return {"cases": []} if "cases" in path else {"adventures": []}

    def _save_json(self, path: str, data: Dict[str, Any]):
        """保存 JSON 数据文件"""
        try:
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.error(f"写入 JSON 文件失败 {path}: {e}")
            raise DatabaseError(f"写入数据文件失败: {e}")

    # ==================== SQLAlchemy 辅助方法（SQLite） ====================

    def execute_query(self, sql: str, params: Optional[Dict] = None,
                      fetch_one: bool = False) -> Any:
        """执行查询语句"""
        with self._engine.connect() as conn:
            result = conn.execute(text(sql), params or {})
            if fetch_one:
                row = result.fetchone()
                if row:
                    return dict(zip(result.keys(), row))
                return None
            else:
                rows = result.fetchall()
                columns = result.keys()
                return [dict(zip(columns, row)) for row in rows]

    def execute_write(self, sql: str, params: Optional[Dict] = None) -> int:
        """执行写入语句（INSERT/UPDATE/DELETE）"""
        with self._engine.begin() as conn:
            result = conn.execute(text(sql), params or {})
            return result.rowcount

    # ==================== 病例数据（JSON） ====================

    def _get_cases_from_file(self, path: str, department: str) -> List[Dict[str, Any]]:
        """从指定文件读取并格式化病例数据"""
        data = self._load_json(path)
        cases = []
        for idx, row in enumerate(data.get("cases", [])):
            fixed_prompt = str(row.get('fixed_prompt', ''))
            fixed_scoring = str(row.get('fixed_scoring', ''))
            case_content = str(row.get('case', ''))
            prompt = fixed_prompt + case_content
            key_info = str(row.get('key_info', ''))
            scoring = fixed_scoring + key_info
            case_id = row.get('id', idx)

            case_obj = {
                "id": case_id,
                "name": row.get('patient_name', f"病例{idx + 1}"),
                "patient_name": row.get('patient_name', f"病例{idx + 1}"),
                "gender": row.get('gender', '未知'),
                "age": row.get('age', ''),
                "prompt": prompt,
                "description": case_content,
                "scoring": scoring,
                "voice": row.get('voice', 'longxiaoxia_v2'),
                "avatar": row.get('avatar'),
                "department": department,
                "disease": row.get('disease', ''),
            }
            # 透传急诊特有字段
            for extra in ['triage_info', 'golden_time', 'abcde_baseline', 'timeline_events',
                          'delayed_tests', 'instant_tests', 'disposition_options',
                          'regional_exam', 'structured_auxiliary_exam']:
                if extra in row:
                    case_obj[extra] = row[extra]
            cases.append(case_obj)
        return cases

    def get_cases(self, department: Optional[str] = None) -> Dict[str, Any]:
        """获取所有病例数据，支持按 department 过滤"""
        try:
            if department == "outpatient":
                return {"cases": self._get_cases_from_file(CASES_OUTPATIENT_JSON, "outpatient")}
            elif department == "emergency":
                return {"cases": self._get_cases_from_file(CASES_EMERGENCY_JSON, "emergency")}
            else:
                out = self._get_cases_from_file(CASES_OUTPATIENT_JSON, "outpatient")
                emg = self._get_cases_from_file(CASES_EMERGENCY_JSON, "emergency")
                return {"cases": out + emg}
        except Exception as e:
            logger.error(f"获取病例失败: {e}")
            return {"cases": []}

    def _get_edit_cases_from_file(self, path: str) -> List[Dict[str, Any]]:
        """从指定文件读取病例数据（编辑器用）"""
        data = self._load_json(path)
        return [{
            "id": row.get('id'),
            "case": str(row.get('case', '')),
            "disease": str(row.get('disease', '')),
            "avatar": row.get('avatar'),
            "key_info": str(row.get('key_info', '')),
            "voice": str(row.get('voice', 'longxiaoxia_v2')),
        } for row in data.get("cases", [])]

    def get_outpatient_cases_for_edit(self) -> Dict[str, Any]:
        """获取所有门诊病例数据（用于编辑页面）"""
        try:
            return {"cases": self._get_edit_cases_from_file(CASES_OUTPATIENT_JSON)}
        except Exception as e:
            logger.error(f"获取门诊病例列表失败: {e}")
            return {"cases": []}

    def get_emergency_cases_for_edit(self) -> Dict[str, Any]:
        """获取所有急诊病例数据（用于编辑页面）"""
        try:
            return {"cases": self._get_edit_cases_from_file(CASES_EMERGENCY_JSON)}
        except Exception as e:
            logger.error(f"获取急诊病例列表失败: {e}")
            return {"cases": []}

    def _get_case_detail_from_file(self, path: str, case_id: int) -> Optional[Dict[str, Any]]:
        """从指定文件获取单个病例详情"""
        data = self._load_json(path)
        for row in data.get("cases", []):
            if row.get('id') == case_id:
                return {
                    "id": row.get('id'),
                    "case": str(row.get('case', '')),
                    "disease": str(row.get('disease', '')),
                    "avatar": row.get('avatar'),
                    "key_info": str(row.get('key_info', '')),
                    "voice": str(row.get('voice', 'longxiaoxia_v2')),
                    "fixed_prompt": str(row.get('fixed_prompt', '')),
                    "fixed_scoring": str(row.get('fixed_scoring', '')),
                }
        return None

    def get_outpatient_case_detail(self, case_id: int) -> Optional[Dict[str, Any]]:
        """获取单个门诊病例详情"""
        try:
            return self._get_case_detail_from_file(CASES_OUTPATIENT_JSON, case_id)
        except Exception as e:
            logger.error(f"获取门诊病例详情失败: {e}")
            return None

    def get_emergency_case_detail(self, case_id: int) -> Optional[Dict[str, Any]]:
        """获取单个急诊病例详情"""
        try:
            return self._get_case_detail_from_file(CASES_EMERGENCY_JSON, case_id)
        except Exception as e:
            logger.error(f"获取急诊病例详情失败: {e}")
            return None

    def _update_case_in_file(self, path: str, case_id: int, case_data: Dict[str, Any]) -> bool:
        """更新指定文件中的病例"""
        data = self._load_json(path)
        for case in data.get("cases", []):
            if case.get('id') == case_id:
                case['case'] = case_data.get('case', '')
                case['disease'] = case_data.get('disease', '')
                case['key_info'] = case_data.get('key_info', '')
                case['voice'] = case_data.get('voice', 'longxiaoxia_v2')
                case['fixed_prompt'] = case_data.get('fixed_prompt', '')
                case['fixed_scoring'] = case_data.get('fixed_scoring', '')
                self._save_json(path, data)
                return True
        return False

    def update_outpatient_case(self, case_id: int, case_data: Dict[str, Any]) -> bool:
        """更新门诊病例信息"""
        try:
            return self._update_case_in_file(CASES_OUTPATIENT_JSON, case_id, case_data)
        except Exception as e:
            logger.error(f"更新门诊病例失败: {e}")
            return False

    def update_emergency_case(self, case_id: int, case_data: Dict[str, Any]) -> bool:
        """更新急诊病例信息"""
        try:
            return self._update_case_in_file(CASES_EMERGENCY_JSON, case_id, case_data)
        except Exception as e:
            logger.error(f"更新急诊病例失败: {e}")
            return False

    def _create_case_in_file(self, path: str, case_data: Dict[str, Any]) -> Optional[int]:
        """在指定文件中创建新病例"""
        data = self._load_json(path)
        cases = data.get("cases", [])
        template = cases[0] if cases else {}
        new_id = max([c.get('id', 0) for c in cases] + [0]) + 1
        new_case = {
            "id": new_id,
            "case": case_data.get('case', ''),
            "disease": case_data.get('disease', ''),
            "key_info": case_data.get('key_info', ''),
            "voice": case_data.get('voice', 'longxiaoxia_v2'),
            "fixed_prompt": template.get('fixed_prompt', ''),
            "fixed_scoring": template.get('fixed_scoring', ''),
            "avatar": None
        }
        cases.append(new_case)
        self._save_json(path, data)
        return new_id

    def create_outpatient_case(self, case_data: Dict[str, Any]) -> Optional[int]:
        """创建门诊病例"""
        try:
            return self._create_case_in_file(CASES_OUTPATIENT_JSON, case_data)
        except Exception as e:
            logger.error(f"创建门诊病例失败: {e}")
            return None

    def create_emergency_case(self, case_data: Dict[str, Any]) -> Optional[int]:
        """创建急诊病例"""
        try:
            return self._create_case_in_file(CASES_EMERGENCY_JSON, case_data)
        except Exception as e:
            logger.error(f"创建急诊病例失败: {e}")
            return None

    # ==================== Exam 病例数据（JSON） ====================

    def get_exams(self) -> Dict[str, Any]:
        """获取所有考试题目数据"""
        try:
            data = self._load_json(EXAMS_JSON)
            exams = []
            for idx, row in enumerate(data.get("cases", [])):
                fixed_prompt = str(row.get('fixed_prompt', ''))
                fixed_scoring = str(row.get('fixed_scoring', ''))
                voice = row.get('voice') or 'longxiaoxia_v2'
                exam_content = str(row.get('case', ''))
                prompt = fixed_prompt + exam_content
                key_info = str(row.get('key_info', ''))
                scoring = fixed_scoring + key_info

                exams.append({
                    "id": idx,
                    "name": f"题目{idx + 1}",
                    "prompt": prompt,
                    "scoring": scoring,
                    "voice": voice
                })
            return {"exams": exams}
        except Exception as e:
            logger.error(f"获取考试题目失败: {e}")
            return {"exams": []}

    def validate_name(self, name: str) -> bool:
        """验证VSP用户名是否有效"""
        return bool(name and len(name.strip()) > 0)

    def validate_exam_name(self, name: str) -> bool:
        """验证考试用户名是否有效"""
        return bool(name and len(name.strip()) > 0)

    def get_exam_cases_for_edit(self) -> Dict[str, Any]:
        """获取所有Exam病例数据（用于编辑页面）"""
        try:
            data = self._load_json(EXAMS_JSON)
            cases = []
            for row in data.get("cases", []):
                cases.append({
                    "id": row.get('id'),
                    "case": str(row.get('case', '')),
                    "disease": str(row.get('disease', '')),
                    "voice": str(row.get('voice', 'longxiaoxia_v2'))
                })
            return {"cases": cases}
        except Exception as e:
            logger.error(f"获取Exam病例列表失败: {e}")
            return {"cases": []}

    def get_exam_case_detail(self, case_id: int) -> Optional[Dict[str, Any]]:
        """获取单个Exam病例详情"""
        try:
            data = self._load_json(EXAMS_JSON)
            for row in data.get("cases", []):
                if row.get('id') == case_id:
                    return {
                        "id": row.get('id'),
                        "case": str(row.get('case', '')),
                        "disease": str(row.get('disease', '')),
                        "voice": str(row.get('voice', 'longxiaoxia_v2'))
                    }
            return None
        except Exception as e:
            logger.error(f"获取Exam病例详情失败: {e}")
            return None

    def update_exam_case(self, case_id: int, case_data: Dict[str, Any]) -> bool:
        """更新Exam病例信息"""
        try:
            data = self._load_json(EXAMS_JSON)
            for case in data.get("cases", []):
                if case.get('id') == case_id:
                    case['case'] = case_data.get('case', '')
                    case['disease'] = case_data.get('disease', '')
                    case['voice'] = case_data.get('voice', 'longxiaoxia_v2')
                    self._save_json(EXAMS_JSON, data)
                    return True
            return False
        except Exception as e:
            logger.error(f"更新Exam病例失败: {e}")
            return False

    def create_exam_case(self, case_data: Dict[str, Any]) -> Optional[int]:
        """创建新Exam病例"""
        try:
            data = self._load_json(EXAMS_JSON)
            cases = data.get("cases", [])

            template = cases[0] if cases else {}
            fixed_prompt = template.get('fixed_prompt', '')
            fixed_scoring = template.get('fixed_scoring', '')

            new_id = max([c.get('id', 0) for c in cases] + [0]) + 1
            new_case = {
                "id": new_id,
                "case": case_data.get('case', ''),
                "disease": case_data.get('disease', ''),
                "voice": case_data.get('voice', 'longxiaoxia_v2'),
                "fixed_prompt": fixed_prompt,
                "fixed_scoring": fixed_scoring,
                "key_info": ""
            }
            cases.append(new_case)
            self._save_json(EXAMS_JSON, data)
            return new_id
        except Exception as e:
            logger.error(f"创建Exam病例失败: {e}")
            return None

    # ==================== Adventure 数据（JSON） ====================

    def get_adventures(self) -> Dict[str, Any]:
        """获取所有冒险游戏剧本数据"""
        try:
            data = self._load_json(ADVENTURES_JSON)
            adventures = []
            for row in data.get("adventures", []):
                if row.get('status') != 'published':
                    continue
                script_json = row.get('content_json', '{}')
                try:
                    script = json.loads(script_json) if isinstance(script_json, str) else script_json
                except json.JSONDecodeError as e:
                    logger.warning(f"解析剧本JSON失败: {e}")
                    script = {}

                db_id = row.get('id', 0)
                adventures.append({
                    "id": db_id,
                    "name": row.get('title', f'剧本{db_id}'),
                    "description": script.get('meta', {}).get('title', '') if script else '',
                    "script": script,
                    "slug": row.get('slug', '')
                })
            return {"adventures": adventures}
        except Exception as e:
            logger.error(f"获取冒险游戏数据失败: {e}")
            return {"adventures": []}

    def validate_adventure_name(self, name: str) -> bool:
        """验证冒险游戏用户名是否有效"""
        return bool(name and len(name.strip()) > 0)

    def save_adventure_history(self, name: str, staff_id: str, adventure_idx: str,
                                current_node: str, history: str, completed: bool,
                                total_score: int, choices_history: str,
                                visited_nodes: str, game_mode: str = "immersive") -> bool:
        """保存冒险游戏历史记录（兼容旧接口，转发到新的 session 持久化）"""
        return self.save_adventure_session(
            user_id=staff_id or name,
            adventure_id=int(adventure_idx) if str(adventure_idx).isdigit() else 0,
            current_node=current_node,
            total_score=total_score,
            max_score=0,
            choices_history=choices_history,
            visited_nodes=visited_nodes,
            state_variables="{}",
            game_mode=game_mode,
            completed=completed
        )

    def init_adventure_sessions_table(self) -> bool:
        """初始化冒险游戏会话状态表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS adventure_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    adventure_id INTEGER NOT NULL,
                    current_node TEXT NOT NULL,
                    total_score INTEGER DEFAULT 0,
                    max_score INTEGER DEFAULT 0,
                    choices_history TEXT DEFAULT '[]',
                    visited_nodes TEXT DEFAULT '[]',
                    state_variables TEXT DEFAULT '{}',
                    game_mode TEXT DEFAULT 'immersive',
                    completed INTEGER DEFAULT 0,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, adventure_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化冒险会话表失败: {e}")
            return False

    def init_adventure_evaluations_table(self) -> bool:
        """初始化冒险游戏评估表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS adventure_evaluations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    adventure_id INTEGER NOT NULL,
                    ending_kind TEXT,
                    total_score INTEGER DEFAULT 0,
                    max_score INTEGER DEFAULT 0,
                    evaluation_json TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, adventure_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化冒险评估表失败: {e}")
            return False

    def save_adventure_session(self, user_id: str, adventure_id: int, current_node: str,
                                total_score: int = 0, max_score: int = 0,
                                choices_history: str = "[]", visited_nodes: str = "[]",
                                state_variables: str = "{}", game_mode: str = "immersive",
                                completed: bool = False) -> bool:
        """保存或更新冒险游戏会话状态"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO adventure_sessions
                    (user_id, adventure_id, current_node, total_score, max_score,
                     choices_history, visited_nodes, state_variables, game_mode,
                     completed, updated_at)
                    VALUES (:user_id, :adventure_id, :current_node, :total_score, :max_score,
                            :choices_history, :visited_nodes, :state_variables, :game_mode,
                            :completed, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "adventure_id": adventure_id,
                    "current_node": current_node,
                    "total_score": total_score,
                    "max_score": max_score,
                    "choices_history": choices_history,
                    "visited_nodes": visited_nodes,
                    "state_variables": state_variables,
                    "game_mode": game_mode,
                    "completed": 1 if completed else 0
                }
            )
            return True
        except Exception as e:
            logger.error(f"保存冒险会话失败: {e}")
            return False

    def get_adventure_session(self, user_id: str, adventure_id: int) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定冒险的会话状态"""
        try:
            return self.execute_query(
                """SELECT * FROM adventure_sessions
                   WHERE user_id = :user_id AND adventure_id = :adventure_id""",
                {"user_id": user_id, "adventure_id": adventure_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取冒险会话失败: {e}")
            return None

    def mark_adventure_completed(self, user_id: str, adventure_id: int,
                                  ending_kind: str, total_score: int,
                                  max_score: int) -> bool:
        """标记冒险会话为已完成"""
        try:
            self.execute_write(
                """UPDATE adventure_sessions
                   SET completed = 1, current_node = :ending_kind,
                       total_score = :total_score, max_score = :max_score,
                       updated_at = CURRENT_TIMESTAMP
                   WHERE user_id = :user_id AND adventure_id = :adventure_id""",
                {
                    "user_id": user_id,
                    "adventure_id": adventure_id,
                    "ending_kind": ending_kind,
                    "total_score": total_score,
                    "max_score": max_score
                }
            )
            return True
        except Exception as e:
            logger.error(f"标记冒险完成失败: {e}")
            return False

    def check_adventure_completed(self, user_id: str, adventure_id: int) -> bool:
        """检查用户是否已完成指定冒险"""
        try:
            row = self.execute_query(
                """SELECT completed FROM adventure_sessions
                   WHERE user_id = :user_id AND adventure_id = :adventure_id""",
                {"user_id": user_id, "adventure_id": adventure_id},
                fetch_one=True
            )
            return bool(row and row.get("completed"))
        except Exception as e:
            logger.error(f"检查冒险完成状态失败: {e}")
            return False

    def get_adventure_completed_count(self, user_id: str, adventure_id: int) -> int:
        """获取用户完成指定冒险的次数"""
        try:
            # 当前只记录最近一次，次数固定为 0/1；后续可扩展为独立 completion_log 表
            return 1 if self.check_adventure_completed(user_id, adventure_id) else 0
        except Exception as e:
            logger.error(f"获取冒险完成次数失败: {e}")
            return 0

    def save_adventure_evaluation(self, user_id: str, adventure_id: int,
                                   ending_kind: str, total_score: int,
                                   max_score: int, evaluation_json: str) -> bool:
        """保存或更新冒险游戏结构化评估"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO adventure_evaluations
                    (user_id, adventure_id, ending_kind, total_score, max_score,
                     evaluation_json, created_at)
                    VALUES (:user_id, :adventure_id, :ending_kind, :total_score,
                            :max_score, :evaluation_json, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "adventure_id": adventure_id,
                    "ending_kind": ending_kind,
                    "total_score": total_score,
                    "max_score": max_score,
                    "evaluation_json": evaluation_json
                }
            )
            return True
        except Exception as e:
            logger.error(f"保存冒险评估失败: {e}")
            return False

    def get_adventure_evaluation(self, user_id: str, adventure_id: int) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定冒险的结构化评估"""
        try:
            row = self.execute_query(
                """SELECT * FROM adventure_evaluations
                   WHERE user_id = :user_id AND adventure_id = :adventure_id""",
                {"user_id": user_id, "adventure_id": adventure_id},
                fetch_one=True
            )
            if row:
                return {
                    "ending_kind": row.get("ending_kind"),
                    "total_score": row.get("total_score"),
                    "max_score": row.get("max_score"),
                    "evaluation": json.loads(row.get("evaluation_json", "{}")),
                    "created_at": row.get("created_at")
                }
            return None
        except Exception as e:
            logger.error(f"获取冒险评估失败: {e}")
            return None

    def get_adventure_by_id(self, adventure_id: int) -> Optional[Dict[str, Any]]:
        """根据ID获取冒险游戏"""
        try:
            data = self._load_json(ADVENTURES_JSON)
            for row in data.get("adventures", []):
                if row.get('id') == adventure_id:
                    script_json = row.get('content_json', '{}')
                    try:
                        script = json.loads(script_json) if isinstance(script_json, str) else script_json
                    except json.JSONDecodeError as e:
                        logger.warning(f"解析剧本JSON失败: {e}")
                        script = {}
                    return {
                        "id": adventure_id,
                        "name": row.get('title', f'剧本{adventure_id}'),
                        "description": script.get('meta', {}).get('title', '') if script else '',
                        "script": script,
                        "slug": row.get('slug', '')
                    }
            return None
        except Exception as e:
            logger.error(f"获取冒险游戏失败: {e}")
            return None

    def get_adventure_cases_for_edit(self) -> Dict[str, Any]:
        """获取所有Adventure数据（用于编辑页面）"""
        try:
            data = self._load_json(ADVENTURES_JSON)
            cases = []
            for row in data.get("adventures", []):
                content_json = row.get('content_json', '{}')
                if isinstance(content_json, dict):
                    content_json = json.dumps(content_json, ensure_ascii=False)
                cases.append({
                    "id": row.get('id'),
                    "slug": str(row.get('slug', '')),
                    "title": str(row.get('title', '')),
                    "content_json": str(content_json) if content_json else '{}',
                    "status": str(row.get('status', 'draft'))
                })
            return {"cases": cases}
        except Exception as e:
            logger.error(f"获取Adventure列表失败: {e}")
            return {"cases": []}

    def get_adventure_case_detail(self, case_id: int) -> Optional[Dict[str, Any]]:
        """获取单个Adventure详情"""
        try:
            data = self._load_json(ADVENTURES_JSON)
            for row in data.get("adventures", []):
                if row.get('id') == case_id:
                    content_json = row.get('content_json', '{}')
                    if isinstance(content_json, dict):
                        content_json = json.dumps(content_json, ensure_ascii=False)
                    return {
                        "id": row.get('id'),
                        "slug": str(row.get('slug', '')),
                        "title": str(row.get('title', '')),
                        "content_json": str(content_json) if content_json else '{}',
                        "status": str(row.get('status', 'draft'))
                    }
            return None
        except Exception as e:
            logger.error(f"获取Adventure详情失败: {e}")
            return None

    def update_adventure_case(self, case_id: int, case_data: Dict[str, Any]) -> bool:
        """更新Adventure信息"""
        try:
            data = self._load_json(ADVENTURES_JSON)
            for case in data.get("adventures", []):
                if case.get('id') == case_id:
                    case['slug'] = case_data.get('slug', '')
                    case['title'] = case_data.get('title', '')
                    case['content_json'] = case_data.get('content_json', '{}')
                    case['status'] = case_data.get('status', 'draft')
                    self._save_json(ADVENTURES_JSON, data)
                    return True
            return False
        except Exception as e:
            logger.error(f"更新Adventure失败: {e}")
            return False

    def create_adventure_case(self, case_data: Dict[str, Any]) -> Optional[int]:
        """创建新Adventure"""
        try:
            data = self._load_json(ADVENTURES_JSON)
            adventures = data.get("adventures", [])

            new_id = max([a.get('id', 0) for a in adventures] + [0]) + 1
            new_adventure = {
                "id": new_id,
                "slug": case_data.get('slug', ''),
                "title": case_data.get('title', ''),
                "content_json": case_data.get('content_json', '{}'),
                "status": case_data.get('status', 'draft')
            }
            adventures.append(new_adventure)
            self._save_json(ADVENTURES_JSON, data)
            return new_id
        except Exception as e:
            logger.error(f"创建Adventure失败: {e}")
            return None

    # ==================== 用户认证相关方法（SQLite） ====================

    def init_users_table(self) -> bool:
        """初始化用户表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    staff_id TEXT UNIQUE NOT NULL,
                    personnel TEXT NOT NULL,
                    password TEXT DEFAULT '',
                    auth_outpatient TEXT DEFAULT 'yes',
                    auth_emergency TEXT DEFAULT 'yes',
                    auth_ward TEXT DEFAULT 'yes',
                    auth_exam TEXT DEFAULT 'yes',
                    auth_VSP_edit TEXT DEFAULT 'no',
                    auth_outpatient_edit TEXT DEFAULT 'no',
                    auth_emergency_edit TEXT DEFAULT 'no',
                    auth_exam_edit TEXT DEFAULT 'no',
                    auth_ward_edit TEXT DEFAULT 'no',
                    auth_administrator TEXT DEFAULT 'no',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            # 迁移：为新数据库添加 auth_outpatient_edit、auth_emergency_edit 列（已有表则忽略）
            try:
                self.execute_write("ALTER TABLE users ADD COLUMN auth_outpatient_edit TEXT DEFAULT 'no'")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE users ADD COLUMN auth_emergency_edit TEXT DEFAULT 'no'")
            except Exception:
                pass
            return True
        except Exception as e:
            logger.error(f"初始化用户表失败: {e}")
            return False

    @retry_on_db_error(max_retries=3)
    def register_user(self, name: str, staff_id: str, personnel: str,
                      password: str = "") -> Tuple[bool, str]:
        """注册用户"""
        try:
            self.init_users_table()

            existing = self.execute_query(
                "SELECT id FROM users WHERE staff_id = :staff_id",
                {"staff_id": staff_id},
                fetch_one=True
            )
            if existing:
                return False, "工号已存在"

            self.execute_write(
                """INSERT INTO users (name, staff_id, personnel, password)
                    VALUES (:name, :staff_id, :personnel, :password)""",
                {"name": name, "staff_id": staff_id, "personnel": personnel, "password": password}
            )
            return True, "注册成功"
        except Exception as e:
            logger.error(f"注册用户失败: {e}")
            return False, f"注册失败: {str(e)}"

    @retry_on_db_error(max_retries=3)
    def login_user(self, staff_id: str, password: str = "") -> Tuple[bool, str, Optional[Dict]]:
        """用户登录"""
        try:
            self.init_users_table()

            row = self.execute_query(
                "SELECT * FROM users WHERE staff_id = :staff_id",
                {"staff_id": staff_id},
                fetch_one=True
            )

            if not row:
                return False, "工号不存在", None

            if row.get('password', '') != password:
                return False, "密码错误", None

            user_info = {
                "name": row.get('name'),
                "staff_id": row.get('staff_id'),
                "personnel": row.get('personnel'),
                "auth_outpatient": row.get('auth_outpatient', 'yes'),
                "auth_emergency": row.get('auth_emergency', 'yes'),
                "auth_ward": row.get('auth_ward', 'yes'),
                "auth_exam": row.get('auth_exam', 'yes'),
                "auth_VSP_edit": row.get('auth_VSP_edit', 'no'),
                "auth_outpatient_edit": row.get('auth_outpatient_edit', 'no'),
                "auth_emergency_edit": row.get('auth_emergency_edit', 'no'),
                "auth_exam_edit": row.get('auth_exam_edit', 'no'),
                "auth_ward_edit": row.get('auth_ward_edit', 'no'),
                "auth_administrator": row.get('auth_administrator', 'no')
            }
            return True, "登录成功", user_info
        except Exception as e:
            logger.error(f"用户登录失败: {e}")
            return False, f"登录失败: {str(e)}", None

    @retry_on_db_error(max_retries=3)
    def get_user_by_staff_id(self, staff_id: str) -> Optional[Dict[str, Any]]:
        """根据工号获取用户信息"""
        try:
            row = self.execute_query(
                "SELECT * FROM users WHERE staff_id = :staff_id",
                {"staff_id": staff_id},
                fetch_one=True
            )

            if row:
                return {
                    "name": row.get('name'),
                    "staff_id": row.get('staff_id'),
                    "personnel": row.get('personnel'),
                    "auth_outpatient": row.get('auth_outpatient', 'yes'),
                    "auth_emergency": row.get('auth_emergency', 'yes'),
                    "auth_ward": row.get('auth_ward', 'yes'),
                    "auth_exam": row.get('auth_exam', 'yes'),
                    "auth_VSP_edit": row.get('auth_VSP_edit', 'no'),
                    "auth_outpatient_edit": row.get('auth_outpatient_edit', 'no'),
                    "auth_emergency_edit": row.get('auth_emergency_edit', 'no'),
                    "auth_exam_edit": row.get('auth_exam_edit', 'no'),
                    "auth_ward_edit": row.get('auth_ward_edit', 'no')
                }
            return None
        except Exception as e:
            logger.error(f"获取用户信息失败: {e}")
            return None

    # ==================== 用户管理相关方法（SQLite） ====================

    @retry_on_db_error(max_retries=3)
    def get_all_users(self) -> Dict[str, Any]:
        """获取所有用户列表"""
        try:
            self.init_users_table()
            rows = self.execute_query("""
                SELECT id, name, staff_id, personnel, password,
                       auth_outpatient, auth_emergency, auth_ward, auth_exam,
                       auth_VSP_edit, auth_outpatient_edit, auth_emergency_edit, auth_exam_edit, auth_ward_edit, auth_administrator
                FROM users
            """)

            if not rows:
                return {"users": []}

            users = []
            for row in rows:
                users.append({
                    "id": row.get('id'),
                    "name": str(row.get('name', '')),
                    "staff_id": str(row.get('staff_id', '')),
                    "personnel": str(row.get('personnel', '')),
                    "password": str(row.get('password', '')) if row.get('password') else '',
                    "auth_outpatient": str(row.get('auth_outpatient', 'yes')),
                    "auth_emergency": str(row.get('auth_emergency', 'yes')),
                    "auth_ward": str(row.get('auth_ward', 'yes')),
                    "auth_exam": str(row.get('auth_exam', 'yes')),
                    "auth_VSP_edit": str(row.get('auth_VSP_edit', 'no')),
                    "auth_outpatient_edit": str(row.get('auth_outpatient_edit', 'no')),
                    "auth_emergency_edit": str(row.get('auth_emergency_edit', 'no')),
                    "auth_exam_edit": str(row.get('auth_exam_edit', 'no')),
                    "auth_ward_edit": str(row.get('auth_ward_edit', 'no')),
                    "auth_administrator": str(row.get('auth_administrator', 'no'))
                })

            return {"users": users}
        except Exception as e:
            logger.error(f"获取用户列表失败: {e}")
            return {"users": []}

    @retry_on_db_error(max_retries=3)
    def get_user_detail_by_id(self, user_id: int) -> Optional[Dict[str, Any]]:
        """根据ID获取用户详情"""
        try:
            self.init_users_table()
            row = self.execute_query(
                """SELECT id, name, staff_id, personnel, password,
                   auth_outpatient, auth_emergency, auth_ward, auth_exam,
                   auth_VSP_edit, auth_outpatient_edit, auth_emergency_edit, auth_exam_edit, auth_ward_edit, auth_administrator
                   FROM users WHERE id = :id""",
                {"id": user_id},
                fetch_one=True
            )

            if not row:
                return None

            return {
                "id": row.get('id'),
                "name": str(row.get('name', '')),
                "staff_id": str(row.get('staff_id', '')),
                "personnel": str(row.get('personnel', '')),
                "password": str(row.get('password', '')) if row.get('password') else '',
                "auth_outpatient": str(row.get('auth_outpatient', 'yes')),
                "auth_emergency": str(row.get('auth_emergency', 'yes')),
                "auth_ward": str(row.get('auth_ward', 'yes')),
                "auth_exam": str(row.get('auth_exam', 'yes')),
                "auth_VSP_edit": str(row.get('auth_VSP_edit', 'no')),
                    "auth_outpatient_edit": str(row.get('auth_outpatient_edit', 'no')),
                    "auth_emergency_edit": str(row.get('auth_emergency_edit', 'no')),
                "auth_exam_edit": str(row.get('auth_exam_edit', 'no')),
                "auth_ward_edit": str(row.get('auth_ward_edit', 'no')),
                "auth_administrator": str(row.get('auth_administrator', 'no'))
            }
        except Exception as e:
            logger.error(f"获取用户详情失败: {e}")
            return None

    @retry_on_db_error(max_retries=3)
    def update_user(self, user_id: int, user_data: Dict[str, Any]) -> bool:
        """更新用户信息"""
        try:
            password = user_data.get('password', '')
            if password:
                self.execute_write(
                    """UPDATE users SET
                        name = :name,
                        staff_id = :staff_id,
                        personnel = :personnel,
                        password = :password,
                        auth_outpatient = :auth_outpatient,
                        auth_emergency = :auth_emergency,
                        auth_ward = :auth_ward,
                        auth_exam = :auth_exam,
                        auth_VSP_edit = :auth_VSP_edit,
                        auth_outpatient_edit = :auth_outpatient_edit,
                        auth_emergency_edit = :auth_emergency_edit,
                        auth_exam_edit = :auth_exam_edit,
                        auth_ward_edit = :auth_ward_edit,
                        auth_administrator = :auth_administrator
                    WHERE id = :id""",
                    {
                        "id": user_id,
                        "name": user_data.get('name', ''),
                        "staff_id": user_data.get('staff_id', ''),
                        "personnel": user_data.get('personnel', ''),
                        "password": password,
                        "auth_outpatient": user_data.get('auth_outpatient', 'yes'),
                        "auth_emergency": user_data.get('auth_emergency', 'yes'),
                        "auth_ward": user_data.get('auth_ward', 'yes'),
                        "auth_exam": user_data.get('auth_exam', 'yes'),
                        "auth_VSP_edit": user_data.get('auth_VSP_edit', 'no'),
                        "auth_outpatient_edit": user_data.get('auth_outpatient_edit', 'no'),
                        "auth_emergency_edit": user_data.get('auth_emergency_edit', 'no'),
                        "auth_exam_edit": user_data.get('auth_exam_edit', 'no'),
                        "auth_ward_edit": user_data.get('auth_ward_edit', 'no'),
                        "auth_administrator": user_data.get('auth_administrator', 'no')
                    }
                )
            else:
                self.execute_write(
                    """UPDATE users SET
                        name = :name,
                        staff_id = :staff_id,
                        personnel = :personnel,
                        auth_outpatient = :auth_outpatient,
                        auth_emergency = :auth_emergency,
                        auth_ward = :auth_ward,
                        auth_exam = :auth_exam,
                        auth_VSP_edit = :auth_VSP_edit,
                        auth_outpatient_edit = :auth_outpatient_edit,
                        auth_emergency_edit = :auth_emergency_edit,
                        auth_exam_edit = :auth_exam_edit,
                        auth_ward_edit = :auth_ward_edit,
                        auth_administrator = :auth_administrator
                    WHERE id = :id""",
                    {
                        "id": user_id,
                        "name": user_data.get('name', ''),
                        "staff_id": user_data.get('staff_id', ''),
                        "personnel": user_data.get('personnel', ''),
                        "auth_outpatient": user_data.get('auth_outpatient', 'yes'),
                        "auth_emergency": user_data.get('auth_emergency', 'yes'),
                        "auth_ward": user_data.get('auth_ward', 'yes'),
                        "auth_exam": user_data.get('auth_exam', 'yes'),
                        "auth_VSP_edit": user_data.get('auth_VSP_edit', 'no'),
                        "auth_outpatient_edit": user_data.get('auth_outpatient_edit', 'no'),
                        "auth_emergency_edit": user_data.get('auth_emergency_edit', 'no'),
                        "auth_exam_edit": user_data.get('auth_exam_edit', 'no'),
                        "auth_ward_edit": user_data.get('auth_ward_edit', 'no'),
                        "auth_administrator": user_data.get('auth_administrator', 'no')
                    }
                )
            return True
        except Exception as e:
            logger.error(f"更新用户失败: {e}")
            return False


    # ==================== 自适应门诊周相关方法（SQLite） ====================

    def _init_adaptive_tables(self):
        """初始化自适应门诊周所需的表"""
        self.init_case_templates_table()
        self.init_case_pool_table()
        self.init_user_progress_table()
        self.init_clinic_week_state_table()
        self.init_generated_cases_table()
        self.init_outpatient_sessions_table()
        self.init_outpatient_records_table()
        self.init_outpatient_evaluations_table()
        self.init_emergency_sessions_table()
        self.init_emergency_records_table()
        self.init_emergency_evaluations_table()
        self.init_emergency_progress_table()
        self.init_emergency_week_state_table()
        self.init_adventure_sessions_table()
        self.init_adventure_evaluations_table()
        self._migrate_specialty_columns()
        self._migrate_regional_exam_column()
        self._migrate_structured_auxiliary_exam_column()
        self._migrate_timeline_events_column()
        self._migrate_pool_id_column()
        self._migrate_user_progress_domain_columns()
        self._migrate_generated_cases_emergency_data()
        self._seed_case_templates()

    def _migrate_specialty_columns(self):
        """为已有表添加 specialty 字段（兼容性迁移）"""
        try:
            # case_templates 添加 specialty
            cols = self.execute_query("PRAGMA table_info(case_templates)")
            col_names = [c['name'] for c in cols]
            if 'specialty' not in col_names:
                self.execute_write("ALTER TABLE case_templates ADD COLUMN specialty TEXT DEFAULT '普通内科'")
                logger.info("case_templates 表已添加 specialty 字段")
        except Exception as e:
            logger.error(f"迁移 case_templates specialty 字段失败: {e}")
        try:
            # generated_cases 添加 specialty
            cols = self.execute_query("PRAGMA table_info(generated_cases)")
            col_names = [c['name'] for c in cols]
            if 'specialty' not in col_names:
                self.execute_write("ALTER TABLE generated_cases ADD COLUMN specialty TEXT")
                logger.info("generated_cases 表已添加 specialty 字段")
        except Exception as e:
            logger.error(f"迁移 generated_cases specialty 字段失败: {e}")

    def _migrate_regional_exam_column(self):
        """为 generated_cases 添加 regional_exam 字段"""
        try:
            cols = self.execute_query("PRAGMA table_info(generated_cases)")
            col_names = [c['name'] for c in cols]
            if 'regional_exam' not in col_names:
                self.execute_write("ALTER TABLE generated_cases ADD COLUMN regional_exam TEXT")
                logger.info("generated_cases 表已添加 regional_exam 字段")
        except Exception as e:
            logger.error(f"迁移 regional_exam 字段失败: {e}")

    def _migrate_structured_auxiliary_exam_column(self):
        """为 generated_cases 添加 structured_auxiliary_exam 字段"""
        try:
            cols = self.execute_query("PRAGMA table_info(generated_cases)")
            col_names = [c['name'] for c in cols]
            if 'structured_auxiliary_exam' not in col_names:
                self.execute_write("ALTER TABLE generated_cases ADD COLUMN structured_auxiliary_exam TEXT")
                logger.info("generated_cases 表已添加 structured_auxiliary_exam 字段")
        except Exception as e:
            logger.error(f"迁移 structured_auxiliary_exam 字段失败: {e}")

    def _migrate_timeline_events_column(self):
        """为 generated_cases 添加 timeline_events 字段"""
        try:
            cols = self.execute_query("PRAGMA table_info(generated_cases)")
            col_names = [c['name'] for c in cols]
            if 'timeline_events' not in col_names:
                self.execute_write("ALTER TABLE generated_cases ADD COLUMN timeline_events TEXT")
                logger.info("generated_cases 表已添加 timeline_events 字段")
        except Exception as e:
            logger.error(f"迁移 timeline_events 字段失败: {e}")

    def _migrate_pool_id_column(self):
        """为 generated_cases 添加 pool_id 字段"""
        try:
            cols = self.execute_query("PRAGMA table_info(generated_cases)")
            col_names = [c['name'] for c in cols]
            if 'pool_id' not in col_names:
                self.execute_write("ALTER TABLE generated_cases ADD COLUMN pool_id TEXT")
                logger.info("generated_cases 表已添加 pool_id 字段")
        except Exception as e:
            logger.error(f"迁移 generated_cases pool_id 字段失败: {e}")

    def _migrate_generated_cases_emergency_data(self):
        """为 generated_cases 添加 emergency_data 字段（急诊专用）"""
        try:
            cols = self.execute_query("PRAGMA table_info(generated_cases)")
            col_names = [c['name'] for c in cols]
            if 'emergency_data' not in col_names:
                self.execute_write("ALTER TABLE generated_cases ADD COLUMN emergency_data TEXT DEFAULT '{}'")
                logger.info("generated_cases 表已添加 emergency_data 字段")
        except Exception as e:
            logger.error(f"迁移 emergency_data 字段失败: {e}")

    def _migrate_user_progress_domain_columns(self):
        """为 user_progress 添加六维评分字段（兼容性迁移）"""
        try:
            cols = self.execute_query("PRAGMA table_info(user_progress)")
            col_names = [c['name'] for c in cols]
            domain_columns = [
                ('domain_history_taking', 'REAL DEFAULT 0.0'),
                ('domain_physical_exam', 'REAL DEFAULT 0.0'),
                ('domain_auxiliary_exam', 'REAL DEFAULT 0.0'),
                ('domain_diagnosis', 'REAL DEFAULT 0.0'),
                ('domain_record_writing', 'REAL DEFAULT 0.0'),
                ('domain_communication', 'REAL DEFAULT 0.0'),
                ('completed_count', 'INTEGER DEFAULT 0'),
                ('total_difficulty', 'INTEGER DEFAULT 0'),
            ]
            for col_name, col_type in domain_columns:
                if col_name not in col_names:
                    self.execute_write(f"ALTER TABLE user_progress ADD COLUMN {col_name} {col_type}")
                    logger.info(f"user_progress 表已添加 {col_name} 字段")
        except Exception as e:
            logger.error(f"迁移 user_progress 六维字段失败: {e}")

    def init_case_templates_table(self) -> bool:
        """初始化病例模板表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS case_templates (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    base_prompt TEXT NOT NULL,
                    diagnostic_complexity INTEGER DEFAULT 1,
                    info_noise_level INTEGER DEFAULT 1,
                    communication_challenge INTEGER DEFAULT 1,
                    department TEXT DEFAULT 'outpatient',
                    category TEXT DEFAULT 'internal_medicine',
                    specialty TEXT DEFAULT '普通内科',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化病例模板表失败: {e}")
            return False

    def init_user_progress_table(self) -> bool:
        """初始化用户成长进度表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS user_progress (
                    user_id TEXT PRIMARY KEY,
                    history_taking REAL DEFAULT 0.0,
                    diagnosis REAL DEFAULT 0.0,
                    communication REAL DEFAULT 0.0,
                    efficiency REAL DEFAULT 0.0,
                    domain_history_taking REAL DEFAULT 0.0,
                    domain_physical_exam REAL DEFAULT 0.0,
                    domain_auxiliary_exam REAL DEFAULT 0.0,
                    domain_diagnosis REAL DEFAULT 0.0,
                    domain_record_writing REAL DEFAULT 0.0,
                    domain_communication REAL DEFAULT 0.0,
                    current_week INTEGER DEFAULT 1,
                    current_day INTEGER DEFAULT 1,
                    weekly_scores TEXT DEFAULT '[]',
                    unlocked_complexity INTEGER DEFAULT 1,
                    weak_tags TEXT DEFAULT '[]',
                    completed_count INTEGER DEFAULT 0,
                    total_difficulty INTEGER DEFAULT 0,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化用户进度表失败: {e}")
            return False

    def init_clinic_week_state_table(self) -> bool:
        """初始化门诊周状态表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS clinic_week_state (
                    user_id TEXT PRIMARY KEY,
                    week_number INTEGER DEFAULT 1,
                    daily_patients TEXT DEFAULT '{}',
                    completed_patients TEXT DEFAULT '[]',
                    current_patient_index INTEGER DEFAULT 0,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化门诊周状态表失败: {e}")
            return False

    def init_emergency_progress_table(self) -> bool:
        """初始化急诊用户进度表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS emergency_progress (
                    user_id TEXT PRIMARY KEY,
                    current_week INTEGER DEFAULT 1,
                    current_day INTEGER DEFAULT 1,
                    completed_count INTEGER DEFAULT 0,
                    total_score REAL DEFAULT 0.0,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化急诊用户进度表失败: {e}")
            return False

    def init_emergency_week_state_table(self) -> bool:
        """初始化急诊周状态表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS emergency_week_state (
                    user_id TEXT PRIMARY KEY,
                    week_number INTEGER DEFAULT 1,
                    daily_patients TEXT DEFAULT '{}',
                    completed_patients TEXT DEFAULT '[]',
                    current_patient_index INTEGER DEFAULT 0,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化急诊周状态表失败: {e}")
            return False

    def init_generated_cases_table(self) -> bool:
        """初始化动态生成病例缓存表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS generated_cases (
                    id TEXT PRIMARY KEY,
                    template_id INTEGER,
                    patient_name TEXT,
                    gender TEXT,
                    age INTEGER,
                    chief_complaint TEXT,
                    prompt TEXT,
                    scoring TEXT,
                    voice TEXT DEFAULT 'longxiaoxia_v2',
                    avatar TEXT,
                    hidden_info TEXT DEFAULT '',
                    diagnostic_complexity INTEGER DEFAULT 1,
                    info_noise_level INTEGER DEFAULT 1,
                    communication_challenge INTEGER DEFAULT 1,
                    user_id TEXT,
                    week INTEGER,
                    day INTEGER,
                    specialty TEXT,
                    timeline_events TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化生成病例表失败: {e}")
            return False

    def init_case_pool_table(self) -> bool:
        """初始化共享病例池表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS case_pool (
                    id TEXT PRIMARY KEY,
                    template_id INTEGER,
                    patient_name TEXT NOT NULL,
                    gender TEXT,
                    age INTEGER,
                    chief_complaint TEXT,
                    prompt TEXT,
                    scoring TEXT,
                    voice TEXT DEFAULT 'longxiaoxia_v2',
                    avatar TEXT,
                    hidden_info TEXT DEFAULT '',
                    diagnostic_complexity INTEGER DEFAULT 1,
                    info_noise_level INTEGER DEFAULT 1,
                    communication_challenge INTEGER DEFAULT 1,
                    specialty TEXT,
                    regional_exam TEXT,
                    structured_auxiliary_exam TEXT,
                    timeline_events TEXT,
                    type TEXT DEFAULT 'outpatient',
                    status TEXT DEFAULT 'pending_review',
                    review_comment TEXT,
                    reviewed_by TEXT,
                    reviewed_at TIMESTAMP,
                    generated_by TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            # 迁移：为已有数据库添加 type 和 auth_emergency_edit 列（已有则忽略）
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN type TEXT DEFAULT 'outpatient'")
            except Exception:
                pass
            
            # 迁移：为已有数据库添加新字段（已有则忽略）
            try:
                self.execute_write('ALTER TABLE case_pool ADD COLUMN "case" TEXT DEFAULT \'\'')
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN disease TEXT DEFAULT ''")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN key_info TEXT DEFAULT ''")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN fixed_prompt TEXT DEFAULT ''")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN fixed_scoring TEXT DEFAULT ''")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN department TEXT DEFAULT 'outpatient'")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN emergency_data TEXT DEFAULT '{}'")
            except Exception:
                pass
            try:
                self.execute_write("ALTER TABLE case_pool ADD COLUMN final_diagnosis TEXT DEFAULT ''")
            except Exception:
                pass
            
            logger.info("case_pool 表初始化成功")
            return True
        except Exception as e:
            logger.error(f"初始化 case_pool 表失败: {e}")
            return False

    def init_outpatient_sessions_table(self) -> bool:
        """初始化门诊会话状态表（用于保存未完成问诊的对话历史）"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS outpatient_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    patient_id TEXT NOT NULL,
                    session_id TEXT,
                    messages TEXT DEFAULT '[]',
                    is_active INTEGER DEFAULT 1,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, patient_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化门诊会话表失败: {e}")
            return False

    def save_outpatient_session(self, user_id: str, patient_id: str,
                                 session_id: Optional[str], messages: str,
                                 is_active: int = 1) -> bool:
        """保存或更新门诊会话状态"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO outpatient_sessions
                    (user_id, patient_id, session_id, messages, is_active, updated_at)
                    VALUES (:user_id, :patient_id, :session_id, :messages, :is_active, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "patient_id": patient_id,
                    "session_id": session_id,
                    "messages": messages,
                    "is_active": is_active
                }
            )
            return True
        except Exception as e:
            logger.error(f"保存门诊会话失败: {e}")
            return False

    def get_outpatient_session(self, user_id: str, patient_id: str) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定病人的活跃会话"""
        try:
            return self.execute_query(
                """SELECT * FROM outpatient_sessions
                   WHERE user_id = :user_id AND patient_id = :patient_id AND is_active = 1""",
                {"user_id": user_id, "patient_id": patient_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取门诊会话失败: {e}")
            return None

    def end_outpatient_session(self, user_id: str, patient_id: str) -> bool:
        """标记门诊会话为已结束"""
        try:
            self.execute_write(
                """UPDATE outpatient_sessions
                   SET is_active = 0, updated_at = CURRENT_TIMESTAMP
                   WHERE user_id = :user_id AND patient_id = :patient_id""",
                {"user_id": user_id, "patient_id": patient_id}
            )
            return True
        except Exception as e:
            logger.error(f"结束门诊会话失败: {e}")
            return False

    def init_outpatient_records_table(self) -> bool:
        """初始化门诊病历表（含旧表结构迁移）"""
        try:
            # 1. 确保表存在（使用最新完整结构）
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS outpatient_records (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    patient_id TEXT NOT NULL,
                    chief_complaint TEXT DEFAULT '',
                    present_illness TEXT DEFAULT '',
                    past_history TEXT DEFAULT '',
                    physical_exam TEXT DEFAULT '',
                    auxiliary_exam TEXT DEFAULT '',
                    diagnosis TEXT DEFAULT '',
                    orders_medication TEXT DEFAULT '',
                    orders_exam TEXT DEFAULT '',
                    orders_advice TEXT DEFAULT '',
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, patient_id)
                )
            """)
            # 2. 兼容旧表：补齐缺失列（CREATE TABLE IF NOT EXISTS 不会修改已存在的表）
            existing_cols = {
                r["name"] for r in self.execute_query("PRAGMA table_info(outpatient_records)")
            }
            for col, col_type in [
                ("orders_medication", "TEXT DEFAULT ''"),
                ("orders_exam", "TEXT DEFAULT ''"),
                ("orders_advice", "TEXT DEFAULT ''"),
            ]:
                if col not in existing_cols:
                    try:
                        self.execute_write(
                            f"ALTER TABLE outpatient_records ADD COLUMN {col} {col_type}"
                        )
                    except Exception as e:
                        logger.error(f"迁移门诊病历表列失败 {col}: {e}")
            # 3. 旧表可能使用单一 orders 列，迁移其数据到 orders_medication
            if "orders" in existing_cols and "orders_medication" in existing_cols:
                try:
                    self.execute_write(
                        """UPDATE outpatient_records
                           SET orders_medication = orders
                           WHERE (orders_medication IS NULL OR orders_medication = '')
                             AND orders IS NOT NULL AND orders != ''"""
                    )
                except Exception as e:
                    logger.error(f"迁移旧 orders 数据失败: {e}")
            return True
        except Exception as e:
            logger.error(f"初始化门诊病历表失败: {e}")
            return False

    def init_outpatient_evaluations_table(self) -> bool:
        """初始化门诊评估反馈表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS outpatient_evaluations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    patient_id TEXT NOT NULL,
                    evaluation_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, patient_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化门诊评估表失败: {e}")
            return False

    def save_outpatient_evaluation(self, user_id: str, patient_id: str, evaluation_json: str) -> bool:
        """保存或更新门诊评估反馈"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO outpatient_evaluations
                    (user_id, patient_id, evaluation_json, created_at)
                    VALUES (:user_id, :patient_id, :evaluation_json, CURRENT_TIMESTAMP)""",
                {"user_id": user_id, "patient_id": patient_id, "evaluation_json": evaluation_json}
            )
            return True
        except Exception as e:
            logger.error(f"保存门诊评估失败: {e}")
            return False

    def get_outpatient_evaluation(self, user_id: str, patient_id: str) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定病人的门诊评估反馈"""
        try:
            row = self.execute_query(
                """SELECT * FROM outpatient_evaluations
                   WHERE user_id = :user_id AND patient_id = :patient_id""",
                {"user_id": user_id, "patient_id": patient_id},
                fetch_one=True
            )
            if row:
                return {
                    "evaluation": json.loads(row.get("evaluation_json", "{}")),
                    "created_at": row.get("created_at")
                }
            return None
        except Exception as e:
            logger.error(f"获取门诊评估失败: {e}")
            return None

    def init_emergency_evaluations_table(self) -> bool:
        """初始化急诊评估反馈表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS emergency_evaluations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    case_id TEXT NOT NULL,
                    evaluation_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, case_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化急诊评估表失败: {e}")
            return False

    def save_emergency_evaluation(self, user_id: str, case_id: str, evaluation_json: str) -> bool:
        """保存或更新急诊评估反馈"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO emergency_evaluations
                    (user_id, case_id, evaluation_json, created_at)
                    VALUES (:user_id, :case_id, :evaluation_json, CURRENT_TIMESTAMP)""",
                {"user_id": user_id, "case_id": case_id, "evaluation_json": evaluation_json}
            )
            return True
        except Exception as e:
            logger.error(f"保存急诊评估失败: {e}")
            return False

    def get_emergency_evaluation(self, user_id: str, case_id: str) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定病例的急诊评估反馈"""
        try:
            row = self.execute_query(
                """SELECT * FROM emergency_evaluations
                   WHERE user_id = :user_id AND case_id = :case_id""",
                {"user_id": user_id, "case_id": case_id},
                fetch_one=True
            )
            if row:
                return {
                    "evaluation": json.loads(row.get("evaluation_json", "{}")),
                    "created_at": row.get("created_at")
                }
            return None
        except Exception as e:
            logger.error(f"获取急诊评估失败: {e}")
            return None

    def save_outpatient_record(self, user_id: str, patient_id: str,
                               record: Dict[str, str]) -> bool:
        """保存或更新门诊病历"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO outpatient_records
                    (user_id, patient_id, chief_complaint, present_illness,
                     past_history, physical_exam, auxiliary_exam, diagnosis,
                     orders_medication, orders_exam, orders_advice, updated_at)
                    VALUES (:user_id, :patient_id, :chief_complaint, :present_illness,
                            :past_history, :physical_exam, :auxiliary_exam, :diagnosis,
                            :orders_medication, :orders_exam, :orders_advice, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "patient_id": patient_id,
                    "chief_complaint": record.get("chief_complaint", ""),
                    "present_illness": record.get("present_illness", ""),
                    "past_history": record.get("past_history", ""),
                    "physical_exam": record.get("physical_exam", ""),
                    "auxiliary_exam": record.get("auxiliary_exam", ""),
                    "diagnosis": record.get("diagnosis", ""),
                    "orders_medication": record.get("orders_medication", ""),
                    "orders_exam": record.get("orders_exam", ""),
                    "orders_advice": record.get("orders_advice", ""),
                }
            )
            return True
        except Exception as e:
            logger.error(f"保存门诊病历失败: {e}")
            return False

    def get_outpatient_record(self, user_id: str, patient_id: str) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定病人的门诊病历"""
        try:
            return self.execute_query(
                """SELECT * FROM outpatient_records
                   WHERE user_id = :user_id AND patient_id = :patient_id""",
                {"user_id": user_id, "patient_id": patient_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取门诊病历失败: {e}")
            return None

    def init_emergency_sessions_table(self) -> bool:
        """初始化急诊会话状态表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS emergency_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    case_id TEXT NOT NULL,
                    session_id TEXT,
                    elapsed_minutes INTEGER DEFAULT 0,
                    triage_result TEXT,
                    abcde_result TEXT DEFAULT '{}',
                    disposition TEXT DEFAULT '[]',
                    messages TEXT DEFAULT '[]',
                    pending_tests TEXT DEFAULT '[]',
                    timeline_triggered TEXT DEFAULT '[]',
                    is_active INTEGER DEFAULT 1,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, case_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化急诊会话表失败: {e}")
            return False

    def init_emergency_records_table(self) -> bool:
        """初始化急诊病历表"""
        try:
            self.execute_write("""
                CREATE TABLE IF NOT EXISTS emergency_records (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL,
                    case_id TEXT NOT NULL,
                    arrival_mode TEXT DEFAULT '',
                    chief_complaint TEXT DEFAULT '',
                    present_illness TEXT DEFAULT '',
                    triage_level TEXT DEFAULT '',
                    abcde_summary TEXT DEFAULT '',
                    physical_exam TEXT DEFAULT '',
                    auxiliary_exam TEXT DEFAULT '',
                    diagnosis TEXT DEFAULT '',
                    emergency_orders TEXT DEFAULT '',
                    timeline_events TEXT DEFAULT '',
                    disposition TEXT DEFAULT '',
                    outcome TEXT DEFAULT '',
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(user_id, case_id)
                )
            """)
            return True
        except Exception as e:
            logger.error(f"初始化急诊病历表失败: {e}")
            return False

    def save_emergency_session(self, user_id: str, case_id: str, session_id: Optional[str],
                                elapsed_minutes: int, triage_result: Optional[str],
                                abcde_result: str, disposition: str, messages: str,
                                pending_tests: str, timeline_triggered: str,
                                is_active: int = 1) -> bool:
        """保存或更新急诊会话状态"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO emergency_sessions
                    (user_id, case_id, session_id, elapsed_minutes, triage_result,
                     abcde_result, disposition, messages, pending_tests, timeline_triggered,
                     is_active, updated_at)
                    VALUES (:user_id, :case_id, :session_id, :elapsed_minutes, :triage_result,
                            :abcde_result, :disposition, :messages, :pending_tests, :timeline_triggered,
                            :is_active, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "case_id": case_id,
                    "session_id": session_id,
                    "elapsed_minutes": elapsed_minutes,
                    "triage_result": triage_result,
                    "abcde_result": abcde_result,
                    "disposition": disposition,
                    "messages": messages,
                    "pending_tests": pending_tests,
                    "timeline_triggered": timeline_triggered,
                    "is_active": is_active
                }
            )
            return True
        except Exception as e:
            logger.error(f"保存急诊会话失败: {e}")
            return False

    def get_emergency_session(self, user_id: str, case_id: str) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定急诊病例的活跃会话"""
        try:
            return self.execute_query(
                """SELECT * FROM emergency_sessions
                   WHERE user_id = :user_id AND case_id = :case_id AND is_active = 1""",
                {"user_id": user_id, "case_id": case_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取急诊会话失败: {e}")
            return None

    def end_emergency_session(self, user_id: str, case_id: str) -> bool:
        """标记急诊会话为已结束"""
        try:
            self.execute_write(
                """UPDATE emergency_sessions
                   SET is_active = 0, updated_at = CURRENT_TIMESTAMP
                   WHERE user_id = :user_id AND case_id = :case_id""",
                {"user_id": user_id, "case_id": case_id}
            )
            return True
        except Exception as e:
            logger.error(f"结束急诊会话失败: {e}")
            return False

    def save_emergency_record(self, user_id: str, case_id: str,
                               record: Dict[str, str]) -> bool:
        """保存或更新急诊病历"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO emergency_records
                    (user_id, case_id, arrival_mode, chief_complaint, present_illness,
                     triage_level, abcde_summary, physical_exam, auxiliary_exam,
                     diagnosis, emergency_orders, timeline_events, disposition, outcome, updated_at)
                    VALUES (:user_id, :case_id, :arrival_mode, :chief_complaint, :present_illness,
                            :triage_level, :abcde_summary, :physical_exam, :auxiliary_exam,
                            :diagnosis, :emergency_orders, :timeline_events, :disposition, :outcome,
                            CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "case_id": case_id,
                    "arrival_mode": record.get("arrival_mode", ""),
                    "chief_complaint": record.get("chief_complaint", ""),
                    "present_illness": record.get("present_illness", ""),
                    "triage_level": record.get("triage_level", ""),
                    "abcde_summary": record.get("abcde_summary", ""),
                    "physical_exam": record.get("physical_exam", ""),
                    "auxiliary_exam": record.get("auxiliary_exam", ""),
                    "diagnosis": record.get("diagnosis", ""),
                    "emergency_orders": record.get("emergency_orders", ""),
                    "timeline_events": record.get("timeline_events", ""),
                    "disposition": record.get("disposition", ""),
                    "outcome": record.get("outcome", ""),
                }
            )
            return True
        except Exception as e:
            logger.error(f"保存急诊病历失败: {e}")
            return False

    def get_emergency_record(self, user_id: str, case_id: str) -> Optional[Dict[str, Any]]:
        """获取指定用户的指定急诊病例的病历"""
        try:
            return self.execute_query(
                """SELECT * FROM emergency_records
                   WHERE user_id = :user_id AND case_id = :case_id""",
                {"user_id": user_id, "case_id": case_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取急诊病历失败: {e}")
            return None

    def _seed_case_templates(self):
        """预置病例模板种子数据（按《内科学》常见疾病覆盖各专科）
        每次启动都会检查并更新：增删模板会用 upsert；旧数据无 specialty 会被修补。
        """
        try:
            # 不再提前返回——每次启动都执行 upsert，确保新增/修改的模板生效
            templates = [
                # 普通内科（常见病，跨专科通用）
                {"name": "高血压伴头痛", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为最近{chief_complaint}来到内科门诊。你患有高血压多年，但服药不规律。最近工作压力大，经常熬夜。血压控制不佳。{hidden_info}",
                 "diagnostic_complexity": 1, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "2型糖尿病血糖控制不佳", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。确诊2型糖尿病7年，平时口服二甲双胍，但饮食控制差，喜甜食。近3个月口干、多饮、多尿加重，体重下降3公斤。{hidden_info}",
                 "diagnostic_complexity": 1, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "发热待查", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近2周反复发热，体温波动在38-39.5℃之间，伴乏力、食欲减退。曾自行服用退烧药，热退后复升。无明确寒战、咳嗽、腹痛、尿频等局部症状。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "甲状腺功能亢进症", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3个月明显消瘦、心悸、手抖、怕热多汗，食欲亢进但体重却下降约5公斤。脾气急躁，睡眠差，家人发现颈部增粗、双眼突出。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "血脂异常", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。体检发现血脂升高2年，总胆固醇及低密度脂蛋白偏高。平时饮食偏油腻，缺乏运动，体型肥胖。偶有头晕、胸闷，休息后可缓解。{hidden_info}",
                 "diagnostic_complexity": 1, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "原发性骨质疏松症", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。绝经后女性/老年男性，近1年反复腰背酸痛，身高变矮约3cm，轻微外力下曾发生腕部骨折。日常活动减少，担心再次骨折。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "睡眠障碍", "specialty": "普通内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近半年严重失眠，入睡困难、易醒、早醒，每晚睡眠不足4小时，白天精神差、注意力不集中、记忆力下降。曾尝试安神药物效果不佳。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 1},

                # 呼吸科
                {"name": "慢性阻塞性肺疾病急性加重", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。你有慢性阻塞性肺疾病史10年，吸烟史30年。近3天咳嗽加重，痰量增多，呈黄色脓痰，活动后气促明显，夜间不能平卧。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "支气管哮喘急性发作", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有哮喘病史10年，平时使用吸入剂控制良好。近1周因接触花粉后反复喘息、胸闷，夜间加重，影响睡眠，吸入沙丁胺醇效果变差。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "社区获得性肺炎", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近5天发热、咳嗽，咳黄绿色脓痰，伴右侧胸痛，深呼吸时加重。昨日体温最高39.2℃，伴寒战、乏力。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "肺结核", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近2个月低热、盗汗、乏力、消瘦，伴咳嗽、咳少量白痰，偶有痰中带血丝。自行服用止咳药无效。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "支气管肺癌", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有长期吸烟史40年。近3个月刺激性干咳，偶痰中带血丝，伴胸痛、声音嘶哑，体重下降5公斤。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3},
                {"name": "肺栓塞", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。1周前因骨折住院卧床5天，出院后2天突发胸痛、呼吸困难，伴轻微咳嗽、咯少量血丝痰，活动后气促明显。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "结核性胸腔积液", "specialty": "呼吸科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近1个月低热、盗汗、消瘦，伴右侧胸痛，深呼吸及咳嗽时加重。近1周活动后气促，逐渐加重。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},

                # 心内科
                {"name": "原发性高血压", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。体检发现血压升高1年，最高180/110mmHg，无头晕头痛，未规律服药。父母均有高血压病史。{hidden_info}",
                 "diagnostic_complexity": 1, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "稳定型心绞痛", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3个月来，你在爬楼梯或快走时感到胸骨后压榨性疼痛，休息3-5分钟可缓解。有吸烟史20年，父亲55岁因心脏病去世。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "急性ST段抬高型心肌梗死", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。今晨突发胸骨后剧烈压榨性疼痛，持续不缓解，伴大汗淋漓、恶心、濒死感。含服硝酸甘油无效。有高血压、糖尿病史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "慢性心力衰竭", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有冠心病、高血压病史10年。近2周活动后气促加重，夜间不能平卧，双下肢水肿，尿量减少，伴乏力、食欲差。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "心房颤动", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近1周反复感到心慌、心跳不齐，活动后加重，伴胸闷、乏力。既往有高血压病史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "感染性心内膜炎", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有先天性室间隔缺损病史。近1个月反复低热、乏力、盗汗，体重下降4公斤。近1周出现指端疼痛、视物模糊。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 4, "communication_challenge": 2},
                {"name": "病毒性心肌炎", "specialty": "心内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。2周前感冒后出现发热、咽痛，近3天心慌、胸闷、乏力，活动后气促，夜间平卧时加重。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 1},

                # 消化科
                {"name": "慢性胃炎", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近半年反复上腹部隐痛、饱胀，进食后加重，伴嗳气、食欲减退。自行服用胃药可暂时缓解。工作繁忙，饮食不规律。{hidden_info}",
                 "diagnostic_complexity": 1, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "消化性溃疡", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。上腹部疼痛3年，呈节律性，空腹时加重，进食后缓解。近1周疼痛加重，伴反酸、嗳气。吸烟史15年。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "肝硬化失代偿期", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有乙肝病史20年，未规律抗病毒治疗。近1个月腹胀明显，食欲差，下肢水肿，尿量减少，偶有牙龈出血。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "急性胰腺炎", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。昨晚聚餐饮酒后出现上腹部剧烈疼痛，向背部放射，伴恶心、呕吐，呕吐后腹痛不缓解。既往有胆囊结石病史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "溃疡性结肠炎", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3个月反复腹泻，每日4-6次，大便带黏液脓血，伴左下腹痛、里急后重。近1周症状加重，伴低热、乏力。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "上消化道出血", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有乙肝肝硬化病史10年。今晨呕出咖啡色液体2次，每次约200ml，伴头晕、心慌、冷汗。昨日进食粗糙食物。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "肠易激综合征", "specialty": "消化科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近2年反复腹痛、腹胀，排便后缓解，大便时干时稀，每日2-4次。症状在紧张、焦虑时加重。多次检查未见明显异常。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 3, "communication_challenge": 2},

                # 肾内科
                {"name": "急性肾小球肾炎", "specialty": "肾内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。2周前患扁桃体炎，近1周发现尿色加深呈浓茶色，伴眼睑水肿、乏力。血压较前升高至150/95mmHg。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "肾病综合征", "specialty": "肾内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近1个月双下肢水肿逐渐加重，尿量减少，尿中泡沫明显增多。伴乏力、食欲减退，体重增加3公斤。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "急性肾盂肾炎", "specialty": "肾内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3天发热、寒战，体温最高39.5℃，伴右侧腰痛、尿频、尿急、尿痛，尿液浑浊。既往有尿路感染史。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 1, "communication_challenge": 1},
                {"name": "急性肾损伤", "specialty": "肾内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。因上呼吸道感染自行服用多种感冒药（含解热镇痛药）3天，近2天尿量明显减少，伴恶心、食欲差、下肢水肿。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "慢性肾脏病5期", "specialty": "肾内科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。有糖尿病肾病15年、高血压病史。近6个月恶心、呕吐、食欲极差，皮肤瘙痒，夜尿增多，活动后气促，伴面色苍白。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 2},

                # 血液科
                {"name": "缺铁性贫血", "specialty": "血液科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近半年面色苍白、头晕、乏力，活动后心悸、气促。月经量偏多（女性）/长期痔疮出血（男性）。指甲变脆、反甲，喜食异物的癖好。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "巨幼细胞性贫血", "specialty": "血液科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3个月乏力、头晕、心悸，伴手足麻木、步态不稳。素食主义（女性）/长期饮酒（男性），舌头痛，味觉减退。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 2, "communication_challenge": 1},
                {"name": "急性髓系白血病", "specialty": "血液科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近1个月发热、乏力、皮肤黏膜出血点，伴牙龈出血、鼻出血。近1周面色苍白加重，活动后气促，体重下降5公斤。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3},
                {"name": "弥漫大B细胞淋巴瘤", "specialty": "血液科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近2个月右侧颈部无痛性肿块逐渐增大，伴低热、盗汗、乏力、消瘦。肿块质地韧，活动度差。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "多发性骨髓瘤", "specialty": "血液科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3个月腰背部疼痛，活动后加重，伴乏力、消瘦。近期感冒后恢复缓慢，偶然发现尿中有泡沫。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 3, "communication_challenge": 2},

                # 免疫科
                {"name": "类风湿关节炎", "specialty": "免疫科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。双手近端指间关节、掌指关节肿痛、晨僵已2年，近1个月加重，影响日常活动。自行服用止痛药效果渐差，伴低热、乏力。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "系统性红斑狼疮", "specialty": "免疫科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近半年反复低热、面部蝶形红斑、光过敏、关节疼痛，近期出现泡沫尿、下肢水肿。曾在皮肤科就诊，效果不佳。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3},
                {"name": "强直性脊柱炎", "specialty": "免疫科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。腰背部疼痛、晨僵3年，夜间及休息时加重，活动后缓解。近半年累及髋关节，行走受限。父亲有类似腰背痛史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "干燥综合征", "specialty": "免疫科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近2年口干、眼干明显，需频繁饮水，进食干粮需水送服。伴反复龋齿、腮腺肿大、关节痛。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "痛风性关节炎", "specialty": "免疫科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。昨晚饮酒后突发右足第一跖趾关节红肿热痛，疼痛剧烈，不能触碰。既往有类似发作史2次，未规律治疗。喜食海鲜、动物内脏。{hidden_info}",
                 "diagnostic_complexity": 2, "info_noise_level": 1, "communication_challenge": 1},

                # 感染科
                {"name": "败血症", "specialty": "感染科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近3天高热寒战，体温39-40℃，伴全身乏力、肌肉酸痛、食欲极差。有糖尿病史，1周前足部有皮肤破损未处理。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 2},
                {"name": "流行性出血热", "specialty": "感染科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近1周发热、头痛、眼眶痛，伴全身皮肤潮红，近2天尿量减少，可见皮肤黏膜出血点。1周前有野外鼠类接触史。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3},
                {"name": "慢性乙型病毒性肝炎", "specialty": "感染科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。20年前体检发现乙肝表面抗原阳性，未规律随访治疗。近1个月乏力、食欲减退、腹胀，伴肝区隐痛，尿色加深。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2},
                {"name": "结核性脑膜炎", "specialty": "感染科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近2周低热、头痛、呕吐，头痛以晨起为重，伴颈项僵硬、畏光。近3天精神萎靡，反应迟钝。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 4, "communication_challenge": 3},
                 {"name": "艾滋病合并肺孢子菌肺炎", "specialty": "感染科",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。你因为{chief_complaint}来到内科门诊。近1个月反复低热、干咳、进行性呼吸困难，活动后明显加重。近半年体重下降10公斤，伴反复口腔溃疡、腹泻。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3},

                # ─── 急诊模板 ─────────────────────────────────
                # 心血管系统
                {"name": "急性ST段抬高型心肌梗死", "specialty": "心血管系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。1小时前突发胸骨后剧烈压榨样疼痛，放射至左肩及后背，伴大汗淋漓、恶心、濒死感。含服硝酸甘油2次无效。有高血压及糖尿病史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性非ST段抬高型心肌梗死", "specialty": "心血管系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}来急诊就诊。近2天反复发作静息性胸痛，每次持续10-20分钟，含服硝酸甘油可暂时缓解。有冠心病史，长期吸烟。今日胸痛再发且持续时间延长。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性心力衰竭（肺水肿）", "specialty": "心血管系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}被家人送至急诊。近3天呼吸困难进行性加重，不能平卧，咳粉红色泡沫样痰。双下肢明显水肿，尿量减少。既往有冠心病、高血压病史多年，平时服药不规律。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 2, "department": "emergency"},
                {"name": "高血压急症", "specialty": "心血管系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}来急诊就诊。剧烈头痛、视物模糊、恶心呕吐，伴心悸、胸闷。平素血压控制不佳，最高达210/130mmHg，未规律服药。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "主动脉夹层", "specialty": "心血管系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}被家属送至急诊。突发胸背部撕裂样剧痛，向前胸及腹部放射，伴大汗、烦躁不安。有高血压病史10年，未规范治疗。测量双上肢血压相差30mmHg。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 4, "communication_challenge": 3, "department": "emergency"},
                {"name": "急性心包炎", "specialty": "心血管系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}来急诊就诊。2天前发热后出现胸骨后锐痛，深呼吸及平卧位时加重，坐起前倾位可缓解。伴低热、乏力。1周前曾有上呼吸道感染史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 1, "department": "emergency"},

                # 呼吸系统
                {"name": "COPD急性加重", "specialty": "呼吸系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}被家人送至急诊。有慢性阻塞性肺疾病15年，吸烟史40年，平时长期家庭氧疗。3天前受凉后咳嗽加重、咳黄色脓痰，呼吸困难进行性加重，夜间不能平卧，静息时即感气促。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性呼吸衰竭", "specialty": "呼吸系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由120送至急诊。进行性呼吸困难1天，伴口唇发绀、烦躁不安、意识模糊。既往有间质性肺病病史。家中氧疗效果差，血氧饱和度持续低于85%。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},
                {"name": "肺栓塞", "specialty": "呼吸系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。1小时前如厕后突发胸痛、呼吸困难，伴咯血少量。有下肢深静脉血栓史，1周前因骨折卧床5天。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "重症哮喘", "specialty": "呼吸系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}被家人送至急诊。哮喘病史20年，近2天接触宠物毛发后喘息加重，端坐呼吸，不能说话完整句子。吸入沙丁胺醇无效。口唇稍发绀，大汗淋漓。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "张力性气胸", "specialty": "呼吸系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由同事送至急诊。半小时前工作中突发右侧胸痛、极度呼吸困难，呈进行性加重。伴烦躁不安、口唇发绀。气管向左侧偏移，右侧胸廓饱满，叩诊鼓音。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性呼吸窘迫综合征", "specialty": "呼吸系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由ICU转入急诊观察。重症肺炎治疗3天后，呼吸困难反而加重，氧合指数持续下降，需高浓度吸氧。双肺弥漫性浸润影。无慢性肺病史。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},

                # 神经系统
                {"name": "急性缺血性脑卒中", "specialty": "神经系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。2小时前休息时突然出现右侧肢体无力、不能持物、行走困难，伴言语含糊不清、口角歪斜。有高血压、房颤病史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "基底节区脑出血", "specialty": "神经系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。1小时前情绪激动后突发剧烈头痛、恶心呕吐，随即意识模糊、右侧肢体偏瘫。既往高血压病史多年，服药不规律。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},
                {"name": "颅内感染（脑膜炎）", "specialty": "神经系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。近3天高热40℃、剧烈头痛、喷射性呕吐，伴颈项强直、畏光、精神萎靡。意识逐渐模糊，呼之反应迟钝。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},
                {"name": "癫痫持续状态", "specialty": "神经系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由120送至急诊。半小时前突发四肢抽搐、牙关紧闭、口吐白沫、意识丧失，持续5分钟以上，间歇期意识未恢复。既往有癫痫病史，但近期自行停药。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 3, "department": "emergency"},
                {"name": "蛛网膜下腔出血", "specialty": "神经系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。2小时前用力排便后突发剧烈头痛，患者自述\"生平最严重的头痛\"，伴恶心呕吐、颈后部疼痛。意识模糊，烦躁不安。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},

                # 消化系统
                {"name": "急性胰腺炎", "specialty": "消化系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。昨晚大量饮酒及暴饮暴食后，突发的上腹部持续性剧烈疼痛，向背部放射，伴恶心呕吐，呕吐后疼痛不缓解。有胆囊结石病史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "上消化道出血（食管静脉曲张破裂）", "specialty": "消化系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。半小时前呕出大量鲜红色血液，总量约500ml，伴头晕、心慌、冷汗、黑便。有乙肝肝硬化病史15年，未规律随访。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},
                {"name": "消化道穿孔", "specialty": "消化系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。3小时前突发上腹部刀割样剧痛，迅速波及全腹，伴恶心呕吐。患者蜷缩体位，不敢活动。有消化性溃疡病史5年，近期服用阿司匹林。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性肠梗阻", "specialty": "消化系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}来急诊就诊。腹痛、腹胀进行性加重2天，伴恶心呕吐，呕吐物为黄绿色液体，肛门停止排便排气。既往有腹部手术史（阑尾切除术）。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性胆管炎", "specialty": "消化系统",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。近2天右上腹痛、寒战高热（体温39.8℃），今日发现皮肤巩膜黄染。既往有胆囊结石、胆囊炎病史。尿色如浓茶。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},

                # 中毒与环境
                {"name": "急性有机磷中毒", "specialty": "中毒与环境",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。约1小时前家人发现您意识模糊、口吐白沫、全身大汗淋漓、大小便失禁。身旁发现空瓶（有机磷农药）。呼吸有特殊大蒜味。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 3, "department": "emergency"},
                {"name": "一氧化碳中毒", "specialty": "中毒与环境",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由120送至急诊。在密闭房间内使用煤炉取暖后被发现意识不清、呼之不应。现场有煤炉燃烧不完全。皮肤黏膜呈樱桃红色。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 3, "department": "emergency"},
                {"name": "热射病", "specialty": "中毒与环境",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由同事送至急诊。高温环境下户外作业4小时后突然晕倒，意识不清，皮肤干热无汗，体温41.2℃。既往体健，无特殊病史。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 3, "department": "emergency"},
                {"name": "过敏性休克", "specialty": "中毒与环境",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。输液/服药后约10分钟突发全身瘙痒、荨麻疹、喉头阻塞感、呼吸困难、声音嘶哑、头晕、眼前发黑。既往有青霉素/头孢类药物过敏史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},

                # 全身性急症
                {"name": "脓毒性休克", "specialty": "全身性急症",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。近3天寒战、高热，体温波动在39-40℃，伴意识模糊、呼吸急促、尿量极少。有糖尿病史，左足有皮肤破溃感染灶。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 3, "communication_challenge": 3, "department": "emergency"},
                {"name": "多发性创伤", "specialty": "全身性急症",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由120送至急诊。遭遇交通事故，车辆严重变形，被救出时意识模糊。头部、胸部、腹部及右下肢多处受伤，右下肢明显畸形、开放伤口。{hidden_info}",
                 "diagnostic_complexity": 5, "info_noise_level": 4, "communication_challenge": 3, "department": "emergency"},
                {"name": "DKA（糖尿病酮症酸中毒）", "specialty": "全身性急症",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。1型糖尿病史，近3天停用胰岛素后出现恶心呕吐、腹痛、极度口渴、多尿，呼吸深大急促（Kussmaul呼吸），呼出气体有烂苹果味。{hidden_info}",
                 "diagnostic_complexity": 4, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
                {"name": "急性输血反应", "specialty": "全身性急症",
                 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}在输血过程中被护士发现。输血开始约30分钟后突发寒战、高热、腰痛、面色潮红、呼吸困难、血压下降。既往有输血史。{hidden_info}",
                 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2, "department": "emergency"},
            ]

            for t in templates:
                # 确保每个模板都有 department 字段（门诊模板默认为 outpatient）
                t.setdefault("department", "outpatient")
                # 按 name+department 联合查找，防止同名跨科模板互相覆盖
                existing = self.execute_query(
                    "SELECT id FROM case_templates WHERE name = :name AND department = :department",
                    {"name": t["name"], "department": t["department"]},
                    fetch_one=True
                )
                if existing:
                    self.execute_write(
                        """UPDATE case_templates SET
                            base_prompt = :base_prompt,
                            diagnostic_complexity = :diagnostic_complexity,
                            info_noise_level = :info_noise_level,
                            communication_challenge = :communication_challenge,
                            specialty = :specialty,
                            department = :department
                        WHERE id = :id""",
                        {**t, "id": existing["id"]}
                    )
                else:
                    self.execute_write(
                        """INSERT INTO case_templates
                            (name, base_prompt, diagnostic_complexity, info_noise_level, communication_challenge, specialty, department)
                            VALUES (:name, :base_prompt, :diagnostic_complexity, :info_noise_level, :communication_challenge, :specialty, :department)""",
                        t
                    )
            logger.info(f"预置了 {len(templates)} 条病例模板")

            # 回填已有 generated_cases 中缺失的 specialty
            self.execute_write(
                """UPDATE generated_cases SET specialty = (
                    SELECT COALESCE(ct.specialty, '普通内科')
                    FROM case_templates ct
                    WHERE ct.id = generated_cases.template_id
                ) WHERE specialty IS NULL OR specialty = ''"""
            )
            # 删除仍无科室的病例（模板已不存在）
            deleted = self.execute_write(
                "DELETE FROM generated_cases WHERE specialty IS NULL OR specialty = ''"
            )
            logger.info(f"已回填 generated_cases 中缺失的 specialty，删除 {deleted} 条无效病例")
        except Exception as e:
            logger.error(f"预置病例模板失败: {e}")

    def get_case_templates(self, specialty: Optional[str] = None, department: Optional[str] = None) -> List[Dict[str, Any]]:
        """获取病例模板列表，支持按专科和部门过滤。"""
        try:
            conditions = []
            params = {}
            if specialty:
                conditions.append("specialty = :specialty")
                params["specialty"] = specialty
            if department:
                conditions.append("department = :department")
                params["department"] = department
            where = "WHERE " + " AND ".join(conditions) if conditions else ""
            return self.execute_query(
                f"SELECT * FROM case_templates {where}",
                params
            )
        except Exception as e:
            logger.error(f"获取病例模板失败: {e}")
            return []

    def get_case_template_by_id(self, template_id: int) -> Optional[Dict[str, Any]]:
        """获取单个病例模板"""
        try:
            return self.execute_query(
                "SELECT * FROM case_templates WHERE id = :id",
                {"id": template_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取病例模板失败: {e}")
            return None

    def create_case_template(self, name: str, specialty: str, base_prompt: str,
                              diagnostic_complexity: int = 1) -> Optional[int]:
        """插入新的病例模板，返回新模板ID。若同名已存在则跳过。"""
        try:
            existing = self.execute_query(
                "SELECT id FROM case_templates WHERE name = :name",
                {"name": name}, fetch_one=True
            )
            if existing:
                return existing["id"]
            self.execute_write(
                """INSERT INTO case_templates (name, base_prompt, diagnostic_complexity, specialty)
                   VALUES (:name, :base_prompt, :diagnostic_complexity, :specialty)""",
                {"name": name, "base_prompt": base_prompt,
                 "diagnostic_complexity": diagnostic_complexity, "specialty": specialty}
            )
            row = self.execute_query(
                "SELECT id FROM case_templates WHERE name = :name",
                {"name": name}, fetch_one=True
            )
            return row["id"] if row else None
        except Exception as e:
            logger.error(f"创建病例模板失败: {e}")
            return None

    def get_or_create_user_progress(self, user_id: str) -> Dict[str, Any]:
        """获取或创建用户进度"""
        try:
            row = self.execute_query(
                "SELECT * FROM user_progress WHERE user_id = :user_id",
                {"user_id": user_id},
                fetch_one=True
            )
            if row:
                return {
                    "user_id": row["user_id"],
                    "competency_radar": {
                        "history_taking": row["history_taking"],
                        "diagnosis": row["diagnosis"],
                        "communication": row["communication"],
                        "efficiency": row["efficiency"]
                    },
                    "domain_radar": {
                        "history_taking": row.get("domain_history_taking", 0.0),
                        "physical_exam": row.get("domain_physical_exam", 0.0),
                        "auxiliary_exam": row.get("domain_auxiliary_exam", 0.0),
                        "diagnosis": row.get("domain_diagnosis", 0.0),
                        "record_writing": row.get("domain_record_writing", 0.0),
                        "communication": row.get("domain_communication", 0.0),
                    },
                    "current_week": row["current_week"],
                    "current_day": row["current_day"],
                    "weekly_scores": json.loads(row["weekly_scores"]),
                    "unlocked_complexity": row["unlocked_complexity"],
                    "weak_tags": json.loads(row["weak_tags"]),
                    "completed_count": row.get("completed_count", 0),
                    "total_difficulty": row.get("total_difficulty", 0),
                }
            # 创建默认进度
            self.execute_write(
                """INSERT INTO user_progress (user_id)
                    VALUES (:user_id)""",
                {"user_id": user_id}
            )
            return {
                "user_id": user_id,
                "competency_radar": {"history_taking": 0.0, "diagnosis": 0.0, "communication": 0.0, "efficiency": 0.0},
                "domain_radar": {"history_taking": 0.0, "physical_exam": 0.0, "auxiliary_exam": 0.0, "diagnosis": 0.0, "record_writing": 0.0, "communication": 0.0},
                "current_week": 1,
                "current_day": 1,
                "weekly_scores": [],
                "unlocked_complexity": 1,
                "weak_tags": [],
                "completed_count": 0,
                "total_difficulty": 0,
            }
        except Exception as e:
            logger.error(f"获取用户进度失败: {e}")
            return {
                "user_id": user_id,
                "competency_radar": {"history_taking": 0.0, "diagnosis": 0.0, "communication": 0.0, "efficiency": 0.0},
                "domain_radar": {"history_taking": 0.0, "physical_exam": 0.0, "auxiliary_exam": 0.0, "diagnosis": 0.0, "record_writing": 0.0, "communication": 0.0},
                "current_week": 1,
                "current_day": 1,
                "weekly_scores": [],
                "unlocked_complexity": 1,
                "weak_tags": [],
                "completed_count": 0,
                "total_difficulty": 0,
            }

    def update_user_progress(self, user_id: str, progress: Dict[str, Any]) -> bool:
        """更新用户进度"""
        try:
            radar = progress.get("competency_radar", {})
            domain = progress.get("domain_radar", {})
            self.execute_write(
                """INSERT OR REPLACE INTO user_progress
                    (user_id, history_taking, diagnosis, communication, efficiency,
                     domain_history_taking, domain_physical_exam, domain_auxiliary_exam,
                     domain_diagnosis, domain_record_writing, domain_communication,
                     current_week, current_day, weekly_scores, unlocked_complexity, weak_tags,
                     completed_count, total_difficulty, updated_at)
                    VALUES (:user_id, :history_taking, :diagnosis, :communication, :efficiency,
                            :domain_history_taking, :domain_physical_exam, :domain_auxiliary_exam,
                            :domain_diagnosis, :domain_record_writing, :domain_communication,
                            :current_week, :current_day, :weekly_scores, :unlocked_complexity, :weak_tags,
                            :completed_count, :total_difficulty, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "history_taking": radar.get("history_taking", 0.0),
                    "diagnosis": radar.get("diagnosis", 0.0),
                    "communication": radar.get("communication", 0.0),
                    "efficiency": radar.get("efficiency", 0.0),
                    "domain_history_taking": domain.get("history_taking", 0.0),
                    "domain_physical_exam": domain.get("physical_exam", 0.0),
                    "domain_auxiliary_exam": domain.get("auxiliary_exam", 0.0),
                    "domain_diagnosis": domain.get("diagnosis", 0.0),
                    "domain_record_writing": domain.get("record_writing", 0.0),
                    "domain_communication": domain.get("communication", 0.0),
                    "current_week": progress.get("current_week", 1),
                    "current_day": progress.get("current_day", 1),
                    "weekly_scores": json.dumps(progress.get("weekly_scores", [])),
                    "unlocked_complexity": progress.get("unlocked_complexity", 1),
                    "weak_tags": json.dumps(progress.get("weak_tags", [])),
                    "completed_count": progress.get("completed_count", 0),
                    "total_difficulty": progress.get("total_difficulty", 0),
                }
            )
            return True
        except Exception as e:
            logger.error(f"更新用户进度失败: {e}")
            return False

    def get_leaderboard(self) -> List[Dict[str, Any]]:
        """获取门诊排行榜，按综合能力分（六维平均分 × 对数练习加成 × 难度系数）降序排列"""
        import math
        try:
            rows = self.execute_query("""
                SELECT
                    up.user_id,
                    u.name,
                    up.domain_history_taking,
                    up.domain_physical_exam,
                    up.domain_auxiliary_exam,
                    up.domain_diagnosis,
                    up.domain_record_writing,
                    up.domain_communication,
                    up.completed_count,
                    up.total_difficulty
                FROM user_progress up
                JOIN users u ON up.user_id = CAST(u.id AS TEXT)
            """)
            if not rows:
                return []
            result = []
            for row in rows:
                d_ht = float(row.get("domain_history_taking") or 0.0)
                d_pe = float(row.get("domain_physical_exam") or 0.0)
                d_ae = float(row.get("domain_auxiliary_exam") or 0.0)
                d_dg = float(row.get("domain_diagnosis") or 0.0)
                d_rw = float(row.get("domain_record_writing") or 0.0)
                d_cm = float(row.get("domain_communication") or 0.0)
                domain_avg = (d_ht + d_pe + d_ae + d_dg + d_rw + d_cm) / 6.0

                completed = int(row.get("completed_count") or 0)
                total_diff = int(row.get("total_difficulty") or 0)
                avg_difficulty = total_diff / completed if completed > 0 else 1.0

                practice_factor = 1 + math.log(completed + 1) * 0.15
                difficulty_factor = 1 + (avg_difficulty - 1) * 0.1
                final_score = domain_avg * practice_factor * difficulty_factor

                result.append({
                    "user_id": str(row.get("user_id", "")),
                    "name": str(row.get("name", "")),
                    "score": round(final_score, 1),
                    "history_taking": round(d_ht, 1),
                    "physical_exam": round(d_pe, 1),
                    "auxiliary_exam": round(d_ae, 1),
                    "diagnosis": round(d_dg, 1),
                    "record_writing": round(d_rw, 1),
                    "communication": round(d_cm, 1),
                    "completed_count": completed,
                    "avg_difficulty": round(avg_difficulty, 1),
                })
            result.sort(key=lambda x: x["score"], reverse=True)
            return result
        except Exception as e:
            logger.error(f"获取排行榜失败: {e}")
            return []

    def get_clinic_week_state(self, user_id: str) -> Dict[str, Any]:
        """获取门诊周状态"""
        try:
            row = self.execute_query(
                "SELECT * FROM clinic_week_state WHERE user_id = :user_id",
                {"user_id": user_id},
                fetch_one=True
            )
            if row:
                return {
                    "user_id": row["user_id"],
                    "week_number": row["week_number"],
                    "daily_patients": json.loads(row["daily_patients"]),
                    "completed_patients": json.loads(row["completed_patients"]),
                    "current_patient_index": row["current_patient_index"]
                }
            # 创建默认状态
            default = {
                "user_id": user_id,
                "week_number": 1,
                "daily_patients": {},
                "completed_patients": [],
                "current_patient_index": 0
            }
            self.execute_write(
                """INSERT INTO clinic_week_state (user_id)
                    VALUES (:user_id)""",
                {"user_id": user_id}
            )
            return default
        except Exception as e:
            logger.error(f"获取门诊周状态失败: {e}")
            return {
                "user_id": user_id,
                "week_number": 1,
                "daily_patients": {},
                "completed_patients": [],
                "current_patient_index": 0
            }

    def update_clinic_week_state(self, user_id: str, state: Dict[str, Any]) -> bool:
        """更新门诊周状态"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO clinic_week_state
                    (user_id, week_number, daily_patients, completed_patients, current_patient_index, updated_at)
                    VALUES (:user_id, :week_number, :daily_patients, :completed_patients, :current_patient_index, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "week_number": state.get("week_number", 1),
                    "daily_patients": json.dumps(state.get("daily_patients", {})),
                    "completed_patients": json.dumps(state.get("completed_patients", [])),
                    "current_patient_index": state.get("current_patient_index", 0)
                }
            )
            return True
        except Exception as e:
            logger.error(f"更新门诊周状态失败: {e}")
            return False

    def get_or_create_emergency_progress(self, user_id: str) -> Dict[str, Any]:
        """获取或创建急诊用户进度"""
        try:
            row = self.execute_query(
                "SELECT * FROM emergency_progress WHERE user_id = :user_id",
                {"user_id": user_id},
                fetch_one=True
            )
            if row:
                return {
                    "user_id": row["user_id"],
                    "current_week": row["current_week"],
                    "current_day": row["current_day"],
                    "completed_count": row["completed_count"],
                    "total_score": row["total_score"]
                }
            self.execute_write(
                "INSERT INTO emergency_progress (user_id) VALUES (:user_id)",
                {"user_id": user_id}
            )
            return {"user_id": user_id, "current_week": 1, "current_day": 1,
                    "completed_count": 0, "total_score": 0.0}
        except Exception as e:
            logger.error(f"获取急诊用户进度失败: {e}")
            return {"user_id": user_id, "current_week": 1, "current_day": 1,
                    "completed_count": 0, "total_score": 0.0}

    def update_emergency_progress(self, user_id: str, progress: Dict[str, Any]) -> bool:
        """更新急诊用户进度"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO emergency_progress
                    (user_id, current_week, current_day, completed_count, total_score, updated_at)
                    VALUES (:user_id, :current_week, :current_day, :completed_count, :total_score, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "current_week": progress.get("current_week", 1),
                    "current_day": progress.get("current_day", 1),
                    "completed_count": progress.get("completed_count", 0),
                    "total_score": progress.get("total_score", 0.0)
                }
            )
            return True
        except Exception as e:
            logger.error(f"更新急诊用户进度失败: {e}")
            return False

    def get_emergency_week_state(self, user_id: str) -> Dict[str, Any]:
        """获取急诊周状态"""
        try:
            row = self.execute_query(
                "SELECT * FROM emergency_week_state WHERE user_id = :user_id",
                {"user_id": user_id},
                fetch_one=True
            )
            if row:
                return {
                    "user_id": row["user_id"],
                    "week_number": row["week_number"],
                    "daily_patients": json.loads(row["daily_patients"]),
                    "completed_patients": json.loads(row["completed_patients"]),
                    "current_patient_index": row["current_patient_index"]
                }
            default = {
                "user_id": user_id,
                "week_number": 1,
                "daily_patients": {},
                "completed_patients": [],
                "current_patient_index": 0
            }
            self.execute_write(
                "INSERT INTO emergency_week_state (user_id) VALUES (:user_id)",
                {"user_id": user_id}
            )
            return default
        except Exception as e:
            logger.error(f"获取急诊周状态失败: {e}")
            return {
                "user_id": user_id,
                "week_number": 1,
                "daily_patients": {},
                "completed_patients": [],
                "current_patient_index": 0
            }

    def update_emergency_week_state(self, user_id: str, state: Dict[str, Any]) -> bool:
        """更新急诊周状态"""
        try:
            self.execute_write(
                """INSERT OR REPLACE INTO emergency_week_state
                    (user_id, week_number, daily_patients, completed_patients, current_patient_index, updated_at)
                    VALUES (:user_id, :week_number, :daily_patients, :completed_patients, :current_patient_index, CURRENT_TIMESTAMP)""",
                {
                    "user_id": user_id,
                    "week_number": state.get("week_number", 1),
                    "daily_patients": json.dumps(state.get("daily_patients", {})),
                    "completed_patients": json.dumps(state.get("completed_patients", [])),
                    "current_patient_index": state.get("current_patient_index", 0)
                }
            )
            return True
        except Exception as e:
            logger.error(f"更新急诊周状态失败: {e}")
            return False

    def save_generated_case(self, case: Dict[str, Any]) -> bool:
        """保存动态生成的病例"""
        try:
            case = dict(case)
            case.setdefault("regional_exam", None)
            case.setdefault("structured_auxiliary_exam", None)
            case.setdefault("timeline_events", None)
            case.setdefault("emergency_data", '{}')
            self.execute_write(
                """INSERT OR REPLACE INTO generated_cases
                    (id, template_id, patient_name, gender, age, chief_complaint, prompt, scoring,
                     voice, avatar, hidden_info, diagnostic_complexity, regional_exam, structured_auxiliary_exam, timeline_events,
                     user_id, week, day, specialty, emergency_data)
                    VALUES (:id, :template_id, :patient_name, :gender, :age, :chief_complaint, :prompt, :scoring,
                            :voice, :avatar, :hidden_info, :diagnostic_complexity, :regional_exam, :structured_auxiliary_exam, :timeline_events,
                            :user_id, :week, :day, :specialty, :emergency_data)""",
                case
            )
            return True
        except Exception as e:
            logger.error(f"保存生成病例失败: {e}")
            return False

    def get_generated_case(self, case_id: str) -> Optional[Dict[str, Any]]:
        """获取单个生成病例"""
        try:
            return self.execute_query(
                "SELECT * FROM generated_cases WHERE id = :id",
                {"id": case_id},
                fetch_one=True
            )
        except Exception as e:
            logger.error(f"获取生成病例失败: {e}")
            return None

    def update_generated_case_regional_exam(self, case_id: str, regional_exam: str) -> bool:
        """更新生成病例的 regional_exam 字段（缓存懒生成结果）"""
        try:
            self.execute_write(
                "UPDATE generated_cases SET regional_exam = :regional_exam WHERE id = :id",
                {"id": case_id, "regional_exam": regional_exam}
            )
            return True
        except Exception as e:
            logger.error(f"更新 regional_exam 失败: {e}")
            return False

    def get_generated_cases_by_user(self, user_id: str, week: Optional[int] = None, day: Optional[int] = None, specialty: Optional[str] = None) -> List[Dict[str, Any]]:
        """获取用户的生成病例列表，支持按专科过滤"""
        try:
            conditions = ["user_id = :user_id"]
            params: Dict[str, Any] = {"user_id": user_id}
            if week is not None:
                conditions.append("week = :week")
                params["week"] = week
            if day is not None:
                conditions.append("day = :day")
                params["day"] = day
            # 普通内科（含未选专科）可查看所有科室病例
            if specialty and specialty != "普通内科":
                conditions.append("specialty = :specialty")
                params["specialty"] = specialty
            where_clause = " WHERE " + " AND ".join(conditions)
            return self.execute_query(f"SELECT * FROM generated_cases{where_clause}", params)
        except Exception as e:
            logger.error(f"获取生成病例列表失败: {e}")
            return []

    def get_reusable_generated_cases(self, specialty: str, complexity: int, limit: int = 3, exclude_ids: Optional[List[str]] = None) -> List[Dict[str, Any]]:
        """从病例库中随机获取可复用的生成病例（同专科、同难度）"""
        try:
            sql = """SELECT * FROM generated_cases
                WHERE specialty = :specialty
                AND diagnostic_complexity = :complexity
                AND template_id IS NOT NULL"""
            params: Dict[str, Any] = {"specialty": specialty, "complexity": complexity}
            if exclude_ids:
                placeholders = ",".join([f":ex_{i}" for i in range(len(exclude_ids))])
                sql += f" AND id NOT IN ({placeholders})"
                for i, ex_id in enumerate(exclude_ids):
                    params[f"ex_{i}"] = ex_id
            sql += " ORDER BY RANDOM() LIMIT :limit"
            params["limit"] = limit
            return self.execute_query(sql, params)
        except Exception as e:
            logger.error(f"获取可复用病例失败: {e}")
            return []

    def delete_old_generated_cases(self, user_id: str, keep_days: int = 7) -> bool:
        """清理旧的生成病例"""
        try:
            self.execute_write(
                """DELETE FROM generated_cases
                    WHERE user_id = :user_id
                    AND datetime(created_at) < datetime('now', '-' || :keep_days || ' days')""",
                {"user_id": user_id, "keep_days": keep_days}
            )
            return True
        except Exception as e:
            logger.error(f"清理旧病例失败: {e}")
            return False

    # ==================== 共享病例池相关方法 ====================

    def save_case_pool(self, case: Dict[str, Any]) -> bool:
        """保存病例到共享池"""
        try:
            case = dict(case)
            # 确保 JSON 字段为字符串
            for field in ['regional_exam', 'structured_auxiliary_exam', 'timeline_events']:
                if isinstance(case.get(field), (dict, list)):
                    case[field] = json.dumps(case[field], ensure_ascii=False)
            case.setdefault('type', 'outpatient')
            case.setdefault('case', '')
            case.setdefault('disease', '')
            case.setdefault('key_info', '')
            case.setdefault('fixed_prompt', '')
            case.setdefault('fixed_scoring', '')
            case.setdefault('department', 'emergency')
            case.setdefault('emergency_data', '{}')
            case.setdefault('final_diagnosis', '')
            self.execute_write("""
                INSERT OR REPLACE INTO case_pool
                    (id, template_id, patient_name, gender, age, chief_complaint, prompt, scoring,
                     voice, avatar, hidden_info, diagnostic_complexity, info_noise_level,
                     communication_challenge, specialty, type,
                     regional_exam, structured_auxiliary_exam,
                     timeline_events, status, review_comment, reviewed_by, reviewed_at, generated_by,
                     "case", disease, key_info, fixed_prompt, fixed_scoring, department, emergency_data,
                     final_diagnosis)
                VALUES
                    (:id, :template_id, :patient_name, :gender, :age, :chief_complaint, :prompt, :scoring,
                     :voice, :avatar, :hidden_info, :diagnostic_complexity, :info_noise_level,
                     :communication_challenge, :specialty, :type,
                     :regional_exam, :structured_auxiliary_exam,
                     :timeline_events, :status, :review_comment, :reviewed_by, :reviewed_at, :generated_by,
                     :case, :disease, :key_info, :fixed_prompt, :fixed_scoring, :department, :emergency_data,
                     :final_diagnosis)
            """, case)
            return True
        except Exception as e:
            logger.error(f"保存病例到共享池失败: {e}")
            return False

    def get_case_pool_list(self, status: Optional[str] = None, specialty: Optional[str] = None,
                           complexity: Optional[int] = None, type_filter: Optional[str] = None,
                           page: int = 1, limit: int = 20) -> Dict[str, Any]:
        """获取共享病例池列表"""
        try:
            conditions = []
            params: Dict[str, Any] = {}
            if status:
                conditions.append("status = :status")
                params["status"] = status
            if specialty:
                conditions.append("specialty = :specialty")
                params["specialty"] = specialty
            if complexity is not None:
                conditions.append("diagnostic_complexity = :complexity")
                params["complexity"] = complexity
            if type_filter:
                conditions.append("type = :type_filter")
                params["type_filter"] = type_filter
            where_clause = " WHERE " + " AND ".join(conditions) if conditions else ""

            # 总数
            count_result = self.execute_query(f"SELECT COUNT(*) as cnt FROM case_pool{where_clause}", params)
            total = count_result[0]['cnt'] if count_result else 0

            # 分页
            offset = (page - 1) * limit
            params["limit"] = limit
            params["offset"] = offset
            items = self.execute_query(
                f"SELECT * FROM case_pool{where_clause} ORDER BY created_at DESC LIMIT :limit OFFSET :offset",
                params
            )
            return {"total": total, "items": items}
        except Exception as e:
            logger.error(f"获取共享病例池列表失败: {e}")
            return {"total": 0, "items": []}

    def get_case_pool_by_id(self, pool_id: str) -> Optional[Dict[str, Any]]:
        """获取单个共享病例"""
        try:
            results = self.execute_query("SELECT * FROM case_pool WHERE id = :id", {"id": pool_id})
            return results[0] if results else None
        except Exception as e:
            logger.error(f"获取共享病例失败: {e}")
            return None

    def update_case_pool_status(self, pool_id: str, status: str,
                                 review_comment: Optional[str] = None,
                                 reviewed_by: Optional[str] = None) -> bool:
        """更新共享病例审核状态"""
        try:
            self.execute_write(
                """UPDATE case_pool SET status = :status, review_comment = :review_comment,
                   reviewed_by = :reviewed_by, reviewed_at = datetime('now')
                   WHERE id = :id""",
                {"id": pool_id, "status": status,
                 "review_comment": review_comment or "",
                 "reviewed_by": reviewed_by or ""}
            )
            return True
        except Exception as e:
            logger.error(f"更新共享病例审核状态失败: {e}")
            return False

    def delete_case_pool(self, pool_id: str) -> bool:
        """删除共享病例"""
        try:
            self.execute_write("DELETE FROM case_pool WHERE id = :id", {"id": pool_id})
            return True
        except Exception as e:
            logger.error(f"删除共享病例失败: {e}")
            return False

    def update_case_pool(self, pool_id: str, req: CasePoolUpdateRequest) -> dict:
        """更新病例池条目，保留 pending_review 状态"""
        updates = {}
        for field in req.model_fields_set:
            val = getattr(req, field)
            if val is not None:
                if field in ('regional_exam', 'structured_auxiliary_exam', 'timeline_events'):
                    if isinstance(val, str):
                        try:
                            val = json.loads(val)
                        except:
                            pass
                updates[field] = val
        if not updates:
            return {"success": False, "message": "没有需要更新的字段", "case": None}
        
        try:
            # 确保 JSON 字段为字符串
            for field in ['regional_exam', 'structured_auxiliary_exam', 'timeline_events']:
                if field in updates and isinstance(updates[field], (dict, list)):
                    updates[field] = json.dumps(updates[field], ensure_ascii=False)
            
            # 构建动态更新 SQL
            set_clauses = []
            params = {"id": pool_id}
            for field, val in updates.items():
                # "case" 是 SQL 关键字，需用双引号转义
                col = f'"{field}"' if field == "case" else field
                set_clauses.append(f"{col} = :{field}")
                params[field] = val
            
            if not set_clauses:
                return {"success": False, "message": "没有需要更新的字段", "case": None}
            
            set_clause = ", ".join(set_clauses)
            sql = f"UPDATE case_pool SET {set_clause} WHERE id = :id"
            self.execute_write(sql, params)
            
            # 获取更新后的数据
            result = self.execute_query("SELECT * FROM case_pool WHERE id = :id", {"id": pool_id})
            updated_case = result[0] if result else None
            
            return {"success": True, "case": updated_case, "message": None}
        except Exception as e:
            logger.error(f"更新病例池条目失败: {e}")
            return {"success": False, "message": str(e), "case": None}

    def get_approved_case_from_pool(self, specialty: str, limit: int = 1) -> List[Dict[str, Any]]:
        """从共享池获取已审核病例（仅 approved 状态）"""
        try:
            params: Dict[str, Any] = {"limit": limit}
            sql = "SELECT * FROM case_pool WHERE status = 'approved'"
            if specialty:
                sql += " AND specialty = :specialty"
                params["specialty"] = specialty
            sql += " ORDER BY RANDOM() LIMIT :limit"
            return self.execute_query(sql, params)
        except Exception as e:
            logger.error(f"从共享池获取已审核病例失败: {e}")
            return []

    def get_emergency_cases_from_pool(self) -> List[Dict[str, Any]]:
        """从病例池获取急诊病例"""
        try:
            result = self.execute_query(
                "SELECT * FROM case_pool WHERE type = :type ORDER BY created_at DESC",
                {"type": "emergency"}
            )
            return result or []
        except Exception as e:
            logger.error(f"从病例池获取急诊病例失败: {e}")
            return []

    def get_approved_emergency_case_from_pool(self, limit: int = 4) -> List[Dict[str, Any]]:
        """从病例池获取已审核急诊病例"""
        try:
            result = self.execute_query(
                "SELECT * FROM case_pool WHERE status = 'approved' AND type = 'emergency' ORDER BY RANDOM() LIMIT :limit",
                {"limit": limit}
            )
            return result or []
        except Exception as e:
            logger.error(f"从病例池获取已审核急诊病例失败: {e}")
            return []

    @retry_on_db_error(max_retries=3)
    def clear_user_specialty_records(self, user_id: str, clear_outpatient: bool = True, clear_emergency: bool = True) -> bool:
        """清除用户的专科使用记录（支持按门诊/急诊分别清除）"""
        try:
            # 1. 重置用户进度（含六维雷达和完成计数）—— 仅当同时清除门诊和急诊时重置
            if clear_outpatient and clear_emergency:
                self.execute_write(
                    """INSERT OR REPLACE INTO user_progress
                        (user_id, history_taking, diagnosis, communication, efficiency,
                         domain_history_taking, domain_physical_exam, domain_auxiliary_exam,
                         domain_diagnosis, domain_record_writing, domain_communication,
                         current_week, current_day, weekly_scores, unlocked_complexity, weak_tags,
                         completed_count, total_difficulty, updated_at)
                        VALUES (:user_id, 0.0, 0.0, 0.0, 0.0,
                                0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
                                1, 1, '[]', 1, '[]', 0, 0, CURRENT_TIMESTAMP)""",
                    {"user_id": user_id}
                )
            if clear_outpatient:
                # 2. 重置门诊周状态
                self.execute_write(
                    """INSERT OR REPLACE INTO clinic_week_state
                        (user_id, week_number, daily_patients, completed_patients, current_patient_index, updated_at)
                        VALUES (:user_id, 1, '{}', '[]', 0, CURRENT_TIMESTAMP)""",
                    {"user_id": user_id}
                )
                # 3. 删除生成病例
                self.execute_write(
                    "DELETE FROM generated_cases WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                # 4. 删除门诊会话
                self.execute_write(
                    "DELETE FROM outpatient_sessions WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                # 5. 删除门诊病历
                self.execute_write(
                    "DELETE FROM outpatient_records WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                # 6. 删除门诊评估
                self.execute_write(
                    "DELETE FROM outpatient_evaluations WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
            if clear_emergency:
                # 7. 删除急诊会话
                self.execute_write(
                    "DELETE FROM emergency_sessions WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                # 8. 删除急诊病历记录
                self.execute_write(
                    "DELETE FROM emergency_records WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                # 9. 删除急诊评估
                self.execute_write(
                    "DELETE FROM emergency_evaluations WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                # 10. 重置急诊进度和周状态
                self.execute_write(
                    "DELETE FROM emergency_progress WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
                self.execute_write(
                    "DELETE FROM emergency_week_state WHERE user_id = :user_id",
                    {"user_id": user_id}
                )
            logger.info(f"已清除用户 {user_id} 的专科记录（门诊={clear_outpatient}, 急诊={clear_emergency}）")
            return True
        except Exception as e:
            logger.error(f"清除用户专科记录失败: {e}")
            return False


# 全局实例
db_manager = DatabaseManager()
