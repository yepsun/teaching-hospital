from pydantic import BaseModel, field_validator
from typing import List, Optional, Dict, Any, Literal, Union
import json

class Case(BaseModel):
    id: int
    name: str
    patient_name: Optional[str] = None
    gender: Optional[str] = None
    age: Optional[int] = None
    description: Optional[str] = None
    prompt: str
    scoring: str
    voice: str
    avatar: Optional[str] = None
    department: Optional[str] = 'outpatient'

class CasesResponse(BaseModel):
    cases: List[Case]
    valid_names: Optional[List[str]] = None  # 已弃用，保留兼容

class Exam(BaseModel):
    id: int
    name: str
    prompt: str
    scoring: str
    voice: str

class ExamsResponse(BaseModel):
    exams: List[Exam]
    valid_names: Optional[List[str]] = None  # 已弃用，保留兼容

class StartSessionRequest(BaseModel):
    name: str
    case_id: str
    mode: Literal['outpatient', 'emergency'] = 'outpatient'

class StartSessionResponse(BaseModel):
    success: bool
    session_id: str
    message: str

class StartExamSessionRequest(BaseModel):
    name: str
    staff_id: str
    exam_id: int

class StartExamSessionResponse(BaseModel):
    success: bool
    session_id: str
    message: str

class ChatRequest(BaseModel):
    session_id: str
    message: str
    enable_voice: bool = False

class ChatResponse(BaseModel):
    type: str  # "sentence", "complete", "error"
    content: str

class EndSessionRequest(BaseModel):
    session_id: str

class EndSessionResponse(BaseModel):
    success: bool
    dialog_history: List[Dict[str, Any]]
    message: str

class CriticalActionState(BaseModel):
    triggered_at: int
    completed: bool
    completed_at: Optional[int] = None
    missed: bool


class EvaluationRequest(BaseModel):
    session_id: str
    scoring_prompt: str
    body_exam_selections: Optional[List[str]] = None
    auxiliary_exam_selections: Optional[List[str]] = None
    outpatient_record: Optional[Dict[str, Any]] = None
    conversation_log: Optional[List[Dict[str, Any]]] = None
    timeline_events: Optional[List[Dict[str, Any]]] = None
    critical_action_states: Optional[Dict[str, CriticalActionState]] = None

class EvaluationResponse(BaseModel):
    success: bool
    result: str

# ── Structured evaluation (medkit_new-style) ──────────────────────────

class DomainScore(BaseModel):
    raw: float
    max: float
    verdict: str  # met / partially-met / missed

class CriterionResult(BaseModel):
    criterion_id: str
    label: str
    verdict: str
    evidence: str

class SafetyBreach(BaseModel):
    severity: str  # critical / major / minor
    description: str

class StructuredEvaluation(BaseModel):
    global_rating: str  # 优秀|良好|合格|边缘|不及格
    domain_scores: Dict[str, DomainScore]
    criteria: Optional[List[CriterionResult]] = None
    safety_breach: Optional[SafetyBreach] = None
    highlights: List[str]
    improvements: List[str]
    narrative: str

class StructuredEvaluationResponse(BaseModel):
    success: bool
    evaluation: Optional[StructuredEvaluation] = None
    raw_text: Optional[str] = None  # fallback free-text
    message: str = ""

class EmergencyActionFeedbackRequest(BaseModel):
    session_id: str
    action_text: str
    elapsed_minutes: int

class EmergencyActionFeedbackResponse(BaseModel):
    success: bool
    feedback: str = ""
    message: str = ""
    vitals_update: Optional[Dict[str, Any]] = None

class SaveHistoryRequest(BaseModel):
    name: str
    staff_id: str
    case_idx: str
    dialog: str
    result: str

class SaveHistoryResponse(BaseModel):
    success: bool
    message: str

class SaveExamHistoryRequest(BaseModel):
    name: str
    staff_id: str
    exam_idx: str
    dialog: str
    result: str

class SaveExamHistoryResponse(BaseModel):
    success: bool
    message: str

class ValidateNameRequest(BaseModel):
    name: str

class ValidateNameResponse(BaseModel):
    valid: bool

class ValidateExamNameRequest(BaseModel):
    name: str

class ValidateExamNameResponse(BaseModel):
    valid: bool

class AppendMessageRequest(BaseModel):
    session_id: str
    role: Literal['assistant', 'user', 'system']
    content: str

class AppendMessageResponse(BaseModel):
    success: bool
    message: str = ""

# ==================== 冒险游戏模型 ====================

class Adventure(BaseModel):
    id: int
    name: str
    description: str
    script: Dict[str, Any]
    slug: Optional[str] = None

class AdventuresResponse(BaseModel):
    adventures: List[Adventure]
    valid_names: Optional[List[str]] = None  # 已弃用，保留兼容

class StartAdventureRequest(BaseModel):
    name: str
    adventure_id: int
    game_mode: Literal["immersive", "scoring"] = "immersive"  # "immersive" 沉浸模式, "scoring" 评分模式

class StartAdventureResponse(BaseModel):
    success: bool
    current_node: str = ""
    node_data: Optional[Dict[str, Any]] = None
    opening_text: Optional[str] = ""
    total_score: int = 0
    max_score: int = 0
    state_variables: Optional[Dict[str, Any]] = None
    choices_history: Optional[List[Dict]] = None
    visited_nodes: Optional[List[str]] = None
    completed: bool = False
    message: str = ""
    game_mode: Literal["immersive", "scoring"] = "immersive"  # "immersive" 沉浸模式, "scoring" 评分模式
    has_completed_before: bool = False  # 是否之前已完成过该病例

class AdventureActionRequest(BaseModel):
    name: str  # 用户真实姓名
    staff_id: str  # 用户工号
    adventure_id: int
    choice_code: str
    current_node: str
    total_score: int = 0
    choices_history: Optional[str] = ""
    visited_nodes: Optional[str] = ""
    game_mode: Literal["immersive", "scoring"] = "immersive"  # "immersive" 沉浸模式, "scoring" 评分模式

class ChoiceResult(BaseModel):
    code: str
    text: str
    score: int
    feedback: str
    red_flags: List[str]
    next_node: str

class AdventureActionResponse(BaseModel):
    success: bool
    current_node: str
    node_data: Optional[Dict[str, Any]] = None
    choice_result: Optional[ChoiceResult] = None
    total_score: int = 0
    max_score: int = 0  # 满分
    state_variables: Optional[Dict[str, Any]] = None
    choices_history: Optional[List[Dict]] = None
    visited_nodes: Optional[List[str]] = None
    completed: bool = False
    ending_kind: Optional[str] = None
    message: str
    game_mode: Literal["immersive", "scoring"] = "immersive"  # "immersive" 沉浸模式, "scoring" 评分模式

class SaveAdventureRequest(BaseModel):
    name: str  # 用户真实姓名
    staff_id: str  # 用户工号
    adventure_id: int
    current_node: str
    total_score: int = 0
    max_score: int = 0
    choices_history: str = ""
    visited_nodes: str = ""
    state_variables: str = "{}"
    completed: bool = False
    game_mode: Literal["immersive", "scoring"] = "immersive"  # "immersive" 沉浸模式, "scoring" 评分模式

class SaveAdventureResponse(BaseModel):
    success: bool
    message: str

class EndAdventureRequest(BaseModel):
    name: str
    adventure_id: int

class EndAdventureResponse(BaseModel):
    success: bool
    message: str

class ValidateAdventureNameRequest(BaseModel):
    name: str

class ValidateAdventureNameResponse(BaseModel):
    valid: bool

class GetAdventureHistoryRequest(BaseModel):
    name: str
    adventure_id: int

class GetAdventureHistoryResponse(BaseModel):
    exists: bool
    current_node: Optional[str] = None
    total_score: Optional[int] = 0
    max_score: Optional[int] = 0
    state_variables: Optional[str] = "{}"
    choices_history: Optional[str] = ""
    visited_nodes: Optional[str] = ""
    completed: Optional[bool] = False
    game_mode: Optional[Literal["immersive", "scoring"]] = "immersive"  # "immersive" 沉浸模式, "scoring" 评分模式

class CheckAdventureCompletedRequest(BaseModel):
    name: str
    adventure_id: int

class CheckAdventureCompletedResponse(BaseModel):
    completed: bool
    completed_count: int = 0  # 完成次数

class AdventureSaveRecord(BaseModel):
    adventure_slug: str
    status: str
    created_at: str

class GetRecentAdventureSavesRequest(BaseModel):
    name: str

class GetRecentAdventureSavesResponse(BaseModel):
    records: List[AdventureSaveRecord]

# ── Adventure runtime state (v2 text-adventure) ─────────────────────────

class AdventureRuntimeState(BaseModel):
    """冒险游戏运行时状态，用于后端持久化"""
    user_id: str
    adventure_id: int
    current_node: str
    total_score: int = 0
    max_score: int = 0
    choices_history: List[Dict[str, Any]] = []
    visited_nodes: List[str] = []
    state_variables: Dict[str, Any] = {}
    game_mode: Literal["immersive", "scoring"] = "immersive"
    completed: bool = False
    updated_at: Optional[str] = None

class AdventureSessionSaveRequest(BaseModel):
    name: str
    staff_id: str
    adventure_id: int
    current_node: str
    total_score: int = 0
    max_score: int = 0
    choices_history: str = "[]"
    visited_nodes: str = "[]"
    state_variables: str = "{}"
    game_mode: Literal["immersive", "scoring"] = "immersive"
    completed: bool = False

class AdventureSessionSaveResponse(BaseModel):
    success: bool
    message: str = ""

class AdventureSessionResponse(BaseModel):
    success: bool
    exists: bool = False
    session: Optional[AdventureRuntimeState] = None
    message: str = ""

class AdventureEvaluationRequest(BaseModel):
    name: str
    staff_id: str
    adventure_id: int
    choices_history: Optional[str] = None  # 若为空则从 session/evaluation 读取
    ending_kind: Optional[str] = None
    total_score: Optional[int] = None
    max_score: Optional[int] = None

class AdventureEvaluationResponse(BaseModel):
    success: bool
    evaluation: Optional[StructuredEvaluation] = None
    raw_text: Optional[str] = None
    message: str = ""

# ==================== 用户认证模型 ====================

class UserRegisterRequest(BaseModel):
    name: str
    staff_id: str
    personnel: str  # 身份：高年资住院医、博士后、博士、硕士、基地规培生、医学生、主治医、副主任医师、主任医师、其他
    password: str = ""  # 密码可以为空

class UserRegisterResponse(BaseModel):
    success: bool
    message: str

class UserLoginRequest(BaseModel):
    staff_id: str
    password: str = ""

class UserLoginResponse(BaseModel):
    success: bool
    message: str
    user: Optional[Dict[str, Any]] = None  # 包含用户信息和权限

class UserInfo(BaseModel):
    name: str
    staff_id: str
    personnel: str
    auth_outpatient: str  # yes/no
    auth_emergency: str  # yes/no
    auth_ward: str  # yes/no
    auth_exam: str  # yes/no

# ==================== VSP编辑模型 ====================

class VSPCaseListItem(BaseModel):
    id: int
    case: str
    disease: str
    avatar: Optional[str] = None
    key_info: str
    voice: str
    department: str = 'outpatient'

class VSPCaseListResponse(BaseModel):
    cases: List[VSPCaseListItem]

class VSPCaseDetail(BaseModel):
    id: int
    case: str
    disease: str
    avatar: Optional[str] = None
    key_info: str
    voice: str
    fixed_prompt: str
    fixed_scoring: str
    department: str = 'outpatient'

class VSPCaseDetailResponse(BaseModel):
    success: bool
    case: Optional[VSPCaseDetail] = None
    message: str = ""

class UpdateVSPCaseRequest(BaseModel):
    id: int
    case: str
    disease: str
    key_info: str
    voice: str
    fixed_prompt: str
    fixed_scoring: str
    department: str = 'outpatient'

class UpdateVSPCaseResponse(BaseModel):
    success: bool
    message: str

class CreateVSPCaseRequest(BaseModel):
    case: str
    disease: str
    key_info: str
    voice: str
    department: str = 'outpatient'

class CreateVSPCaseResponse(BaseModel):
    success: bool
    message: str
    id: Optional[int] = None

# ==================== Exam编辑模型 ====================

class ExamCaseListItem(BaseModel):
    id: int
    case: str
    disease: str
    voice: str

class ExamCaseListResponse(BaseModel):
    cases: List[ExamCaseListItem]

class ExamCaseDetail(BaseModel):
    id: int
    case: str
    disease: str
    voice: str

class ExamCaseDetailResponse(BaseModel):
    success: bool
    case: Optional[ExamCaseDetail] = None
    message: str = ""

class UpdateExamCaseRequest(BaseModel):
    id: int
    case: str
    disease: str
    voice: str

class UpdateExamCaseResponse(BaseModel):
    success: bool
    message: str

class CreateExamCaseRequest(BaseModel):
    case: str
    disease: str
    voice: str

class CreateExamCaseResponse(BaseModel):
    success: bool
    message: str
    id: Optional[int] = None

# ==================== Adventure编辑模型 ====================

class AdventureCaseListItem(BaseModel):
    id: int
    slug: str
    title: str
    content_json: str
    status: str

class AdventureCaseListResponse(BaseModel):
    cases: List[AdventureCaseListItem]

class AdventureCaseDetail(BaseModel):
    id: int
    slug: str
    title: str
    content_json: str
    status: str

class AdventureCaseDetailResponse(BaseModel):
    success: bool
    case: Optional[AdventureCaseDetail] = None
    message: str = ""

class UpdateAdventureCaseRequest(BaseModel):
    id: int
    slug: str
    title: str
    content_json: str
    status: str

class UpdateAdventureCaseResponse(BaseModel):
    success: bool
    message: str

class CreateAdventureCaseRequest(BaseModel):
    slug: str
    title: str
    content_json: str
    status: str

class CreateAdventureCaseResponse(BaseModel):
    success: bool
    message: str
    id: Optional[int] = None

# ==================== 用户管理模型 ====================

class UserListItem(BaseModel):
    id: int
    name: str
    staff_id: str
    personnel: str
    password: Optional[str] = None
    auth_outpatient: str
    auth_emergency: str
    auth_ward: str
    auth_exam: str
    auth_VSP_edit: str
    auth_outpatient_edit: str
    auth_emergency_edit: str
    auth_exam_edit: str
    auth_ward_edit: str
    auth_administrator: str

class UserListResponse(BaseModel):
    users: List[UserListItem]

class UserDetailResponse(BaseModel):
    success: bool
    user: Optional[UserListItem] = None
    message: str = ""

class UpdateUserRequest(BaseModel):
    id: int
    name: str
    staff_id: str
    personnel: str
    password: Optional[str] = None
    auth_outpatient: str
    auth_emergency: str
    auth_ward: str
    auth_exam: str
    auth_VSP_edit: str
    auth_outpatient_edit: str
    auth_emergency_edit: str
    auth_exam_edit: str
    auth_ward_edit: str
    auth_administrator: str

class UpdateUserResponse(BaseModel):
    success: bool

class LeaderboardEntry(BaseModel):
    user_id: str
    name: str
    score: float
    history_taking: float
    physical_exam: float
    auxiliary_exam: float
    diagnosis: float
    record_writing: float
    communication: float
    completed_count: int = 0
    avg_difficulty: float = 1.0

class LeaderboardResponse(BaseModel):
    success: bool
    entries: List[LeaderboardEntry] = []
    message: str = ""

# ==================== ADV生成模型 ====================

class GenerateStep1Request(BaseModel):
    case_text: str

class GenerateStep1Response(BaseModel):
    success: bool
    data: Optional[Dict[str, Any]] = None
    message: str = ""

class GenerateStep2Request(BaseModel):
    structured_data: Dict[str, Any]

class GenerateStep2Response(BaseModel):
    success: bool
    data: Optional[Dict[str, Any]] = None
    message: str = ""

# ==================== 自适应门诊周模型 ====================

class CaseTemplate(BaseModel):
    id: int
    name: str
    base_prompt: str
    diagnostic_complexity: int = 1
    info_noise_level: int = 1
    communication_challenge: int = 1
    department: str = "outpatient"
    category: str = "internal_medicine"
    specialty: Optional[str] = None

class CaseTemplateListResponse(BaseModel):
    templates: List[CaseTemplate]

class RegionFinding(BaseModel):
    status: str  # "normal" | "abnormal"
    findings: str

class RegionalExam(BaseModel):
    head: RegionFinding
    neck: RegionFinding
    chest_lungs: RegionFinding
    heart: RegionFinding
    abdomen: RegionFinding
    spine_limbs: RegionFinding
    skin: RegionFinding

class TestResultItem(BaseModel):
    category: str  # 实验室检查 / 影像学检查 / 心电图 / 其他
    status: str  # "normal" | "abnormal"
    findings: str

class StructuredAuxiliaryExam(BaseModel):
    required_tests: List[str] = []
    test_results: Dict[str, TestResultItem] = {}

class GeneratedCase(BaseModel):
    id: str
    template_id: Optional[int] = None
    patient_name: str
    gender: str
    age: int
    chief_complaint: str
    prompt: str
    scoring: str
    voice: str = "longxiaoxia_v2"
    avatar: Optional[str] = None
    hidden_info: str = ""
    diagnostic_complexity: int = 1
    info_noise_level: int = 1
    communication_challenge: int = 1
    specialty: Optional[str] = None
    regional_exam: Optional[RegionalExam] = None
    structured_auxiliary_exam: Optional[StructuredAuxiliaryExam] = None
    emergency_data: Optional[Any] = None

    @field_validator('regional_exam', mode='before')
    @classmethod
    def _parse_regional_exam(cls, v):
        if v is None:
            return None
        if isinstance(v, dict):
            return v
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return None
        return v

    @field_validator('structured_auxiliary_exam', mode='before')
    @classmethod
    def _parse_structured_auxiliary_exam(cls, v):
        if v is None:
            return None
        if isinstance(v, dict):
            return v
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return None
        return v

    @field_validator('emergency_data', mode='before')
    @classmethod
    def _parse_emergency_data(cls, v):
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

class GenerateRegionalExamRequest(BaseModel):
    case_id: str

class GenerateRegionalExamResponse(BaseModel):
    success: bool
    regional_exam: Optional[RegionalExam] = None
    message: str = ""

class GetStructuredAuxiliaryExamRequest(BaseModel):
    case_id: str

class GetStructuredAuxiliaryExamResponse(BaseModel):
    success: bool
    structured_auxiliary_exam: Optional[StructuredAuxiliaryExam] = None
    message: str = ""


class CompetencyRadar(BaseModel):
    history_taking: float = 0.0
    diagnosis: float = 0.0
    communication: float = 0.0
    efficiency: float = 0.0

class DomainRadar(BaseModel):
    history_taking: float = 0.0
    physical_exam: float = 0.0
    auxiliary_exam: float = 0.0
    diagnosis: float = 0.0
    record_writing: float = 0.0
    communication: float = 0.0

class UserProgress(BaseModel):
    user_id: str
    competency_radar: CompetencyRadar
    domain_radar: DomainRadar = DomainRadar()
    current_week: int = 1
    current_day: int = 1
    weekly_scores: List[float] = []
    unlocked_complexity: int = 1
    weak_tags: List[str] = []
    completed_count: int = 0
    total_difficulty: int = 0

class UserProgressResponse(BaseModel):
    success: bool
    progress: Optional[UserProgress] = None
    message: str = ""

class ClinicWeekState(BaseModel):
    user_id: str
    week_number: int
    daily_patients: Dict[str, Any] = {}
    completed_patients: List[str] = []
    current_patient_index: int = 0

class ClinicWeekResponse(BaseModel):
    success: bool
    week_state: Optional[ClinicWeekState] = None
    message: str = ""

class GeneratedCasesResponse(BaseModel):
    success: bool
    cases: List[GeneratedCase] = []
    message: str = ""

class PopulateQueueRequest(BaseModel):
    user_id: str
    specialty: Optional[str] = None
    week: int
    day: int

class PopulateQueueResponse(BaseModel):
    success: bool
    cases: List[GeneratedCase] = []
    message: str = ""

class ScheduleNextRequest(BaseModel):
    user_id: str
    specialty: Optional[str] = None

class ScheduleNextResponse(BaseModel):
    success: bool
    case: Optional[GeneratedCase] = None
    message: str = ""
    end_of_day: bool = False
    has_active_session: bool = False
    active_session_id: Optional[str] = None

class EmergencyProgress(BaseModel):
    user_id: str
    current_week: int = 1
    current_day: int = 1
    completed_count: int = 0
    total_score: float = 0.0

class EmergencyProgressResponse(BaseModel):
    success: bool
    progress: Optional[EmergencyProgress] = None
    message: str = ""

class EmergencyWeekState(BaseModel):
    user_id: str
    week_number: int
    daily_patients: Dict[str, Any] = {}
    completed_patients: List[str] = []
    current_patient_index: int = 0

class EmergencyWeekResponse(BaseModel):
    success: bool
    week_state: Optional[EmergencyWeekState] = None
    message: str = ""

class EmergencyPopulateQueueRequest(BaseModel):
    user_id: str
    week: int
    day: int

class EmergencyPopulateQueueResponse(BaseModel):
    success: bool
    cases: List[GeneratedCase] = []
    message: str = ""

class EmergencyScheduleNextRequest(BaseModel):
    user_id: str

class EmergencyScheduleNextResponse(BaseModel):
    success: bool
    case: Optional[GeneratedCase] = None
    message: str = ""
    end_of_day: bool = False
    has_active_session: bool = False
    active_session_id: Optional[str] = None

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
    type: str = "outpatient"
    regional_exam: Optional[Any] = None
    structured_auxiliary_exam: Optional[Any] = None
    timeline_events: Optional[Any] = None
    status: str = "pending_review"
    review_comment: Optional[str] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    generated_by: Optional[str] = None
    created_at: Optional[str] = None
    case: str = ""
    disease: str = ""
    key_info: str = ""
    fixed_prompt: str = ""
    fixed_scoring: str = ""
    department: str = "outpatient"
    emergency_data: Optional[Any] = None
    final_diagnosis: str = ""

    @field_validator('regional_exam', 'structured_auxiliary_exam', 'timeline_events', 'emergency_data', mode='before')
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
    template_id: Optional[int] = None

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

class CasePoolUpdateRequest(BaseModel):
    """更新病例池条目（保持 pending_review 状态）"""
    patient_name: Optional[str] = None
    gender: Optional[str] = None
    age: Optional[int] = None
    chief_complaint: Optional[str] = None
    prompt: Optional[str] = None
    scoring: Optional[str] = None
    hidden_info: Optional[str] = None
    specialty: Optional[str] = None
    diagnostic_complexity: Optional[int] = None
    regional_exam: Optional[Union[Dict[str, Any], str, None]] = None
    structured_auxiliary_exam: Optional[Union[Dict[str, Any], str, None]] = None
    timeline_events: Optional[Union[List[Dict[str, Any]], str, None]] = None
    case: Optional[str] = None
    disease: Optional[str] = None
    key_info: Optional[str] = None
    fixed_prompt: Optional[str] = None
    fixed_scoring: Optional[str] = None
    department: Optional[str] = None
    emergency_data: Optional[Union[Dict[str, Any], str, None]] = None
    final_diagnosis: Optional[str] = None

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

class CompletePatientRequest(BaseModel):
    user_id: str
    patient_id: str

class CompletePatientResponse(BaseModel):
    success: bool
    message: str = ""

class UncompletePatientRequest(BaseModel):
    user_id: str
    patient_id: str

class UncompletePatientResponse(BaseModel):
    success: bool
    message: str = ""

class UpdateProgressRequest(BaseModel):
    user_id: str
    session_scores: Dict[str, float]
    domain_scores: Dict[str, float] = {}
    weak_tags: List[str] = []

class UpdateProgressResponse(BaseModel):
    success: bool
    progress: Optional[UserProgress] = None
    message: str = ""

class SaveOutpatientEvaluationRequest(BaseModel):
    user_id: str
    patient_id: str
    evaluation: Dict[str, Any]

class GetOutpatientEvaluationResponse(BaseModel):
    success: bool
    evaluation: Optional[Dict[str, Any]] = None
    message: str = ""

class SaveEmergencyEvaluationRequest(BaseModel):
    user_id: str
    case_id: str
    evaluation: Dict[str, Any]

class GetEmergencyEvaluationResponse(BaseModel):
    success: bool
    evaluation: Optional[Dict[str, Any]] = None
    message: str = ""

class SaveOutpatientSessionRequest(BaseModel):
    user_id: str
    patient_id: str
    session_id: Optional[str] = None
    messages: List[Dict[str, Any]] = []

class SaveOutpatientSessionResponse(BaseModel):
    success: bool
    message: str = ""

class GetOutpatientSessionResponse(BaseModel):
    success: bool
    session_id: Optional[str] = None
    messages: List[Dict[str, Any]] = []
    message: str = ""

class ResumeSessionRequest(BaseModel):
    user_id: str
    user_name: str
    patient_id: str

# ==================== 门诊病历模型 ====================

class OutpatientRecordData(BaseModel):
    chief_complaint: str = ""
    present_illness: str = ""
    past_history: str = ""
    physical_exam: str = ""
    auxiliary_exam: str = ""
    diagnosis: str = ""
    orders_medication: str = ""
    orders_exam: str = ""
    orders_advice: str = ""

class SaveOutpatientRecordRequest(BaseModel):
    user_id: str
    patient_id: str
    record: OutpatientRecordData

class SaveOutpatientRecordResponse(BaseModel):
    success: bool
    message: str = ""

class GetOutpatientRecordResponse(BaseModel):
    success: bool
    record: Optional[OutpatientRecordData] = None
    message: str = ""

# ==================== 急诊模型 ====================

class Vitals(BaseModel):
    bp: Optional[str] = None
    hr: Optional[str] = None
    rr: Optional[str] = None
    spo2: Optional[str] = None
    temp: Optional[str] = None
    consciousness: Optional[str] = None

class TriageInfo(BaseModel):
    arrival_mode: str
    initial_vitals: Vitals
    triage_level: str
    chief_complaint: str

class GoldenTime(BaseModel):
    event: str
    window_minutes: int
    penalty_per_minute: float

class ABCDEBaseline(BaseModel):
    airway: str
    breathing: str
    circulation: str
    disability: str
    exposure: str

class TimelineEvent(BaseModel):
    trigger: str
    description: str
    vitals_change: Dict[str, str] = {}
    ai_message: str

class DelayedTest(BaseModel):
    test: str
    delay_minutes: int
    result: str

class DispositionOption(BaseModel):
    id: str
    label: str
    correct: bool
    score_weight: float

class EmergencyCase(BaseModel):
    id: str
    case: str = ""
    disease: str = ""
    patient_name: str = ""
    gender: str = "未知"
    age: int = 0
    key_info: str = ""
    voice: str = "longxiaoxia_v2"
    avatar: Optional[str] = None
    prompt: str = ""
    scoring: str = ""
    fixed_prompt: str = ""
    fixed_scoring: str = ""
    department: str = "emergency"
    triage_info: Optional[TriageInfo] = None
    golden_time: Optional[GoldenTime] = None
    abcde_baseline: Optional[ABCDEBaseline] = None
    timeline_events: List[TimelineEvent] = []
    delayed_tests: List[DelayedTest] = []
    instant_tests: List[str] = []
    disposition_options: List[DispositionOption] = []
    regional_exam: Optional[RegionalExam] = None
    structured_auxiliary_exam: Optional[StructuredAuxiliaryExam] = None

class EmergencyCasesResponse(BaseModel):
    cases: List[EmergencyCase]

class EmergencyTriageRequest(BaseModel):
    user_id: str
    case_id: str
    triage_level: str

class EmergencyTriageResponse(BaseModel):
    success: bool
    message: str = ""

class EmergencyABCDERequest(BaseModel):
    user_id: str
    case_id: str
    abcde_data: Dict[str, Any]

class EmergencyABCDEResponse(BaseModel):
    success: bool
    message: str = ""

class EmergencyDispositionRequest(BaseModel):
    user_id: str
    case_id: str
    disposition_ids: List[str]

class EmergencyDispositionResponse(BaseModel):
    success: bool
    message: str = ""

class SaveEmergencySessionRequest(BaseModel):
    user_id: str
    case_id: str
    session_id: Optional[str] = None
    elapsed_minutes: int = 0
    triage_result: Optional[str] = None
    abcde_result: Optional[Dict[str, Any]] = None
    disposition: Optional[List[str]] = None
    messages: List[Dict[str, Any]] = []
    pending_tests: List[Dict[str, Any]] = []
    timeline_triggered: List[str] = []

class SaveEmergencySessionResponse(BaseModel):
    success: bool
    message: str = ""

class GetEmergencySessionResponse(BaseModel):
    success: bool
    session_id: Optional[str] = None
    elapsed_minutes: int = 0
    triage_result: Optional[str] = None
    abcde_result: Optional[Dict[str, Any]] = None
    disposition: Optional[List[str]] = None
    messages: List[Dict[str, Any]] = []
    pending_tests: List[Dict[str, Any]] = []
    timeline_triggered: List[str] = []
    message: str = ""

class EmergencyRecordData(BaseModel):
    arrival_mode: str = ""
    chief_complaint: str = ""
    present_illness: str = ""
    triage_level: str = ""
    abcde_summary: str = ""
    physical_exam: str = ""
    auxiliary_exam: str = ""
    diagnosis: str = ""
    emergency_orders: str = ""
    timeline_events: str = ""
    disposition: str = ""
    outcome: str = ""

class SaveEmergencyRecordRequest(BaseModel):
    user_id: str
    case_id: str
    record: EmergencyRecordData

class SaveEmergencyRecordResponse(BaseModel):
    success: bool
    message: str = ""

class GetEmergencyRecordResponse(BaseModel):
    success: bool
    record: Optional[EmergencyRecordData] = None
    message: str = ""
