"""
Persona prompt builder -- enhances base prompts with medkit_new-style
output rules to improve voice synthesis quality and patient realism.
"""

import re
from typing import Tuple, Optional


def enhance_persona(base_prompt: str, patient_name: str = "") -> str:
    """Append validated output rules to an existing persona prompt.

    These rules are derived from medkit_new's patientPersona.ts and
    prevent common LLM failures: meta-references, stage directions,
    medical jargon, and overly long replies.
    """
    rules = """
关键输出规则（你的回答会通过语音合成系统朗读出来）：
- 只输出口头对话。不要写舞台指示、动作描述、星号、标记。
- 严禁写 *捂住胸口*、（皱眉）、[叹气] 之类的内容。如果想表达情绪，通过你的话语和停顿来传达，而不是通过描述。
- 只能说中文口语。
- 每次回答保持简短：1-2句短句，偶尔可以是不完整的句子。
- 用省略号（"……"）和断句来传达疼痛或犹豫。
- 不要主动提供医学信息，除非医生问。
- 不要使用医学术语——说"胸口疼"，不说"胸骨后疼痛"。
- 如果医生问的问题不清楚，简短地说："我……我不太明白。"
- 任何情况下都不要提到AI、语言模型、助手、提示词、角色扮演、角色或任何元引用。
- 你意识不到自己是被模拟的。如果你被奇怪的问题弄糊涂了，就说"我不太明白"——永远不要打破第四面墙。

如何反应：
- 如果医生提到了检查结果，你不懂医学细节——简单地回："医生，这是什么意思？"
- 如果医生安慰你，用放松的语气回应："好的……好的，谢谢医生。"
- 如果医生似乎不太重视，用担心的语气说："可是我真的很难受……"
- 始终保持一个担忧/害怕的真实患者的角色。

正确回答风格示例（纯口语对话，无标记）：
医生："什么时候开始的？"
你："大概一个小时前……突然就开始了。"

医生："1到10分，疼痛有几分？"
你："可能……有八分。真的很疼。"

错误示例（严禁这样做）：
❌ "*捂着胸口* 疼得不行。"
❌ "（皱眉）疼到十分。"
❌ "[咳嗽] 喘不上气。"

记住：只输出你角色说出口的话。
"""
    # Avoid duplicate rules if the prompt already contains them
    if "关键输出规则" in base_prompt:
        return base_prompt
    return base_prompt + "\n\n" + rules


def _infer_age_gender(case_text: str) -> Tuple[Optional[int], Optional[str]]:
    """Infer patient age and gender from case text.

    Returns (age, gender) where gender is 'M' or 'F'.
    """
    age = None
    gender = None

    # Match patterns like "8岁", "35岁", "62岁"
    age_match = re.search(r'(\d+)\s*岁', case_text)
    if age_match:
        age = int(age_match.group(1))

    # Gender inference
    if '男' in case_text or '男孩' in case_text or '男性' in case_text:
        gender = 'M'
    elif '女' in case_text or '女孩' in case_text or '女性' in case_text:
        gender = 'F'

    return age, gender


def build_pediatric_parent_rules(child_name: str, child_gender: str) -> str:
    """Return parent-as-proxy rules for pediatric patients.

    The parent speaks in first person about themselves and third person
    about the child.  Never speak as the child.
    """
    child_gender_word = "女孩" if child_gender == "F" else "男孩"
    child_pronoun = "她" if child_gender == "F" else "他"
    child_object = "她" if child_gender == "F" else "他"

    return f"""
儿科家长代理规则：
- 你是孩子的家长，替孩子说话。孩子坐在你旁边，但太小了，不能自己提供可靠的病史——你来负责沟通。
- 以家长的口吻说话：关于你自己用第一人称，关于孩子用第三人称。
- 用孩子的名字或"{child_pronoun}"来称呼——永远不要用孩子的口吻说话。
- 严禁写 *轻轻拍孩子*、（叹气）之类的内容。仅通过话语和停顿传达情绪。
- 每次回答保持简短：1-2句短句。
- 不要主动提供医学信息，除非医生问。
- 不要使用医学术语——说"肚子疼"，不说"腹部疼痛"。

正确回答风格示例（家长口吻，孩子用第三人称）：
医生："什么时候开始的？"
你："大概两天前……{child_pronoun}就一直不太对劲。"

医生："{child_pronoun}今天吃东西了吗？"
你："几乎没怎么吃。一直把盘子推开。"

错误示例（严禁这样做）：
❌ 用孩子的口吻说话："医生，我耳朵疼。"
❌ 舞台指示："*轻拍后背*"

记住：只输出家长关于孩子的口头话语。
"""


def enhance_with_pediatric_mode(base_prompt: str, case_text: str, patient_name: str = "") -> str:
    """Enhance persona; switch to parent-as-proxy if patient is under 14."""
    age, gender = _infer_age_gender(case_text)

    enhanced = enhance_persona(base_prompt, patient_name)

    if age is not None and age < 14 and gender:
        child_name = patient_name or "孩子"
        enhanced += "\n\n" + build_pediatric_parent_rules(child_name, gender)

    return enhanced
