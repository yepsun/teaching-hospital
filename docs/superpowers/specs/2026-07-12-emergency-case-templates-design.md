# 急诊科病例模板设计

## 概述

为急诊科添加病例模板系统，复用已有的 `case_templates` 表结构，通过 `department` 字段区分门诊/急诊模板，使 `EmergencyCasePoolManager` 能正常使用模板驱动的 AI 病例生成功能。

## 背景

- 门诊已有 45 个病例模板，分布在 8 个专科（普通内科、呼吸科等）
- 急诊科目前仅有 3 个硬编码完整病例（JSON 文件），`case_templates` 表中没有急诊模板
- `EmergencyCasePoolManager` 已接入模板生成流程，但因无急诊模板导致"暂无病例模板"
- `case_templates` 表已有 `department` 列（默认 `'outpatient'`），可直接利用

## 疾病谱

### 心血管系统（6 个）

| 疾病 | 复杂度 | 要点 |
|------|:------:|------|
| 急性ST段抬高型心肌梗死 | 3 | 已有病例→拆解为模板，胸骨后压榨痛、大汗、含服硝酸甘油无效 |
| 急性非ST段抬高型心肌梗死 | 4 | 静息性胸痛、肌钙蛋白升高、ST段压低 |
| 急性心力衰竭（肺水肿） | 4 | 端坐呼吸、咳粉红泡沫痰、双肺湿啰音 |
| 高血压急症 | 3 | 血压>180/120mmHg、头痛、视物模糊、靶器官损害 |
| 主动脉夹层 | 5 | 撕裂样胸背痛、双上肢血压差异、CXR纵隔增宽 |
| 急性心包炎 | 3 | 胸骨后锐痛、前倾位缓解、心包摩擦音 |

### 呼吸系统（6 个）

| 疾病 | 复杂度 | 要点 |
|------|:------:|------|
| 慢性阻塞性肺疾病急性加重 | 3 | 咳痰喘加重、脓痰、呼吸困难 |
| 急性呼吸衰竭 | 5 | 严重低氧、呼吸窘迫、血气分析异常 |
| 肺栓塞 | 4 | 已有病例→拆解为模板，胸痛、咯血、呼吸困难三联征 |
| 重症哮喘 | 3 | 端坐呼吸、喘鸣、三凹征、吸入药物无效 |
| 张力性气胸 | 4 | 突发胸痛、呼吸困难、气管偏移、叩诊鼓音 |
| 急性呼吸窘迫综合征 | 5 | 严重低氧、双肺浸润影、非心源性肺水肿 |

### 神经系统（5 个）

| 疾病 | 复杂度 | 要点 |
|------|:------:|------|
| 急性缺血性脑卒中 | 3 | 偏瘫、失语、NIHSS评分、溶栓时间窗 |
| 基底节区脑出血 | 4 | 已有病例→拆解为模板，意识障碍、偏瘫、高血压史 |
| 颅内感染（脑膜炎） | 4 | 发热、头痛、呕吐、颈强直、脑膜刺激征 |
| 癫痫持续状态 | 4 | 持续抽搐、意识障碍、需紧急终止 |
| 蛛网膜下腔出血 | 5 | 雷击样头痛、意识障碍、CT显示蛛网膜下腔高密度 |

### 消化系统（5 个）

| 疾病 | 复杂度 | 要点 |
|------|:------:|------|
| 急性胰腺炎 | 3 | 腹痛向背放射、恶心呕吐、血淀粉酶升高 |
| 上消化道出血（食管静脉曲张破裂） | 4 | 呕血、黑便、肝硬化史、血流动力学不稳定 |
| 消化道穿孔 | 4 | 已有病例→拆解为模板，板状腹、气腹征、剧烈腹痛 |
| 急性肠梗阻 | 3 | 腹胀、腹痛、呕吐、肛门停止排便排气 |
| 急性胆管炎 | 4 | 腹痛、发热、黄疸（Charcot三联征） |

### 中毒与环境（4 个）

| 疾病 | 复杂度 | 要点 |
|------|:------:|------|
| 急性有机磷中毒 | 3 | 毒蕈碱样+烟碱样症状、胆碱酯酶降低 |
| 一氧化碳中毒 | 3 | 昏迷、皮肤樱桃红、COHb升高 |
| 热射病 | 4 | 高热>40℃、意识障碍、无汗、多器官损伤 |
| 过敏性休克 | 3 | 接触过敏原后突发、皮疹、喉头水肿、血压下降 |

### 全身性急症（4 个）

| 疾病 | 复杂度 | 要点 |
|------|:------:|------|
| 脓毒性休克 | 5 | 感染+低血压+乳酸升高+器官功能障碍 |
| 多发性创伤 | 5 | 交通事故、多发骨折、失血性休克、ISS评分 |
| DKA（糖尿病酮症酸中毒） | 4 | 高血糖、酮症、酸中毒、脱水 |
| 急性输血反应 | 3 | 输血中突发、发热、溶血、低血压 |

总计：30 个模板

## 技术设计

### 存储结构

复用 `case_templates` 表，已有 `department TEXT DEFAULT 'outpatient'`，新增急诊模板时：
- `department = 'emergency'`
- `specialty` = 系统名称（如"心血管系统"、"呼吸系统"等）
- 其余字段（`name`、`base_prompt`、`diagnostic_complexity`、`info_noise_level`、`communication_challenge`）与门诊模板一致

### 后端变更

#### `database.py`
- **`init_case_templates_table()`**：无变化，已有 `department` 列
- **`_seed_case_templates()`**：追加 30 个急诊模板，每个模板字典增加 `department: 'emergency'` 键
- **`get_case_templates()`**：新增 `department` 参数，支持按部门过滤
  ```python
  def get_case_templates(self, specialty: Optional[str] = None, department: Optional[str] = None) -> List[Dict[str, Any]]:
  ```

#### `main.py`
- **`GET /api/case-templates`**：新增可选的 `department` 查询参数，透传给 `get_case_templates()`
- **`POST /api/emergency-case-pool/generate`**：调用 `get_case_templates()` 时传入 `department='emergency'`，确保只使用急诊模板

### 前端变更

#### `api/client.ts`
- **`fetchCaseTemplates()`**：新增 `department?: string` 参数，API 调用时带上 `&department=...`

#### `EmergencyCasePoolManager.jsx`
- 模板拉取改为 `fetchCaseTemplates({ specialty, department: 'emergency' })`
- 专科下拉选项改为急诊的 6 个系统名称：
  `['不限', '心血管系统', '呼吸系统', '神经系统', '消化系统', '中毒与环境', '全身性急症']`
- 紧急注意：系统名称与门诊的 `SPECIALTIES` 冲突，需确认下拉互不影响（已隔离，EmergencyCasePoolManager 有独立的 `specialties` 列表）

### 模板格式示例

```python
{"name": "COPD急性加重", "specialty": "呼吸系统",
 "base_prompt": "你是一位{age}岁{gender}患者，名叫{patient_name}。因{chief_complaint}来急诊就诊。有慢性阻塞性肺疾病病史15年，吸烟史40年。3天前受凉后咳嗽加重、咳黄色脓痰，活动后呼吸困难明显加重，夜间不能平卧。{hidden_info}",
 "diagnostic_complexity": 3, "info_noise_level": 2, "communication_challenge": 2,
 "department": "emergency"}
```

### 已存在病例处理

现有的 3 个硬编码完整病例（`cases_emergency.json`）将继续保留作为 JSON 文件兜底。拆解为模板后，AI 生成的病例可与之并存，互不影响。

## 风险与注意事项

1. **模板不易过多**：30 个约覆盖急诊常见病，无需追求全面覆盖
2. **department 默认值**：已有门诊模板的 `department` 为 `NULL`（默认值 `'outpatient'`），新增字段需确保不影响现有查询
3. **前端隔离**：EmergencyCasePoolManager 的专科下拉独立于 CasePoolManager，互不干扰
4. **新模板 base_prompt** 应体现急诊特点（起病急、病情重、需快速判断处理）
