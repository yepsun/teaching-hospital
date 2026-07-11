/**
 * Adventure game API client
 */

const API_BASE_URL = 'http://localhost:8001';

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`);
  return handleResponse<T>(res);
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(res);
}

// ── Types ─────────────────────────────────────────────────────────────

export interface Adventure {
  id: number;
  name: string;
  description: string;
  script: Record<string, any>;
  slug?: string;
}

export interface AdventuresResponse {
  adventures: Adventure[];
}

export type GameMode = 'immersive' | 'scoring';

export interface StartAdventureRequest {
  name: string;
  adventure_id: number;
  game_mode: GameMode;
}

export interface StartAdventureResponse {
  success: boolean;
  current_node: string;
  node_data?: Record<string, any>;
  opening_text?: string;
  total_score: number;
  max_score: number;
  state_variables?: Record<string, any>;
  choices_history?: Array<Record<string, any>>;
  visited_nodes?: string[];
  completed: boolean;
  message: string;
  game_mode: GameMode;
  has_completed_before: boolean;
}

export interface AdventureActionRequest {
  name: string;
  staff_id: string;
  adventure_id: number;
  choice_code: string;
  current_node: string;
  total_score: number;
  choices_history: string;
  visited_nodes: string;
  game_mode: GameMode;
}

export interface ChoiceResult {
  code: string;
  text: string;
  score: number;
  feedback: string;
  red_flags: string[];
  next_node: string;
}

export interface AdventureActionResponse {
  success: boolean;
  current_node: string;
  node_data?: Record<string, any>;
  choice_result?: ChoiceResult;
  total_score: number;
  max_score: number;
  state_variables?: Record<string, any>;
  choices_history?: Array<Record<string, any>>;
  visited_nodes?: string[];
  completed: boolean;
  ending_kind?: string | null;
  message: string;
  game_mode: GameMode;
}

export interface SaveAdventureSessionRequest {
  name: string;
  staff_id: string;
  adventure_id: number;
  current_node: string;
  total_score: number;
  max_score: number;
  choices_history: string;
  visited_nodes: string;
  state_variables: string;
  game_mode: GameMode;
  completed: boolean;
}

export interface SaveAdventureSessionResponse {
  success: boolean;
  message?: string;
}

export interface AdventureRuntimeState {
  user_id: string;
  adventure_id: number;
  current_node: string;
  total_score: number;
  max_score: number;
  choices_history: Array<Record<string, any>>;
  visited_nodes: string[];
  state_variables: Record<string, any>;
  game_mode: GameMode;
  completed: boolean;
  updated_at?: string;
}

export interface AdventureSessionResponse {
  success: boolean;
  exists: boolean;
  session?: AdventureRuntimeState;
  message?: string;
}

export interface EndAdventureRequest {
  name: string;
  adventure_id: number;
}

export interface EndAdventureResponse {
  success: boolean;
  message?: string;
}

export interface CheckAdventureCompletedRequest {
  name: string;
  adventure_id: number;
}

export interface CheckAdventureCompletedResponse {
  completed: boolean;
  completed_count: number;
}

export interface GetAdventureHistoryRequest {
  name: string;
  adventure_id: number;
}

export interface GetAdventureHistoryResponse {
  exists: boolean;
  current_node?: string;
  total_score?: number;
  max_score?: number;
  state_variables?: string;
  choices_history?: string;
  visited_nodes?: string;
  completed?: boolean;
  game_mode?: GameMode;
}

export interface AdventureEvaluationRequest {
  name: string;
  staff_id: string;
  adventure_id: number;
  choices_history?: string;
  ending_kind?: string;
  total_score?: number;
  max_score?: number;
}

export interface StructuredEvaluation {
  global_rating: string;
  domain_scores: Record<string, { raw: number; max: number; verdict: string }>;
  competency_scores?: Record<string, number>;
  weak_tags?: string[];
  criteria?: Array<Record<string, any>>;
  safety_breach?: Record<string, any> | null;
  highlights: string[];
  improvements: string[];
  narrative: string;
}

export interface AdventureEvaluationResponse {
  success: boolean;
  evaluation?: StructuredEvaluation;
  raw_text?: string;
  message?: string;
}

// ── API functions ─────────────────────────────────────────────────────

export async function fetchAdventures(): Promise<AdventuresResponse> {
  return get('/api/adventures');
}

export async function startAdventure(req: StartAdventureRequest): Promise<StartAdventureResponse> {
  return post('/api/start-adventure', req);
}

export async function adventureAction(req: AdventureActionRequest): Promise<AdventureActionResponse> {
  return post('/api/adventure-action', req);
}

export async function saveAdventureSession(req: SaveAdventureSessionRequest): Promise<SaveAdventureSessionResponse> {
  return post('/api/save-adventure-session', req);
}

export async function getAdventureSession(userId: string, adventureId: number): Promise<AdventureSessionResponse> {
  return get(`/api/get-adventure-session/${encodeURIComponent(userId)}/${adventureId}`);
}

export async function endAdventure(req: EndAdventureRequest): Promise<EndAdventureResponse> {
  return post('/api/end-adventure', req);
}

export async function checkAdventureCompleted(req: CheckAdventureCompletedRequest): Promise<CheckAdventureCompletedResponse> {
  return post('/api/check-adventure-completed', req);
}

export async function getAdventureHistory(req: GetAdventureHistoryRequest): Promise<GetAdventureHistoryResponse> {
  return post('/api/get-adventure-history', req);
}

export async function getAdventureEvaluation(req: AdventureEvaluationRequest): Promise<AdventureEvaluationResponse> {
  return post('/api/adventure-evaluation', req);
}

export async function resetAdventure(req: StartAdventureRequest): Promise<StartAdventureResponse> {
  return post('/api/reset-adventure', req);
}
