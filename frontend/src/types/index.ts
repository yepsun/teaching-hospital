/**
 * Core domain types for threestages frontend.
 * Adapted from medkit_new's type system.
 */

// ── User & Auth ───────────────────────────────────────────────────────

export interface User {
  id?: number;
  name: string;
  staff_id: string;
  personnel?: string;
  auth_outpatient?: 'yes' | 'no';
  auth_emergency?: 'yes' | 'no';
  auth_exam?: 'yes' | 'no';
  auth_ward?: 'yes' | 'no';
  auth_VSP_edit?: 'yes' | 'no';
  auth_outpatient_edit?: 'yes' | 'no';
  auth_emergency_edit?: 'yes' | 'no';
  auth_administrator?: 'yes' | 'no';
}

// ── Patient Case ──────────────────────────────────────────────────────

export interface PatientCase {
  id: number | string;
  name: string;
  patient_name?: string;
  gender?: string;
  age?: number | string;
  description?: string;
  prompt: string;
  scoring: string;
  voice: string;
  avatar?: string | null;
  disease?: string;
  department?: string;
  // 急诊可选字段
  triage_info?: TriageInfo;
  golden_time?: GoldenTime;
  abcde_baseline?: ABCDEBaseline;
  timeline_events?: TimelineEvent[];
  delayed_tests?: DelayedTest[];
  instant_tests?: string[];
  disposition_options?: DispositionOption[];
  regional_exam?: RegionalExam | null;
  structured_auxiliary_exam?: StructuredAuxiliaryExam | null;
}

export interface ExamCase {
  id: number;
  name: string;
  prompt: string;
  scoring: string;
  voice: string;
}

// ── Chat ──────────────────────────────────────────────────────────────

export type ChatRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  elapsed_minutes?: number;
  is_action?: boolean;
}

// ── Evaluation ────────────────────────────────────────────────────────

export type Verdict = 'met' | 'partially-met' | 'missed';

export interface DomainScore {
  raw: number;
  max: number;
  verdict: Verdict;
}

export interface CriterionResult {
  criterion_id: string;
  label: string;
  verdict: Verdict;
  evidence: string;
}

export interface SafetyBreach {
  severity: 'critical' | 'major' | 'minor';
  description: string;
}

export interface StructuredEvaluation {
  global_rating: '优秀' | '良好' | '合格' | '边缘' | '不及格';
  domain_scores: Record<string, DomainScore>;
  competency_scores?: {
    history_taking: number;
    diagnosis: number;
    communication: number;
    efficiency: number;
  };
  weak_tags?: string[];
  criteria?: CriterionResult[];
  safety_breach: SafetyBreach | null;
  highlights: string[];
  improvements: string[];
  narrative: string;
}

// ── WebSocket ─────────────────────────────────────────────────────────

export type WsMessageType =
  | 'sentence'
  | 'complete'
  | 'tts_start'
  | 'tts_chunk'
  | 'tts_end'
  | 'user_message'
  | 'tts_prepare'
  | 'tts_error'
  | 'error'
  | 'ping';

export interface WsMessage {
  type: WsMessageType;
  content?: string;
  audio?: string;
  format?: string;
  sample_rate?: number;
}

// ── Voice / Audio ─────────────────────────────────────────────────────

export type ConversationStatus =
  | 'uninitialized'
  | 'loading'
  | 'ready'
  | 'thinking'
  | 'speaking'
  | 'listening'
  | 'error';

export interface SubtitleEvent {
  who: 'you' | 'patient';
  text: string;
  partial?: boolean;
}

// ── Web Speech API ────────────────────────────────────────────────────

export interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

export interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

export interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

export interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

export interface SpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEvent) => void) | null;
  onend: ((this: SpeechRecognition, ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognition;
    webkitSpeechRecognition: new () => SpeechRecognition;
  }
}

// ── Adaptive Clinic Week ────────────────────────────────────────────────

export interface CaseTemplate {
  id: number;
  name: string;
  base_prompt: string;
  diagnostic_complexity: number;
  info_noise_level: number;
  communication_challenge: number;
  department: string;
  category: string;
}

export interface CaseTemplateListResponse {
  templates: CaseTemplate[];
}

export interface GeneratedCase {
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
  emergency_data?: Record<string, unknown> | string | null;
}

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
  type?: string;
  regional_exam?: RegionalExam | null;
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
  template_id?: number | null;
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
  success: boolean
  message: string
}

export interface CasePoolUpdateResponse {
  success: boolean
  case?: CasePoolItem | null
  message?: string
}

export interface CompetencyRadar {
  history_taking: number;
  diagnosis: number;
  communication: number;
  efficiency: number;
}

export interface DomainRadar {
  history_taking: number;
  physical_exam: number;
  auxiliary_exam: number;
  diagnosis: number;
  record_writing: number;
  communication: number;
}

export interface UserProgress {
  user_id: string;
  competency_radar: CompetencyRadar;
  domain_radar?: DomainRadar;
  current_week: number;
  current_day: number;
  weekly_scores: number[];
  unlocked_complexity: number;
  weak_tags: string[];
  completed_count?: number;
  total_difficulty?: number;
}

export interface ClinicWeekState {
  user_id: string;
  week_number: number;
  daily_patients: Record<string, Record<string, string[]>>;
  completed_patients: string[];
  current_patient_index: number;
}

export type OutpatientPhase = 'week_overview' | 'daily_queue' | 'brief' | 'encounter' | 'daily_summary';

export type EmergencyPhase = 'room' | 'daily_queue' | 'triage' | 'abcde' | 'encounter' | 'disposition';

// ── Outpatient Medical Record ──────────────────────────────────────────

export interface OutpatientRecord {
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

// ── Emergency Medical Record ───────────────────────────────────────────

export interface Vitals {
  bp?: string;
  hr?: string;
  rr?: string;
  spo2?: string;
  temp?: string;
  consciousness?: string;
}

export interface TriageInfo {
  arrival_mode: string;
  initial_vitals: Vitals;
  triage_level: string;
  chief_complaint: string;
}

export interface GoldenTime {
  event: string;
  window_minutes: number;
  penalty_per_minute: number;
}

export interface ABCDEBaseline {
  airway: string;
  breathing: string;
  circulation: string;
  disability: string;
  exposure: string;
}

export interface RequiredAction {
  time_window_minutes: number;
  keywords: string[];
  score: number;
  description: string;
}

export interface TimelineEvent {
  trigger: string;
  description: string;
  vitals_change: Partial<Vitals>;
  ai_message: string;
  required_action?: RequiredAction;
}

export interface DelayedTest {
  test: string;
  delay_minutes: number;
  result: string;
}

export interface DispositionOption {
  id: string;
  label: string;
  correct: boolean;
  score_weight: number;
}

export interface EmergencyRecord {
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

// ── Regional Exam (Physical Examination) ─────────────────────────────

export type RegionStatus = 'normal' | 'abnormal';

export interface RegionFinding {
  status: RegionStatus;
  findings: string;
}

export interface RegionalExam {
  head: RegionFinding;
  neck: RegionFinding;
  chest_lungs: RegionFinding;
  heart: RegionFinding;
  abdomen: RegionFinding;
  spine_limbs: RegionFinding;
  skin: RegionFinding;
}

// ── Structured Auxiliary Exam (Diagnostic Tests) ─────────────────────

export interface TestResultItem {
  category: string;
  status: 'normal' | 'abnormal';
  findings: string;
}

export interface StructuredAuxiliaryExam {
  required_tests: string[];
  test_results: Record<string, TestResultItem>;
}
