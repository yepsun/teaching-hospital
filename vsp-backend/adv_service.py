"""
ADV服务：基于LLM生成病例冒险游戏剧本
"""

import json
import textwrap
from dataclasses import dataclass, asdict
from typing import Any, Dict, Optional
from openai import OpenAI
import httpx

from config import get_settings
from ai_service import _safe_json_parse

settings = get_settings()


@dataclass
class Step1Result:
    """Step1结果：从病例提取的教学结构化内容"""
    core_diagnosis: list
    learning_objectives: list
    key_knowledge_points: dict
    key_decision_nodes: list
    common_errors: list

    def to_dict(self) -> Dict[str, Any]:
        return {
            "核心诊断": self.core_diagnosis,
            "学习目标": self.learning_objectives,
            "关键知识点": self.key_knowledge_points,
            "关键决策节点": self.key_decision_nodes,
            "常见错误": self.common_errors
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Step1Result":
        return cls(
            core_diagnosis=data.get("核心诊断", []),
            learning_objectives=data.get("学习目标", []),
            key_knowledge_points=data.get("关键知识点", {}),
            key_decision_nodes=data.get("关键决策节点", []),
            common_errors=data.get("常见错误", [])
        )


@dataclass
class Step2Result:
    """Step2结果：节点图和完整剧本"""
    node_graph: Dict[str, Any]
    full_script: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "节点图": self.node_graph,
            "完整剧本": self.full_script
        }


class ADVService:
    """ADV剧本生成服务"""

    def __init__(self):
        # 创建自定义 http_client 以避免 proxies 问题
        http_client = httpx.Client(timeout=60.0)
        self.client = OpenAI(
            api_key=settings.deepseek_api_key,
            base_url=settings.deepseek_base_url,
            http_client=http_client
        )
        self.model_name = settings.deepseek_model

    # ========== 系统Prompt定义 ==========

    STEP1_SYSTEM_PROMPT = """你是一名负责设计临床教学案例的医学教育专家。

任务：从给定的完整病例中，提炼用于教学的结构化内容，包括：
1）核心诊断
2）学习目标（标明认知层级：记忆/理解/应用/分析）
3）关键知识点（按病史采集、体格检查、辅助检查、诊断与鉴别诊断、治疗决策、病程与随访分类）
4）关键决策节点（适合做成文字冒险游戏中的节点）
5）常见错误/易错点（适合作为错误选项或陷阱）

要求：
- 严格输出 JSON 格式。
- 不要添加多余说明文字，不要使用 markdown，只返回 JSON。
- 所有字段使用中文。
- JSON 顶层结构如下：
{
  "核心诊断": [...],
  "学习目标": [
    {"内容": "...", "层级": "记忆/理解/应用/分析"},
    ...
  ],
  "关键知识点": {
    "病史采集": ["..."],
    "体格检查": ["..."],
    "辅助检查": ["..."],
    "诊断与鉴别诊断": ["..."],
    "治疗决策": ["..."],
    "病程与随访": ["..."]
  },
  "关键决策节点": [
    {
      "节点ID": "N1",
      "阶段": "admission|daily_rounds|complications|treatment_response|discharge",
      "考核维度": "history_taking|physical_exam|auxiliary_exam|diagnosis|treatment|communication",
      "问题": "此处在游戏中要让学生做出什么决策？",
      "意图": "简要说明教学考察点"
    }
  ],
  "常见错误": [
    "......",
    "......"
  ]
}"""

    STEP2_SYSTEM_PROMPT_NODE_GRAPH = """你是一名医学教育与交互叙事设计专家。

任务：根据给定的教学结构化内容（核心诊断、学习目标、关键知识点、关键决策节点、常见错误），
先设计一个"节点骨架图"，用于文字冒险游戏。

要求：
- 节点数量：关键节点 8-12 个（纯问题/决策节点），结局节点 2 个。
- 需要包括：起始节点、若干病史/查体/检查/诊断/治疗相关节点，以及 2 个不同结局节点（好结局和坏结局）。
- 总节点数控制在 10-14 个（关键节点 + 结局节点）。
- 每个节点要标明：
  - id（如 N1, N2, N3...，使用N+数字格式，从N1开始）
  - 类型（question/ending）
  - 简要描述（发生在什么情境，要考什么）
  - 关联知识点（引用输入中对应的条目文本即可）
  - 父节点（从哪个节点进入，如"N1"）
- 结局节点ID格式为"ending_"+类型，如"ending_good", "ending_bad", "ending_neutral"等。
- 结局节点要说明结局类型（good/bad/neutral）以及触发条件概述。

输出格式：
- 严格使用 JSON。
- 顶层结构：
{
  "节点列表": [
    {
      "id": "N1",
      "类型": "question",
      "描述": "……",
      "关联知识点": ["...", "..."],
      "父节点": null
    },
    ...
  ],
  "结局节点": [
    {
      "id": "ending_good",
      "类型": "good",
      "描述": "……",
      "触发条件概述": "……"
    },
    ...
  ]
}
- 不要输出多余文字，不要使用 markdown。"""

    STEP2_SYSTEM_PROMPT_FULL_SCRIPT = """你是一名医学教育与交互叙事设计专家。

任务：在给定的"节点骨架图"基础上，为每个节点生成完整的文字冒险剧本内容。

输入包括：
1）已经审核过的教学结构化内容（核心诊断、学习目标、关键知识点、关键决策节点、常见错误）
2）节点骨架图（节点列表 + 结局节点）

输出要求：
- 严格使用 JSON。
- 必须生成完整的 JSON，不要截断任何内容。
- 如果内容较多，请保持简洁但确保 JSON 结构完整。
- 必须包含完整的 opening 字段，生成实际的开场白文本，不要留空或使用占位符。
- 顶层结构必须符合threestages系统要求：

{
  "meta": {
    "title": "剧本标题，使用病例的核心诊断",
    "version": "2.0",
    "difficulty": 2,
    "estimated_duration_minutes": 10,
    "case_summary": "病例一句话摘要",
    "learning_objectives": ["...", "..."]
  },
  "entry": "N1",
  "opening": {
    "type": "narration",
    "text": "【必须生成】开场白，用第二人称'你'描述初始场景。例如：'你是一名住院医师，今天轮到你在发热门诊值班...'（不少于50字）",
    "next": "N1"
  },
  "initial_state": {
    "day": 1,
    "hour": 9,
    "vitals": {"bp": "118/76", "hr": "102", "rr": "24", "spo2": "93%", "temp": "38.7"},
    "labs": {"WBC": "14.2", "CRP": "186"},
    "flags": {}
  },
  "nodes": {
    "N1": {
      "type": "question",
      "stage": "admission",
      "domain": "history_taking",
      "title": "节点标题",
      "scene": "情境文字，使用第二人称'你'。简洁的临床场景描述。",
      "index": 1,
      "choices": [
        {
          "code": "A",
          "text": "选项文本",
          "to": "N2",
          "feedback": "选择后的即时反馈和教学说明",
          "score": 2,
          "red_flags": [],
          "effects": {
            "set_flags": {"hx_complete": true},
            "vitals": {},
            "labs": {},
            "time_advance": {"hours": 0}
          }
        }
      ]
    },
    "ending_good": {
      "type": "ending",
      "ending_kind": "good",
      "title": "理想结局",
      "text": "结局描述...",
      "discharge_summary": "出院摘要（可选）"
    },
    "ending_bad": {
      "type": "ending",
      "ending_kind": "bad",
      "title": "病情恶化",
      "text": "结局描述...",
      "discharge_summary": ""
    }
  }
}

格式要求（必须严格遵守）：
1. nodes是字典/对象格式，不是数组。每个节点以节点ID作为key（如"N1", "N2", "ending_good"等）。
2. entry字段指定起始节点ID（通常是"N1"）。
3. 每个question类型节点必须包含：type, stage（admission/daily_rounds/complications/treatment_response/discharge）, domain（history_taking/physical_exam/auxiliary_exam/diagnosis/treatment/communication）, title, scene, choices, index（从1开始递增）。
4. choices数组中的每个选项必须包含：code（A/B/C/D）, text（选项文字）, to（跳转的节点ID）, feedback（反馈文字，说明对错原因）, score（得分变化，整数，正确+2，一般错误-1，严重错误-2/-3）, red_flags（红旗事件标签数组，没有则空数组）, effects（set_flags/vitals/labs/time_advance）。
5. ending类型节点的type为"ending"，必须有ending_kind字段（good/bad/neutral），可包含discharge_summary。
6. 关键节点（question类型）8-12个，结局节点（ending类型）2-3个，总节点数10-14个。
7. 每个非结局节点设置2-4个选项，至少1个正确、1个错误选项（引用输入中的'常见错误'）。
8. 住院病例需覆盖入院评估、查房/治疗、并发症/病情变化、出院决策等阶段。
9. 所有文本为中文，叙述文本使用简洁的临床场景描述。
10. 确保所有to跳转引用的节点ID都存在（自洽）。
11. 不要输出多余文字，不要使用markdown。"""

    # ========== 工具方法 ==========

    def _extract_json_from_markdown(self, text: str) -> str:
        """从 Markdown 代码块中提取 JSON 内容"""
        text = text.strip()
        if text.startswith("```json"):
            text = text[7:]
        elif text.startswith("```"):
            text = text[3:]
        if text.endswith("```"):
            text = text[:-3]
        return text.strip()

    def _call_llm(self, system_prompt: str, user_prompt: str) -> str:
        """调用LLM并返回内容"""
        try:
            response = self.client.chat.completions.create(
                model=self.model_name,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt}
                ],
                temperature=0.3,
                max_tokens=12000,
            )
            content = response.choices[0].message.content
            if not content:
                raise ValueError("API 返回了空内容")
            if hasattr(response.choices[0], 'finish_reason') and response.choices[0].finish_reason == 'length':
                raise ValueError("输出被截断（达到 token 限制），生成的内容可能不完整")
            return content
        except Exception as e:
            raise Exception(f"LLM调用失败: {str(e)}")

    # ========== Step1: 提取知识点 ==========

    def run_step1(self, case_text: str) -> Step1Result:
        """
        输入：完整病例文字
        输出：Step1Result（教学结构化内容）
        """
        user_prompt = f"以下是完整病例，请按要求提炼教学内容：\n\n{case_text}"
        raw_json_str = self._call_llm(self.STEP1_SYSTEM_PROMPT, user_prompt)

        if not raw_json_str:
            raise ValueError("API 返回了空内容，请检查 API Key 和网络连接")

        data = _safe_json_parse(raw_json_str)

        return Step1Result(
            core_diagnosis=data.get("核心诊断", []),
            learning_objectives=data.get("学习目标", []),
            key_knowledge_points=data.get("关键知识点", {}),
            key_decision_nodes=data.get("关键决策节点", []),
            common_errors=data.get("常见错误", [])
        )

    # ========== Step2: 生成剧本 ==========

    def run_step2(self, structured_data: Dict[str, Any]) -> Step2Result:
        """
        输入：教学结构化数据
        输出：Step2Result（节点图 + 完整剧本）
        """
        # 1）先生成节点骨架图
        user_prompt_graph = (
            "以下是经过教师审核的教学结构化内容，请基于此设计节点骨架图：\n\n"
            + json.dumps(structured_data, ensure_ascii=False, indent=2)
        )
        raw_graph_str = self._call_llm(self.STEP2_SYSTEM_PROMPT_NODE_GRAPH, user_prompt_graph)

        try:
            node_graph = _safe_json_parse(raw_graph_str)
        except ValueError as e:
            raise ValueError(f"节点骨架图解析失败: {e}")

        # 2）在节点骨架图基础上生成完整剧本
        combined_input = {
            "教学结构化内容": structured_data,
            "节点骨架图": node_graph
        }

        user_prompt_script = (
            "以下是教学结构化内容和节点骨架图，请基于此生成完整文字冒险剧本：\n\n"
            + json.dumps(combined_input, ensure_ascii=False, indent=2)
        )

        raw_script_str = self._call_llm(self.STEP2_SYSTEM_PROMPT_FULL_SCRIPT, user_prompt_script)

        try:
            full_script = _safe_json_parse(raw_script_str)
        except ValueError as e:
            raise ValueError(f"完整剧本解析失败: {e}")

        # 3) 后校验：修复指向不存在的节点的 to 跳转
        full_script = self._validate_and_fix_script(full_script)

        return Step2Result(node_graph=node_graph, full_script=full_script)

    def _validate_and_fix_script(self, script: Dict[str, Any]) -> Dict[str, Any]:
        """校验脚本自洽性：所有 to 跳转目标必须存在，否则重定向到最近的结局节点"""
        nodes = script.get("nodes", {})
        if not nodes:
            return script

        endings = [nid for nid, node in nodes.items()
                   if node.get("type") == "ending"]
        fallback = endings[0] if endings else None

        for node_id, node in nodes.items():
            if node.get("type") != "question":
                continue
            for choice in node.get("choices", []):
                target = choice.get("to")
                if target not in nodes:
                    logger.warning(
                        f"剧本 {script.get('meta', {}).get('title', '')} 中 "
                        f"{node_id}.{choice.get('code', '?')} 指向不存在的节点 {target}，"
                        f"已重定向到 {fallback}"
                    )
                    choice["to"] = fallback if fallback else node_id
        return script

    def _extract_json_from_markdown(self, text: str) -> str:
        """从 Markdown 代码块中提取 JSON 内容（保留兼容，已不再主流程使用）"""
        text = text.strip()
        if text.startswith("```json"):
            text = text[7:]
        elif text.startswith("```"):
            text = text[3:]
        if text.endswith("```"):
            text = text[:-3]
        return text.strip()


# 全局服务实例
adv_service = ADVService()
