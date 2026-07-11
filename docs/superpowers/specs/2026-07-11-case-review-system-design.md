# 门诊病例审核系统设计

## 概述

为门诊模块添加病例审核机制：所有病例必须经过管理员人工审核后才能被门诊调用。新增共享病例池（case_pool），管理员在管理页面预先生成并审核病例，审核通过的病例进入共享池，门诊从池中取用。

## 背景

当前门诊的「叫号」和「一键获取4位患者」会实时调用 AI 生成新病例，未经人工审核直接用于问诊。需要改为审核制，确保教学质量。

## 数据库设计

### 新增表：case_pool

```sql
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
    status TEXT DEFAULT 'pending_review',     -- pending_review | approved | rejected
    review_comment TEXT,                      -- 审核备注（拒绝原因等）
    reviewed_by TEXT,                         -- 审核人 staff_id
    reviewed_at TIMESTAMP,
    generated_by TEXT,                        -- 生成人 staff_id
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 修改 generated_cases 表

新增可选字段用于追溯来源：

```sql
ALTER TABLE generated_cases ADD COLUMN pool_id TEXT;
```

## 后端 API

### 新增路由（位于 main.py）

| 方法 | 路径 | 功能 | 请求参数 | 返回 |
|------|------|------|---------|------|
| GET | `/api/case-pool` | 列表查询 | `status?`, `specialty?`, `complexity?`, `page?`, `limit?` | `{success, cases[], total, message}` |
| GET | `/api/case-pool/{id}` | 获取详情 | — | `{success, case, message}` |
| POST | `/api/case-pool/generate` | AI 生成 | `{specialty, complexity?, count?}` | `{success, cases[], message}` |
| PUT | `/api/case-pool/{id}/review` | 审核 | `{status, review_comment?}` | `{success, message}` |
| POST | `/api/case-pool/batch-review` | 批量审核 | `{ids[], status, review_comment?}` | `{success, count, message}` |
| DELETE | `/api/case-pool/{id}` | 删除 | — | `{success, message}` |

### 改造现有路由

**POST /api/schedule-next**
- 删除原有的 AI 生成逻辑
- 改为：从 `case_pool` 取 `status=approved` 且 `specialty` 匹配的病例
- 通过事务：标记该病例为 `assigned` → 复制到 `generated_cases`（绑定 user/week/day，记录 pool_id）
- 若无可用病例 → 返回 `{success: false, message: "该专科暂无已审核病例，请联系管理员", end_of_day: false}`

**POST /api/populate-queue**
- 删除原有的 AI 生成 + 复用逻辑
- 改为：从 `case_pool` 取最多 4 个 `status=approved` 且 `specialty` 匹配的病例
- 逐个复制到 `generated_cases`（绑定 user/week/day）
- 若不足 4 个 → 能取多少取多少，前端显示剩余缺口

**POST /api/generate-case**
- 保留但改为管理员专用（不再被门诊前端调用）

### 请求/响应模型（位于 models.py）

```
CasePoolGenerateRequest:
  specialty: str
  complexity: int? (default 3)
  count: int? (default 1, max 5)

CasePoolReviewRequest:
  status: str  # "approved" | "rejected"
  review_comment: str?

CasePoolBatchReviewRequest:
  ids: list[str]
  status: str
  review_comment: str?

CasePoolResponse:
  success: bool
  case: CasePoolItem?
  cases: list[CasePoolItem]?
  message: str

CasePoolItem (Pydantic model):
  id: str
  template_id: int | None
  patient_name: str
  gender: str
  age: int
  chief_complaint: str
  prompt: str
  scoring: str
  voice: str
  avatar: str | None
  hidden_info: str
  diagnostic_complexity: int
  info_noise_level: int
  communication_challenge: int
  specialty: str | None
  regional_exam: dict | None
  structured_auxiliary_exam: dict | None
  timeline_events: dict | None
  status: str
  review_comment: str | None
  reviewed_by: str | None
  reviewed_at: str | None
  generated_by: str | None
  created_at: str
```

## 前端设计

### 新增组件：CasePoolManager

遵循 `UserManager.jsx` 的布局风格，左列表 + 右详情。

**权限门控：** `auth_administrator === 'yes'`

**左侧面板：**
- 顶部筛选栏：专科下拉（继承现有专科列表）、状态筛选（全部/待审/已通过/已拒绝）、难度筛选
- 病例列表卡片：每项显示患者姓名、性别/年龄、主诉（截断）、专科、状态徽标（颜色：待审=黄色、通过=绿色、拒绝=红色）
- 列表支持分页

**右侧面板（选中病例后）：**
- 顶部：患者姓名 + 状态大徽标 + 审核操作按钮
- 基本信息区：性别、年龄、主诉、专科、难度
- AI 完整内容展示区（只读）：
  - 现病史/既往史/家族史段落
  - 体格检查（7区域）
  - 辅助检查（必查+异常发现）
  - 诊断
  - 评分标准
- 审核操作区：
  - 「批准」按钮 → 绿色，确认后状态变为 approved
  - 「拒绝」按钮 → 红色，弹出输入框填写原因
  - 已审核后显示审核人和审核时间

**生成入口：**
- 顶部「生成病例」按钮 → 弹出模态框：
  - 专科选择（必选）
  - 难度选择（1-5，默认3）
  - 生成数量（1-5，默认1）
  - 确认后后台异步生成，生成完成自动刷新列表

### App.jsx 改动

```jsx
// 新增 import
import CasePoolManager from './components/CasePoolManager'

// renderContent 中新增 case
case 'case-pool-manager':
  return isAdmin ? <CasePoolManager user={user} /> : <div className="no-permission">您没有病例管理权限</div>

// 管理菜单新增项 (isAdmin 守卫下)
<button className="dropdown-item" onClick={() => { setCurrentView('case-pool-manager'); setAdminMenuOpen(false) }}>
  <FileText size={16} /> 病例管理
</button>
```

## 门诊调用改造

### 修改 OutpatientMode.tsx

- `handleCallNext` 不再接收 AI 生成的新病例
- `handlePopulateQueue` 不再触发批量生成
- 后端 `schedule_next` 和 `populate_queue` 改为只从已审核池取
- 当无可用病例时，前端显示提示信息

## 边界情况处理

| 场景 | 处理方式 |
|------|---------|
| 池中无已审核病例 | 后端返回明确错误信息，前端显示提示「该专科暂无已审核病例，请联系管理员」 |
| 已审核病例不足4个 | 能取多少取多少，返回剩余数量提示 |
| 同一病例被并发调用 | 池中病例可复用，不限制同时使用次数。generated_cases 是副本，互不影响 |
| 病例审核后被修改 | 病例内容不可修改。如需修改，只能拒绝后重新生成 |
| 池中病例过多 | 暂不设自动清理，管理页面提供删除功能 |

## 数据流完整流程

```
管理员生成与审核:
  CasePoolManager → POST /api/case-pool/generate → AI 生成 → status=pending_review
  CasePoolManager → 查看详情 → 批准/拒绝 → PUT /api/case-pool/{id}/review

门诊调用:
  OutpatientMode → 叫号 → POST /api/schedule-next
    → backend: SELECT * FROM case_pool WHERE status='approved' AND specialty=? LIMIT 1
    → 事务: INSERT INTO generated_cases (复制内容 + 绑定 user/week/day + 记录 pool_id)
    → return case to frontend（pool 中病例可被多人复用）

  OutpatientMode → 一键获取 → POST /api/populate-queue
    → backend: SELECT * FROM case_pool WHERE status='approved' AND specialty=? LIMIT 4
    → 逐个 INSERT INTO generated_cases（绑定 user/week/day）
    → return cases to frontend
```

## 不需要改动

- 急诊模式（EmergencyMode）—— 仍然实时生成
- 冒险模式（AdventureMode）—— 不受影响
- 考试模式（ExamMode）—— 不受影响
- 用户认证和权限系统 —— 仅复用现有 admin 权限
