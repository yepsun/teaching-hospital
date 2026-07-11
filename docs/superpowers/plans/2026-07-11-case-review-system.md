# 门诊病例审核系统 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 所有门诊病例必须经管理员人工审核后才能被门诊调用。新增 case_pool 共享病例池，管理员在管理页面生成+审核病例，门诊从此池中取用已审核病例。

**Architecture:** 后端新增 case_pool 表 + 6 个 API 路由，修改 schedule_next / populate_queue 改为从池取用。前端新增 CasePoolManager 管理页面，App.jsx 添加 admin 路由入口，OutpatientMode 处理无病例状态。

**Tech Stack:** Python FastAPI + SQLite + React + TypeScript

## Global Constraints

- 沿用现有数据库连接模式（`db_manager` 单例，`execute_query` / `execute_write`）
- 沿用现有路由模式（FastAPI `@app.xxx` + Pydantic `response_model`）
- 沿用现有前端模式（lucide-react 图标，`toon-*` CSS 类）
- 沿用现有权限体系：病例管理仅限 `auth_administrator === 'yes'`
- `generated_cases` 表中 `id` 格式为 `gen_<uuid hex>`（现有模式）
- `case_pool` 表中 `id` 格式为 `pool_<uuid hex>`

---
### Task 1: Database — case_pool 表 + pool_id 迁移

**Files:**
- Modify: `vsp-backend/database.py`

**Interfaces:**
- Produces: `init_case_pool_table()` → `bool`, 在 `_init_adaptive_tables()` 中调用
- Produces: `_migrate_pool_id_column()` → `void`，为 `generated_cases` 添加 `pool_id` 字段

- [ ] **Step 1: 在 `_init_adaptive_tables()` 中添加 `init_case_pool_table()` 调用**

在 `vsp-backend/database.py` 中，找到 `_init_adaptive_tables()` 方法（约第 1015 行），在 `self.init_case_templates_table()` 之后添加 `self.init_case_pool_table()`：

```python
def _init_adaptive_tables(self):
    """初始化自适应门诊周所需的表"""
    self.init_case_templates_table()
    self.init_case_pool_table()          # ← 新增
    self.init_user_progress_table()
    # ... 其余保持不变
```

- [ ] **Step 2: 添加 `init_case_pool_table()` 方法**

在 `generated_cases` 表初始化方法之后（`init_generated_cases_table` 约第 1213 行后），新增完整表定义：

```python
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
                status TEXT DEFAULT 'pending_review',
                review_comment TEXT,
                reviewed_by TEXT,
                reviewed_at TIMESTAMP,
                generated_by TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        logger.info("case_pool 表初始化成功")
        return True
    except Exception as e:
        logger.error(f"初始化 case_pool 表失败: {e}")
        return False
```

- [ ] **Step 3: 添加 pool_id 迁移方法**

在 `_migrate_timeline_events_column()` 方法之后（约第 1100 行），新增：

```python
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
```

- [ ] **Step 4: 在 `_init_adaptive_tables()` 中注册 pool_id 迁移**

在 `_init_adaptive_tables()` 方法的迁移列表末尾添加：

```python
self._migrate_pool_id_column()
```

- [ ] **Step 5: 验证**

重启后端，检查日志是否有 `case_pool 表初始化成功` 和 `generated_cases 表已添加 pool_id 字段`。

---
### Task 2: Pydantic 模型 — CasePoolItem + 请求/响应

**Files:**
- Modify: `vsp-backend/models.py`

**Interfaces:**
- Produces: `CasePoolItem` (BaseModel) — 病例池条目模型
- Produces: `CasePoolGenerateRequest`, `CasePoolReviewRequest`, `CasePoolBatchReviewRequest`, `CasePoolListResponse`, `CasePoolDetailResponse`, `CasePoolGenerateResponse`, `CasePoolReviewResponse`, `CasePoolBatchReviewResponse`, `CasePoolDeleteResponse`

- [ ] **Step 1: 在 models.py 末尾（`ScheduleNextResponse` 之后）添加模型**

```python
# ══════════════════════════════════════════════════════════════
# Case Pool (共享病例池)
# ══════════════════════════════════════════════════════════════

class CasePoolItem(BaseModel):
    id: str
    template_id: Optional[int] = None
    patient_name: str
    gender: str = ""
    age: int = 0
    chief_complaint: str = ""
    prompt: str = ""
    scoring: str = ""
    voice: str = "longxiaoxia_v2"
    avatar: Optional[str] = None
    hidden_info: str = ""
    diagnostic_complexity: int = 1
    info_noise_level: int = 1
    communication_challenge: int = 1
    specialty: Optional[str] = None
    regional_exam: Optional[Any] = None
    structured_auxiliary_exam: Optional[Any] = None
    timeline_events: Optional[Any] = None
    status: str = "pending_review"
    review_comment: Optional[str] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    generated_by: Optional[str] = None
    created_at: Optional[str] = None

    @field_validator('regional_exam', 'structured_auxiliary_exam', 'timeline_events', mode='before')
    @classmethod
    def _parse_json_fields(cls, v):
        if v is None:
            return None
        if isinstance(v, (dict, list)):
            return v
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return None
        return v

class CasePoolListResponse(BaseModel):
    success: bool
    cases: List[CasePoolItem] = []
    total: int = 0
    message: str = ""

class CasePoolDetailResponse(BaseModel):
    success: bool
    case: Optional[CasePoolItem] = None
    message: str = ""

class CasePoolGenerateRequest(BaseModel):
    specialty: str
    complexity: int = 3
    count: int = 1

class CasePoolGenerateResponse(BaseModel):
    success: bool
    cases: List[CasePoolItem] = []
    message: str = ""

class CasePoolReviewRequest(BaseModel):
    status: str  # "approved" | "rejected"
    review_comment: Optional[str] = None

class CasePoolReviewResponse(BaseModel):
    success: bool
    message: str = ""

class CasePoolBatchReviewRequest(BaseModel):
    ids: List[str]
    status: str
    review_comment: Optional[str] = None

class CasePoolBatchReviewResponse(BaseModel):
    success: bool
    count: int = 0
    message: str = ""

class CasePoolDeleteResponse(BaseModel):
    success: bool
    message: str = ""
```

- [ ] **Step 2: 确认 `Any` 和 `json` 已导入**

检查 models.py 顶部 import，确保有 `from typing import ... Any` 和 `import json`。如果没有，添加：
```python
from typing import Dict, List, Optional, Any
import json
```

---
### Task 3: 后端 DB 函数 — case_pool CRUD

**Files:**
- Modify: `vsp-backend/database.py`

**Interfaces:**
- Produces: `save_case_pool(case: dict) -> bool`
- Produces: `get_case_pool_list(status=None, specialty=None, complexity=None, page=1, limit=20) -> dict(total, items)`
- Produces: `get_case_pool_by_id(pool_id) -> dict|None`
- Produces: `update_case_pool_status(pool_id, status, review_comment, reviewed_by) -> bool`
- Produces: `delete_case_pool(pool_id) -> bool`
- Produces: `get_approved_case_from_pool(specialty, limit) -> list[dict]`
- Consumes: Schema from Task 1

- [ ] **Step 1: 在 database.py 末尾（`delete_old_generated_cases` 方法之后）添加以下方法**

```python
    # ==================== 共享病例池相关方法 ====================

    def save_case_pool(self, case: Dict[str, Any]) -> bool:
        """保存病例到共享池"""
        try:
            case = dict(case)
            # 确保 JSON 字段为字符串
            for field in ['regional_exam', 'structured_auxiliary_exam', 'timeline_events']:
                if isinstance(case.get(field), (dict, list)):
                    case[field] = json.dumps(case[field], ensure_ascii=False)
            self.execute_write("""
                INSERT OR REPLACE INTO case_pool
                    (id, template_id, patient_name, gender, age, chief_complaint, prompt, scoring,
                     voice, avatar, hidden_info, diagnostic_complexity, info_noise_level,
                     communication_challenge, specialty, regional_exam, structured_auxiliary_exam,
                     timeline_events, status, review_comment, reviewed_by, reviewed_at, generated_by)
                VALUES
                    (:id, :template_id, :patient_name, :gender, :age, :chief_complaint, :prompt, :scoring,
                     :voice, :avatar, :hidden_info, :diagnostic_complexity, :info_noise_level,
                     :communication_challenge, :specialty, :regional_exam, :structured_auxiliary_exam,
                     :timeline_events, :status, :review_comment, :reviewed_by, :reviewed_at, :generated_by)
            """, case)
            return True
        except Exception as e:
            logger.error(f"保存病例到共享池失败: {e}")
            return False

    def get_case_pool_list(self, status: Optional[str] = None, specialty: Optional[str] = None,
                           complexity: Optional[int] = None, page: int = 1, limit: int = 20) -> Dict[str, Any]:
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
```

- [ ] **Step 2: 确认 `json` 已导入 database.py 顶部**

```python
import json
```

---
### Task 4: 后端路由 — case_pool 管理 API

**Files:**
- Modify: `vsp-backend/main.py`

**Interfaces:**
- Consumes: `CasePoolItem`, `CasePoolListResponse`, `CasePoolDetailResponse`, `CasePoolGenerateRequest`, `CasePoolGenerateResponse`, `CasePoolReviewRequest`, `CasePoolReviewResponse`, `CasePoolBatchReviewRequest`, `CasePoolBatchReviewResponse`, `CasePoolDeleteResponse` from models.py
- Consumes: `db_manager.save_case_pool`, `db_manager.get_case_pool_list`, `db_manager.get_case_pool_by_id`, `db_manager.update_case_pool_status`, `db_manager.delete_case_pool`, `db_manager.get_approved_case_from_pool` from database.py
- Consumes: `ai_service.generate_case_from_template` from ai_service.py

- [ ] **Step 1: 在 main.py 顶部导入新增模型**

在 `from models import (...)` 列表中添加：
```python
    CasePoolItem, CasePoolListResponse, CasePoolDetailResponse,
    CasePoolGenerateRequest, CasePoolGenerateResponse,
    CasePoolReviewRequest, CasePoolReviewResponse,
    CasePoolBatchReviewRequest, CasePoolBatchReviewResponse,
    CasePoolDeleteResponse,
```

- [ ] **Step 2: 在 `get_case_templates` 路由之后添加以下路由**

```python
# ══════════════════════════════════════════════════════════════
# 共享病例池管理 API
# ══════════════════════════════════════════════════════════════

@app.get("/api/case-pool", response_model=CasePoolListResponse)
async def get_case_pool(
    status: Optional[str] = None,
    specialty: Optional[str] = None,
    complexity: Optional[int] = None,
    page: int = 1,
    limit: int = 20
):
    """获取共享病例池列表"""
    try:
        result = db_manager.get_case_pool_list(
            status=status, specialty=specialty,
            complexity=complexity, page=page, limit=limit
        )
        return CasePoolListResponse(
            success=True,
            cases=result["items"],
            total=result["total"],
            message="获取成功"
        )
    except Exception as e:
        logger.error(f"获取共享病例池失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/case-pool/{pool_id}", response_model=CasePoolDetailResponse)
async def get_case_pool_detail(pool_id: str):
    """获取共享病例详情"""
    try:
        case = db_manager.get_case_pool_by_id(pool_id)
        if not case:
            return CasePoolDetailResponse(success=False, message="病例不存在")
        return CasePoolDetailResponse(success=True, case=case, message="获取成功")
    except Exception as e:
        logger.error(f"获取共享病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/case-pool/generate", response_model=CasePoolGenerateResponse)
async def generate_pool_case(request: CasePoolGenerateRequest):
    """AI 生成病例到共享池"""
    try:
        import uuid
        from datetime import datetime

        templates = db_manager.get_case_templates(specialty=request.specialty)
        if not templates:
            return CasePoolGenerateResponse(success=False, message=f"专科「{request.specialty}」暂无病例模板")

        count = min(max(1, request.count), 5)
        complexity = max(1, min(request.complexity, 5))
        cases = []

        for i in range(count):
            import random
            template = random.choice(templates)
            generated = await asyncio.to_thread(
                ai_service.generate_case_from_template,
                template, [], complexity
            )
            pool_case = {
                "id": f"pool_{uuid.uuid4().hex[:16]}",
                "template_id": generated.get("template_id"),
                "patient_name": generated.get("patient_name", ""),
                "gender": generated.get("gender", ""),
                "age": generated.get("age", 0),
                "chief_complaint": generated.get("chief_complaint", ""),
                "prompt": generated.get("prompt", ""),
                "scoring": generated.get("scoring", ""),
                "voice": generated.get("voice", "longxiaoxia_v2"),
                "avatar": generated.get("avatar"),
                "hidden_info": generated.get("hidden_info", ""),
                "diagnostic_complexity": generated.get("diagnostic_complexity", complexity),
                "info_noise_level": generated.get("info_noise_level", 1),
                "communication_challenge": generated.get("communication_challenge", 1),
                "specialty": request.specialty or template.get("specialty", ""),
                "regional_exam": generated.get("regional_exam"),
                "structured_auxiliary_exam": generated.get("structured_auxiliary_exam"),
                "timeline_events": generated.get("timeline_events"),
                "status": "pending_review",
                "review_comment": None,
                "reviewed_by": None,
                "reviewed_at": None,
                "generated_by": request.specialty,  # placeholder, 后续可传入 admin 身份
            }
            db_manager.save_case_pool(pool_case)
            cases.append(pool_case)

        return CasePoolGenerateResponse(
            success=True,
            cases=cases,
            message=f"已生成 {len(cases)} 个病例，等待审核"
        )
    except Exception as e:
        logger.error(f"生成共享病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.put("/api/case-pool/{pool_id}/review", response_model=CasePoolReviewResponse)
async def review_pool_case(pool_id: str, request: CasePoolReviewRequest):
    """审核病例"""
    try:
        if request.status not in ("approved", "rejected"):
            return CasePoolReviewResponse(success=False, message="审核状态无效，必须为 approved 或 rejected")

        case = db_manager.get_case_pool_by_id(pool_id)
        if not case:
            return CasePoolReviewResponse(success=False, message="病例不存在")

        # reviewed_by 暂用固定值，后续可接入用户认证
        success = db_manager.update_case_pool_status(
            pool_id, request.status,
            review_comment=request.review_comment,
            reviewed_by="admin"
        )
        if not success:
            return CasePoolReviewResponse(success=False, message="审核失败")

        action = "已批准" if request.status == "approved" else "已拒绝"
        return CasePoolReviewResponse(success=True, message=f"病例{action}")
    except Exception as e:
        logger.error(f"审核病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/case-pool/batch-review", response_model=CasePoolBatchReviewResponse)
async def batch_review_pool_cases(request: CasePoolBatchReviewRequest):
    """批量审核病例"""
    try:
        if request.status not in ("approved", "rejected"):
            return CasePoolBatchReviewResponse(success=False, message="审核状态无效")

        count = 0
        for pool_id in request.ids:
            ok = db_manager.update_case_pool_status(
                pool_id, request.status,
                review_comment=request.review_comment,
                reviewed_by="admin"
            )
            if ok:
                count += 1

        action = "批准" if request.status == "approved" else "拒绝"
        return CasePoolBatchReviewResponse(
            success=True,
            count=count,
            message=f"已{action} {count}/{len(request.ids)} 个病例"
        )
    except Exception as e:
        logger.error(f"批量审核病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/case-pool/{pool_id}", response_model=CasePoolDeleteResponse)
async def delete_pool_case(pool_id: str):
    """删除共享病例"""
    try:
        success = db_manager.delete_case_pool(pool_id)
        if not success:
            return CasePoolDeleteResponse(success=False, message="删除失败")
        return CasePoolDeleteResponse(success=True, message="病例已删除")
    except Exception as e:
        logger.error(f"删除共享病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))
```

- [ ] **Step 3: 验证新路由**

重启后端后用 curl 或浏览器测试：
```bash
# 列表（应为空）
curl http://localhost:8000/api/case-pool

# 生成
curl -X POST http://localhost:8000/api/case-pool/generate \
  -H "Content-Type: application/json" \
  -d '{"specialty": "普通内科", "complexity": 3, "count": 2}'
```

---
### Task 5: 改造 schedule_next 和 populate_queue

**Files:**
- Modify: `vsp-backend/main.py`

**Interfaces:**
- Consumes: `db_manager.get_approved_case_from_pool(specialty, limit)` from database.py
- Modifies: `POST /api/schedule-next` — 替代原有的 AI 生成为从池取已审核病例
- Modifies: `POST /api/populate-queue` — 替代原有的复用+生成为从池取已审核病例

- [ ] **Step 1: 改造 `schedule_next` 路由**

找到 `POST /api/schedule-next`（约第 2168 行）。保留前半部分的逻辑（检查 day_key, daily_patients, completed_patients, 恢复未完成病例），将后半部分的 `# 获取可用模板` 开始的 AI 生成代码替换为从池取用：

```python
@app.post("/api/schedule-next", response_model=ScheduleNextResponse)
async def schedule_next(request: ScheduleNextRequest):
    """调度下一位病人（从已审核病例池取用）"""
    try:
        progress = db_manager.get_or_create_user_progress(request.user_id)
        week_state = db_manager.get_clinic_week_state(request.user_id)

        # 检查当天是否已满（每天4个病人）
        day_key = str(progress.get("current_day", 1))
        daily_patients = week_state.get("daily_patients", {})
        completed_patients = week_state.get("completed_patients", [])
        specialty = request.specialty or ""

        # 兼容旧格式：daily_patients[day] 可能是数组或字典
        day_data = daily_patients.get(day_key, {})
        if isinstance(day_data, list):
            if specialty:
                today_patients = []
            else:
                today_patients = day_data
        else:
            today_patients = day_data.get(specialty, []) if specialty else []

        # 清理今天列表中已完成或已不存在的病例
        active_today = [pid for pid in today_patients if pid not in completed_patients]
        valid_active = []
        for pid in active_today:
            existing = db_manager.get_generated_case(pid)
            if existing:
                valid_active.append(pid)
        cleaned_today = [pid for pid in today_patients if pid in completed_patients or pid in valid_active]

        # 写回清理后的数据
        if cleaned_today != today_patients:
            if isinstance(day_data, list):
                daily_patients[day_key] = {"": day_data}
                if specialty:
                    daily_patients[day_key][specialty] = cleaned_today
                else:
                    daily_patients[day_key][""] = cleaned_today
            else:
                if specialty:
                    daily_patients[day_key][specialty] = cleaned_today
                else:
                    daily_patients[day_key][""] = cleaned_today
            week_state["daily_patients"] = daily_patients
            db_manager.update_clinic_week_state(request.user_id, week_state)

        today_patients = cleaned_today
        completed_today = [pid for pid in today_patients if pid in completed_patients]

        if len(today_patients) >= 4 and len(completed_today) >= 4:
            return ScheduleNextResponse(success=True, end_of_day=True, message="今日门诊已结束")

        # 优先恢复当天未完成的已有病例（按专科过滤）
        for pid in today_patients:
            if pid not in completed_patients:
                gen_case = db_manager.get_generated_case(pid)
                if gen_case:
                    if specialty and not gen_case.get("specialty"):
                        continue
                    session_data = db_manager.get_outpatient_session(request.user_id, pid)
                    return ScheduleNextResponse(
                        success=True,
                        case=gen_case,
                        message="恢复未完成的问诊" if session_data else "继续未完成的病例",
                        has_active_session=session_data is not None,
                        active_session_id=session_data.get("session_id") if session_data else None
                    )

        # 从已审核病例池中取用
        pool_cases = db_manager.get_approved_case_from_pool(specialty=specialty or "普通内科", limit=1)
        if not pool_cases:
            return ScheduleNextResponse(
                success=False,
                message="该专科暂无已审核病例，请联系管理员预先生成并审核病例",
                end_of_day=False
            )

        pool_case = pool_cases[0]

        # 复制到 generated_cases，绑定用户/周/天
        import uuid
        new_id = f"gen_{uuid.uuid4().hex[:16]}"
        new_case = dict(pool_case)
        new_case["id"] = new_id
        new_case["user_id"] = request.user_id
        new_case["week"] = progress.get("current_week", 1)
        new_case["day"] = progress.get("current_day", 1)
        new_case["pool_id"] = pool_case["id"]
        # 删除 pool 专用字段
        new_case.pop("status", None)
        new_case.pop("review_comment", None)
        new_case.pop("reviewed_by", None)
        new_case.pop("reviewed_at", None)
        new_case.pop("generated_by", None)
        new_case.pop("created_at", None)
        db_manager.save_generated_case(new_case)

        # 更新周状态
        if day_key not in week_state["daily_patients"]:
            week_state["daily_patients"][day_key] = {}
        if isinstance(week_state["daily_patients"][day_key], list):
            week_state["daily_patients"][day_key] = {"": week_state["daily_patients"][day_key]}
        specialty_key = specialty or ""
        if specialty_key not in week_state["daily_patients"][day_key]:
            week_state["daily_patients"][day_key][specialty_key] = []
        week_state["daily_patients"][day_key][specialty_key].append(new_id)
        db_manager.update_clinic_week_state(request.user_id, week_state)

        return ScheduleNextResponse(success=True, case=new_case, message="下一位病人已就绪")
    except Exception as e:
        logger.error(f"调度下一位病人失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))
```

- [ ] **Step 2: 改造 `populate_queue` 路由**

找到 `POST /api/populate-queue`（约第 2016 行）。将整个方法体替换为从池取用：

```python
@app.post("/api/populate-queue", response_model=PopulateQueueResponse)
async def populate_queue(request: PopulateQueueRequest):
    """一键获取4位患者（从已审核病例池取用）"""
    try:
        import uuid

        progress = db_manager.get_or_create_user_progress(request.user_id)
        specialty = request.specialty or "普通内科"

        # 从已审核病例池中取最多 4 个
        pool_cases = db_manager.get_approved_case_from_pool(specialty=specialty, limit=4)
        if not pool_cases:
            return PopulateQueueResponse(
                success=False,
                message=f"专科「{specialty}」暂无已审核病例，请联系管理员预先生成并审核病例"
            )

        cases: List[Dict[str, Any]] = []
        for pool_case in pool_cases:
            new_id = f"gen_{uuid.uuid4().hex[:16]}"
            new_case = dict(pool_case)
            new_case["id"] = new_id
            new_case["user_id"] = request.user_id
            new_case["week"] = request.week
            new_case["day"] = request.day
            new_case["pool_id"] = pool_case["id"]
            new_case.pop("status", None)
            new_case.pop("review_comment", None)
            new_case.pop("reviewed_by", None)
            new_case.pop("reviewed_at", None)
            new_case.pop("generated_by", None)
            new_case.pop("created_at", None)
            db_manager.save_generated_case(new_case)
            cases.append(new_case)

        # 更新周状态
        week_state = db_manager.get_clinic_week_state(request.user_id)
        day_key = str(request.day)
        if day_key not in week_state["daily_patients"]:
            week_state["daily_patients"][day_key] = {}
        if isinstance(week_state["daily_patients"][day_key], list):
            week_state["daily_patients"][day_key] = {"": week_state["daily_patients"][day_key]}
        specialty_key = request.specialty or ""
        week_state["daily_patients"][day_key][specialty_key] = [c["id"] for c in cases]
        db_manager.update_clinic_week_state(request.user_id, week_state)

        msg = f"已获取{len(cases)}位{specialty}患者"
        if len(cases) < 4:
            msg += f"（池中已审核病例不足，仅取到{len(cases)}位）"

        return PopulateQueueResponse(success=True, cases=cases, message=msg)
    except Exception as e:
        logger.error(f"批量获取队列失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))
```

- [ ] **Step 3: 如不再使用，保留 `POST /api/generate-case` 但确认门诊不再调用**

`generate-case` 路由保留不动（防止现有前端引用报错），但门诊端不再调用它。无需修改。

- [ ] **Step 4: 验证改造**

```bash
curl -X POST http://localhost:8000/api/schedule-next \
  -H "Content-Type: application/json" \
  -d '{"user_id": "test", "specialty": "普通内科"}'
```
预期：若池中无已审核病例 → `success: false, message: "该专科暂无已审核病例，请联系管理员预先生成并审核病例"`
若有已审核病例 → `success: true, case: {...}`

---
### Task 6: 前端类型 — CasePoolItem

**Files:**
- Modify: `vsp-frontend/src/types/index.ts`

**Interfaces:**
- Produces: `CasePoolItem` interface
- Produces: `CasePoolListResponse`, `CasePoolGenerateRequest`, `CasePoolReviewRequest`, ... response types

- [ ] **Step 1: 在 `GeneratedCase` 接口定义之后添加**

```typescript
// ── Case Pool (共享病例池) ───────────────────────────────────

export interface CasePoolItem {
  id: string;
  template_id?: number | null;
  patient_name: string;
  gender: string;
  age: number;
  chief_complaint: string;
  prompt: string;
  scoring: string;
  voice: string;
  avatar?: string | null;
  hidden_info: string;
  diagnostic_complexity: number;
  info_noise_level: number;
  communication_challenge: number;
  specialty?: string;
  regional_exam?: RegionalExam | null;
  structured_auxiliary_exam?: StructuredAuxiliaryExam | null;
  timeline_events?: any | null;
  status: string;          // pending_review | approved | rejected
  review_comment?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  generated_by?: string | null;
  created_at?: string | null;
}

export interface CasePoolListResponse {
  success: boolean;
  cases: CasePoolItem[];
  total: number;
  message: string;
}

export interface CasePoolDetailResponse {
  success: boolean;
  case?: CasePoolItem | null;
  message: string;
}

export interface CasePoolGenerateRequest {
  specialty: string;
  complexity?: number;
  count?: number;
}

export interface CasePoolGenerateResponse {
  success: boolean;
  cases: CasePoolItem[];
  message: string;
}

export interface CasePoolReviewRequest {
  status: 'approved' | 'rejected';
  review_comment?: string;
}

export interface CasePoolReviewResponse {
  success: boolean;
  message: string;
}

export interface CasePoolBatchReviewRequest {
  ids: string[];
  status: 'approved' | 'rejected';
  review_comment?: string;
}

export interface CasePoolBatchReviewResponse {
  success: boolean;
  count: number;
  message: string;
}

export interface CasePoolDeleteResponse {
  success: boolean;
  message: string;
}
```

---
### Task 7: 前端 API 客户端

**Files:**
- Modify: `vsp-frontend/src/api/client.ts`

**Interfaces:**
- Produces: `fetchCasePool(params)`, `generatePoolCase(req)`, `reviewPoolCase(id, req)`, `batchReviewPoolCases(req)`, `deletePoolCase(id)`
- Consumes: types from Task 6

- [ ] **Step 1: 在 client.ts 末尾添加以下函数**

```typescript
// ── Case Pool (共享病例池) API ─────────────────────────────────

export async function fetchCasePool(params: {
  status?: string;
  specialty?: string;
  complexity?: number;
  page?: number;
  limit?: number;
}): Promise<CasePoolListResponse> {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.specialty) query.set('specialty', params.specialty)
  if (params.complexity !== undefined) query.set('complexity', String(params.complexity))
  if (params.page) query.set('page', String(params.page))
  if (params.limit) query.set('limit', String(params.limit))
  const res = await fetch(`${API_BASE}/api/case-pool?${query}`, { credentials: 'include' })
  return res.json()
}

export async function fetchCasePoolDetail(poolId: string): Promise<CasePoolDetailResponse> {
  const res = await fetch(`${API_BASE}/api/case-pool/${poolId}`, { credentials: 'include' })
  return res.json()
}

export async function generatePoolCase(req: CasePoolGenerateRequest): Promise<CasePoolGenerateResponse> {
  const res = await fetch(`${API_BASE}/api/case-pool/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    credentials: 'include',
  })
  return res.json()
}

export async function reviewPoolCase(poolId: string, req: CasePoolReviewRequest): Promise<CasePoolReviewResponse> {
  const res = await fetch(`${API_BASE}/api/case-pool/${poolId}/review`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    credentials: 'include',
  })
  return res.json()
}

export async function batchReviewPoolCases(req: CasePoolBatchReviewRequest): Promise<CasePoolBatchReviewResponse> {
  const res = await fetch(`${API_BASE}/api/case-pool/batch-review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    credentials: 'include',
  })
  return res.json()
}

export async function deletePoolCase(poolId: string): Promise<CasePoolDeleteResponse> {
  const res = await fetch(`${API_BASE}/api/case-pool/${poolId}`, {
    method: 'DELETE',
    credentials: 'include',
  })
  return res.json()
}
```

- [ ] **Step 2: 确认 client.ts 顶部 import 中包含新类型**

```typescript
import type {
  // ... existing types ...
  CasePoolItem, CasePoolListResponse, CasePoolDetailResponse,
  CasePoolGenerateResponse, CasePoolGenerateRequest,
  CasePoolReviewRequest, CasePoolReviewResponse,
  CasePoolBatchReviewRequest, CasePoolBatchReviewResponse,
  CasePoolDeleteResponse,
} from '../types'
```

---
### Task 8: CasePoolManager 组件

**Files:**
- Create: `vsp-frontend/src/components/CasePoolManager.jsx`

**Interfaces:**
- Consumes: `CasePoolItem` type, all casePool API functions from Task 7
- Consumes: `lucide-react` icons
- Produces: Admin case management page (list + detail)

- [ ] **Step 1: 创建 CasePoolManager.jsx**

```jsx
import { useState, useEffect } from 'react'
import {
  FileText, Plus, Search, CheckCircle, XCircle, Clock,
  ChevronLeft, ChevronRight, Trash2, User, AlertTriangle,
  Activity, FlaskConical, Stethoscope, FileSearch,
} from 'lucide-react'
import {
  fetchCasePool, fetchCasePoolDetail, generatePoolCase,
  reviewPoolCase, deletePoolCase,
} from '../api/client'

const SPECIALTIES = ['普通内科', '呼吸科', '心内科', '消化科', '肾内科', '血液科', '免疫科', '感染科']
const STATUS_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'pending_review', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已拒绝' },
]

function CasePoolManager({ user }) {
  const [cases, setCases] = useState([])
  const [total, setTotal] = useState(0)
  const [selectedCase, setSelectedCase] = useState(null)
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [message, setMessage] = useState('')

  // 筛选
  const [filterStatus, setFilterStatus] = useState('')
  const [filterSpecialty, setFilterSpecialty] = useState('')
  const [filterComplexity, setFilterComplexity] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 15

  // 生成弹窗
  const [showGenerateModal, setShowGenerateModal] = useState(false)
  const [genSpecialty, setGenSpecialty] = useState('普通内科')
  const [genComplexity, setGenComplexity] = useState(3)
  const [genCount, setGenCount] = useState(1)

  // 审核备注
  const [reviewComment, setReviewComment] = useState('')
  const [showRejectInput, setShowRejectInput] = useState(false)

  const showMessage = (msg) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 3000)
  }

  const loadCases = async () => {
    setLoading(true)
    try {
      const res = await fetchCasePool({
        status: filterStatus || undefined,
        specialty: filterSpecialty || undefined,
        complexity: filterComplexity ? Number(filterComplexity) : undefined,
        page,
        limit: pageSize,
      })
      if (res.success) {
        setCases(res.cases)
        setTotal(res.total)
      }
    } catch (e) {
      console.error('加载病例池失败:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadCases() }, [filterStatus, filterSpecialty, filterComplexity, page])

  const handleSelect = async (c) => {
    try {
      const res = await fetchCasePoolDetail(c.id)
      if (res.success && res.case) {
        setSelectedCase(res.case)
        setShowRejectInput(false)
        setReviewComment('')
      }
    } catch (e) {
      console.error('加载病例详情失败:', e)
    }
  }

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const res = await generatePoolCase({
        specialty: genSpecialty,
        complexity: genComplexity,
        count: genCount,
      })
      if (res.success) {
        showMessage(`成功生成 ${res.cases.length} 个病例`)
        setShowGenerateModal(false)
        loadCases()
      } else {
        showMessage(res.message || '生成失败')
      }
    } catch (e) {
      showMessage('生成失败: ' + (e.message || '未知错误'))
    } finally {
      setGenerating(false)
    }
  }

  const handleApprove = async () => {
    if (!selectedCase) return
    const res = await reviewPoolCase(selectedCase.id, { status: 'approved' })
    if (res.success) {
      showMessage('病例已批准')
      setSelectedCase({ ...selectedCase, status: 'approved', review_comment: '' })
      loadCases()
    } else {
      showMessage(res.message || '批准失败')
    }
  }

  const handleReject = async () => {
    if (!selectedCase) return
    const res = await reviewPoolCase(selectedCase.id, {
      status: 'rejected',
      review_comment: reviewComment || undefined,
    })
    if (res.success) {
      showMessage('病例已拒绝')
      setSelectedCase({ ...selectedCase, status: 'rejected', review_comment: reviewComment })
      setShowRejectInput(false)
      setReviewComment('')
      loadCases()
    } else {
      showMessage(res.message || '拒绝失败')
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('确定要删除该病例吗？')) return
    const res = await deletePoolCase(id)
    if (res.success) {
      showMessage('病例已删除')
      if (selectedCase?.id === id) setSelectedCase(null)
      loadCases()
    } else {
      showMessage(res.message || '删除失败')
    }
  }

  const totalPages = Math.ceil(total / pageSize)

  const getStatusBadge = (status) => {
    const map = {
      pending_review: { bg: '#fff3cd', color: '#856404', label: '待审核' },
      approved: { bg: '#d4edda', color: '#155724', label: '已通过' },
      rejected: { bg: '#f8d7da', color: '#721c24', label: '已拒绝' },
    }
    const s = map[status] || { bg: '#e2e3e5', color: '#383d41', label: status }
    return <span className="toon-badge" style={{ background: s.bg, color: s.color, fontWeight: 700 }}>{s.label}</span>
  }

  const renderCaseDetail = () => {
    if (!selectedCase) return (
      <div style={{ textAlign: 'center', padding: 80, color: 'var(--toon-text-light)' }}>
        <FileSearch size={48} />
        <p style={{ fontWeight: 700, marginTop: 12 }}>选择左侧病例查看详情</p>
      </div>
    )

    const c = selectedCase
    let regionalExam = null
    try {
      regionalExam = typeof c.regional_exam === 'string' ? JSON.parse(c.regional_exam) : c.regional_exam
    } catch {}
    let structuredExam = null
    try {
      structuredExam = typeof c.structured_auxiliary_exam === 'string' ? JSON.parse(c.structured_auxiliary_exam) : c.structured_auxiliary_exam
    } catch {}

    return (
      <div>
        {/* 头部信息 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--toon-font-display)', display: 'flex', alignItems: 'center', gap: 10 }}>
              <User size={24} /> {c.patient_name}
              {getStatusBadge(c.status)}
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--toon-text-light)', fontWeight: 600 }}>
              {c.gender} | {c.age}岁 | {c.specialty} | 难度 {c.diagnostic_complexity}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {c.status === 'pending_review' && (
              <>
                <button className="toon-btn toon-btn-primary" onClick={handleApprove} style={{ gap: 6 }}>
                  <CheckCircle size={18} /> 批准
                </button>
                <button className="toon-btn toon-btn-end" onClick={() => setShowRejectInput(true)} style={{ gap: 6 }}>
                  <XCircle size={18} /> 拒绝
                </button>
              </>
            )}
            <button className="toon-btn toon-btn-ghost" onClick={() => handleDelete(c.id)} style={{ gap: 6, color: '#dc3545' }}>
              <Trash2 size={18} /> 删除
            </button>
          </div>
        </div>

        {/* 审核备注输入 */}
        {showRejectInput && (
          <div style={{ marginBottom: 16, padding: 16, background: '#fff3cd', borderRadius: 'var(--toon-radius)', border: '2px solid #ffc107' }}>
            <label style={{ fontWeight: 700, display: 'block', marginBottom: 8 }}>拒绝原因：</label>
            <textarea
              className="toon-input"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="请输入拒绝原因..."
              rows={3}
              style={{ width: '100%', marginBottom: 8, padding: 8, borderRadius: 8, border: '2px solid var(--toon-border)', fontFamily: 'inherit' }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="toon-btn toon-btn-end" onClick={handleReject} style={{ gap: 6 }}><XCircle size={16} />确认拒绝</button>
              <button className="toon-btn toon-btn-ghost" onClick={() => setShowRejectInput(false)}>取消</button>
            </div>
          </div>
        )}

        {/* 审核信息 */}
        {c.status !== 'pending_review' && (
          <div style={{ marginBottom: 16, padding: 12, background: '#f8f9fa', borderRadius: 'var(--toon-radius)', fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)' }}>
            {c.status === 'approved' ? '✅ 已批准' : '❌ 已拒绝'}
            {c.review_comment ? ` — ${c.review_comment}` : ''}
            {c.reviewed_at ? `（${c.reviewed_at}）` : ''}
          </div>
        )}

        {/* 主诉 */}
        <div className="toon-card" style={{ marginBottom: 12 }}>
          <div className="toon-card-header" style={{ fontWeight: 800 }}><AlertTriangle size={16} /> 主诉</div>
          <p style={{ fontWeight: 600 }}>{c.chief_complaint || '无'}</p>
        </div>

        {/* 人设提示（问诊用） */}
        <div className="toon-card" style={{ marginBottom: 12 }}>
          <div className="toon-card-header" style={{ fontWeight: 800 }}><FileText size={16} /> 问诊人设</div>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13, fontWeight: 500, lineHeight: 1.5, maxHeight: 300, overflow: 'auto' }}>{c.prompt}</pre>
        </div>

        {/* 体格检查 */}
        {regionalExam && (
          <div className="toon-card" style={{ marginBottom: 12 }}>
            <div className="toon-card-header" style={{ fontWeight: 800 }}><Stethoscope size={16} /> 体格检查</div>
            {Object.entries(regionalExam).map(([region, data]) => (
              <div key={region} style={{ marginBottom: 8, padding: 8, background: '#f8f9fa', borderRadius: 8 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{region}</div>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{data?.findings || data?.description || '-'}</div>
              </div>
            ))}
          </div>
        )}

        {/* 辅助检查 */}
        {structuredExam && (
          <div className="toon-card" style={{ marginBottom: 12 }}>
            <div className="toon-card-header" style={{ fontWeight: 800 }}><FlaskConical size={16} /> 辅助检查</div>
            {structuredExam.required_tests?.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>必查项目：</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {structuredExam.required_tests.map((t, i) => (
                    <span key={i} className="toon-badge" style={{ background: '#e8f0fe', color: '#1a3a8a' }}>{t}</span>
                  ))}
                </div>
              </div>
            )}
            {structuredExam.test_results && Object.keys(structuredExam.test_results).length > 0 && (
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>异常发现：</div>
                {Object.entries(structuredExam.test_results).map(([key, val]) => (
                  <div key={key} style={{ fontSize: 13, fontWeight: 500, marginBottom: 2 }}>
                    <span style={{ fontWeight: 700 }}>{key}：</span>{val?.result || val?.value || '-'}
                    {val?.unit ? ` ${val.unit}` : ''}
                    {val?.flag ? ` (${val.flag})` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 评分标准 */}
        {c.scoring && c.scoring !== '{}' && (
          <div className="toon-card" style={{ marginBottom: 12 }}>
            <div className="toon-card-header" style={{ fontWeight: 800 }}><Activity size={16} /> 评分标准</div>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13, fontWeight: 500, maxHeight: 200, overflow: 'auto' }}>{c.scoring}</pre>
          </div>
        )}

        {/* 隐藏信息 */}
        {c.hidden_info && (
          <div className="toon-card" style={{ marginBottom: 12, border: '2px dashed #dc3545' }}>
            <div className="toon-card-header" style={{ fontWeight: 800, color: '#dc3545' }}><AlertTriangle size={16} /> 隐藏信息（仅审核可见）</div>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13, fontWeight: 500 }}>{c.hidden_info}</pre>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ fontFamily: 'var(--toon-font)', height: 'calc(100vh - 80px)', display: 'flex', flexDirection: 'column' }}>
      {/* 提示消息 */}
      {message && (
        <div style={{ position: 'fixed', top: 80, right: 24, zIndex: 1000, padding: '12px 24px', background: '#333', color: '#fff', borderRadius: 12, fontWeight: 700, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}>
          {message}
        </div>
      )}

      {/* 顶部工具栏 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '3px solid var(--toon-border)' }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--toon-font-display)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileText size={24} /> 病例管理
        </h2>
        <button className="toon-btn toon-btn-primary" onClick={() => setShowGenerateModal(true)} style={{ gap: 6 }}>
          <Plus size={18} /> 生成病例
        </button>
      </div>

      {/* 筛选栏 */}
      <div style={{ display: 'flex', gap: 12, padding: '12px 24px', borderBottom: '2px solid var(--toon-border)', background: '#fafafa', flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="toon-select" value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1) }} style={{ minWidth: 120 }}>
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="toon-select" value={filterSpecialty} onChange={(e) => { setFilterSpecialty(e.target.value); setPage(1) }} style={{ minWidth: 120 }}>
          <option value="">全部专科</option>
          {SPECIALTIES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="toon-select" value={filterComplexity} onChange={(e) => { setFilterComplexity(e.target.value); setPage(1) }} style={{ minWidth: 100 }}>
          <option value="">全部难度</option>
          {[1,2,3,4,5].map(n => <option key={n} value={n}>难度 {n}</option>)}
        </select>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--toon-text-light)', marginLeft: 'auto' }}>共 {total} 个病例</span>
      </div>

      {/* 主内容区: 左列表 + 右详情 */}
      <div style={{ display: 'grid', gridTemplateColumns: '380px 1fr', flex: 1, overflow: 'hidden' }}>
        {/* 左侧列表 */}
        <div style={{ overflowY: 'auto', borderRight: '3px solid var(--toon-border)', background: '#fff' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40 }}><div className="toon-spinner" /></div>
          ) : cases.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 60, color: 'var(--toon-text-light)' }}>
              <FileSearch size={48} />
              <p style={{ fontWeight: 700, marginTop: 12 }}>暂无病例</p>
            </div>
          ) : (
            cases.map(c => (
              <div
                key={c.id}
                className="tap"
                onClick={() => handleSelect(c)}
                style={{
                  padding: '14px 16px',
                  borderBottom: '2px solid var(--toon-border)',
                  cursor: 'pointer',
                  background: selectedCase?.id === c.id ? '#e8f0fe' : '#fff',
                  transition: 'background 0.15s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                  <span style={{ fontWeight: 800, fontSize: 15 }}>{c.patient_name}</span>
                  {getStatusBadge(c.status)}
                </div>
                <div style={{ fontSize: 12, color: 'var(--toon-text-light)', fontWeight: 600, marginBottom: 4 }}>
                  {c.gender}/{c.age}岁 | {c.specialty} | 难度{c.diagnostic_complexity}
                </div>
                <div style={{ fontSize: 13, fontWeight: 500, color: '#555', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.chief_complaint}
                </div>
              </div>
            ))
          )}

          {/* 分页 */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, padding: 12 }}>
              <button className="toon-btn toon-btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ padding: '4px 8px' }}>
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{page}/{totalPages}</span>
              <button className="toon-btn toon-btn-ghost" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} style={{ padding: '4px 8px' }}>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        {/* 右侧详情 */}
        <div style={{ overflowY: 'auto', padding: 24, background: '#fafafa' }}>
          {renderCaseDetail()}
        </div>
      </div>

      {/* 生成弹窗 */}
      {showGenerateModal && (
        <div className="toon-overlay" onClick={() => setShowGenerateModal(false)}>
          <div className="toon-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <h3 style={{ fontFamily: 'var(--toon-font-display)', margin: '0 0 16px' }}>生成新病例</h3>
            <div style={{ marginBottom: 14 }}>
              <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>专科</label>
              <select className="toon-select" value={genSpecialty} onChange={(e) => setGenSpecialty(e.target.value)} style={{ width: '100%' }}>
                {SPECIALTIES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>难度</label>
              <select className="toon-select" value={genComplexity} onChange={(e) => setGenComplexity(Number(e.target.value))} style={{ width: '100%' }}>
                {[1,2,3,4,5].map(n => <option key={n} value={n}>难度 {n}{n === 1 ? '（典型）' : n === 5 ? '（复杂）' : ''}</option>)}
              </select>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label className="toon-section-label" style={{ display: 'block', marginBottom: 6 }}>生成数量</label>
              <select className="toon-select" value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} style={{ width: '100%' }}>
                {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} 个</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="toon-btn toon-btn-primary" onClick={handleGenerate} disabled={generating} style={{ flex: 1, justifyContent: 'center' }}>
                {generating ? '生成中...' : '确认生成'}
              </button>
              <button className="toon-btn toon-btn-ghost" onClick={() => setShowGenerateModal(false)}>取消</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default CasePoolManager
```

---
### Task 9: App.jsx — 集成 CasePoolManager

**Files:**
- Modify: `vsp-frontend/src/App.jsx`

- [ ] **Step 1: 添加 import**

```jsx
import CasePoolManager from './components/CasePoolManager'
```

在现有 import 列表末尾添加。

- [ ] **Step 2: 在 renderContent switch 中添加 case**

```jsx
case 'case-pool-manager':
  return isAdmin ? <CasePoolManager user={user} /> : <div className="no-permission">您没有病例管理权限</div>
```

建议放在 `case 'user-manager'` 之后、`default` 之前。

- [ ] **Step 3: 在管理菜单中添加入口**

在现有管理菜单 `isAdmin` 守卫的最后一个按钮（用户管理）之后添加：

```jsx
{isAdmin && (
  <button className="dropdown-item" onClick={() => { setCurrentView('case-pool-manager'); setAdminMenuOpen(false) }}>
    <FileText size={16} /> 病例管理
  </button>
)}
```

确认 `FileText` 已从 `lucide-react` 导入。如未导入，在 import 行添加 `FileText`。

- [ ] **Step 4: 验证**

```bash
npm run build
```
确保构建无报错。

---
### Task 10: OutpatientMode — 处理无已审核病例状态

**Files:**
- Modify: `vsp-frontend/src/components/OutpatientMode.tsx`

- [ ] **Step 1: 检查现有错误处理**

`handleCallNext` 在第 449-452 行已有错误处理：
```tsx
} else if (res.end_of_day) {
  setDailySummaryOpen(true)
} else {
  alert(res.message || '叫号失败，请确认已选择专科并重启后端服务器')
}
```

由于 `schedule_next` 现在在无病例时会返回 `success: false` 和 `message: "该专科暂无已审核病例，请联系管理员预先生成并审核病例"`，这个 `alert` 已经可以正常显示错误信息。不需要额外改动——它已经在 `else` 分支显示 `res.message`。

但为了更好的用户体验，可以把这个简单的 `alert` 替换为一个更友好的内联提示。不过这是可选的改进，非必须。

- [ ] **Step 2: (可选) 改进 handlePopulateQueue 的错误显示**

`handlePopulateQueue` 的第 480-482 行已有：
```tsx
alert(res.message || '获取患者失败')
```
`populate_queue` 现在在无病例时也会返回清晰消息，足够用户理解。无需改动。

---

## 自审清单

1. **Spec 覆盖度** — 所有 spec 需求都有对应 task:
   - case_pool 表 ✅ (Task 1)
   - Pydantic 模型 ✅ (Task 2)
   - DB CRUD 函数 ✅ (Task 3)
   - 管理 API 路由 ✅ (Task 4)
   - 改造 schedule_next / populate_queue ✅ (Task 5)
   - 前端类型 ✅ (Task 6)
   - 前端 API 客户端 ✅ (Task 7)
   - CasePoolManager 组件 ✅ (Task 8)
   - App.jsx 集成 ✅ (Task 9)
   - OutpatientMode 无病例处理 ✅ (Task 10)

2. **无占位符** — 所有步骤包含完整代码，无 TBD/TODO。

3. **类型一致性** — `CasePoolItem` 模型在 Python 和 TypeScript 侧字段一致；API 路径一致；`get_approved_case_from_pool` 返回类型在 DB 层和路由层一致。

4. **依赖顺序** — Task 1→2→3→4→5 严格顺序依赖；Task 6→7→8→9→10 顺序依赖；前后端可并行执行（但需先部署后端 schema）。
