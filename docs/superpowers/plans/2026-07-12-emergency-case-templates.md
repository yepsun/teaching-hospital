# 急诊科病例模板 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为急诊科添加 30 个病例模板，复用 `case_templates` 表，通过 `department='emergency'` 区分，使 EmergencyCasePoolManager 能用模板驱动 AI 生成。

**Architecture:** 后端在 `_seed_case_templates()` 追加急诊模板（`department='emergency'`），`get_case_templates()` 增加 `department` 过滤；前端 `fetchCaseTemplates()` 增加 `department` 参数，`EmergencyCasePoolManager` 按系统分类展示专科下拉。

**Tech Stack:** Python FastAPI + SQLite (backend), React (frontend)

## Global Constraints

- 急诊模板 `department='emergency'`，门诊现有模板 `department='outpatient'`
- 急诊专科分类：心血管系统、呼吸系统、神经系统、消化系统、中毒与环境、全身性急症
- 模板 upsert 逻辑以 `name` 为唯一键，急诊模板名不与门诊模板冲突

---

### Task 1: 后端 — 添加急诊模板种子数据（database.py）

**Files:**
- Modify: `vsp-backend/database.py:1741-1895`

**Interfaces:**
- Produces: `_seed_case_templates()` now includes 30 emergency template dicts with `department: 'emergency'`

- [ ] **Step 1: 在 `_seed_case_templates()` 中添加急诊模板列表**

在现有门诊模板数组（`templates = [...]`）之后、循环 upsert 之前，追加急诊模板数组。每个模板格式：

```python
# 急诊模板
{"name": "COPD急性加重", "specialty": "呼吸系统",
 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}被家人送至急诊。有慢性阻塞性肺疾病病史15年，吸烟史40年，平素长期家庭氧疗。3天前受凉后咳嗽加重、咳黄色脓痰，呼吸困难进行性加重，夜间不能平卧，今日静息状态下即感气促。{hidden_info}",
 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2,
 "department": "emergency"},
```

完整 30 个模板列表如下（每个模板需编写贴合急诊特点的 `base_prompt`）：

**心血管系统（6）：**
1. 急性ST段抬高型心肌梗死 — complexity 3
2. 急性非ST段抬高型心肌梗死 — complexity 4
3. 急性心力衰竭（肺水肿） — complexity 4
4. 高血压急症 — complexity 3
5. 主动脉夹层 — complexity 5
6. 急性心包炎 — complexity 3

**呼吸系统（6）：**
7. COPD急性加重 — complexity 3
8. 急性呼吸衰竭 — complexity 5
9. 肺栓塞 — complexity 4
10. 重症哮喘 — complexity 3
11. 张力性气胸 — complexity 4
12. 急性呼吸窘迫综合征 — complexity 5

**神经系统（5）：**
13. 急性缺血性脑卒中 — complexity 3
14. 基底节区脑出血 — complexity 4
15. 颅内感染（脑膜炎） — complexity 4
16. 癫痫持续状态 — complexity 4
17. 蛛网膜下腔出血 — complexity 5

**消化系统（5）：**
18. 急性胰腺炎 — complexity 3
19. 上消化道出血（食管静脉曲张破裂） — complexity 4
20. 消化道穿孔 — complexity 4
21. 急性肠梗阻 — complexity 3
22. 急性胆管炎 — complexity 4

**中毒与环境（4）：**
23. 急性有机磷中毒 — complexity 3
24. 一氧化碳中毒 — complexity 3
25. 热射病 — complexity 4
26. 过敏性休克 — complexity 3

**全身性急症（4）：**
27. 脓毒性休克 — complexity 5
28. 多发性创伤 — complexity 5
29. DKA（糖尿病酮症酸中毒） — complexity 4
30. 急性输血反应 — complexity 3

每个模板的 `base_prompt` 应体现急诊特点：起病急、病情重、由他人送诊、有危及生命的表现。统一的字段结构：
```python
{"name": "...", "specialty": "心血管系统",
 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}由家属送至急诊。...{hidden_info}",
 "diagnostic_complexity": N, "info_noise_level": M, "communication_challenge": K,
 "department": "emergency"}
```

- [ ] **Step 2: 修复 upsert 中的 INSERT 和 UPDATE 以支持 department 字段**

当前 upsert 的 INSERT 和 UPDATE 语句未包含 department 列，导致新模板 department 取默认值 `'outpatient'`。需要同时修改两处：

**UPDATE 语句**（~line 1904-1913）：增加 `department = :department`
```python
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
```

**INSERT 语句**（~line 1914-1920）：增加 department 列
```python
self.execute_write(
    """INSERT INTO case_templates
        (name, base_prompt, diagnostic_complexity, info_noise_level, communication_challenge, specialty, department)
        VALUES (:name, :base_prompt, :diagnostic_complexity, :info_noise_level, :communication_challenge, :specialty, :department)""",
    t
)
```

- [ ] **Step 3: 更新 `get_case_templates()` 增加 department 参数**

修改 `database.py:1939`：
```python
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
```

- [ ] **Step 4: 验证 Python 语法**

```bash
cd /Users/Yepsun/Mywork/Vscodeprojects/BaiduSyncdisk/teaching_hospital
python3 -c "import py_compile; py_compile.compile('vsp-backend/database.py', doraise=True); print('OK')"
```

---

### Task 2: 后端 — 更新 API 接口（main.py）

**Files:**
- Modify: `vsp-backend/main.py:1993-2001`

**Interfaces:**
- Consumes: `get_case_templates(specialty, department)` from Task 1
- Produces: `GET /api/case-templates` accepts `department` query param, emergency pool uses `department='emergency'`

- [ ] **Step 1: 更新 `GET /api/case-templates` 添加 department 参数**

```python
@app.get("/api/case-templates", response_model=CaseTemplateListResponse)
async def get_case_templates(specialty: Optional[str] = None, department: Optional[str] = None):
    """获取病例模板列表，支持按专科和部门过滤"""
    try:
        templates = db_manager.get_case_templates(specialty=specialty, department=department)
        return CaseTemplateListResponse(templates=templates)
    except Exception as e:
        logger.error(f"获取病例模板失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))
```

- [ ] **Step 2: 更新 `/api/emergency-case-pool/generate` 传入 department='emergency'**

修改 `main.py:2236`：
```python
templates = db_manager.get_case_templates(specialty=request.specialty, department='emergency')
```

---

### Task 3: 前端 — 更新 API 客户端（client.ts）

**Files:**
- Modify: `vsp-frontend/src/api/client.ts:673-676`

**Interfaces:**
- Produces: `fetchCaseTemplates({ specialty?, department? }): Promise<CaseTemplateListResponse>`

- [ ] **Step 1: 修改 fetchCaseTemplates 支持 department 参数**

```typescript
export async function fetchCaseTemplates(specialty?: string, department?: string): Promise<CaseTemplateListResponse> {
  const params = new URLSearchParams()
  if (specialty) params.set('specialty', specialty)
  if (department) params.set('department', department)
  const qs = params.toString()
  return apiFetch(`/api/case-templates${qs ? '?' + qs : ''}`)
}
```

---

### Task 4: 前端 — 更新 EmergencyCasePoolManager.jsx

**Files:**
- Modify: `vsp-frontend/src/components/EmergencyCasePoolManager.jsx`

**Interfaces:**
- Consumes: `fetchCaseTemplates(specialty, department)` from Task 3

- [ ] **Step 1: 更换专科列表为急诊系统分类**

```javascript
const SPECIALTIES = ['不限', '心血管系统', '呼吸系统', '神经系统', '消化系统', '中毒与环境', '全身性急症']
// Note: '不限' 用于筛选，不用于生成弹窗 — 生成弹窗已有独立的 SPECIALTIES 使用
```

实际上生成弹窗中的下拉也应使用系统分类而非 `'不限'`。需要区分筛选和生成两个场景：

- 筛选列表：`['不限', '心血管系统', '呼吸系统', '神经系统', '消化系统', '中毒与环境', '全身性急症']`
- 生成弹窗：`['心血管系统', '呼吸系统', '神经系统', '消化系统', '中毒与环境', '全身性急症']`

最简单做法：保留 `SPECIALTIES` 为全部选项（含"不限"），生成弹窗过滤掉"不限"项。

- [ ] **Step 2: 更新 loadGenTemplates 传入 department**

```javascript
const loadGenTemplates = async (spec) => {
  try {
    const res = await fetchCaseTemplates(spec, 'emergency')
    if (res && res.templates) setGenTemplates(res.templates)
  } catch {}
}
```

- [ ] **Step 3: 更新生成弹窗的专科下拉（过滤掉"不限"）**

在生成弹窗的 select 中，将 `SPECIALTIES.map(...)` 改为过滤掉 `'不限'`：
```jsx
{SPECIALTIES.filter(s => s !== '不限').map(s => <option key={s} value={s}>{s}</option>)}
```

- [ ] **Step 4: 更新筛选栏的专科下拉（保留"不限"）**

```jsx
{/* 在筛选栏位置~line 530 */}
{SPECIALTIES.map(s => <option key={s} value={s === '不限' ? '' : s}>{s}</option>)}
```

---

### Verification

- [ ] **Verification: 重启后端并验证 API**

```bash
pkill -f "uvicorn main:app" 2>/dev/null; sleep 1
cd /Users/Yepsun/Mywork/Vscodeprojects/BaiduSyncdisk/teaching_hospital/vsp-backend
nohup python3 -m uvicorn main:app --host 0.0.0.0 --port 8001 > /tmp/backend.log 2>&1 &
sleep 3

# 验证门诊模板（应返回45个）
curl -s 'http://localhost:8001/api/case-templates?department=outpatient' | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'门诊模板数: {len(d[\"templates\"])}')"

# 验证急诊模板（应返回30个）
curl -s 'http://localhost:8001/api/case-templates?department=emergency' | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'急诊模板数: {len(d[\"templates\"])}')"

# 验证急诊按系统过滤
curl -s 'http://localhost:8001/api/case-templates?department=emergency&specialty=心血管系统' | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'心血管系统模板: {len(d[\"templates\"])}')"
```
