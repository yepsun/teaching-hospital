from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
import uuid
import json
import logging
from typing import Dict, List, Optional
import asyncio

from config import get_settings
from database import db_manager
from ai_service import ai_service
from tts_service import tts_service
from adv_service import adv_service
from persona_builder import enhance_persona, enhance_with_pediatric_mode
from models import (
    CasesResponse, ExamsResponse, StartSessionRequest, StartSessionResponse,
    StartExamSessionRequest, StartExamSessionResponse, EndSessionRequest, EndSessionResponse,
    EvaluationRequest, EvaluationResponse, StructuredEvaluationResponse, SaveHistoryRequest,
    SaveHistoryResponse, SaveExamHistoryRequest, SaveExamHistoryResponse, ValidateNameRequest,
    ValidateNameResponse, ValidateExamNameRequest, ValidateExamNameResponse, AdventuresResponse,
    StartAdventureRequest, StartAdventureResponse, AdventureActionRequest, AdventureActionResponse,
    ChoiceResult, SaveAdventureRequest, SaveAdventureResponse, EndAdventureRequest,
    EndAdventureResponse, ValidateAdventureNameRequest, ValidateAdventureNameResponse, GetAdventureHistoryRequest,
    GetAdventureHistoryResponse, GetRecentAdventureSavesRequest, GetRecentAdventureSavesResponse, CheckAdventureCompletedRequest,
    CheckAdventureCompletedResponse, AdventureRuntimeState, AdventureSessionSaveRequest, AdventureSessionSaveResponse,
    AdventureSessionResponse, AdventureEvaluationRequest, AdventureEvaluationResponse, UserRegisterRequest,
    UserRegisterResponse, UserLoginRequest, UserLoginResponse, VSPCaseListResponse,
    VSPCaseDetailResponse, UpdateVSPCaseRequest, UpdateVSPCaseResponse, CreateVSPCaseRequest,
    CreateVSPCaseResponse, ExamCaseListResponse, ExamCaseDetailResponse, UpdateExamCaseRequest,
    UpdateExamCaseResponse, CreateExamCaseRequest, CreateExamCaseResponse, AdventureCaseListResponse,
    AdventureCaseDetailResponse, UpdateAdventureCaseRequest, UpdateAdventureCaseResponse, CreateAdventureCaseRequest,
    CreateAdventureCaseResponse, UserListResponse, UserDetailResponse, UpdateUserRequest,
    UpdateUserResponse, GenerateStep1Request, GenerateStep1Response, GenerateStep2Request,
    GenerateStep2Response, CaseTemplateListResponse,
    PopulateQueueRequest, PopulateQueueResponse, UserProgressResponse, ClinicWeekResponse,
    ScheduleNextRequest, ScheduleNextResponse, UpdateProgressRequest, UpdateProgressResponse,
    CompletePatientRequest, CompletePatientResponse, UncompletePatientRequest, UncompletePatientResponse,
    SaveOutpatientEvaluationRequest, GetOutpatientEvaluationResponse, SaveEmergencyEvaluationRequest, GetEmergencyEvaluationResponse,
    SaveOutpatientSessionRequest, GetOutpatientSessionResponse, ResumeSessionRequest, SaveOutpatientRecordRequest,
    GetOutpatientRecordResponse, Vitals, TriageInfo, GoldenTime,
    ABCDEBaseline, TimelineEvent, DelayedTest, DispositionOption,
    EmergencyCase, EmergencyCasesResponse, EmergencyTriageRequest, EmergencyTriageResponse,
    EmergencyABCDERequest, EmergencyABCDEResponse, EmergencyDispositionRequest, EmergencyDispositionResponse,
    EmergencyActionFeedbackRequest, EmergencyActionFeedbackResponse, AppendMessageRequest, AppendMessageResponse,
    GenerateRegionalExamRequest, GenerateRegionalExamResponse, GeneratedCasesResponse, GetStructuredAuxiliaryExamRequest,
    GetStructuredAuxiliaryExamResponse, LeaderboardResponse, SaveOutpatientRecordResponse, SaveOutpatientSessionResponse,
    SaveEmergencySessionRequest, SaveEmergencySessionResponse, GetEmergencySessionResponse, SaveEmergencyRecordRequest,
    SaveEmergencyRecordResponse, GetEmergencyRecordResponse, CasePoolListResponse, CasePoolDetailResponse,
    CasePoolGenerateRequest, CasePoolGenerateResponse, CasePoolReviewRequest, CasePoolReviewResponse,
    CasePoolBatchReviewRequest, CasePoolBatchReviewResponse, CasePoolDeleteResponse, CasePoolUpdateRequest,
    EmergencyProgressResponse, EmergencyWeekResponse,
    EmergencyPopulateQueueRequest, EmergencyPopulateQueueResponse,
    EmergencyScheduleNextRequest, EmergencyScheduleNextResponse,
)

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S'
)
logger = logging.getLogger(__name__)

settings = get_settings()

app = FastAPI(
    title="VSP Web API",
    description="虚拟标准病人问诊系统Web API",
    version="1.0.0"
)

# CORS配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 存储活跃的WebSocket连接
active_connections: Dict[str, WebSocket] = {}
active_exam_connections: Dict[str, WebSocket] = {}

# 存储会话信息
sessions: Dict[str, dict] = {}
exam_sessions: Dict[str, dict] = {}


@app.get("/")
async def root():
    return {"message": "VSP Web API 服务运行中"}


@app.get("/api/cases", response_model=CasesResponse)
async def get_cases(department: Optional[str] = None):
    """获取所有病例列表，支持按门诊/急诊过滤"""
    try:
        result = db_manager.get_cases(department=department)
        return CasesResponse(**result)
    except Exception as e:
        logger.error(f"获取病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-cases", response_model=EmergencyCasesResponse)
async def get_emergency_cases():
    """获取急诊病例（从急诊病例池提取）"""
    try:
        rows = db_manager.get_emergency_cases_from_pool()
        emergency_cases = []
        for row in rows:
            # Parse emergency_data JSON
            emergency_data = {}
            try:
                ed = row.get("emergency_data", "{}") or "{}"
                if isinstance(ed, str):
                    emergency_data = json.loads(ed)
                elif isinstance(ed, dict):
                    emergency_data = ed
            except (json.JSONDecodeError, TypeError):
                emergency_data = {}
            
            # Parse JSON fields
            def parse_json_field(val):
                if val is None:
                    return None
                if isinstance(val, (dict, list)):
                    return val
                if isinstance(val, str):
                    try:
                        return json.loads(val)
                    except (json.JSONDecodeError, TypeError):
                        return None
                return val
            
            # Build case dict for EmergencyCase
            case_dict = {
                "id": str(row.get("id", "")),
                "case": row.get("case", ""),
                "disease": row.get("disease", ""),
                "patient_name": row.get("patient_name", ""),
                "gender": row.get("gender", "未知"),
                "age": int(row.get("age", 0) or 0),
                "key_info": row.get("key_info", ""),
                "voice": row.get("voice", "longxiaoxia_v2"),
                "avatar": row.get("avatar"),
                "prompt": row.get("prompt", ""),
                "scoring": row.get("scoring", ""),
                "fixed_prompt": row.get("fixed_prompt", ""),
                "fixed_scoring": row.get("fixed_scoring", ""),
                "department": row.get("department", "emergency"),
                "triage_info": emergency_data.get("triage_info"),
                "golden_time": emergency_data.get("golden_time"),
                "abcde_baseline": emergency_data.get("abcde_baseline"),
                "timeline_events": parse_json_field(row.get("timeline_events")) or [],
                "delayed_tests": emergency_data.get("delayed_tests", []),
                "instant_tests": emergency_data.get("instant_tests", []),
                "disposition_options": _normalize_disposition_options(emergency_data.get("disposition_options")),
                "regional_exam": parse_json_field(row.get("regional_exam")),
                "structured_auxiliary_exam": parse_json_field(row.get("structured_auxiliary_exam")),
            }
            
            # Validate and create EmergencyCase
            try:
                case = EmergencyCase(**case_dict)
                emergency_cases.append(case)
            except Exception as ve:
                logger.warning(f"急诊病例验证失败 {case_dict.get('id')}: {ve}")
        
        return EmergencyCasesResponse(cases=emergency_cases)
    except Exception as e:
        logger.error(f"获取急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-case/{case_id}", response_model=EmergencyCase)
async def get_emergency_case(case_id: str):
    """获取单个急诊病例详情"""
    try:
        rows = db_manager.get_emergency_cases_from_pool()
        for row in rows:
            if str(row.get("id")) == str(case_id):
                # Parse emergency_data JSON
                emergency_data = {}
                try:
                    ed = row.get("emergency_data", "{}") or "{}"
                    if isinstance(ed, str):
                        emergency_data = json.loads(ed)
                    elif isinstance(ed, dict):
                        emergency_data = ed
                except (json.JSONDecodeError, TypeError):
                    emergency_data = {}
                
                # Parse JSON fields
                def parse_json_field(val):
                    if val is None:
                        return None
                    if isinstance(val, (dict, list)):
                        return val
                    if isinstance(val, str):
                        try:
                            return json.loads(val)
                        except (json.JSONDecodeError, TypeError):
                            return None
                    return val
                
                # Build case dict for EmergencyCase
                case_dict = {
                    "id": str(row.get("id", "")),
                    "case": row.get("case", ""),
                    "disease": row.get("disease", ""),
                    "patient_name": row.get("patient_name", ""),
                    "gender": row.get("gender", "未知"),
                    "age": int(row.get("age", 0) or 0),
                    "key_info": row.get("key_info", ""),
                    "voice": row.get("voice", "longxiaoxia_v2"),
                    "avatar": row.get("avatar"),
                    "prompt": row.get("prompt", ""),
                    "scoring": row.get("scoring", ""),
                    "fixed_prompt": row.get("fixed_prompt", ""),
                    "fixed_scoring": row.get("fixed_scoring", ""),
                    "department": row.get("department", "emergency"),
                    "triage_info": emergency_data.get("triage_info"),
                    "golden_time": emergency_data.get("golden_time"),
                    "abcde_baseline": emergency_data.get("abcde_baseline"),
                    "timeline_events": parse_json_field(row.get("timeline_events")) or [],
                    "delayed_tests": emergency_data.get("delayed_tests", []),
                    "instant_tests": emergency_data.get("instant_tests", []),
                "disposition_options": _normalize_disposition_options(emergency_data.get("disposition_options")),
                    "regional_exam": parse_json_field(row.get("regional_exam")),
                    "structured_auxiliary_exam": parse_json_field(row.get("structured_auxiliary_exam")),
                }
                
                # Validate and create EmergencyCase
                try:
                    return EmergencyCase(**case_dict)
                except Exception as ve:
                    logger.warning(f"急诊病例验证失败 {case_dict.get('id')}: {ve}")
                    raise HTTPException(status_code=404, detail="急诊病例未找到")
        raise HTTPException(status_code=404, detail="急诊病例未找到")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取急诊病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-triage", response_model=EmergencyTriageResponse)
async def submit_emergency_triage(request: EmergencyTriageRequest):
    """提交急诊预检分诊结果"""
    try:
        logger.info(f"用户 {request.user_id} 对病例 {request.case_id} 提交分诊: {request.triage_level}")
        return EmergencyTriageResponse(success=True, message="分诊结果已记录")
    except Exception as e:
        logger.error(f"提交分诊结果失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-abcde", response_model=EmergencyABCDEResponse)
async def submit_emergency_abcde(request: EmergencyABCDERequest):
    """提交急诊ABCDE评估结果"""
    try:
        logger.info(f"用户 {request.user_id} 对病例 {request.case_id} 提交ABCDE评估")
        return EmergencyABCDEResponse(success=True, message="ABCDE评估已记录")
    except Exception as e:
        logger.error(f"提交ABCDE评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-disposition", response_model=EmergencyDispositionResponse)
async def submit_emergency_disposition(request: EmergencyDispositionRequest):
    """提交急诊最终处置选择"""
    try:
        logger.info(f"用户 {request.user_id} 对病例 {request.case_id} 提交处置: {request.disposition_ids}")
        return EmergencyDispositionResponse(success=True, message="处置选择已记录")
    except Exception as e:
        logger.error(f"提交处置选择失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-action-feedback", response_model=EmergencyActionFeedbackResponse)
async def emergency_action_feedback(request: EmergencyActionFeedbackRequest):
    """为急诊处置措施生成即时反馈"""
    try:
        if request.session_id not in sessions:
            return EmergencyActionFeedbackResponse(success=False, message="会话不存在")
        result = await asyncio.to_thread(
            ai_service.generate_action_feedback,
            request.session_id,
            request.action_text,
            request.elapsed_minutes
        )
        if result.get("success"):
            return EmergencyActionFeedbackResponse(
                success=True,
                feedback=result.get("feedback", ""),
                vitals_update=result.get("vitals_update")
            )
        else:
            return EmergencyActionFeedbackResponse(success=False, message=result.get("message", "生成失败"))
    except Exception as e:
        logger.error(f"处置反馈生成失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-emergency-session", response_model=SaveEmergencySessionResponse)
async def save_emergency_session(request: SaveEmergencySessionRequest):
    """保存急诊会话状态"""
    try:
        db_manager.save_emergency_session(
            user_id=request.user_id,
            case_id=request.case_id,
            session_id=request.session_id,
            elapsed_minutes=request.elapsed_minutes or 0,
            triage_result=request.triage_result,
            abcde_result=json.dumps(request.abcde_result or {}),
            disposition=json.dumps(request.disposition or []),
            messages=json.dumps(request.messages or []),
            pending_tests=json.dumps(request.pending_tests or []),
            timeline_triggered=json.dumps(request.timeline_triggered or []),
            is_active=1
        )
        return SaveEmergencySessionResponse(success=True, message="急诊会话已保存")
    except Exception as e:
        logger.error(f"保存急诊会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-session/{user_id}/{case_id}", response_model=GetEmergencySessionResponse)
async def get_emergency_session(user_id: str, case_id: str):
    """获取急诊会话状态"""
    try:
        row = db_manager.get_emergency_session(user_id, case_id)
        if not row:
            return GetEmergencySessionResponse(success=False, message="未找到活跃会话")
        return GetEmergencySessionResponse(
            success=True,
            session_id=row.get("session_id"),
            elapsed_minutes=row.get("elapsed_minutes", 0),
            triage_result=row.get("triage_result"),
            abcde_result=json.loads(row.get("abcde_result", "{}") or "{}"),
            disposition=json.loads(row.get("disposition", "[]") or "[]"),
            messages=json.loads(row.get("messages", "[]") or "[]"),
            pending_tests=json.loads(row.get("pending_tests", "[]") or "[]"),
            timeline_triggered=json.loads(row.get("timeline_triggered", "[]") or "[]"),
            message="会话已恢复"
        )
    except Exception as e:
        logger.error(f"获取急诊会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-emergency-record", response_model=SaveEmergencyRecordResponse)
async def save_emergency_record(request: SaveEmergencyRecordRequest):
    """保存急诊病历"""
    try:
        db_manager.save_emergency_record(
            user_id=request.user_id,
            case_id=request.case_id,
            record=request.record.model_dump()
        )
        return SaveEmergencyRecordResponse(success=True, message="急诊病历已保存")
    except Exception as e:
        logger.error(f"保存急诊病历失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-record/{user_id}/{case_id}", response_model=GetEmergencyRecordResponse)
async def get_emergency_record(user_id: str, case_id: str):
    """获取急诊病历"""
    try:
        row = db_manager.get_emergency_record(user_id, case_id)
        if not row:
            return GetEmergencyRecordResponse(success=False, message="未找到急诊病历")
        from models import EmergencyRecordData
        record = EmergencyRecordData(
            arrival_mode=row.get("arrival_mode", ""),
            chief_complaint=row.get("chief_complaint", ""),
            present_illness=row.get("present_illness", ""),
            triage_level=row.get("triage_level", ""),
            abcde_summary=row.get("abcde_summary", ""),
            physical_exam=row.get("physical_exam", ""),
            auxiliary_exam=row.get("auxiliary_exam", ""),
            diagnosis=row.get("diagnosis", ""),
            emergency_orders=row.get("emergency_orders", ""),
            timeline_events=row.get("timeline_events", ""),
            disposition=row.get("disposition", ""),
            outcome=row.get("outcome", ""),
        )
        return GetEmergencyRecordResponse(success=True, record=record, message="急诊病历已获取")
    except Exception as e:
        logger.error(f"获取急诊病历失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/validate-name", response_model=ValidateNameResponse)
async def validate_name(request: ValidateNameRequest):
    """验证用户名是否有效 - 不再查询vsp_names表，仅检查非空"""
    try:
        # 权限控制已通过users表的auth_outpatient/auth_emergency字段在前端控制
        valid = request.name and len(request.name.strip()) > 0
        return ValidateNameResponse(valid=valid)
    except Exception as e:
        logger.error(f"验证用户名失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/start-session", response_model=StartSessionResponse)
async def start_session(request: StartSessionRequest):
    """开始新的问诊会话"""
    try:
        # 验证用户名
        if not db_manager.validate_name(request.name):
            return StartSessionResponse(
                success=False,
                session_id="",
                message="用户名无效"
            )
        
        # 获取病例信息：先在静态病例表中查找，再尝试动态生成病例
        case = None
        # 尝试按整数ID查找静态病例
        try:
            static_id = int(request.case_id)
            cases_data = db_manager.get_cases()
            for c in cases_data["cases"]:
                if c["id"] == static_id:
                    case = c
                    break
        except (ValueError, TypeError):
            pass

        # 静态表未找到，尝试 generated_cases 表
        if not case:
            gen_case = db_manager.get_generated_case(request.case_id)
            if gen_case:
                case = {
                    "id": gen_case["id"],
                    "name": gen_case.get("patient_name", ""),
                    "patient_name": gen_case.get("patient_name", ""),
                    "gender": gen_case.get("gender", ""),
                    "age": gen_case.get("age", 0),
                    "description": gen_case.get("chief_complaint", ""),
                    "prompt": gen_case.get("prompt", ""),
                    "scoring": gen_case.get("scoring", ""),
                    "voice": gen_case.get("voice", "longxiaoxia_v2"),
                    "avatar": gen_case.get("avatar", None),
                    "department": "outpatient",
                }

        # 仍未找到，尝试急诊病例表（支持字符串ID如 emg_stemi_001）
        if not case and request.mode == "emergency":
            emg_cases = db_manager.get_cases(department="emergency")
            for c in emg_cases.get("cases", []):
                if str(c.get("id")) == str(request.case_id):
                    case = c
                    break

        if not case:
            return StartSessionResponse(
                success=False,
                session_id="",
                message="病例不存在"
            )
        
        # 清理之前已结束的旧会话（同一用户）
        sessions_to_remove = []
        for sid, session_info in sessions.items():
            if session_info.get("name") == request.name and session_info.get("ended", False):
                sessions_to_remove.append(sid)
        
        for sid in sessions_to_remove:
            if sid in sessions:
                del sessions[sid]
                ai_service.dialog_histories.pop(sid, None)
                logger.info(f"清理旧会话: {sid}")
        
        # 创建会话ID
        session_id = str(uuid.uuid4())

        # 增强 persona prompt（medkit_new 风格输出规则）
        enhanced_prompt = enhance_with_pediatric_mode(
            case["prompt"],
            case.get("case", ""),
            patient_name=case.get("name", "")
        )

        # 初始化AI会话，传递增强后的 prompt
        ai_service.start_session(session_id, enhanced_prompt, case_info=case)

        # 存储会话信息
        sessions[session_id] = {
            "name": request.name,
            "case_id": request.case_id,
            "case_name": case["name"],
            "voice": case["voice"],
            "scoring": case["scoring"],
            "ended": False
        }
        
        logger.info(f"会话开始: {session_id}, 用户: {request.name}, 病例: {case['name']}")
        
        return StartSessionResponse(
            success=True,
            session_id=session_id,
            message="会话开始成功"
        )
        
    except Exception as e:
        logger.error(f"开始会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/end-session", response_model=EndSessionResponse)
async def end_session(request: EndSessionRequest):
    """结束问诊会话"""
    try:
        if request.session_id not in sessions:
            return EndSessionResponse(
                success=False,
                dialog_history=[],
                message="会话不存在"
            )
        
        # 获取对话历史
        dialog_history = ai_service.end_session(request.session_id)
        
        # 标记会话为已结束，但不删除（保留用于考官评估）
        sessions[request.session_id]["ended"] = True
        
        logger.info(f"会话结束: {request.session_id}")
        
        return EndSessionResponse(
            success=True,
            dialog_history=dialog_history,
            message="会话已结束"
        )
        
    except Exception as e:
        logger.error(f"结束会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/append-message", response_model=AppendMessageResponse)
async def append_message_endpoint(request: AppendMessageRequest):
    """将消息追加到会话的对话历史中（用于 timeline event 等场景）"""
    try:
        if request.session_id not in sessions:
            return AppendMessageResponse(success=False, message="会话不存在")
        ok = ai_service.append_message(request.session_id, request.role, request.content)
        if not ok:
            return AppendMessageResponse(success=False, message="追加消息失败，会话可能未开始")
        return AppendMessageResponse(success=True, message="消息已追加")
    except Exception as e:
        logger.error(f"追加消息失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/evaluation", response_model=EvaluationResponse)
async def generate_evaluation(request: EvaluationRequest):
    """生成考官评估"""
    try:
        if request.session_id not in sessions:
            return EvaluationResponse(
                success=False,
                result="会话不存在"
            )
        
        # 获取对话历史
        dialog_history = ai_service.dialog_histories.get(request.session_id, [])
        
        if not dialog_history:
            return EvaluationResponse(
                success=False,
                result="没有对话记录"
            )
        
        # 生成评估（在线程池中执行同步LLM调用，避免阻塞事件循环）
        result = await asyncio.to_thread(
            ai_service.generate_evaluation, dialog_history, request.scoring_prompt
        )

        return EvaluationResponse(
            success=True,
            result=result
        )

    except Exception as e:
        logger.error(f"生成评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/evaluation-structured", response_model=StructuredEvaluationResponse)
async def generate_structured_evaluation(request: EvaluationRequest):
    """生成结构化评分（medkit_new 风格，分维度量化评分）"""
    try:
        if request.session_id not in sessions and request.session_id not in exam_sessions:
            return StructuredEvaluationResponse(
                success=False,
                message="会话不存在"
            )

        dialog_history = ai_service.dialog_histories.get(request.session_id, [])
        if not dialog_history:
            return StructuredEvaluationResponse(
                success=False,
                message="没有对话记录"
            )

        result = await asyncio.to_thread(
            ai_service.generate_structured_evaluation,
            dialog_history, request.scoring_prompt,
            request.body_exam_selections,
            request.auxiliary_exam_selections,
            request.outpatient_record,
            request.conversation_log,
            request.timeline_events,
            request.critical_action_states
        )

        if result.get("success") and result.get("evaluation"):
            return StructuredEvaluationResponse(
                success=True,
                evaluation=result["evaluation"],
                message="评分完成"
            )
        else:
            # JSON 解析失败时回退到自由文本
            return StructuredEvaluationResponse(
                success=False,
                raw_text=result.get("raw_text", ""),
                message=result.get("message", "评分失败")
            )

    except Exception as e:
        logger.error(f"生成结构化评分失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-history", response_model=SaveHistoryResponse)
async def save_history(request: SaveHistoryRequest):
    """保存问诊历史记录（兼容性端点）"""
    try:
        # 新架构中对话历史通过 save-outpatient-session 保存
        # 此处仅作兼容性返回，避免前端 404 报错
        return SaveHistoryResponse(success=True, message="已记录")
    except Exception as e:
        logger.error(f"保存历史记录失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== 考官模式 API ====================

@app.get("/api/exams", response_model=ExamsResponse)
async def get_exams():
    """获取所有考试题目列表"""
    try:
        result = db_manager.get_exams()
        return ExamsResponse(**result)
    except Exception as e:
        logger.error(f"获取考试题目失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/validate-exam-name", response_model=ValidateExamNameResponse)
async def validate_exam_name(request: ValidateExamNameRequest):
    """验证考试用户名是否有效 - 不再查询exam_names表，仅检查非空"""
    try:
        # 权限控制已通过users表的auth_exam字段在前端控制
        valid = request.name and len(request.name.strip()) > 0
        return ValidateExamNameResponse(valid=valid)
    except Exception as e:
        logger.error(f"验证考试用户名失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/start-exam-session", response_model=StartExamSessionResponse)
async def start_exam_session(request: StartExamSessionRequest):
    """开始新的考试会话"""
    try:
        # 验证用户姓名
        if not db_manager.validate_exam_name(request.name):
            return StartExamSessionResponse(
                success=False,
                session_id="",
                message="用户姓名无效"
            )

        # 获取题目信息
        exams_data = db_manager.get_exams()
        exam = None
        for e in exams_data["exams"]:
            if e["id"] == request.exam_id:
                exam = e
                break

        if not exam:
            return StartExamSessionResponse(
                success=False,
                session_id="",
                message="题目不存在"
            )

        # 清理之前已结束的旧会话（同一用户）
        sessions_to_remove = []
        for sid, session_info in exam_sessions.items():
            if session_info.get("name") == request.name and session_info.get("ended", False):
                sessions_to_remove.append(sid)

        for sid in sessions_to_remove:
            if sid in exam_sessions:
                del exam_sessions[sid]
                ai_service.dialog_histories.pop(sid, None)
                logger.info(f"清理旧考试会话: {sid}")

        # 创建会话ID
        session_id = f"exam_{str(uuid.uuid4())}"

        # 增强 persona prompt（medkit_new 风格输出规则）
        enhanced_prompt = enhance_with_pediatric_mode(
            exam["prompt"],
            exam.get("case", ""),
            patient_name=exam.get("name", "")
        )

        # 初始化AI会话，传递增强后的 prompt
        ai_service.start_session(session_id, enhanced_prompt, case_info=exam)

        # 存储会话信息
        exam_sessions[session_id] = {
            "name": request.name,
            "staff_id": request.staff_id,
            "exam_id": request.exam_id,
            "exam_name": exam["name"],
            "voice": exam["voice"],
            "scoring": exam["scoring"],
            "ended": False
        }
        
        logger.info(f"考试会话开始: {session_id}, 用户: {request.name}, 工号: {request.staff_id}, 题目: {exam['name']}")
        
        return StartExamSessionResponse(
            success=True,
            session_id=session_id,
            message="考试会话开始成功"
        )
        
    except Exception as e:
        logger.error(f"开始考试会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/end-exam-session", response_model=EndSessionResponse)
async def end_exam_session(request: EndSessionRequest):
    """结束考试会话"""
    try:
        if request.session_id not in exam_sessions:
            return EndSessionResponse(
                success=False,
                dialog_history=[],
                message="会话不存在"
            )
        
        # 获取对话历史
        dialog_history = ai_service.end_session(request.session_id)
        
        # 标记会话为已结束，但不删除（保留用于考官评估）
        exam_sessions[request.session_id]["ended"] = True
        
        logger.info(f"考试会话结束: {request.session_id}")
        
        return EndSessionResponse(
            success=True,
            dialog_history=dialog_history,
            message="考试会话已结束"
        )
        
    except Exception as e:
        logger.error(f"结束考试会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/exam-evaluation", response_model=EvaluationResponse)
async def generate_exam_evaluation(request: EvaluationRequest):
    """生成考试评估"""
    try:
        if request.session_id not in exam_sessions:
            return EvaluationResponse(
                success=False,
                result="会话不存在"
            )
        
        # 获取对话历史
        dialog_history = ai_service.dialog_histories.get(request.session_id, [])
        
        if not dialog_history:
            return EvaluationResponse(
                success=False,
                result="没有对话记录"
            )
        
        # 生成评估（在线程池中执行同步LLM调用，避免阻塞事件循环）
        result = await asyncio.to_thread(
            ai_service.generate_evaluation, dialog_history, request.scoring_prompt
        )

        return EvaluationResponse(
            success=True,
            result=result
        )

    except Exception as e:
        logger.error(f"生成考试评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.websocket("/ws/chat/{session_id}")
async def websocket_chat(websocket: WebSocket, session_id: str):
    """WebSocket聊天连接"""
    await websocket.accept()
    
    if session_id not in sessions:
        await websocket.send_json({
            "type": "error",
            "content": "会话不存在或已过期"
        })
        await websocket.close()
        return
    
    active_connections[session_id] = websocket
    session_info = sessions[session_id]
    
    logger.info(f"WebSocket连接建立: {session_id}")
    
    try:
        while True:
            # 接收消息
            data = await websocket.receive_text()
            message_data = json.loads(data)
            
            user_message = message_data.get("message", "")
            enable_voice = message_data.get("enable_voice", False)
            
            if not user_message:
                continue
            
            logger.info(f"收到消息: {user_message}")
            
            # 发送用户消息确认
            await websocket.send_json({
                "type": "user_message",
                "content": user_message
            })
            
            # 如果启用了语音，先发送准备播报标记，让前端停止语音识别
            if enable_voice:
                await websocket.send_json({
                    "type": "tts_prepare"
                })
            
            # 流式生成AI回复 - 极速传输
            full_response = ""
            async for chunk in ai_service.generate_response_stream(session_id, user_message):
                await websocket.send_json(chunk)
                if chunk["type"] == "sentence":
                    full_response += chunk["content"]
                elif chunk["type"] == "complete":
                    full_response = chunk["content"]
                
                # 最小延迟，极速传输
                await asyncio.sleep(0.001)
            
            # 如果启用了语音，生成TTS并流式传输
            if enable_voice and full_response:
                await websocket.send_json({
                    "type": "tts_start"
                })
                
                # 使用DashScope TTS流式合成
                voice = session_info.get("voice", "longxiaoxia_v2")
                async for tts_chunk in tts_service.synthesize_streaming(full_response, voice):
                    await websocket.send_json(tts_chunk)
                    await asyncio.sleep(0.01)
    
    except WebSocketDisconnect:
        logger.info(f"WebSocket连接断开: {session_id}")
        if session_id in active_connections:
            del active_connections[session_id]
    except Exception as e:
        logger.error(f"WebSocket错误: {e}")
        if session_id in active_connections:
            del active_connections[session_id]
        try:
            await websocket.close()
        except:
            pass


@app.websocket("/ws/chat/preconnect")
async def websocket_preconnect(websocket: WebSocket):
    """WebSocket预连接端点 - 用于提前建立TCP连接，减少后续连接延迟"""
    await websocket.accept()
    logger.info("WebSocket预连接已建立")
    
    try:
        # 保持连接活跃，等待客户端关闭
        while True:
            # 使用ping/pong保持连接
            await asyncio.sleep(30)
            # 检查连接是否仍然活跃
            try:
                await websocket.send_json({"type": "ping"})
            except:
                break
    except WebSocketDisconnect:
        logger.info("WebSocket预连接断开")
    except Exception as e:
        logger.error(f"WebSocket预连接错误: {e}")
    finally:
        try:
            await websocket.close()
        except:
            pass


@app.websocket("/ws/asr/{session_id}")
async def websocket_asr(websocket: WebSocket, session_id: str):
    """WebSocket语音识别连接 - 接收音频流并返回识别结果"""
    await websocket.accept()
    
    if session_id not in sessions:
        await websocket.send_json({
            "type": "error",
            "content": "会话不存在或已过期"
        })
        await websocket.close()
        return
    
    logger.info(f"ASR WebSocket连接建立: {session_id}")
    
    try:
        while True:
            # 接收音频数据（Base64编码）
            data = await websocket.receive_text()
            message_data = json.loads(data)
            
            action = message_data.get("action", "")
            
            if action == "start":
                await websocket.send_json({
                    "type": "asr_status",
                    "status": "started"
                })
            elif action == "stop":
                await websocket.send_json({
                    "type": "asr_status",
                    "status": "stopped"
                })
            elif action == "audio":
                # 接收音频数据
                # 实际ASR处理需要接入DashScope实时语音识别
                # 这里简化处理，前端可以使用Web Speech API
                await websocket.send_json({
                    "type": "asr_result",
                    "text": "",
                    "is_final": False
                })
    
    except WebSocketDisconnect:
        logger.info(f"ASR WebSocket连接断开: {session_id}")
    except Exception as e:
        logger.error(f"ASR WebSocket错误: {e}")
        try:
            await websocket.close()
        except:
            pass


@app.websocket("/ws/exam/{session_id}")
async def websocket_exam(websocket: WebSocket, session_id: str):
    """WebSocket考试聊天连接"""
    await websocket.accept()
    
    if session_id not in exam_sessions:
        await websocket.send_json({
            "type": "error",
            "content": "会话不存在或已过期"
        })
        await websocket.close()
        return
    
    active_exam_connections[session_id] = websocket
    session_info = exam_sessions[session_id]
    
    logger.info(f"考试WebSocket连接建立: {session_id}")
    
    try:
        while True:
            # 接收消息
            data = await websocket.receive_text()
            message_data = json.loads(data)
            
            user_message = message_data.get("message", "")
            enable_voice = message_data.get("enable_voice", False)
            
            if not user_message:
                continue
            
            logger.info(f"收到考试消息: {user_message}")
            
            # 发送用户消息确认（如果是"开始"则不显示在对话框）
            if user_message != "开始":
                await websocket.send_json({
                    "type": "user_message",
                    "content": user_message
                })
            
            # 如果启用了语音，先发送准备播报标记，让前端停止语音识别
            if enable_voice:
                await websocket.send_json({
                    "type": "tts_prepare"
                })
            
            # 流式生成AI回复 - 极速传输
            full_response = ""
            async for chunk in ai_service.generate_response_stream(session_id, user_message):
                await websocket.send_json(chunk)
                if chunk["type"] == "sentence":
                    full_response += chunk["content"]
                elif chunk["type"] == "complete":
                    full_response = chunk["content"]
                
                # 最小延迟，极速传输
                await asyncio.sleep(0.001)
            
            # 如果启用了语音，生成TTS并流式传输
            if enable_voice and full_response:
                await websocket.send_json({
                    "type": "tts_start"
                })
                
                # 使用DashScope TTS流式合成
                voice = session_info.get("voice", "longxiaoxia_v2")
                async for tts_chunk in tts_service.synthesize_streaming(full_response, voice):
                    await websocket.send_json(tts_chunk)
                    # 最小延迟
                    await asyncio.sleep(0.001)
    
    except WebSocketDisconnect:
        logger.info(f"考试WebSocket连接断开: {session_id}")
        if session_id in active_exam_connections:
            del active_exam_connections[session_id]
    except Exception as e:
        logger.error(f"考试WebSocket错误: {e}")
        if session_id in active_exam_connections:
            del active_exam_connections[session_id]
        try:
            await websocket.close()
        except:
            pass


# ==================== 冒险游戏辅助函数 ====================

def _compute_adventure_max_score(nodes: Dict[str, Any]) -> int:
    """计算冒险游戏满分：所有题目节点中最高选项分数的总和"""
    max_score = 0
    for node_data in nodes.values():
        if node_data.get("type") == "question":
            node_choices = node_data.get("choices", [])
            if node_choices:
                max_choice_score = max(choice.get("score", 0) for choice in node_choices)
                if max_choice_score > 0:
                    max_score += max_choice_score
    return max_score


def _apply_choice_effects(state_variables: Dict[str, Any], effects: Dict[str, Any]) -> Dict[str, Any]:
    """应用选择效果到运行时状态变量"""
    state = state_variables or {}
    # 深拷贝避免修改原始对象
    new_state = json.loads(json.dumps(state, ensure_ascii=False))

    if not effects:
        return new_state

    # flags
    if "set_flags" in effects:
        new_state.setdefault("flags", {})
        new_state["flags"].update(effects["set_flags"])

    # vitals
    if "vitals" in effects:
        new_state.setdefault("vitals", {})
        new_state["vitals"].update(effects["vitals"])

    # labs
    if "labs" in effects:
        new_state.setdefault("labs", {})
        new_state["labs"].update(effects["labs"])

    # time
    time_advance = effects.get("time_advance", {})
    if time_advance:
        new_state.setdefault("day", 1)
        new_state.setdefault("hour", 0)
        hours = time_advance.get("hours", 0)
        days = time_advance.get("days", 0)
        total_hours = new_state["hour"] + hours
        extra_days = total_hours // 24
        new_state["hour"] = total_hours % 24
        new_state["day"] = new_state["day"] + days + extra_days

    return new_state


def _make_choice_result(selected_choice: Dict[str, Any], next_node: str, game_mode: str) -> ChoiceResult:
    """根据游戏模式构建选择结果"""
    if game_mode == "immersive":
        return ChoiceResult(
            code=selected_choice.get("code", ""),
            text=selected_choice.get("text", ""),
            score=0,
            feedback="",
            red_flags=[],
            next_node=next_node
        )
    return ChoiceResult(
        code=selected_choice.get("code", ""),
        text=selected_choice.get("text", ""),
        score=selected_choice.get("score", 0),
        feedback=selected_choice.get("feedback", ""),
        red_flags=selected_choice.get("red_flags", []),
        next_node=next_node
    )


# ==================== 冒险游戏 API ====================

import json

@app.get("/api/adventures", response_model=AdventuresResponse)
async def get_adventures():
    """获取所有冒险游戏剧本列表"""
    try:
        result = db_manager.get_adventures()
        return AdventuresResponse(**result)
    except Exception as e:
        logger.error(f"获取冒险游戏失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/validate-adventure-name", response_model=ValidateAdventureNameResponse)
async def validate_adventure_name(request: ValidateAdventureNameRequest):
    """验证冒险游戏用户名是否有效 - 不再查询adventure_names表，仅检查非空"""
    try:
        # 权限控制已通过users表的auth_ward字段在前端控制
        valid = request.name and len(request.name.strip()) > 0
        return ValidateAdventureNameResponse(valid=valid)
    except Exception as e:
        logger.error(f"验证冒险游戏用户名失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/start-adventure", response_model=StartAdventureResponse)
async def start_adventure(request: StartAdventureRequest):
    """开始或继续冒险游戏"""
    try:
        # 验证用户名（临时允许任何非空姓名）
        if not request.name or len(request.name.strip()) == 0:
            return StartAdventureResponse(
                success=False,
                message="用户名无效"
            )

        # 获取冒险游戏数据
        adventure = db_manager.get_adventure_by_id(request.adventure_id)
        if not adventure:
            return StartAdventureResponse(
                success=False,
                message="冒险游戏不存在"
            )

        script = adventure.get("script", {})
        entry_node = script.get("entry", "opening")
        nodes = script.get("nodes", {})
        opening = script.get("opening", {})
        initial_state = script.get("initial_state", {})
        max_score = _compute_adventure_max_score(nodes)

        game_mode = request.game_mode or "immersive"
        user_id = request.name.strip()

        # 检查是否已有后端存档
        existing_session = db_manager.get_adventure_session(user_id, request.adventure_id)
        has_completed_before = db_manager.check_adventure_completed(user_id, request.adventure_id)

        if existing_session and not existing_session.get("completed"):
            # 继续已有游戏
            current_node = existing_session.get("current_node", entry_node)
            node_data = nodes.get(current_node, {})
            state_variables_str = existing_session.get("state_variables", "{}")
            try:
                state_variables = json.loads(state_variables_str) if state_variables_str else initial_state or {}
            except:
                state_variables = initial_state or {}

            choices_history_str = existing_session.get("choices_history", "[]")
            visited_nodes_str = existing_session.get("visited_nodes", "[]")
            try:
                choices_history = json.loads(choices_history_str) if choices_history_str else []
                visited_nodes = json.loads(visited_nodes_str) if visited_nodes_str else []
            except:
                choices_history = []
                visited_nodes = [current_node]

            return StartAdventureResponse(
                success=True,
                current_node=current_node,
                node_data=node_data,
                opening_text=opening.get("text", ""),
                total_score=existing_session.get("total_score", 0),
                max_score=max_score,
                state_variables=state_variables,
                choices_history=choices_history,
                visited_nodes=visited_nodes,
                completed=False,
                message="继续上次游戏",
                game_mode=existing_session.get("game_mode", game_mode),
                has_completed_before=has_completed_before
            )

        # 开始新游戏
        current_node = entry_node
        node_data = nodes.get(current_node, {})
        state_variables = initial_state or {"day": 1, "hour": 0, "vitals": {}, "labs": {}, "flags": {}}

        return StartAdventureResponse(
            success=True,
            current_node=current_node,
            node_data=node_data,
            opening_text=opening.get("text", ""),
            total_score=0,
            max_score=max_score,
            state_variables=state_variables,
            choices_history=[],
            visited_nodes=[current_node],
            completed=False,
            message="新游戏开始",
            game_mode=game_mode,
            has_completed_before=has_completed_before
        )

    except Exception as e:
        logger.error(f"开始冒险游戏失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/adventure-action", response_model=AdventureActionResponse)
async def adventure_action(request: AdventureActionRequest):
    """处理冒险游戏动作"""
    try:
        # 获取冒险游戏数据
        adventure = db_manager.get_adventure_by_id(request.adventure_id)
        if not adventure:
            return AdventureActionResponse(
                success=False,
                current_node=request.current_node,
                message="冒险游戏不存在"
            )

        script = adventure.get("script", {})
        nodes = script.get("nodes", {})
        initial_state = script.get("initial_state", {})
        current_node_data = nodes.get(request.current_node, {})
        max_score = _compute_adventure_max_score(nodes)

        # 解析历史记录和状态
        try:
            choices_history = json.loads(request.choices_history) if request.choices_history else []
        except:
            choices_history = []
        try:
            visited_nodes = json.loads(request.visited_nodes) if request.visited_nodes else []
        except:
            visited_nodes = []
        try:
            existing_session = db_manager.get_adventure_session(request.staff_id or request.name, request.adventure_id)
            state_variables_str = existing_session.get("state_variables", "{}") if existing_session else "{}"
            state_variables = json.loads(state_variables_str) if state_variables_str else {}
        except:
            state_variables = {}

        if not state_variables:
            state_variables = initial_state or {"day": 1, "hour": 0, "vitals": {}, "labs": {}, "flags": {}}

        # 查找选择的选项
        choices = current_node_data.get("choices", [])
        selected_choice = None
        for choice in choices:
            if choice.get("code") == request.choice_code:
                selected_choice = choice
                break

        if not selected_choice:
            return AdventureActionResponse(
                success=False,
                current_node=request.current_node,
                message="无效的选择"
            )

        # 计算新分数
        choice_score = selected_choice.get("score", 0)
        new_total_score = request.total_score + choice_score

        # 应用选择效果
        effects = selected_choice.get("effects", {})
        state_variables = _apply_choice_effects(state_variables, effects)

        # 记录选择历史
        choice_record = {
            "node": request.current_node,
            "stage": current_node_data.get("stage", ""),
            "domain": current_node_data.get("domain", ""),
            "choice_code": request.choice_code,
            "choice_text": selected_choice.get("text", ""),
            "score": choice_score,
            "feedback": selected_choice.get("feedback", ""),
            "red_flags": selected_choice.get("red_flags", []),
            "to": selected_choice.get("to", "")
        }
        choices_history.append(choice_record)

        # 获取下一节点
        next_node = selected_choice.get("to", "")
        next_node_data = nodes.get(next_node, {})

        # 检查是否是结局
        is_completed = next_node_data.get("type") == "ending"
        ending_kind = next_node_data.get("ending_kind") if is_completed else None

        # 更新访问节点
        if next_node and next_node not in visited_nodes:
            visited_nodes.append(next_node)

        user_id = request.staff_id or request.name

        # 保存会话状态
        db_manager.save_adventure_session(
            user_id=user_id,
            adventure_id=request.adventure_id,
            current_node=next_node,
            total_score=new_total_score,
            max_score=max_score,
            choices_history=json.dumps(choices_history, ensure_ascii=False),
            visited_nodes=json.dumps(visited_nodes, ensure_ascii=False),
            state_variables=json.dumps(state_variables, ensure_ascii=False),
            game_mode=request.game_mode,
            completed=is_completed
        )

        # 如果完成，标记完成状态并保存结局信息
        if is_completed:
            db_manager.mark_adventure_completed(
                user_id=user_id,
                adventure_id=request.adventure_id,
                ending_kind=ending_kind or "neutral",
                total_score=new_total_score,
                max_score=max_score
            )

        # 构建选择结果
        choice_result = _make_choice_result(selected_choice, next_node, request.game_mode)

        return AdventureActionResponse(
            success=True,
            current_node=next_node,
            node_data=next_node_data,
            choice_result=choice_result,
            total_score=new_total_score,
            max_score=max_score,
            state_variables=state_variables,
            choices_history=choices_history,
            visited_nodes=visited_nodes,
            completed=is_completed,
            ending_kind=ending_kind,
            message="游戏继续" if not is_completed else "游戏结束",
            game_mode=request.game_mode
        )

    except Exception as e:
        logger.error(f"处理冒险游戏动作失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# 冒险游戏进度由后端 SQLite 持久化，同时前端 localStorage 作为缓存


@app.post("/api/save-adventure-session", response_model=AdventureSessionSaveResponse)
async def save_adventure_session(request: AdventureSessionSaveRequest):
    """显式保存冒险游戏会话状态"""
    try:
        user_id = request.staff_id or request.name
        success = db_manager.save_adventure_session(
            user_id=user_id,
            adventure_id=request.adventure_id,
            current_node=request.current_node,
            total_score=request.total_score,
            max_score=request.max_score,
            choices_history=request.choices_history,
            visited_nodes=request.visited_nodes,
            state_variables=request.state_variables,
            game_mode=request.game_mode,
            completed=request.completed
        )
        if success:
            return AdventureSessionSaveResponse(success=True, message="存档已保存")
        return AdventureSessionSaveResponse(success=False, message="存档失败")
    except Exception as e:
        logger.error(f"保存冒险会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/get-adventure-session/{user_id}/{adventure_id}", response_model=AdventureSessionResponse)
async def get_adventure_session(user_id: str, adventure_id: int):
    """获取指定用户的指定冒险的会话状态"""
    try:
        session = db_manager.get_adventure_session(user_id, adventure_id)
        if not session:
            return AdventureSessionResponse(success=True, exists=False, message="未找到存档")

        return AdventureSessionResponse(
            success=True,
            exists=True,
            session=AdventureRuntimeState(
                user_id=session.get("user_id", user_id),
                adventure_id=session.get("adventure_id", adventure_id),
                current_node=session.get("current_node", ""),
                total_score=session.get("total_score", 0),
                max_score=session.get("max_score", 0),
                choices_history=json.loads(session.get("choices_history", "[]") or "[]"),
                visited_nodes=json.loads(session.get("visited_nodes", "[]") or "[]"),
                state_variables=json.loads(session.get("state_variables", "{}") or "{}"),
                game_mode=session.get("game_mode", "immersive"),
                completed=bool(session.get("completed", 0)),
                updated_at=session.get("updated_at")
            ),
            message="读取存档成功"
        )
    except Exception as e:
        logger.error(f"获取冒险会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/end-adventure", response_model=EndAdventureResponse)
async def end_adventure(request: EndAdventureRequest):
    """结束冒险游戏并标记完成"""
    try:
        user_id = request.name
        session = db_manager.get_adventure_session(user_id, request.adventure_id)
        if not session:
            return EndAdventureResponse(success=False, message="未找到游戏记录")

        ending_kind = session.get("current_node", "neutral")
        total_score = session.get("total_score", 0)
        max_score = session.get("max_score", 0)

        db_manager.mark_adventure_completed(
            user_id=user_id,
            adventure_id=request.adventure_id,
            ending_kind=ending_kind,
            total_score=total_score,
            max_score=max_score
        )
        return EndAdventureResponse(success=True, message="游戏已结束")
    except Exception as e:
        logger.error(f"结束冒险游戏失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/check-adventure-completed", response_model=CheckAdventureCompletedResponse)
async def check_adventure_completed(request: CheckAdventureCompletedRequest):
    """检查用户是否已完成指定冒险"""
    try:
        completed = db_manager.check_adventure_completed(request.name, request.adventure_id)
        count = db_manager.get_adventure_completed_count(request.name, request.adventure_id)
        return CheckAdventureCompletedResponse(completed=completed, completed_count=count)
    except Exception as e:
        logger.error(f"检查冒险完成状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/get-adventure-history", response_model=GetAdventureHistoryResponse)
async def get_adventure_history(request: GetAdventureHistoryRequest):
    """获取用户最近一次冒险游戏历史"""
    try:
        session = db_manager.get_adventure_session(request.name, request.adventure_id)
        if not session:
            return GetAdventureHistoryResponse(exists=False)

        return GetAdventureHistoryResponse(
            exists=True,
            current_node=session.get("current_node"),
            total_score=session.get("total_score", 0),
            max_score=session.get("max_score", 0),
            state_variables=session.get("state_variables", "{}"),
            choices_history=session.get("choices_history", "[]"),
            visited_nodes=session.get("visited_nodes", "[]"),
            completed=bool(session.get("completed", 0)),
            game_mode=session.get("game_mode", "immersive")
        )
    except Exception as e:
        logger.error(f"获取冒险历史失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/adventure-evaluation", response_model=AdventureEvaluationResponse)
async def adventure_evaluation(request: AdventureEvaluationRequest):
    """生成冒险游戏的结构化评估报告"""
    try:
        user_id = request.staff_id or request.name

        # 若未提供 choices_history，则从数据库读取
        choices_history = None
        total_score = request.total_score
        max_score = request.max_score
        ending_kind = request.ending_kind

        if request.choices_history:
            try:
                choices_history = json.loads(request.choices_history)
            except:
                choices_history = None

        if choices_history is None:
            session = db_manager.get_adventure_session(user_id, request.adventure_id)
            if not session:
                return AdventureEvaluationResponse(success=False, message="未找到游戏记录")
            try:
                choices_history = json.loads(session.get("choices_history", "[]") or "[]")
            except:
                choices_history = []
            total_score = total_score if total_score is not None else session.get("total_score", 0)
            max_score = max_score if max_score is not None else session.get("max_score", 0)
            ending_kind = ending_kind or session.get("current_node", "neutral")

        if not choices_history:
            return AdventureEvaluationResponse(success=False, message="没有可评估的决策记录")

        # 尝试从 current_node 推断结局类型
        if ending_kind in ["good", "bad", "neutral"]:
            pass
        else:
            adventure = db_manager.get_adventure_by_id(request.adventure_id)
            if adventure:
                nodes = adventure.get("script", {}).get("nodes", {})
                ending_node = nodes.get(ending_kind, {})
                ending_kind = ending_node.get("ending_kind", "neutral")
            else:
                ending_kind = "neutral"

        result = ai_service.generate_adventure_evaluation(
            choices_history=choices_history,
            ending_kind=ending_kind,
            total_score=total_score or 0,
            max_score=max_score or 0
        )

        if result.get("success"):
            # 保存评估结果
            db_manager.save_adventure_evaluation(
                user_id=user_id,
                adventure_id=request.adventure_id,
                ending_kind=ending_kind,
                total_score=total_score or 0,
                max_score=max_score or 0,
                evaluation_json=json.dumps(result.get("evaluation"), ensure_ascii=False)
            )
            return AdventureEvaluationResponse(
                success=True,
                evaluation=result.get("evaluation"),
                message="评估生成成功"
            )
        else:
            return AdventureEvaluationResponse(
                success=False,
                raw_text=result.get("raw_text", ""),
                message=result.get("message", "评估生成失败")
            )
    except Exception as e:
        logger.error(f"生成冒险评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/reset-adventure")
async def reset_adventure(request: StartAdventureRequest):
    """重置冒险游戏进度"""
    try:
        # 验证用户名
        if not db_manager.validate_adventure_name(request.name):
            return {"success": False, "message": "用户名无效"}

        # 获取冒险游戏数据
        adventure = db_manager.get_adventure_by_id(request.adventure_id)
        if not adventure:
            return {"success": False, "message": "冒险游戏不存在"}

        script = adventure.get("script", {})
        entry_node = script.get("entry", "opening")
        nodes = script.get("nodes", {})
        node_data = nodes.get(entry_node, {})
        opening = script.get("opening", {})
        initial_state = script.get("initial_state", {})

        max_score = _compute_adventure_max_score(nodes)
        state_variables = initial_state or {"day": 1, "hour": 0, "vitals": {}, "labs": {}, "flags": {}}
        game_mode = request.game_mode or "immersive"

        # 重置后端存档
        user_id = request.name.strip()
        db_manager.save_adventure_session(
            user_id=user_id,
            adventure_id=request.adventure_id,
            current_node=entry_node,
            total_score=0,
            max_score=max_score,
            choices_history="[]",
            visited_nodes=f"[\"{entry_node}\"]",
            state_variables=json.dumps(state_variables, ensure_ascii=False),
            game_mode=game_mode,
            completed=False
        )

        return StartAdventureResponse(
            success=True,
            current_node=entry_node,
            node_data=node_data,
            opening_text=opening.get("text", ""),
            total_score=0,
            max_score=max_score,
            state_variables=state_variables,
            choices_history=[],
            visited_nodes=[entry_node],
            completed=False,
            message="游戏已重置",
            game_mode=game_mode,
            has_completed_before=db_manager.check_adventure_completed(user_id, request.adventure_id)
        )

    except Exception as e:
        logger.error(f"重置冒险游戏失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== 用户认证 API ====================

@app.post("/api/register", response_model=UserRegisterResponse)
async def register(request: UserRegisterRequest):
    """用户注册"""
    try:
        # 验证身份类型
        valid_personnel = ['高年资住院医', '博士后', '博士', '硕士', '基地规培生', '医学生', '主治医', '副主任医师', '主任医师', '其他']
        if request.personnel not in valid_personnel:
            return UserRegisterResponse(success=False, message=f"无效的身份类型，可选值: {', '.join(valid_personnel)}")

        success, message = db_manager.register_user(
            name=request.name,
            staff_id=request.staff_id,
            personnel=request.personnel,
            password=request.password
        )
        return UserRegisterResponse(success=success, message=message)
    except Exception as e:
        logger.error(f"用户注册失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/login", response_model=UserLoginResponse)
async def login(request: UserLoginRequest):
    """用户登录"""
    try:
        success, message, user_info = db_manager.login_user(
            staff_id=request.staff_id,
            password=request.password
        )
        return UserLoginResponse(success=success, message=message, user=user_info)
    except Exception as e:
        logger.error(f"用户登录失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== 门诊/急诊 病例编辑 API ====================

# --- 门诊 ---

@app.get("/api/outpatient-cases", response_model=VSPCaseListResponse)
async def get_outpatient_cases_for_edit():
    """获取所有门诊病例列表"""
    try:
        result = db_manager.get_outpatient_cases_for_edit()
        return VSPCaseListResponse(**result)
    except Exception as e:
        logger.error(f"获取门诊病例列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/outpatient-cases/{case_id}", response_model=VSPCaseDetailResponse)
async def get_outpatient_case_detail(case_id: int):
    """获取单个门诊病例详情"""
    try:
        case = db_manager.get_outpatient_case_detail(case_id)
        if case:
            return VSPCaseDetailResponse(success=True, case=case)
        else:
            return VSPCaseDetailResponse(success=False, message="病例不存在")
    except Exception as e:
        logger.error(f"获取门诊病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/outpatient-cases/{case_id}", response_model=UpdateVSPCaseResponse)
async def update_outpatient_case(case_id: int, request: UpdateVSPCaseRequest):
    """更新门诊病例信息"""
    try:
        success = db_manager.update_outpatient_case(case_id, {
            "case": request.case,
            "disease": request.disease,
            "key_info": request.key_info,
            "voice": request.voice,
            "fixed_prompt": request.fixed_prompt,
            "fixed_scoring": request.fixed_scoring
        })
        if success:
            return UpdateVSPCaseResponse(success=True, message="保存成功")
        else:
            return UpdateVSPCaseResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"更新门诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/outpatient-cases", response_model=CreateVSPCaseResponse)
async def create_outpatient_case(request: CreateVSPCaseRequest):
    """创建门诊病例"""
    try:
        new_id = db_manager.create_outpatient_case({
            "case": request.case,
            "disease": request.disease,
            "key_info": request.key_info,
            "voice": request.voice,
        })
        if new_id:
            return CreateVSPCaseResponse(success=True, message="创建成功", id=new_id)
        else:
            return CreateVSPCaseResponse(success=False, message="创建失败")
    except Exception as e:
        logger.error(f"创建门诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# --- 急诊 ---

@app.get("/api/emergency-cases", response_model=VSPCaseListResponse)
async def get_emergency_cases_for_edit():
    """获取所有急诊病例列表"""
    try:
        result = db_manager.get_emergency_cases_for_edit()
        return VSPCaseListResponse(**result)
    except Exception as e:
        logger.error(f"获取急诊病例列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-cases/{case_id}", response_model=VSPCaseDetailResponse)
async def get_emergency_case_detail(case_id: int):
    """获取单个急诊病例详情"""
    try:
        case = db_manager.get_emergency_case_detail(case_id)
        if case:
            return VSPCaseDetailResponse(success=True, case=case)
        else:
            return VSPCaseDetailResponse(success=False, message="病例不存在")
    except Exception as e:
        logger.error(f"获取急诊病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-cases/{case_id}", response_model=UpdateVSPCaseResponse)
async def update_emergency_case(case_id: int, request: UpdateVSPCaseRequest):
    """更新急诊病例信息"""
    try:
        success = db_manager.update_emergency_case(case_id, {
            "case": request.case,
            "disease": request.disease,
            "key_info": request.key_info,
            "voice": request.voice,
            "fixed_prompt": request.fixed_prompt,
            "fixed_scoring": request.fixed_scoring
        })
        if success:
            return UpdateVSPCaseResponse(success=True, message="保存成功")
        else:
            return UpdateVSPCaseResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"更新急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-cases", response_model=CreateVSPCaseResponse)
async def create_emergency_case(request: CreateVSPCaseRequest):
    """创建急诊病例"""
    try:
        new_id = db_manager.create_emergency_case({
            "case": request.case,
            "disease": request.disease,
            "key_info": request.key_info,
            "voice": request.voice,
        })
        if new_id:
            return CreateVSPCaseResponse(success=True, message="创建成功", id=new_id)
        else:
            return CreateVSPCaseResponse(success=False, message="创建失败")
    except Exception as e:
        logger.error(f"创建急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== Exam编辑 API ====================

@app.get("/api/exam-cases", response_model=ExamCaseListResponse)
async def get_exam_cases_for_edit():
    """获取所有Exam病例列表（用于编辑页面）"""
    try:
        result = db_manager.get_exam_cases_for_edit()
        return ExamCaseListResponse(**result)
    except Exception as e:
        logger.error(f"获取Exam病例列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/exam-cases/{case_id}", response_model=ExamCaseDetailResponse)
async def get_exam_case_detail(case_id: int):
    """获取单个Exam病例详情"""
    try:
        case = db_manager.get_exam_case_detail(case_id)
        if case:
            return ExamCaseDetailResponse(success=True, case=case)
        else:
            return ExamCaseDetailResponse(success=False, message="病例不存在")
    except Exception as e:
        logger.error(f"获取Exam病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/exam-cases/{case_id}", response_model=UpdateExamCaseResponse)
async def update_exam_case(case_id: int, request: UpdateExamCaseRequest):
    """更新Exam病例信息"""
    try:
        success = db_manager.update_exam_case(case_id, {
            "case": request.case,
            "disease": request.disease,
            "voice": request.voice
        })
        if success:
            return UpdateExamCaseResponse(success=True, message="保存成功")
        else:
            return UpdateExamCaseResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"更新Exam病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/exam-cases", response_model=CreateExamCaseResponse)
async def create_exam_case(request: CreateExamCaseRequest):
    """创建新Exam病例"""
    try:
        new_id = db_manager.create_exam_case({
            "case": request.case,
            "disease": request.disease,
            "voice": request.voice,
            "fixed_prompt": "",
            "fixed_scoring": ""
        })
        if new_id:
            return CreateExamCaseResponse(success=True, message="创建成功", id=new_id)
        else:
            return CreateExamCaseResponse(success=False, message="创建失败")
    except Exception as e:
        logger.error(f"创建Exam病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== Adventure编辑 API ====================

@app.get("/api/adventure-cases", response_model=AdventureCaseListResponse)
async def get_adventure_cases_for_edit():
    """获取所有Adventure列表（用于编辑页面）"""
    try:
        result = db_manager.get_adventure_cases_for_edit()
        return AdventureCaseListResponse(**result)
    except Exception as e:
        logger.error(f"获取Adventure列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/adventure-cases/{case_id}", response_model=AdventureCaseDetailResponse)
async def get_adventure_case_detail(case_id: int):
    """获取单个Adventure详情"""
    try:
        case = db_manager.get_adventure_case_detail(case_id)
        if case:
            return AdventureCaseDetailResponse(success=True, case=case)
        else:
            return AdventureCaseDetailResponse(success=False, message="Adventure不存在")
    except Exception as e:
        logger.error(f"获取Adventure详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/adventure-cases/{case_id}", response_model=UpdateAdventureCaseResponse)
async def update_adventure_case(case_id: int, request: UpdateAdventureCaseRequest):
    """更新Adventure信息"""
    try:
        success = db_manager.update_adventure_case(case_id, {
            "slug": request.slug,
            "title": request.title,
            "content_json": request.content_json,
            "status": request.status
        })
        if success:
            return UpdateAdventureCaseResponse(success=True, message="保存成功")
        else:
            return UpdateAdventureCaseResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"更新Adventure失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/adventure-cases", response_model=CreateAdventureCaseResponse)
async def create_adventure_case(request: CreateAdventureCaseRequest):
    """创建新Adventure"""
    try:
        new_id = db_manager.create_adventure_case({
            "slug": request.slug,
            "title": request.title,
            "content_json": request.content_json,
            "status": request.status
        })
        if new_id:
            return CreateAdventureCaseResponse(success=True, message="创建成功", id=new_id)
        else:
            return CreateAdventureCaseResponse(success=False, message="创建失败")
    except Exception as e:
        logger.error(f"创建Adventure失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== ADV AI生成 API ====================

@app.post("/api/adventure-cases/generate/step1", response_model=GenerateStep1Response)
async def generate_adventure_step1(request: GenerateStep1Request):
    """Step1: 从病例文本提取教学结构化内容"""
    try:
        logger.info("开始Step1生成：从病例提取知识点")
        result = adv_service.run_step1(request.case_text)
        return GenerateStep1Response(
            success=True,
            data=result.to_dict(),
            message="生成成功"
        )
    except Exception as e:
        logger.error(f"Step1生成失败: {e}")
        return GenerateStep1Response(
            success=False,
            message=f"生成失败: {str(e)}"
        )


@app.post("/api/adventure-cases/generate/step2", response_model=GenerateStep2Response)
async def generate_adventure_step2(request: GenerateStep2Request):
    """Step2: 从结构化数据生成完整剧本"""
    try:
        logger.info("开始Step2生成：生成节点图和完整剧本")
        result = adv_service.run_step2(request.structured_data)
        return GenerateStep2Response(
            success=True,
            data={
                "node_graph": result.node_graph,
                "full_script": result.full_script
            },
            message="生成成功"
        )
    except Exception as e:
        logger.error(f"Step2生成失败: {e}")
        return GenerateStep2Response(
            success=False,
            message=f"生成失败: {str(e)}"
        )


# ==================== 用户管理 API ====================

@app.get("/api/users", response_model=UserListResponse)
async def get_all_users():
    """获取所有用户列表"""
    try:
        result = db_manager.get_all_users()
        return UserListResponse(**result)
    except Exception as e:
        logger.error(f"获取用户列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/users/{user_id}", response_model=UserDetailResponse)
async def get_user_detail(user_id: int):
    """获取单个用户详情"""
    try:
        user = db_manager.get_user_detail_by_id(user_id)
        if user:
            return UserDetailResponse(success=True, user=user)
        else:
            return UserDetailResponse(success=False, message="用户不存在")
    except Exception as e:
        logger.error(f"获取用户详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/leaderboard", response_model=LeaderboardResponse)
async def get_leaderboard():
    """获取门诊能力排行榜"""
    try:
        entries = db_manager.get_leaderboard()
        return LeaderboardResponse(success=True, entries=entries)
    except Exception as e:
        logger.error(f"获取排行榜失败: {e}")
        return LeaderboardResponse(success=False, message=str(e))


@app.post("/api/users/{user_id}", response_model=UpdateUserResponse)
async def update_user(user_id: int, request: UpdateUserRequest):
    """更新用户信息"""
    try:
        success = db_manager.update_user(user_id, {
            "name": request.name,
            "staff_id": request.staff_id,
            "personnel": request.personnel,
            "password": request.password,
            "auth_outpatient": request.auth_outpatient,
            "auth_emergency": request.auth_emergency,
            "auth_ward": request.auth_ward,
            "auth_exam": request.auth_exam,
            "auth_VSP_edit": request.auth_VSP_edit,
            "auth_outpatient_edit": request.auth_outpatient_edit,
            "auth_emergency_edit": request.auth_emergency_edit,
            "auth_exam_edit": request.auth_exam_edit,
            "auth_ward_edit": request.auth_ward_edit,
            "auth_administrator": request.auth_administrator
        })
        if success:
            return UpdateUserResponse(success=True, message="保存成功")
        else:
            return UpdateUserResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"更新用户失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class ClearRecordsRequest(BaseModel):
    clear_outpatient: bool = True
    clear_emergency: bool = True

@app.post("/api/users/{user_id}/clear-records")
async def clear_user_records(user_id: int, request: ClearRecordsRequest):
    """清除用户的专科使用记录（支持按门诊/急诊分别清除）"""
    try:
        user = db_manager.get_user_detail_by_id(user_id)
        if not user:
            return {"success": False, "message": "用户不存在"}
        success = db_manager.clear_user_specialty_records(
            user["staff_id"],
            clear_outpatient=request.clear_outpatient,
            clear_emergency=request.clear_emergency,
        )
        if success:
            parts = []
            if request.clear_outpatient:
                parts.append("门诊")
            if request.clear_emergency:
                parts.append("急诊")
            label = "、".join(parts) if parts else "无"
            return {"success": True, "message": f"已清除该用户的{label}使用记录"}
        else:
            return {"success": False, "message": "清除失败"}
    except Exception as e:
        logger.error(f"清除用户记录失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ==================== 自适应门诊周 API ====================

@app.get("/api/case-templates", response_model=CaseTemplateListResponse)
async def get_case_templates(specialty: Optional[str] = None, department: Optional[str] = None):
    """获取病例模板列表，支持按专科和部门过滤"""
    try:
        templates = db_manager.get_case_templates(specialty=specialty, department=department)
        return CaseTemplateListResponse(templates=templates)
    except Exception as e:
        logger.error(f"获取病例模板失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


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

        templates = db_manager.get_case_templates(specialty=request.specialty, department='outpatient')
        if not templates:
            return CasePoolGenerateResponse(success=False, message=f"专科「{request.specialty}」暂无病例模板")

        import random
        count = min(max(1, request.count), 10)
        cases = []

        for i in range(count):
            template = None
            if request.template_id:
                template = db_manager.get_case_template_by_id(request.template_id)
            if not template:
                template = random.choice(templates)
            # 难度：随机（0/未指定）则每次随机 1-5
            if request.complexity and request.complexity > 0:
                complexity = max(1, min(request.complexity, 5))
            else:
                complexity = random.randint(1, 5)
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
                "generated_by": "admin",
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


@app.put("/api/case-pool/{pool_id}", response_model=CasePoolDetailResponse)
async def update_case_pool_route(pool_id: str, req: CasePoolUpdateRequest):
    """编辑病例池条目（不改变状态）"""
    try:
        result = db_manager.update_case_pool(pool_id, req)
        return CasePoolDetailResponse(success=result["success"], case=result["case"], message=result.get("message") or "")
    except Exception as e:
        logger.error(f"编辑病例池条目失败: {e}")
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


# ══════════════════════════════════════════════════════════════
# 急诊病例池管理 API
# ══════════════════════════════════════════════════════════════

@app.get("/api/emergency-case-pool", response_model=CasePoolListResponse)
async def get_emergency_case_pool(
    status: Optional[str] = None,
    specialty: Optional[str] = None,
    complexity: Optional[int] = None,
    page: int = 1,
    limit: int = 20
):
    """获取急诊病例池列表"""
    try:
        result = db_manager.get_case_pool_list(
            status=status, specialty=specialty,
            complexity=complexity, type_filter="emergency",
            page=page, limit=limit
        )
        return CasePoolListResponse(
            success=True,
            cases=result["items"],
            total=result["total"],
            message="获取成功"
        )
    except Exception as e:
        logger.error(f"获取急诊病例池失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-case-pool/{pool_id}", response_model=CasePoolDetailResponse)
async def get_emergency_case_pool_detail(pool_id: str):
    """获取急诊病例详情"""
    try:
        case = db_manager.get_case_pool_by_id(pool_id)
        if not case:
            return CasePoolDetailResponse(success=False, message="病例不存在")
        return CasePoolDetailResponse(success=True, case=case, message="获取成功")
    except Exception as e:
        logger.error(f"获取急诊病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-case-pool/generate", response_model=CasePoolGenerateResponse)
async def generate_emergency_pool_case(request: CasePoolGenerateRequest):
    """AI 生成急诊病例到急诊池"""
    try:
        import uuid

        templates = db_manager.get_case_templates(specialty=request.specialty, department='emergency')
        if not templates:
            return CasePoolGenerateResponse(success=False, message=f"专科「{request.specialty}」暂无病例模板")

        count = min(max(1, request.count), 5)
        complexity = max(1, min(request.complexity, 5))
        cases = []

        for i in range(count):
            import random
            template = None
            if request.template_id:
                template = db_manager.get_case_template_by_id(request.template_id)
            if not template:
                template = random.choice(templates)
            generated = await asyncio.to_thread(
                ai_service.generate_case_from_template,
                template, [], complexity
            )
            # 构建 emergency_data（AI 可能未返还时，用已有字段生成默认值）
            emg_data = generated.get("emergency_data")
            if not emg_data:
                emg_data = json.dumps({
                    "triage_info": {
                        "arrival_mode": "自行来院",
                        "initial_vitals": {
                            "bp": "120/80 mmHg",
                            "hr": "80 次/分",
                            "rr": "18 次/分",
                            "spo2": "98%",
                            "temp": "36.5°C",
                            "consciousness": "清醒"
                        },
                        "chief_complaint": generated.get("chief_complaint", ""),
                    },
                    "abcde_baseline": {
                        "airway": "气道通畅",
                        "breathing": "呼吸平稳",
                        "circulation": "循环稳定",
                        "disability": "GCS 15分",
                        "exposure": "皮肤无异常",
                    },
                    "instant_tests": [],
                    "delayed_tests": [],
                    "disposition_options": [
                        {"option": "门诊留观", "detail": "建议门诊留观治疗"},
                        {"option": "收住入院", "detail": "建议收入院进一步治疗"},
                        {"option": "回家随访", "detail": "病情稳定，可回家随访"},
                    ],
                }, ensure_ascii=False)

            pool_case = {
                "id": f"emergency_pool_{uuid.uuid4().hex[:16]}",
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
                "emergency_data": emg_data,
                "type": "emergency",
                "status": "pending_review",
                "review_comment": None,
                "reviewed_by": None,
                "reviewed_at": None,
                "generated_by": "admin",
            }
            db_manager.save_case_pool(pool_case)
            cases.append(pool_case)

        return CasePoolGenerateResponse(
            success=True,
            cases=cases,
            message=f"已生成 {len(cases)} 个急诊病例，等待审核"
        )
    except Exception as e:
        logger.error(f"生成急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.put("/api/emergency-case-pool/{pool_id}/review", response_model=CasePoolReviewResponse)
async def review_emergency_pool_case(pool_id: str, request: CasePoolReviewRequest):
    """审核急诊病例"""
    try:
        if request.status not in ("approved", "rejected"):
            return CasePoolReviewResponse(success=False, message="审核状态无效，必须为 approved 或 rejected")

        case = db_manager.get_case_pool_by_id(pool_id)
        if not case:
            return CasePoolReviewResponse(success=False, message="病例不存在")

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
        logger.error(f"审核急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-case-pool/batch-review", response_model=CasePoolBatchReviewResponse)
async def batch_review_emergency_pool_cases(request: CasePoolBatchReviewRequest):
    """批量审核急诊病例"""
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
        logger.error(f"批量审核急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.put("/api/emergency-case-pool/{pool_id}", response_model=CasePoolDetailResponse)
async def update_emergency_case_pool_route(pool_id: str, req: CasePoolUpdateRequest):
    """编辑急诊病例池条目"""
    try:
        result = db_manager.update_case_pool(pool_id, req)
        return CasePoolDetailResponse(success=result["success"], case=result["case"], message=result.get("message") or "")
    except Exception as e:
        logger.error(f"编辑急诊病例池条目失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/emergency-case-pool/{pool_id}", response_model=CasePoolDeleteResponse)
async def delete_emergency_pool_case(pool_id: str):
    """删除急诊病例"""
    try:
        success = db_manager.delete_case_pool(pool_id)
        if not success:
            return CasePoolDeleteResponse(success=False, message="删除失败")
        return CasePoolDeleteResponse(success=True, message="病例已删除")
    except Exception as e:
        logger.error(f"删除急诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))





@app.post("/api/populate-queue", response_model=PopulateQueueResponse)
@app.post("/api/populate-queue", response_model=PopulateQueueResponse)
async def populate_queue(request: PopulateQueueRequest):
    """一键获取4位患者（从已审核病例池取用）"""
    try:
        import uuid
        progress = db_manager.get_or_create_user_progress(request.user_id)
        specialty = request.specialty or "普通内科"

        # 从已审核病例池中取最多 4 个
        # 普通内科（含未选专科）可抽取所有科室病例
        fetch_specialty = "" if (not specialty or specialty == "普通内科") else specialty
        pool_cases = db_manager.get_approved_case_from_pool(specialty=fetch_specialty, limit=4)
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


@app.get("/api/progress/{user_id}", response_model=UserProgressResponse)
async def get_user_progress(user_id: str):
    """获取用户成长进度"""
    try:
        progress = db_manager.get_or_create_user_progress(user_id)
        return UserProgressResponse(success=True, progress=progress)
    except Exception as e:
        logger.error(f"获取用户进度失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/clinic-week/{user_id}", response_model=ClinicWeekResponse)
async def get_clinic_week(user_id: str):
    """获取门诊周状态"""
    try:
        week_state = db_manager.get_clinic_week_state(user_id)
        return ClinicWeekResponse(success=True, week_state=week_state)
    except Exception as e:
        logger.error(f"获取门诊周状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/generated-cases/{user_id}", response_model=GeneratedCasesResponse)
async def get_generated_cases(user_id: str, week: Optional[int] = None, day: Optional[int] = None, specialty: Optional[str] = None):
    """获取已生成的病例列表，支持按专科过滤"""
    try:
        cases = db_manager.get_generated_cases_by_user(user_id, week=week, day=day, specialty=specialty)
        return GeneratedCasesResponse(success=True, cases=cases)
    except Exception as e:
        logger.error(f"获取生成病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/schedule-next", response_model=ScheduleNextResponse)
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
        import uuid
        # 普通内科（含未选专科）可抽取所有科室病例
        fetch_specialty = "" if (not specialty or specialty == "普通内科") else specialty
        pool_cases = db_manager.get_approved_case_from_pool(specialty=fetch_specialty, limit=1)
        if not pool_cases:
            return ScheduleNextResponse(
                success=False,
                message="该专科暂无已审核病例，请联系管理员预先生成并审核病例",
                end_of_day=False
            )

        pool_case = pool_cases[0]
        new_id = f"gen_{uuid.uuid4().hex[:16]}"
        new_case = dict(pool_case)
        new_case["id"] = new_id
        new_case["user_id"] = request.user_id
        new_case["week"] = progress.get("current_week", 1)
        new_case["day"] = progress.get("current_day", 1)
        new_case["pool_id"] = pool_case["id"]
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


# ══════════════════════════════════════════════════════════════
# 急诊周排班 API
# ══════════════════════════════════════════════════════════════

@app.get("/api/emergency-progress/{user_id}", response_model=EmergencyProgressResponse)
async def get_emergency_progress(user_id: str):
    """获取急诊用户进度"""
    try:
        progress = db_manager.get_or_create_emergency_progress(user_id)
        return EmergencyProgressResponse(success=True, progress=progress)
    except Exception as e:
        logger.error(f"获取急诊进度失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-week/{user_id}", response_model=EmergencyWeekResponse)
async def get_emergency_week(user_id: str):
    """获取急诊周状态"""
    try:
        week_state = db_manager.get_emergency_week_state(user_id)
        return EmergencyWeekResponse(success=True, week_state=week_state)
    except Exception as e:
        logger.error(f"获取急诊周状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/emergency-populate-queue", response_model=EmergencyPopulateQueueResponse)
async def emergency_populate_queue(request: EmergencyPopulateQueueRequest):
    """急诊一键获取患者（从急诊已审核病例池）"""
    try:
        import uuid
        pool_cases = db_manager.get_approved_emergency_case_from_pool(limit=4)
        if not pool_cases:
            return EmergencyPopulateQueueResponse(
                success=False,
                message="急诊病例池暂无已审核病例，请联系管理员预先生成并审核病例"
            )

        cases = []
        for pool_case in pool_cases:
            new_id = f"emerg_{uuid.uuid4().hex[:16]}"
            new_case = dict(pool_case)
            new_case["id"] = new_id
            new_case["user_id"] = request.user_id
            new_case["week"] = request.week
            new_case["day"] = request.day
            new_case["pool_id"] = pool_case["id"]
            for key in ("status", "review_comment", "reviewed_by", "reviewed_at", "generated_by", "created_at"):
                new_case.pop(key, None)
            # 确保 emergency_data 不为空（兼容池中旧数据）
            new_case = _ensure_emergency_data(new_case)
            db_manager.save_generated_case(new_case)
            cases.append(new_case)

        # 更新急诊周状态
        week_state = db_manager.get_emergency_week_state(request.user_id)
        day_key = str(request.day)
        if day_key not in week_state["daily_patients"]:
            week_state["daily_patients"][day_key] = []
        week_state["daily_patients"][day_key] = [c["id"] for c in cases]
        db_manager.update_emergency_week_state(request.user_id, week_state)

        msg = f"已获取{len(cases)}位急诊患者"
        if len(cases) < 4:
            msg += f"（池中已审核病例不足，仅取到{len(cases)}位）"
        return EmergencyPopulateQueueResponse(success=True, cases=cases, message=msg)
    except Exception as e:
        logger.error(f"急诊批量获取队列失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def _ensure_emergency_data(case: dict) -> dict:
    """确保病例包含 emergency_data（兼容旧数据 / AI 未返还的情况）。

    若 emergency_data 为空或缺少 triage_info，则基于病例已有字段生成默认值。
    返回时统一为 JSON 字符串以便存储与前端解析。
    """
    if not isinstance(case, dict):
        return case
    emg = case.get("emergency_data")
    ed_dict: dict = {}
    if isinstance(emg, str) and emg.strip():
        try:
            ed_dict = json.loads(emg)
        except (json.JSONDecodeError, TypeError):
            ed_dict = {}
    elif isinstance(emg, dict):
        ed_dict = emg

    if not ed_dict or not ed_dict.get("triage_info"):
        ed_dict = {
            "triage_info": {
                "arrival_mode": "120送入",
                "initial_vitals": {
                    "bp": "120/80 mmHg",
                    "hr": "80 次/分",
                    "rr": "18 次/分",
                    "spo2": "98%",
                    "temp": "36.5°C",
                    "consciousness": "清醒",
                },
                "chief_complaint": case.get("chief_complaint", ""),
            },
            "golden_time": {
                "event": "黄金救治时间窗",
                "window_minutes": 90,
                "penalty_per_minute": 0.5,
            },
            "abcde_baseline": {
                "airway": "气道通畅",
                "breathing": "呼吸平稳",
                "circulation": "循环稳定",
                "disability": "GCS 15分",
                "exposure": "皮肤无异常",
            },
            "instant_tests": [],
            "delayed_tests": [],
            "disposition_options": [
                {"id": "disp_1", "label": "门诊留观", "detail": "建议门诊留观治疗"},
                {"id": "disp_2", "label": "收住入院", "detail": "建议收入院进一步治疗"},
                {"id": "disp_3", "label": "回家随访", "detail": "病情稳定，可回家随访"},
            ],
        }
    # 统一 disposition_options 结构为前端所需的 {id, label, detail}
    ed_dict["disposition_options"] = _normalize_disposition_options(ed_dict.get("disposition_options"))
    # 确保 golden_time 存在（用于前端倒计时展示）
    if not ed_dict.get("golden_time"):
        ed_dict["golden_time"] = {
            "event": "黄金救治时间窗",
            "window_minutes": 90,
            "penalty_per_minute": 0.5,
        }
    case["emergency_data"] = json.dumps(ed_dict, ensure_ascii=False)
    return case


def _normalize_disposition_options(raw) -> list:
    """将 disposition_options 统一为 {id, label, detail} 结构。

    兼容 AI 生成的 {option, detail} 与已有的 {id, label} 两种格式，
    供前端 DispositionSelector 使用（其读取 opt.id / opt.label）。
    """
    if not isinstance(raw, list):
        return []
    out = []
    for i, o in enumerate(raw):
        if isinstance(o, dict):
            label = o.get("label") or o.get("option") or o.get("name") or ""
            opt_id = o.get("id") or f"disp_{i + 1}"
            detail = o.get("detail") or o.get("description") or ""
            out.append({"id": opt_id, "label": label, "detail": detail})
        elif isinstance(o, str):
            out.append({"id": f"disp_{i + 1}", "label": o, "detail": ""})
    return out


@app.post("/api/emergency-schedule-next", response_model=EmergencyScheduleNextResponse)
async def emergency_schedule_next(request: EmergencyScheduleNextRequest):
    """急诊调度下一位患者"""
    try:
        progress = db_manager.get_or_create_emergency_progress(request.user_id)
        week_state = db_manager.get_emergency_week_state(request.user_id)
        day_key = str(progress.get("current_day", 1))
        daily_patients = week_state.get("daily_patients", {})
        completed_patients = week_state.get("completed_patients", [])

        # 当天患者列表
        today_patients = daily_patients.get(day_key, [])
        if isinstance(today_patients, dict):
            today_patients = [pid for sub in today_patients.values() for pid in sub]

        # 过滤已完成的
        active = [pid for pid in today_patients if pid not in completed_patients]

        if not active:
            return EmergencyScheduleNextResponse(
                success=False, message="当天所有患者已完成", end_of_day=True
            )

        next_patient_id = active[0]

        # 检查是否有未完成会话
        session_data = db_manager.execute_query(
            """SELECT session_id FROM emergency_sessions
               WHERE user_id = :user_id AND case_id = :case_id AND is_active = 1""",
            {"user_id": request.user_id, "case_id": next_patient_id},
            fetch_one=True
        )

        # 获取病例
        case = db_manager.get_generated_case(next_patient_id)
        if not case:
            return EmergencyScheduleNextResponse(
                success=False, message="病例数据不存在", end_of_day=False
            )

        # 确保 emergency_data 不为空（兼容旧数据 / AI 未返还），并写回以便后续读取一致
        case = _ensure_emergency_data(case)
        try:
            db_manager.execute_write(
                "UPDATE generated_cases SET emergency_data = :ed WHERE id = :id",
                {"ed": case["emergency_data"], "id": next_patient_id},
            )
        except Exception as _ed_err:
            logger.warning(f"写回 emergency_data 失败（不影响本次返回）: {_ed_err}")

        # 更新索引
        current_idx = today_patients.index(next_patient_id)
        week_state["current_patient_index"] = current_idx
        db_manager.update_emergency_week_state(request.user_id, week_state)

        return EmergencyScheduleNextResponse(
            success=True, case=case,
            message="恢复未完成的急诊问诊" if session_data else "下一位急诊患者已就绪",
            has_active_session=session_data is not None,
            active_session_id=session_data["session_id"] if session_data else None
        )
    except Exception as e:
        logger.error(f"急诊调度下一位病人失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/complete-patient", response_model=CompletePatientResponse)
async def complete_patient(request: CompletePatientRequest):
    """标记病人问诊完成"""
    try:
        week_state = db_manager.get_clinic_week_state(request.user_id)
        completed = week_state.get("completed_patients", [])
        is_newly_completed = request.patient_id not in completed
        if is_newly_completed:
            completed.append(request.patient_id)
            week_state["completed_patients"] = completed
            db_manager.update_clinic_week_state(request.user_id, week_state)
            # 累加完成次数和难度分
            case = db_manager.get_generated_case(request.patient_id)
            difficulty = case.get("diagnostic_complexity", 1) if case else 1
            progress = db_manager.get_or_create_user_progress(request.user_id)
            progress["completed_count"] = progress.get("completed_count", 0) + 1
            progress["total_difficulty"] = progress.get("total_difficulty", 0) + difficulty
            db_manager.update_user_progress(request.user_id, progress)
        # 同时结束会话状态
        db_manager.end_outpatient_session(request.user_id, request.patient_id)
        return CompletePatientResponse(success=True, message="已标记完成")
    except Exception as e:
        logger.error(f"标记完成失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/uncomplete-patient", response_model=UncompletePatientResponse)
async def uncomplete_patient(request: UncompletePatientRequest):
    """将已完成的病人恢复为未完成状态（重新开始问诊时调用）"""
    try:
        week_state = db_manager.get_clinic_week_state(request.user_id)
        completed = week_state.get("completed_patients", [])
        if request.patient_id in completed:
            completed.remove(request.patient_id)
            week_state["completed_patients"] = completed
            db_manager.update_clinic_week_state(request.user_id, week_state)
            # 递减完成次数和难度分
            case = db_manager.get_generated_case(request.patient_id)
            difficulty = case.get("diagnostic_complexity", 1) if case else 1
            progress = db_manager.get_or_create_user_progress(request.user_id)
            progress["completed_count"] = max(0, progress.get("completed_count", 0) - 1)
            progress["total_difficulty"] = max(0, progress.get("total_difficulty", 0) - difficulty)
            db_manager.update_user_progress(request.user_id, progress)
        return UncompletePatientResponse(success=True, message="已恢复为未完成")
    except Exception as e:
        logger.error(f"恢复未完成状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-outpatient-session", response_model=SaveOutpatientSessionResponse)
async def save_outpatient_session(request: SaveOutpatientSessionRequest):
    """保存门诊会话状态（对话历史）"""
    try:
        db_manager.save_outpatient_session(
            user_id=request.user_id,
            patient_id=request.patient_id,
            session_id=request.session_id,
            messages=json.dumps(request.messages),
            is_active=1
        )
        return SaveOutpatientSessionResponse(success=True, message="会话状态已保存")
    except Exception as e:
        logger.error(f"保存会话状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/outpatient-session/{user_id}/{patient_id}", response_model=GetOutpatientSessionResponse)
async def get_outpatient_session(user_id: str, patient_id: str):
    """获取指定病人的活跃门诊会话"""
    try:
        session_data = db_manager.get_outpatient_session(user_id, patient_id)
        if not session_data:
            return GetOutpatientSessionResponse(success=False, message="没有找到活跃会话")
        messages = json.loads(session_data.get("messages", "[]"))
        return GetOutpatientSessionResponse(
            success=True,
            session_id=session_data.get("session_id"),
            messages=messages,
            message="找到活跃会话"
        )
    except Exception as e:
        logger.error(f"获取会话状态失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-outpatient-record", response_model=SaveOutpatientRecordResponse)
async def save_outpatient_record(request: SaveOutpatientRecordRequest):
    """保存门诊病历"""
    try:
        ok = db_manager.save_outpatient_record(
            user_id=request.user_id,
            patient_id=request.patient_id,
            record=request.record.model_dump()
        )
        if ok:
            return SaveOutpatientRecordResponse(success=True, message="病历已保存")
        else:
            logger.error(f"保存病历到数据库失败: user_id={request.user_id}, patient_id={request.patient_id}")
            return SaveOutpatientRecordResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"保存门诊病历异常: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/outpatient-record/{user_id}/{patient_id}", response_model=GetOutpatientRecordResponse)
async def get_outpatient_record(user_id: str, patient_id: str):
    """获取指定病人的门诊病历"""
    try:
        record_data = db_manager.get_outpatient_record(user_id, patient_id)
        if not record_data:
            return GetOutpatientRecordResponse(success=False, message="没有找到病历")
        from models import OutpatientRecordData
        return GetOutpatientRecordResponse(
            success=True,
            record=OutpatientRecordData(
                chief_complaint=record_data.get("chief_complaint", ""),
                present_illness=record_data.get("present_illness", ""),
                past_history=record_data.get("past_history", ""),
                physical_exam=record_data.get("physical_exam", ""),
                auxiliary_exam=record_data.get("auxiliary_exam", ""),
                diagnosis=record_data.get("diagnosis", ""),
                orders_medication=record_data.get("orders_medication", ""),
                orders_exam=record_data.get("orders_exam", ""),
                orders_advice=record_data.get("orders_advice", ""),
            ),
            message="找到病历"
        )
    except Exception as e:
        logger.error(f"获取门诊病历失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-outpatient-evaluation", response_model=SaveHistoryResponse)
async def save_outpatient_evaluation(request: SaveOutpatientEvaluationRequest):
    """保存门诊评估反馈"""
    try:
        import json
        db_manager.save_outpatient_evaluation(
            request.user_id,
            request.patient_id,
            json.dumps(request.evaluation, ensure_ascii=False)
        )
        return SaveHistoryResponse(success=True, message="评估已保存")
    except Exception as e:
        logger.error(f"保存评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/outpatient-evaluation/{user_id}/{patient_id}", response_model=GetOutpatientEvaluationResponse)
async def get_outpatient_evaluation(user_id: str, patient_id: str):
    """获取指定病人的门诊评估反馈"""
    try:
        data = db_manager.get_outpatient_evaluation(user_id, patient_id)
        if not data:
            return GetOutpatientEvaluationResponse(success=False, message="未找到评估")
        return GetOutpatientEvaluationResponse(success=True, evaluation=data["evaluation"], message="评估已获取")
    except Exception as e:
        logger.error(f"获取评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/save-emergency-evaluation", response_model=SaveHistoryResponse)
async def save_emergency_evaluation(request: SaveEmergencyEvaluationRequest):
    """保存急诊评估反馈"""
    try:
        import json
        db_manager.save_emergency_evaluation(
            request.user_id,
            request.case_id,
            json.dumps(request.evaluation, ensure_ascii=False)
        )
        return SaveHistoryResponse(success=True, message="急诊评估已保存")
    except Exception as e:
        logger.error(f"保存急诊评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emergency-evaluation/{user_id}/{case_id}", response_model=GetEmergencyEvaluationResponse)
async def get_emergency_evaluation(user_id: str, case_id: str):
    """获取指定病例的急诊评估反馈"""
    try:
        data = db_manager.get_emergency_evaluation(user_id, case_id)
        if not data:
            return GetEmergencyEvaluationResponse(success=False, message="未找到评估")
        return GetEmergencyEvaluationResponse(success=True, evaluation=data["evaluation"], message="评估已获取")
    except Exception as e:
        logger.error(f"获取急诊评估失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/regional-exam", response_model=GenerateRegionalExamResponse)
async def get_regional_exam(request: GenerateRegionalExamRequest):
    """获取病例的结构化区域查体数据（直接从DB读取）"""
    try:
        gen_case = db_manager.get_generated_case(request.case_id)
        if not gen_case:
            return GenerateRegionalExamResponse(success=False, message="病例不存在")

        existing = gen_case.get("regional_exam")
        if existing:
            try:
                regional_exam = json.loads(existing) if isinstance(existing, str) else existing
                return GenerateRegionalExamResponse(success=True, regional_exam=regional_exam)
            except (json.JSONDecodeError, TypeError):
                pass

        return GenerateRegionalExamResponse(success=False, message="该病例暂无体格检查数据")
    except Exception as e:
        logger.error(f"获取区域查体数据失败: {e}")
        return GenerateRegionalExamResponse(success=False, message=str(e))


@app.post("/api/structured-auxiliary-exam", response_model=GetStructuredAuxiliaryExamResponse)
async def get_structured_auxiliary_exam(request: GetStructuredAuxiliaryExamRequest):
    """获取病例的结构化检查检验数据（直接从DB读取）"""
    try:
        gen_case = db_manager.get_generated_case(request.case_id)
        if not gen_case:
            return GetStructuredAuxiliaryExamResponse(success=False, message="病例不存在")

        existing = gen_case.get("structured_auxiliary_exam")
        if existing:
            try:
                structured_auxiliary_exam = json.loads(existing) if isinstance(existing, str) else existing
                return GetStructuredAuxiliaryExamResponse(success=True, structured_auxiliary_exam=structured_auxiliary_exam)
            except (json.JSONDecodeError, TypeError):
                pass

        return GetStructuredAuxiliaryExamResponse(success=False, message="该病例暂无检查检验数据")
    except Exception as e:
        logger.error(f"获取检查检验数据失败: {e}")
        return GetStructuredAuxiliaryExamResponse(success=False, message=str(e))


@app.post("/api/resume-session", response_model=StartSessionResponse)
async def resume_session(request: ResumeSessionRequest):
    """恢复之前的问诊会话"""
    try:
        session_data = db_manager.get_outpatient_session(request.user_id, request.patient_id)
        if not session_data:
            return StartSessionResponse(success=False, session_id="", message="没有找到可恢复的会话")

        case = db_manager.get_generated_case(request.patient_id)
        if not case:
            return StartSessionResponse(success=False, session_id="", message="病例不存在")

        session_id = str(uuid.uuid4())

        enhanced_prompt = enhance_with_pediatric_mode(
            case["prompt"],
            case.get("case", ""),
            patient_name=case.get("patient_name", "")
        )

        ai_service.start_session(session_id, enhanced_prompt, case_info=case)

        previous_messages = json.loads(session_data.get("messages", "[]"))
        if previous_messages:
            history_msgs = [m for m in previous_messages if m.get("role") in ("user", "assistant")]
            ai_service.dialog_histories[session_id].extend(history_msgs)
            logger.info(f"恢复会话 {session_id}，历史消息数: {len(history_msgs)}")

        sessions[session_id] = {
            "name": request.user_name,
            "case_id": request.patient_id,
            "case_name": case.get("patient_name", ""),
            "voice": case.get("voice", "longxiaoxia_v2"),
            "scoring": case.get("scoring", ""),
            "ended": False
        }

        db_manager.save_outpatient_session(
            request.user_id, request.patient_id, session_id,
            json.dumps(previous_messages), is_active=1
        )

        logger.info(f"会话恢复: {session_id}, 用户: {request.user_name}, 病例: {case.get('patient_name', '')}")

        return StartSessionResponse(
            success=True,
            session_id=session_id,
            message="会话恢复成功"
        )
    except Exception as e:
        logger.error(f"恢复会话失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/update-progress", response_model=UpdateProgressResponse)
async def update_progress(request: UpdateProgressRequest):
    """更新用户成长进度（问诊结束后调用）"""
    try:
        progress = db_manager.get_or_create_user_progress(request.user_id)

        # 指数滑动平均更新四维雷达图
        old_radar = progress.get("competency_radar", {})
        new_scores = request.session_scores

        updated_radar = {}
        for key in ["history_taking", "diagnosis", "communication", "efficiency"]:
            old_val = old_radar.get(key, 0.0)
            new_val = new_scores.get(key, old_val)
            updated_radar[key] = old_val * 0.7 + new_val * 0.3

        progress["competency_radar"] = updated_radar

        # 指数滑动平均更新六维雷达图
        old_domain = progress.get("domain_radar", {})
        new_domain = request.domain_scores
        if new_domain:
            updated_domain = {}
            for key in ["history_taking", "physical_exam", "auxiliary_exam", "diagnosis", "record_writing", "communication"]:
                old_val = old_domain.get(key, 0.0)
                new_val = new_domain.get(key, old_val)
                updated_domain[key] = old_val * 0.7 + new_val * 0.3
            progress["domain_radar"] = updated_domain

        # 更新薄弱标签
        existing_weak = set(progress.get("weak_tags", []))
        new_weak = set(request.weak_tags)
        merged_weak = list(existing_weak | new_weak)[:5]
        progress["weak_tags"] = merged_weak

        # 更新周分数（基于六维平均分，如果存在；否则用四维）
        weekly_scores = progress.get("weekly_scores", [])
        if new_domain:
            avg_score = sum(new_domain.values()) / len(new_domain) if new_domain else 0
        else:
            avg_score = sum(new_scores.values()) / len(new_scores) if new_scores else 0
        weekly_scores.append(avg_score)
        progress["weekly_scores"] = weekly_scores

        # 检查是否完成本周（5天）
        week_state = db_manager.get_clinic_week_state(request.user_id)
        completed_patients = week_state.get("completed_patients", [])
        completed = len(completed_patients)
        current_day = progress.get("current_day", 1)

        # 计算当天完成的病例数
        day_data = week_state.get("daily_patients", {}).get(str(current_day), {})
        today_patient_ids = set()
        if isinstance(day_data, list):
            today_patient_ids = set(day_data)
        else:
            for v in day_data.values():
                if isinstance(v, list):
                    today_patient_ids.update(v)
        today_completed = len([pid for pid in completed_patients if pid in today_patient_ids])

        # 当天完成 >= 1 即可解锁下一天
        if today_completed >= 1:
            if current_day < 5:
                progress["current_day"] = current_day + 1
            elif current_day == 5:
                progress["current_day"] = 6  # 周总结

        # 完成一周（5天，每天至少完成1例）后，无论成绩如何均进入下一周
        if current_day >= 6:  # 已到周总结，说明5天均已完成
            progress["unlocked_complexity"] = min(progress.get("unlocked_complexity", 1) + 1, 5)
            progress["current_week"] = progress.get("current_week", 1) + 1
            progress["current_day"] = 1
            # 重置周状态，进入下一周
            db_manager.update_clinic_week_state(request.user_id, {
                "user_id": request.user_id,
                "week_number": progress["current_week"],
                "daily_patients": {},
                "completed_patients": [],
                "current_patient_index": 0
            })

        # 保存进度
        db_manager.update_user_progress(request.user_id, progress)

        return UpdateProgressResponse(success=True, progress=progress, message="进度更新成功")
    except Exception as e:
        logger.error(f"更新进度失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
