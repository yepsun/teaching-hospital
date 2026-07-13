import json

script = {
    "meta": {
        "title": "社区获得性肺炎住院诊疗",
        "author": "system",
        "version": "2.0",
        "difficulty": 2,
        "estimated_duration_minutes": 10,
        "case_summary": "65岁男性，发热、咳嗽、咳黄痰3天，伴气促，门诊胸片提示右下肺斑片影，拟诊社区获得性肺炎收入呼吸内科。",
        "learning_objectives": [
            "识别重症肺炎危险信号",
            "掌握CAP初始评估与检查策略",
            "掌握经验性抗感染方案选择",
            "识别病情恶化并及时调整治疗",
            "掌握出院标准与健康宣教"
        ]
    },
    "entry": "q1",
    "opening": {
        "type": "narration",
        "text": "呼吸内科病房，周一上午9点。一名65岁男性患者由家属陪同办完入院手续，躺在32床。他面色潮红，呼吸稍促，时不时咳嗽几声。家属代诉：3天前受凉后出现发热，体温最高39.2℃，伴咳嗽、咳黄脓痰，今晨门诊胸片提示右下肺斑片影。你作为管床住院医，需要完成入院评估并制定诊疗计划。",
        "next": "q1"
    },
    "initial_state": {
        "day": 1,
        "hour": 9,
        "vitals": {"bp": "118/76", "hr": "102", "rr": "24", "spo2": "93%", "temp": "38.7"},
        "labs": {"WBC": "14.2", "CRP": "186", "PCT": "0.8"},
        "flags": {}
    },
    "nodes": {
        "q1": {
            "type": "question",
            "stage": "admission",
            "domain": "history_taking",
            "index": 1,
            "title": "入院首诊：病史采集",
            "scene": "患者精神萎靡，但能配合回答。家属只说了大概情况，还没系统追问。此时你最先做什么？",
            "choices": [
                {
                    "code": "A",
                    "text": "系统询问发热规律、咳嗽咳痰特点、基础疾病、用药史及过敏史",
                    "to": "q2",
                    "feedback": "完整的病史是制定方案的前提，你获取了关键信息：患者有高血压、2型糖尿病，近半年未接种肺炎疫苗。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"hx_complete": True}, "time_advance": {"hours": 0}}
                },
                {
                    "code": "B",
                    "text": "直接开具胸部CT、血培养和全套炎症指标",
                    "to": "q2",
                    "feedback": "检查有必要，但跳过系统病史采集容易遗漏基础病、过敏史等关键信息，也可能选择不恰当的检查组合。",
                    "score": -1,
                    "red_flags": ["跳过系统病史采集"],
                    "effects": {"set_flags": {"hx_complete": False, "delayed_assessment": True}, "time_advance": {"hours": 2}}
                },
                {
                    "code": "C",
                    "text": "先让患者休息，等家属想起什么再问",
                    "to": "q2",
                    "feedback": "延误关键信息采集。对于肺炎患者，合并症、免疫状态和用药史会显著影响初始治疗选择。",
                    "score": -2,
                    "red_flags": ["延误信息采集"],
                    "effects": {"set_flags": {"hx_complete": False, "delayed_assessment": True}, "time_advance": {"hours": 4}}
                }
            ]
        },
        "q2": {
            "type": "question",
            "stage": "admission",
            "domain": "physical_exam",
            "index": 2,
            "title": "体格检查重点",
            "scene": "你已经了解了患者有高血压、2型糖尿病，无药物过敏。现在准备进行体格检查。病房里患者半卧位，呼吸频率24次/分。",
            "choices": [
                {
                    "code": "A",
                    "text": "重点检查生命体征、肺部听诊、意识状态及有无紫绀",
                    "to": "q3",
                    "feedback": "针对性强。你听到右下肺湿啰音，spo2 93%（鼻导管吸氧2L/min），意识清楚，无紫绀。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"exam_focused": True}, "vitals": {"rr": "24", "spo2": "93%"}, "time_advance": {"hours": 0}}
                },
                {
                    "code": "B",
                    "text": "进行从头到脚的全面系统查体，不区分重点",
                    "to": "q3",
                    "feedback": "系统查体规范，但当前患者呼吸急促、发热，应优先完成针对性评估以判断严重程度，避免延误处理。",
                    "score": 0,
                    "red_flags": [],
                    "effects": {"set_flags": {"exam_focused": False}, "time_advance": {"hours": 1}}
                },
                {
                    "code": "C",
                    "text": "只测体温和血压，其余等上级医生查房",
                    "to": "q3",
                    "feedback": "查体不充分。对于肺炎患者，呼吸频率、氧合、意识是判断严重程度的核心指标，必须自己先评估。",
                    "score": -2,
                    "red_flags": ["查体不充分"],
                    "effects": {"set_flags": {"exam_focused": False, "delayed_assessment": True}, "time_advance": {"hours": 2}}
                }
            ]
        },
        "q3": {
            "type": "question",
            "stage": "admission",
            "domain": "auxiliary_exam",
            "index": 3,
            "title": "初始辅助检查",
            "scene": "患者右下肺湿啰音，spo2 93%（吸氧2L/min），血压118/76mmHg，心率102次/分。你需要安排初始检查。",
            "choices": [
                {
                    "code": "A",
                    "text": "血常规、CRP、PCT、肝肾功能、血气分析、痰涂片/培养、胸部CT",
                    "to": "q4",
                    "feedback": "合理的初始检查组合，兼顾病情评估、病原学检查和合并症筛查。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"labs_ordered": True}, "time_advance": {"hours": 2}}
                },
                {
                    "code": "B",
                    "text": "只做血常规和胸片，等结果再决定",
                    "to": "q4",
                    "feedback": "检查不足。对于需要住院的CAP患者，应评估严重程度指标（血气、PCT）和病原学，以指导治疗和判断预后。",
                    "score": -1,
                    "red_flags": ["检查不足"],
                    "effects": {"set_flags": {"labs_ordered": False}, "time_advance": {"hours": 1}}
                },
                {
                    "code": "C",
                    "text": "血培养、G试验、GM试验、Legionella/支原体抗体全套都查",
                    "to": "q4",
                    "feedback": "过度检查。对于普通CAP住院患者，常规血清学全套并非首选，应根据流行病学和临床表现有针对性地选择。",
                    "score": -1,
                    "red_flags": ["过度检查"],
                    "effects": {"set_flags": {"labs_ordered": True, "overtest": True}, "time_advance": {"hours": 3}}
                }
            ]
        },
        "q4": {
            "type": "question",
            "stage": "admission",
            "domain": "diagnosis",
            "index": 4,
            "title": "病情严重程度评估",
            "scene": "检查结果回报：WBC 14.2×10⁹/L，中性粒细胞85%，CRP 186mg/L，PCT 0.8ng/mL；血气（鼻导管2L/min）：pH 7.42，PaO2 68mmHg，PaCO2 38mmHg；胸部CT示右下肺大片实变影，可见支气管充气征。",
            "choices": [
                {
                    "code": "A",
                    "text": "计算CURB-65评分，评估是否需要ICU",
                    "to": "q5",
                    "feedback": "正确。CURB-65=2分（年龄≥65 + 呼吸≥30），属于中度风险，适合普通病房住院，但需密切监测。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"severity_assessed": True, "curb65": 2}, "time_advance": {"hours": 0}}
                },
                {
                    "code": "B",
                    "text": "这是普通肺炎，不用特别评分，直接按经验治疗",
                    "to": "q5",
                    "feedback": "缺乏严重程度评估。该患者氧合下降（PaO2 68mmHg）、呼吸频率24次/分，需要明确分层以决定监测强度和抗生素选择。",
                    "score": -2,
                    "red_flags": ["未评估严重程度"],
                    "effects": {"set_flags": {"severity_assessed": False}, "time_advance": {"hours": 0}}
                },
                {
                    "code": "C",
                    "text": "立即转ICU，因为PaO2低于80mmHg",
                    "to": "q5",
                    "feedback": "过度反应。患者鼻导管吸氧下PaO2 68mmHg，意识清楚，无休克，暂不需要ICU，但应加强氧疗和监测。",
                    "score": -1,
                    "red_flags": ["过度升级"],
                    "effects": {"set_flags": {"severity_assessed": True, "overescalate": True}, "time_advance": {"hours": 1}}
                }
            ]
        },
        "q5": {
            "type": "question",
            "stage": "daily_rounds",
            "domain": "treatment",
            "index": 5,
            "title": "初始抗感染方案",
            "scene": "患者CURB-65评分2分，无青霉素过敏，肝肾功能基本正常。痰涂片可见革兰阳性球菌成对排列。",
            "choices": [
                {
                    "code": "A",
                    "text": "经验性给予头孢曲松+阿奇霉素覆盖典型和非典型病原体",
                    "to": "q6",
                    "feedback": "符合住院CAP经验性治疗指南，覆盖肺炎链球菌和非典型病原体。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"appropriate_abx": True}, "labs": {"WBC": "13.5", "CRP": "160", "PCT": "0.6"}, "time_advance": {"hours": 24}}
                },
                {
                    "code": "B",
                    "text": "单用左氧氟沙星口服治疗",
                    "to": "q6",
                    "feedback": "方案不足。该患者需要住院静脉治疗，且单药氟喹诺酮并非首选推荐方案。",
                    "score": -2,
                    "red_flags": ["抗感染方案不当"],
                    "effects": {"set_flags": {"appropriate_abx": False}, "labs": {"WBC": "15.1", "CRP": "210", "PCT": "1.2"}, "time_advance": {"hours": 24}}
                },
                {
                    "code": "C",
                    "text": "美罗培南+万古霉素广覆盖，以防耐药菌",
                    "to": "q6",
                    "feedback": "过度广谱。对于无耐药危险因素和普通病房CAP患者，不应常规使用碳青霉烯和糖肽类，会增加副作用和耐药选择压力。",
                    "score": -1,
                    "red_flags": ["过度抗感染"],
                    "effects": {"set_flags": {"appropriate_abx": False, "overabx": True}, "labs": {"WBC": "13.8", "CRP": "170", "PCT": "0.7"}, "time_advance": {"hours": 24}}
                }
            ]
        },
        "q6": {
            "type": "question",
            "stage": "complications",
            "domain": "treatment",
            "index": 6,
            "title": "48小时后再评估",
            "scene": "入院第3天早晨查房。患者体温仍波动在38℃左右，咳嗽加剧，痰量增多，自觉气短加重。护士报告spo2降至88%（鼻导管2L/min）。",
            "choices": [
                {
                    "code": "A",
                    "text": "立即提高氧流量、复查血气、复查胸片/CT，并升级抗生素",
                    "to": "q7",
                    "feedback": "正确识别病情恶化。你改为面罩吸氧6L/min，复查CT提示右下肺实变范围扩大，考虑治疗失败，升级抗生素并进一步排查并发症。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"deterioration_managed": True}, "vitals": {"spo2": "92%"}, "labs": {"WBC": "16.3", "CRP": "245", "PCT": "1.5"}, "time_advance": {"hours": 6}}
                },
                {
                    "code": "B",
                    "text": "继续原方案观察，抗生素起效需要时间",
                    "to": "ending_bad",
                    "feedback": "延误处理。患者氧合持续下降、炎症指标升高，提示治疗失败，继续观察可能导致呼吸衰竭和脓毒症休克。",
                    "score": -3,
                    "red_flags": ["延误病情恶化处理"],
                    "effects": {"set_flags": {"deterioration_managed": False}, "vitals": {"bp": "85/55", "hr": "128", "rr": "32", "spo2": "82%"}, "time_advance": {"hours": 12}}
                },
                {
                    "code": "C",
                    "text": "立即气管插管上呼吸机",
                    "to": "q7",
                    "feedback": "过早有创通气。患者虽恶化但意识清楚，可先尝试高流量氧疗/面罩吸氧并查找原因，而非立即插管。",
                    "score": -1,
                    "red_flags": ["过早插管"],
                    "effects": {"set_flags": {"deterioration_managed": False, "overescalate": True}, "vitals": {"spo2": "90%"}, "time_advance": {"hours": 2}}
                }
            ]
        },
        "q7": {
            "type": "question",
            "stage": "treatment_response",
            "domain": "auxiliary_exam",
            "index": 7,
            "title": "并发症排查",
            "scene": "升级治疗后第3天，患者体温开始下降，spo2稳定在94%（面罩吸氧4L/min）。复查CT提示右下肺实变影较前吸收，但右侧少量胸腔积液。",
            "choices": [
                {
                    "code": "A",
                    "text": "胸腔超声评估积液量，必要时穿刺抽液送检",
                    "to": "q8",
                    "feedback": "合理。少量肺炎旁积液可随访，但超声评估有助于判断是否需要引流及排除脓胸。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"pleural_effusion_checked": True}, "labs": {"WBC": "10.8", "CRP": "78", "PCT": "0.3"}, "time_advance": {"hours": 48}}
                },
                {
                    "code": "B",
                    "text": "继续抗感染，不予处理，等自己吸收",
                    "to": "q8",
                    "feedback": "可以观察，但不做超声评估可能遗漏脓胸等需要引流的并发症，属于不够主动。",
                    "score": 0,
                    "red_flags": [],
                    "effects": {"set_flags": {"pleural_effusion_checked": False}, "labs": {"WBC": "11.5", "CRP": "95", "PCT": "0.5"}, "time_advance": {"hours": 48}}
                },
                {
                    "code": "C",
                    "text": "立即放置胸腔闭式引流",
                    "to": "q8",
                    "feedback": "过度处理。少量肺炎旁积液通常无需引流，应先用超声评估积液特征和量。",
                    "score": -1,
                    "red_flags": ["过度有创操作"],
                    "effects": {"set_flags": {"pleural_effusion_checked": True, "overtreat": True}, "labs": {"WBC": "10.9", "CRP": "80", "PCT": "0.3"}, "time_advance": {"hours": 48}}
                }
            ]
        },
        "q8": {
            "type": "question",
            "stage": "discharge",
            "domain": "communication",
            "index": 8,
            "title": "出院准备",
            "scene": "入院第7天，患者体温正常48小时，咳嗽明显减轻，spo2 96%（未吸氧），可下床活动。血常规：WBC 7.5×10⁹/L，CRP 18mg/L。患者想明天出院。",
            "choices": [
                {
                    "code": "A",
                    "text": "评估符合出院标准，交代口服抗生素疗程、复诊时间及戒烟建议",
                    "to": "ending_good",
                    "feedback": "标准出院管理。患者临床稳定，可改口服抗生素完成疗程，并强调戒烟和随访胸片。",
                    "score": 2,
                    "red_flags": [],
                    "effects": {"set_flags": {"discharge_ready": True}, "time_advance": {"hours": 24}}
                },
                {
                    "code": "B",
                    "text": "同意出院，但不做特别交代",
                    "to": "ending_neutral",
                    "feedback": "出院可以，但缺少用药依从性和随访宣教，可能增加复发或治疗不彻底的风险。",
                    "score": 0,
                    "red_flags": [],
                    "effects": {"set_flags": {"discharge_ready": False}, "time_advance": {"hours": 24}}
                },
                {
                    "code": "C",
                    "text": "体温刚正常，再住一周保险",
                    "to": "ending_neutral",
                    "feedback": "住院时间过长。符合出院标准时应及时出院，避免院内感染和医疗资源浪费。",
                    "score": -1,
                    "red_flags": ["过度住院"],
                    "effects": {"set_flags": {"discharge_ready": False, "overstay": True}, "time_advance": {"hours": 168}}
                }
            ]
        },
        "ending_good": {
            "type": "ending",
            "ending_kind": "good",
            "title": "顺利出院",
            "text": "患者入院第8天出院。出院带药：阿莫西林克拉维酸钾口服序贯治疗，总疗程7-10天。你叮嘱家属监测体温、咳嗽变化，1周后门诊复查胸片和炎症指标，并强烈建议戒烟。患者及家属对诊疗过程表示满意。",
            "discharge_summary": "诊断：社区获得性肺炎（右下肺，非重症）。治疗：住院期间头孢曲松+阿奇霉素经验性抗感染，病情一度恶化时及时升级治疗并排查胸腔积液，后好转出院。"
        },
        "ending_bad": {
            "type": "ending",
            "ending_kind": "bad",
            "title": "病情恶化",
            "text": "由于未能及时识别病情恶化并调整治疗，患者氧合持续下降，血压降低，出现脓毒症休克表现，转入ICU行气管插管机械通气。这次经历提醒你：住院患者的动态评估和及时干预至关重要。",
            "discharge_summary": ""
        },
        "ending_neutral": {
            "type": "ending",
            "ending_kind": "neutral",
            "title": "好转出院但欠规范",
            "text": "患者最终好转出院，但住院时间延长或出院宣教不足。整体治疗方向正确，但在出院时机把握和患者教育方面仍有改进空间。",
            "discharge_summary": "诊断：社区获得性肺炎。治疗经过基本顺利，但存在出院管理不够规范的问题。"
        }
    }
}

adventures = {
    "adventures": [
        {
            "id": 1,
            "slug": "cap-inpatient-adventure",
            "title": "社区获得性肺炎住院诊疗",
            "description": "65岁男性因发热、咳嗽3天入院，体验从入院评估到出院的完整住院决策流程。",
            "content_json": json.dumps(script, ensure_ascii=False),
            "status": "published"
        }
    ]
}

with open('data/adventures.json', 'w', encoding='utf-8') as f:
    json.dump(adventures, f, ensure_ascii=False, indent=2)

print('Generated data/adventures.json')
print('Nodes:', list(script['nodes'].keys()))

# Validate all to targets exist
for node_id, node in script['nodes'].items():
    if node.get('type') == 'question':
        for choice in node.get('choices', []):
            target = choice.get('to')
            if target not in script['nodes']:
                print(f'ERROR: {node_id}.{choice["code"]} points to missing {target}')
print('Validation complete')
