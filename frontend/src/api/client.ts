/**
 * Typed API client for threestages backend.
 * Wraps fetch with JSON parsing and basic error handling.
 */

import type {
  CasePoolItem, CasePoolListResponse, CasePoolDetailResponse,
  CasePoolGenerateResponse, CasePoolGenerateRequest,
  CasePoolReviewRequest, CasePoolReviewResponse,
  CasePoolBatchReviewRequest, CasePoolBatchReviewResponse,
  CasePoolDeleteResponse, CasePoolUpdateResponse,
} from '../types';

const API_BASE_URL = 'http://localhost:8001';

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`);
  return handleResponse<T>(res);
}

export async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

// ── Case APIs ────────────────────────────────────────────────────────

export interface CasesResponse {
  cases: Array<{
    id: number;
    name: string;
    prompt: string;
    scoring: string;
    voice: string;
    avatar?: string | null;
    department?: string;
  }>;
}

export interface ExamsResponse {
  exams: Array<{
    id: number;
    name: string;
    prompt: string;
    scoring: string;
    voice: string;
  }>;
}

export async function fetchCases(department?: 'outpatient' | 'emergency'): Promise<CasesResponse> {
  const query = department ? `?department=${department}` : '';
  return get(`/cases${query}`);
}

export async function fetchExams(): Promise<ExamsResponse> {
  return get('/exams');
}

// ── Session APIs ─────────────────────────────────────────────────────

export interface StartSessionRequest {
  name: string;
  case_id: number | string;
  mode: 'vsp' | 'exam' | 'outpatient' | 'emergency';
}

export interface StartSessionResponse {
  success: boolean;
  session_id?: string;
  message?: string;
}

export async function startSession(req: StartSessionRequest): Promise<StartSessionResponse> {
  return post('/start-session', req);
}

export interface EndSessionRequest {
  session_id: string;
}

export interface EndSessionResponse {
  success: boolean;
  message?: string;
  history?: Array<{ role: string; content: string }>;
}

export async function endSession(req: EndSessionRequest): Promise<EndSessionResponse> {
  return post('/end-session', req);
}

// ── Evaluation APIs ──────────────────────────────────────────────────

export interface EvaluateRequest {
  session_id: string;
}

export interface EvaluateResponse {
  success: boolean;
  evaluation?: string;
  structured?: import('../types').StructuredEvaluation;
  message?: string;
}

export async function evaluateSession(req: EvaluateRequest): Promise<EvaluateResponse> {
  return post('/evaluate', req);
}

// ── Auth APIs ────────────────────────────────────────────────────────

export interface LoginRequest {
  staff_id: string;
  password: string;
}

export interface LoginResponse {
  success: boolean;
  user?: import('../types').User;
  message?: string;
}

export async function login(req: LoginRequest): Promise<LoginResponse> {
  return post('/login', req);
}

export interface RegisterRequest {
  name: string;
  staff_id: string;
  personnel: string;
  password?: string;
}

export interface RegisterResponse {
  success: boolean;
  message: string;
}

export async function register(req: RegisterRequest): Promise<RegisterResponse> {
  return post('/register', req);
}

// ── Adaptive Clinic Week APIs ───────────────────────────────────────────


export interface UserProgressResponse {
  success: boolean;
  progress?: import('../types').UserProgress;
  message?: string;
}

export async function getUserProgress(userId: string): Promise<UserProgressResponse> {
  return get(`/api/progress/${userId}`);
}

export interface ClinicWeekResponse {
  success: boolean;
  week_state?: import('../types').ClinicWeekState;
  message?: string;
}

export async function getClinicWeek(userId: string): Promise<ClinicWeekResponse> {
  return get(`/api/clinic-week/${userId}`);
}

export interface ScheduleNextRequest {
  user_id: string;
  specialty?: string;
}

export interface ScheduleNextResponse {
  success: boolean;
  case?: import('../types').GeneratedCase;
  message?: string;
  end_of_day?: boolean;
  has_active_session?: boolean;
  active_session_id?: string;
}

export async function scheduleNext(req: ScheduleNextRequest): Promise<ScheduleNextResponse> {
  return post('/api/schedule-next', req);
}

export interface PopulateQueueRequest {
  user_id: string;
  specialty?: string;
  week: number;
  day: number;
}

export interface PopulateQueueResponse {
  success: boolean;
  cases?: import('../types').GeneratedCase[];
  message?: string;
}

export async function populateQueue(req: PopulateQueueRequest): Promise<PopulateQueueResponse> {
  return post('/api/populate-queue', req);
}

export interface SaveOutpatientSessionRequest {
  user_id: string;
  patient_id: string;
  session_id?: string;
  messages: Array<{ role: string; content: string }>;
}

export interface SaveOutpatientSessionResponse {
  success: boolean;
  message?: string;
}

export async function saveOutpatientSession(req: SaveOutpatientSessionRequest): Promise<SaveOutpatientSessionResponse> {
  return post('/api/save-outpatient-session', req);
}

export interface GetOutpatientSessionResponse {
  success: boolean;
  session_id?: string;
  messages?: Array<{ role: string; content: string }>;
  message?: string;
}

export async function getOutpatientSession(userId: string, patientId: string): Promise<GetOutpatientSessionResponse> {
  return get(`/api/outpatient-session/${userId}/${patientId}`);
}

export interface ResumeSessionRequest {
  user_id: string;
  user_name: string;
  patient_id: string;
}

export interface ResumeSessionResponse {
  success: boolean;
  session_id?: string;
  message?: string;
}

export async function resumeSession(req: ResumeSessionRequest): Promise<ResumeSessionResponse> {
  return post('/api/resume-session', req);
}

export interface GeneratedCasesResponse {
  success: boolean;
  cases?: import('../types').GeneratedCase[];
  message?: string;
}

export async function fetchGeneratedCases(userId: string, week: number, day: number, specialty?: string): Promise<GeneratedCasesResponse> {
  const query = [`week=${week}`, `day=${day}`, specialty ? `specialty=${encodeURIComponent(specialty)}` : ''].filter(Boolean).join('&');
  return get(`/api/generated-cases/${userId}?${query}`);
}

export interface CompletePatientRequest {
  user_id: string;
  patient_id: string;
}

export interface CompletePatientResponse {
  success: boolean;
  message?: string;
}

export async function completePatient(req: CompletePatientRequest): Promise<CompletePatientResponse> {
  return post('/api/complete-patient', req);
}

export interface UncompletePatientRequest {
  user_id: string;
  patient_id: string;
}

export interface UncompletePatientResponse {
  success: boolean;
  message?: string;
}

export async function uncompletePatient(req: UncompletePatientRequest): Promise<UncompletePatientResponse> {
  return post('/api/uncomplete-patient', req);
}

export interface UpdateProgressRequest {
  user_id: string;
  session_scores: Record<string, number>;
  domain_scores: Record<string, number>;
  weak_tags: string[];
}

export interface UpdateProgressResponse {
  success: boolean;
  progress?: import('../types').UserProgress;
  message?: string;
}

export async function updateProgress(req: UpdateProgressRequest): Promise<UpdateProgressResponse> {
  return post('/api/update-progress', req);
}

// ── Outpatient Medical Record APIs ─────────────────────────────────────

export interface OutpatientRecordData {
  chief_complaint: string;
  present_illness: string;
  past_history: string;
  physical_exam: string;
  auxiliary_exam: string;
  diagnosis: string;
  orders_medication: string;
  orders_exam: string;
  orders_advice: string;
}

export interface SaveOutpatientRecordRequest {
  user_id: string;
  patient_id: string;
  record: OutpatientRecordData;
}

export interface SaveOutpatientRecordResponse {
  success: boolean;
  message?: string;
}

export async function saveOutpatientRecord(req: SaveOutpatientRecordRequest): Promise<SaveOutpatientRecordResponse> {
  return post('/api/save-outpatient-record', req);
}

export interface GetOutpatientRecordResponse {
  success: boolean;
  record?: OutpatientRecordData;
  message?: string;
}

export async function getOutpatientRecord(userId: string, patientId: string): Promise<GetOutpatientRecordResponse> {
  return get(`/api/outpatient-record/${userId}/${patientId}`);
}

export interface SaveOutpatientEvaluationRequest {
  user_id: string;
  patient_id: string;
  evaluation: import('../types').StructuredEvaluation;
}

export interface SaveOutpatientEvaluationResponse {
  success: boolean;
  message?: string;
}

export async function saveOutpatientEvaluation(req: SaveOutpatientEvaluationRequest): Promise<SaveOutpatientEvaluationResponse> {
  return post('/api/save-outpatient-evaluation', req);
}

export interface GetOutpatientEvaluationResponse {
  success: boolean;
  evaluation?: import('../types').StructuredEvaluation;
  message?: string;
}

export async function getOutpatientEvaluation(userId: string, patientId: string): Promise<GetOutpatientEvaluationResponse> {
  return get(`/api/outpatient-evaluation/${userId}/${patientId}`);
}

export interface SaveEmergencyEvaluationRequest {
  user_id: string;
  case_id: string;
  evaluation: import('../types').StructuredEvaluation;
}

export interface SaveEmergencyEvaluationResponse {
  success: boolean;
  message?: string;
}

export async function saveEmergencyEvaluation(req: SaveEmergencyEvaluationRequest): Promise<SaveEmergencyEvaluationResponse> {
  return post('/api/save-emergency-evaluation', req);
}

export interface GetEmergencyEvaluationResponse {
  success: boolean;
  evaluation?: import('../types').StructuredEvaluation;
  message?: string;
}

export async function getEmergencyEvaluation(userId: string, caseId: string): Promise<GetEmergencyEvaluationResponse> {
  return get(`/api/emergency-evaluation/${userId}/${caseId}`);
}

// ── Emergency APIs ────────────────────────────────────────────────────

export interface EmergencyCaseResponse {
  cases: import('../types').PatientCase[];
}

export async function fetchEmergencyCases(): Promise<EmergencyCaseResponse> {
  return get('/api/emergency-cases');
}

export interface EmergencyTriageRequest {
  user_id: string;
  case_id: string;
  triage_level: string;
}

export interface EmergencyTriageResponse {
  success: boolean;
  message?: string;
}

export async function submitEmergencyTriage(req: EmergencyTriageRequest): Promise<EmergencyTriageResponse> {
  return post('/api/emergency-triage', req);
}

export interface EmergencyABCDERequest {
  user_id: string;
  case_id: string;
  abcde_data: Record<string, any>;
}

export interface EmergencyABCDEResponse {
  success: boolean;
  message?: string;
}

export async function submitEmergencyABCDE(req: EmergencyABCDERequest): Promise<EmergencyABCDEResponse> {
  return post('/api/emergency-abcde', req);
}

export interface EmergencyDispositionRequest {
  user_id: string;
  case_id: string;
  disposition_ids: string[];
}

export interface EmergencyDispositionResponse {
  success: boolean;
  message?: string;
}

export async function submitEmergencyDisposition(req: EmergencyDispositionRequest): Promise<EmergencyDispositionResponse> {
  return post('/api/emergency-disposition', req);
}

export interface EmergencyActionFeedbackRequest {
  session_id: string;
  action_text: string;
  elapsed_minutes: number;
}

export interface EmergencyActionFeedbackResponse {
  success: boolean;
  feedback?: string;
  message?: string;
  vitals_update?: Partial<import('../types').Vitals>;
}

export async function getEmergencyActionFeedback(req: EmergencyActionFeedbackRequest): Promise<EmergencyActionFeedbackResponse> {
  return post('/api/emergency-action-feedback', req);
}

export interface SaveEmergencySessionRequest {
  user_id: string;
  case_id: string;
  session_id?: string;
  elapsed_minutes?: number;
  triage_result?: string | null;
  abcde_result?: Record<string, any> | null;
  disposition?: string[] | null;
  messages?: Array<{ role: string; content: string }>;
  pending_tests?: any[];
  timeline_triggered?: string[];
}

export interface SaveEmergencySessionResponse {
  success: boolean;
  message?: string;
}

export async function saveEmergencySession(req: SaveEmergencySessionRequest): Promise<SaveEmergencySessionResponse> {
  return post('/api/save-emergency-session', req);
}

export interface GetEmergencySessionResponse {
  success: boolean;
  session_id?: string;
  elapsed_minutes?: number;
  triage_result?: string;
  abcde_result?: Record<string, any>;
  disposition?: string[];
  messages?: Array<{ role: string; content: string }>;
  pending_tests?: any[];
  timeline_triggered?: string[];
  message?: string;
}

export async function getEmergencySession(userId: string, caseId: string): Promise<GetEmergencySessionResponse> {
  return get(`/api/emergency-session/${userId}/${caseId}`);
}

export interface EmergencyRecordData {
  arrival_mode: string;
  chief_complaint: string;
  present_illness: string;
  triage_level: string;
  abcde_summary: string;
  physical_exam: string;
  auxiliary_exam: string;
  diagnosis: string;
  emergency_orders: string;
  timeline_events: string;
  disposition: string;
  outcome: string;
}

export interface SaveEmergencyRecordRequest {
  user_id: string;
  case_id: string;
  record: EmergencyRecordData;
}

export interface SaveEmergencyRecordResponse {
  success: boolean;
  message?: string;
}

export async function saveEmergencyRecord(req: SaveEmergencyRecordRequest): Promise<SaveEmergencyRecordResponse> {
  return post('/api/save-emergency-record', req);
}

export interface GetEmergencyRecordResponse {
  success: boolean;
  record?: EmergencyRecordData;
  message?: string;
}

export async function getEmergencyRecord(userId: string, caseId: string): Promise<GetEmergencyRecordResponse> {
  return get(`/api/emergency-record/${userId}/${caseId}`);
}

// ── Regional Exam APIs ──────────────────────────────────────────────────

export interface RegionalExamResponse {
  success: boolean;
  regional_exam?: import('../types').RegionalExam;
  message?: string;
}

export async function fetchRegionalExam(caseId: string): Promise<RegionalExamResponse> {
  return post('/api/regional-exam', { case_id: caseId });
}

// ── Structured Auxiliary Exam APIs ─────────────────────────────────────

export interface StructuredAuxiliaryExamResponse {
  success: boolean;
  structured_auxiliary_exam?: import('../types').StructuredAuxiliaryExam;
  message?: string;
}

export async function fetchStructuredAuxiliaryExam(caseId: string): Promise<StructuredAuxiliaryExamResponse> {
  return post('/api/structured-auxiliary-exam', { case_id: caseId });
}

// ── Timeline Event APIs ───────────────────────────────────────────────

export interface AppendMessageRequest {
  session_id: string;
  role: 'assistant' | 'user' | 'system';
  content: string;
}

export interface AppendMessageResponse {
  success: boolean;
  message?: string;
}

export async function appendMessage(req: AppendMessageRequest): Promise<AppendMessageResponse> {
  return post('/api/append-message', req);
}

// ── Leaderboard API ────────────────────────────────────────────────────

export interface LeaderboardEntry {
  user_id: string;
  name: string;
  score: number;
  history_taking: number;
  physical_exam: number;
  auxiliary_exam: number;
  diagnosis: number;
  record_writing: number;
  communication: number;
  completed_count: number;
  avg_difficulty: number;
}

export interface LeaderboardResponse {
  success: boolean;
  entries: LeaderboardEntry[];
  message?: string;
}

// ── Case Pool (共享病例池) API ─────────────────────────────────

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers as Record<string, string>),
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`)
  }
  return res.json()
}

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
  return apiFetch(`/api/case-pool?${query}`)
}

export async function fetchCasePoolDetail(poolId: string): Promise<CasePoolDetailResponse> {
  return apiFetch(`/api/case-pool/${poolId}`)
}

export async function generatePoolCase(req: CasePoolGenerateRequest): Promise<CasePoolGenerateResponse> {
  return apiFetch('/api/case-pool/generate', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function fetchCaseTemplates(specialty?: string, department?: string): Promise<CaseTemplateListResponse> {
  const params = new URLSearchParams()
  if (specialty) params.set('specialty', specialty)
  if (department) params.set('department', department)
  const qs = params.toString()
  return apiFetch(`/api/case-templates${qs ? '?' + qs : ''}`)
}

export async function reviewPoolCase(poolId: string, req: CasePoolReviewRequest): Promise<CasePoolReviewResponse> {
  return apiFetch(`/api/case-pool/${poolId}/review`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
}

export async function batchReviewPoolCases(req: CasePoolBatchReviewRequest): Promise<CasePoolBatchReviewResponse> {
  return apiFetch('/api/case-pool/batch-review', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function deletePoolCase(poolId: string): Promise<CasePoolDeleteResponse> {
  return apiFetch(`/api/case-pool/${poolId}`, { method: 'DELETE' })
}

export async function updatePoolCase(poolId: string, req: Record<string, unknown>): Promise<CasePoolUpdateResponse> {
  return apiFetch(`/api/case-pool/${poolId}`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
}

// ════════════════════════════════════════════
// 急诊病例池 API
// ════════════════════════════════════════════

export async function fetchEmergencyCasePool(params: {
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
  return apiFetch(`/api/emergency-case-pool?${query}`)
}

export async function fetchEmergencyCasePoolDetail(poolId: string): Promise<CasePoolDetailResponse> {
  return apiFetch(`/api/emergency-case-pool/${poolId}`)
}

export async function generateEmergencyPoolCase(req: CasePoolGenerateRequest): Promise<CasePoolGenerateResponse> {
  return apiFetch('/api/emergency-case-pool/generate', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function reviewEmergencyPoolCase(poolId: string, req: CasePoolReviewRequest): Promise<CasePoolReviewResponse> {
  return apiFetch(`/api/emergency-case-pool/${poolId}/review`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
}

export async function batchReviewEmergencyPoolCases(req: CasePoolBatchReviewRequest): Promise<CasePoolBatchReviewResponse> {
  return apiFetch('/api/emergency-case-pool/batch-review', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function deleteEmergencyPoolCase(poolId: string): Promise<CasePoolDeleteResponse> {
  return apiFetch(`/api/emergency-case-pool/${poolId}`, { method: 'DELETE' })
}

export async function updateEmergencyPoolCase(poolId: string, req: Record<string, unknown>): Promise<CasePoolUpdateResponse> {
  return apiFetch(`/api/emergency-case-pool/${poolId}`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
}

export async function getLeaderboard(): Promise<LeaderboardResponse> {
  return get('/api/leaderboard');
}

// ── Emergency Scheduling APIs ─────────────────────────────────────

export interface EmergencyProgressResponse {
  success: boolean;
  progress?: {
    user_id: string;
    current_week: number;
    current_day: number;
    completed_count: number;
    total_score: number;
  };
  message?: string;
}

export interface EmergencyWeekResponse {
  success: boolean;
  week_state?: {
    user_id: string;
    week_number: number;
    daily_patients: Record<string, string[]>;
    completed_patients: string[];
    current_patient_index: number;
  };
  message?: string;
}

export interface EmergencyPopulateQueueRequest {
  user_id: string;
  week: number;
  day: number;
}

export interface EmergencyPopulateQueueResponse {
  success: boolean;
  cases: import('../types').GeneratedCase[];
  message?: string;
}

export interface EmergencyScheduleNextRequest {
  user_id: string;
}

export interface EmergencyScheduleNextResponse {
  success: boolean;
  case?: import('../types').GeneratedCase | null;
  message?: string;
  end_of_day?: boolean;
  has_active_session?: boolean;
  active_session_id?: string | null;
}

export async function getEmergencyProgress(userId: string): Promise<EmergencyProgressResponse> {
  return get(`/api/emergency-progress/${userId}`);
}

export async function getEmergencyWeek(userId: string): Promise<EmergencyWeekResponse> {
  return get(`/api/emergency-week/${userId}`);
}

export async function emergencyPopulateQueue(req: EmergencyPopulateQueueRequest): Promise<EmergencyPopulateQueueResponse> {
  return post('/api/emergency-populate-queue', req);
}

export async function emergencyScheduleNext(req: EmergencyScheduleNextRequest): Promise<EmergencyScheduleNextResponse> {
  return post('/api/emergency-schedule-next', req);
}
