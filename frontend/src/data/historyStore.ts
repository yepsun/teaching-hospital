// 历史记录本地存储管理（参考 MedKit evalHistory.ts 模式）
// 所有会话历史保存在浏览器 localStorage 中，后端不再持久化历史数据

const STORAGE_KEYS = {
  vsp: 'threestages_vsp_history',
  exam: 'threestages_exam_history',
  adventure: 'threestages_adventure_history',
} as const;

const MAX_ENTRIES = 200;

// ==================== VSP 历史记录 ====================

export interface VSPHistoryEntry {
  id: string;
  savedAt: number;
  name: string;
  staff_id: string;
  case_idx: string;
  department?: string;
  dialog: string;
  result: string;
}

function readVSP(): VSPHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.vsp);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeVSP(entries: VSPHistoryEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.vsp, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* quota exceeded or storage blocked — non-fatal */
  }
}

export function listVSPHistory(): VSPHistoryEntry[] {
  return readVSP();
}

export function saveVSPHistory(payload: Omit<VSPHistoryEntry, 'id' | 'savedAt'>): VSPHistoryEntry {
  const entry: VSPHistoryEntry = {
    ...payload,
    id: `vsp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    savedAt: Date.now(),
  };
  const list = [entry, ...readVSP()];
  writeVSP(list);
  return entry;
}

export function deleteVSPHistory(id: string) {
  writeVSP(readVSP().filter((e) => e.id !== id));
}

export function clearVSPHistory() {
  writeVSP([]);
}

// ==================== Exam 历史记录 ====================

export interface ExamHistoryEntry {
  id: string;
  savedAt: number;
  name: string;
  staff_id: string;
  exam_idx: string;
  dialog: string;
  result: string;
}

function readExam(): ExamHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.exam);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeExam(entries: ExamHistoryEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.exam, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* non-fatal */
  }
}

export function listExamHistory(): ExamHistoryEntry[] {
  return readExam();
}

export function saveExamHistory(payload: Omit<ExamHistoryEntry, 'id' | 'savedAt'>): ExamHistoryEntry {
  const entry: ExamHistoryEntry = {
    ...payload,
    id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    savedAt: Date.now(),
  };
  const list = [entry, ...readExam()];
  writeExam(list);
  return entry;
}

export function deleteExamHistory(id: string) {
  writeExam(readExam().filter((e) => e.id !== id));
}

export function clearExamHistory() {
  writeExam([]);
}

// ==================== Adventure 历史记录 ====================

export interface AdventureHistoryEntry {
  id: string;
  savedAt: number;
  name: string;
  staff_id: string;
  adventure_id: number;
  current_node: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  total_score: number;
  choices_history: string; // JSON string
  visited_nodes: string; // JSON string
  game_mode: string;
}

function readAdventure(): AdventureHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.adventure);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAdventure(entries: AdventureHistoryEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.adventure, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* non-fatal */
  }
}

export function listAdventureHistory(): AdventureHistoryEntry[] {
  return readAdventure();
}

/** 获取某个用户某个冒险的最新存档 */
export function getAdventureHistory(name: string, adventure_id: number): AdventureHistoryEntry | null {
  const entries = readAdventure().filter(
    (e) => e.name === name && e.adventure_id === adventure_id
  );
  // 按 savedAt 降序，返回最新的一条
  return entries.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

/** 检查用户是否已完成过某个冒险 */
export function hasCompletedAdventure(name: string, adventure_id: number): boolean {
  return readAdventure().some(
    (e) => e.name === name && e.adventure_id === adventure_id && e.status === 'completed'
  );
}

/** 获取用户完成某个冒险的次数 */
export function getAdventureCompletedCount(name: string, adventure_id: number): number {
  return readAdventure().filter(
    (e) => e.name === name && e.adventure_id === adventure_id && e.status === 'completed'
  ).length;
}

/** 保存或更新冒险进度 */
export function saveAdventureHistory(payload: Omit<AdventureHistoryEntry, 'id' | 'savedAt'>): AdventureHistoryEntry {
  const entries = readAdventure();
  // 查找同用户同冒险的 in_progress 记录，更新它
  const existingIndex = entries.findIndex(
    (e) => e.name === payload.name && e.adventure_id === payload.adventure_id && e.status === 'in_progress'
  );

  const entry: AdventureHistoryEntry = {
    ...payload,
    id: existingIndex >= 0 ? entries[existingIndex].id : `adv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    savedAt: Date.now(),
  };

  if (existingIndex >= 0) {
    entries[existingIndex] = entry;
    writeAdventure(entries);
  } else {
    const list = [entry, ...entries];
    writeAdventure(list);
  }
  return entry;
}

/** 将某个进行中的冒险标记为 abandoned */
export function abandonAdventureHistory(name: string, adventure_id: number) {
  const entries = readAdventure();
  const idx = entries.findIndex(
    (e) => e.name === name && e.adventure_id === adventure_id && e.status === 'in_progress'
  );
  if (idx >= 0) {
    entries[idx].status = 'abandoned';
    writeAdventure(entries);
  }
}

/** 删除某条冒险历史 */
export function deleteAdventureHistory(id: string) {
  writeAdventure(readAdventure().filter((e) => e.id !== id));
}

/** 清除所有冒险历史 */
export function clearAdventureHistory() {
  writeAdventure([]);
}

/** 获取用户最近的一次冒险存档 */
export function getRecentAdventureSave(name: string): AdventureHistoryEntry | null {
  const entries = readAdventure().filter((e) => e.name === name);
  return entries.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}
