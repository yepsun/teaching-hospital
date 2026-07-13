import openai
from config import get_settings
import re
import logging
import asyncio

settings = get_settings()

# 配置API客户端 - 兼容新版本 httpx
try:
    # 尝试新版本的创建方式（httpx 0.28+）
    import httpx
    http_client = httpx.Client(timeout=60.0)
    
    client_volces = openai.OpenAI(
        base_url=settings.ark_base_url,
        api_key=settings.ark_api_key,
        http_client=http_client
    )
    
    http_client2 = httpx.Client(timeout=120.0)
    client_deepseek = openai.OpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
        http_client=http_client2
    )
except Exception:
    # 回退到旧版本方式
    client_volces = openai.OpenAI(
        base_url=settings.ark_base_url,
        api_key=settings.ark_api_key
    )
    
    client_deepseek = openai.OpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url
    )

logger = logging.getLogger(__name__)


def _safe_json_parse(raw: str) -> dict:
    """健壮地解析 LLM 返回的 JSON，自动清理常见格式问题。"""
    import json

    if not raw or not raw.strip():
        raise ValueError("LLM 返回为空")

    text = raw.strip()

    # 1. 去除 markdown 代码块标记
    if text.startswith("```"):
        # 去掉开头的 ```json 或 ```
        text = text.split("\n", 1)[1] if "\n" in text else text
        if text.endswith("```"):
            text = text[:-3].strip()

    # 2. 去除尾部可能被截断的杂乱内容（取最后一个 } 之前的内容）
    last_brace = text.rfind("}")
    if last_brace != -1 and last_brace < len(text) - 1:
        text = text[:last_brace + 1]

    # 3. 尝试直接解析
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # 4. 尝试修复常见的尾部逗号问题
    import re
    # 去掉对象和数组中的尾部逗号
    cleaned = re.sub(r",(\s*[}\]])", r"\1", text)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    # 5. 尝试从文本中提取最外层 JSON 对象
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            return json.loads(text[start:end + 1])
        except json.JSONDecodeError:
            pass

    # 6. 都失败了，记录原始内容并抛出
    logger.warning(f"JSON 解析失败，原始内容前500字: {raw[:500]}")
    raise ValueError("无法解析 LLM 返回的 JSON")


# 固定检查库：包含医院常见检查项目及其默认正常结果。
# LLM 生成病例时只需输出异常检查（≤5项），后端自动与 catalog 合并为完整列表。
TEST_CATALOG: dict[str, dict] = {
    # ── 实验室检查 ──
    "血常规": {"category": "实验室检查", "findings": "WBC 7.2×10^9/L，Neut 58%，Lym 32%，Mono 7%，Eos 2%，Baso 1%。RBC 4.5×10^12/L，Hb 140g/L，Hct 42%，MCV 88fL，MCH 29pg，MCHC 33g/dL，PLT 250×10^9/L。外周血涂片：红细胞形态正常，未见有核红细胞及异常细胞。"},
    "生化全套": {"category": "实验室检查", "findings": "ALT 22U/L，AST 20U/L，ALP 75U/L，GGT 25U/L，TBil 15μmol/L，DBil 5μmol/L，TP 70g/L，Alb 42g/L。肾功能：Cr 75μmol/L，BUN 5.5mmol/L，UA 280μmol/L，eGFR >90mL/min。电解质：K+ 4.0mmol/L，Na+ 140mmol/L，Cl- 100mmol/L，Ca2+ 2.4mmol/L，Mg2+ 0.85mmol/L，P 1.1mmol/L。血糖 5.2mmol/L。"},
    "凝血功能": {"category": "实验室检查", "findings": "PT 12.5s（参考11-14s），APTT 32s（参考25-40s），INR 1.0（参考0.8-1.2），Fib 3.0g/L（参考2-4g/L），TT 15s（参考14-21s）。凝血功能正常。"},
    "心肌酶谱": {"category": "实验室检查", "findings": "CK 85U/L（参考38-174），CK-MB 12U/L（参考0-25），LDH 180U/L（参考120-250）。心肌酶谱正常。"},
    "肌钙蛋白": {"category": "实验室检查", "findings": "高敏肌钙蛋白I 0.01ng/mL（参考<0.04ng/mL），阴性。"},
    "BNP": {"category": "实验室检查", "findings": "BNP 45pg/mL（参考<100pg/mL），NT-proBNP 80pg/mL（参考<300pg/mL）。心功能指标正常。"},
    "D-二聚体": {"category": "实验室检查", "findings": "D-二聚体 0.20mg/L FEU（参考<0.50mg/L FEU）。排除急性血栓性疾病。"},
    "CRP": {"category": "实验室检查", "findings": "C反应蛋白 2.1mg/L（参考<5mg/L）。无明显炎症反应。"},
    "降钙素原": {"category": "实验室检查", "findings": "降钙素原 0.05ng/mL（参考<0.10ng/mL）。低概率细菌性感染。"},
    "血沉": {"category": "实验室检查", "findings": "红细胞沉降率 8mm/h（参考男<15，女<20）。正常。"},
    "动脉血气": {"category": "实验室检查", "findings": "pH 7.40，PaO2 95mmHg，PaCO2 40mmHg，HCO3- 24mmol/L，BE 0mmol/L，SaO2 97%，乳酸 1.2mmol/L。血气分析正常。"},
    "甲状腺功能": {"category": "实验室检查", "findings": "TSH 2.1mIU/L（参考0.4-4.0），FT3 3.2pg/mL（参考2.3-4.2），FT4 1.3ng/dL（参考0.8-1.8）。甲状腺功能正常。"},
    "尿常规": {"category": "实验室检查", "findings": "尿色淡黄、清亮，比重1.015，pH 6.0。蛋白阴性，葡萄糖阴性，酮体阴性，潜血阴性，胆红素阴性，尿胆原正常。白细胞酯酶阴性，亚硝酸盐阴性。镜检：WBC 0-2/HP，RBC 0-1/HP，未见管型及结晶。"},
    "尿培养": {"category": "实验室检查", "findings": "培养48小时无细菌生长。革兰染色：未见明显细菌。"},
    "大便常规": {"category": "实验室检查", "findings": "黄褐色软便，成形。镜检未见红细胞、白细胞、寄生虫卵及脂肪球。"},
    "大便潜血": {"category": "实验室检查", "findings": "粪便潜血试验（免疫法）阴性。"},
    "血脂": {"category": "实验室检查", "findings": "总胆固醇 4.5mmol/L（<5.2），甘油三酯 1.2mmol/L（<1.7），LDL-C 2.8mmol/L（<3.4），HDL-C 1.2mmol/L（>1.0），非HDL-C 3.3mmol/L。血脂正常。"},
    "糖化血红蛋白": {"category": "实验室检查", "findings": "HbA1c 5.4%（参考<5.7%为正常，5.7-6.4%为糖尿病前期，≥6.5%为糖尿病）。近3个月血糖控制良好。"},
    "铁代谢": {"category": "实验室检查", "findings": "血清铁 95μg/dL（参考60-170），总铁结合力 310μg/dL（参考250-450），转铁蛋白饱和度 31%（参考20-50%），铁蛋白 120ng/mL（参考30-300）。铁储备正常。"},
    "维生素B12/叶酸": {"category": "实验室检查", "findings": "维生素B12 550pg/mL（参考200-900），叶酸 14ng/mL（参考>4）。均在正常范围。"},
    "维生素D": {"category": "实验室检查", "findings": "25-羟维生素D 38ng/mL（参考30-80ng/mL）。维生素D水平充足。"},
    "淀粉酶": {"category": "实验室检查", "findings": "血淀粉酶 65U/L（参考28-100），尿淀粉酶 220U/L（参考<1000）。正常。"},
    "乳酸": {"category": "实验室检查", "findings": "血乳酸 1.1mmol/L（参考<2.0）。无组织低灌注证据。"},
    "HIV筛查": {"category": "实验室检查", "findings": "HIV第四代抗原/抗体联合检测：HIV-1/2抗体阴性，HIV-1 p24抗原阴性。无HIV感染证据。"},
    "乙肝筛查": {"category": "实验室检查", "findings": "HBsAg阴性，抗-HBs阳性（免疫保护），抗-HBc阴性。乙肝表面抗体阳性提示对乙肝病毒有免疫力（疫苗接种成功），无现症或既往感染。"},
    "丙肝筛查": {"category": "实验室检查", "findings": "抗-HCV抗体阴性。无丙型肝炎病毒感染证据。"},
    "梅毒筛查": {"category": "实验室检查", "findings": "TPPA阴性，RPR阴性。无梅毒感染证据。"},
    "ANA": {"category": "实验室检查", "findings": "抗核抗体ANA阴性（滴度<1:80）。无自身免疫病筛查阳性证据。"},
    "类风湿因子": {"category": "实验室检查", "findings": "RF 12IU/mL（参考<14IU/mL）。类风湿因子阴性。"},
    "抗CCP抗体": {"category": "实验室检查", "findings": "抗环瓜氨酸肽抗体<20U/mL（参考<20U/mL）。阴性。"},
    "抗dsDNA抗体": {"category": "实验室检查", "findings": "抗双链DNA抗体<10IU/mL（参考<30IU/mL）。阴性。"},
    "补体C3/C4": {"category": "实验室检查", "findings": "C3 1.15g/L（参考0.9-1.8），C4 0.28g/L（参考0.1-0.4）。补体水平正常。"},
    "肿瘤标志物": {"category": "实验室检查", "findings": "AFP 4.2ng/mL（<7），CEA 2.1ng/mL（<5），CA199 15U/mL（<37），CA125 12U/mL（<35），PSA 1.2ng/mL（<4）。肿瘤标志物均在正常范围。"},
    "血型鉴定": {"category": "实验室检查", "findings": "ABO血型O型，Rh阳性。抗体筛查阴性，无意外抗体。"},
    "尿妊娠试验": {"category": "实验室检查", "findings": "尿β-hCG阴性。未检出妊娠。"},
    "血培养": {"category": "实验室检查", "findings": "血培养（需氧+厌氧双套）：培养72小时未见细菌生长。 preliminary report：24小时无生长。"},
    "尿毒品筛查": {"category": "实验室检查", "findings": "安非他命、苯二氮䓬、大麻、可卡因、阿片、巴比妥、苯环利定均阴性。"},

    # ── 影像学检查 ──
    "胸部X线": {"category": "影像学检查", "findings": "胸片正侧位：心影大小形态正常，心胸比<0.5。纵隔居中，未见增宽。双肺纹理清晰，肺野透光度正常，未见明显渗出、实变、结节或肿块影。双膈面光滑，肋膈角锐利。双肺门影不大。骨骼软组织未见异常。"},
    "腹部平片": {"category": "影像学检查", "findings": "腹部立卧位平片：肠管未见明显扩张积气，未见气液平。未见膈下游离气体。双肾区、输尿管走行区、膀胱区未见阳性结石影。腰椎及骨盆骨质未见明显异常。"},
    "四肢X线": {"category": "影像学检查", "findings": "四肢骨骼X线：所见骨质连续性完整，未见骨折线及骨质破坏。关节间隙正常，关节面光滑，周围软组织未见明显肿胀。"},
    "脊柱X线": {"category": "影像学检查", "findings": "脊柱正侧位X线：生理曲度存在，椎体序列正常，椎体高度及骨质密度正常，未见压缩性骨折或滑脱。椎间隙高度正常，未见明显狭窄。"},
    "骨盆X线": {"category": "影像学检查", "findings": "骨盆正位X线：骨盆环完整，双侧骶髂关节间隙正常，未见骨折线。双侧髋关节：股骨头形态正常，关节间隙正常，沈通氏线连续。"},
    "头颅CT": {"category": "影像学检查", "findings": "头颅CT平扫：脑实质密度均匀，灰白质分界清楚，脑室系统形态大小正常，脑沟脑裂未见明显增宽，中线结构居中。未见颅内出血、梗死灶、占位性病变及颅骨骨折。副鼻窦及乳突气化良好。"},
    "胸部CT": {"category": "影像学检查", "findings": "胸部CT平扫：双肺野清晰，肺纹理分布正常，未见磨玻璃影、实变、结节或肿块。气管及支气管通畅。纵隔未见肿大淋巴结。心脏大小形态正常，心包未见积液。双侧胸膜未见增厚，胸腔未见积液。胸廓骨质未见破坏。"},
    "腹部CT": {"category": "影像学检查", "findings": "腹部CT平扫+增强：肝脏形态大小正常，密度均匀，未见占位。胆囊壁光滑，未见结石。胰腺形态正常，未见异常密度影。脾脏大小正常。双肾形态大小正常，未见结石及占位，肾盂肾盏无扩张。腹膜后未见肿大淋巴结。腹腔未见游离积液。肠管未见明显扩张，肠壁未见增厚。"},
    "盆腔CT": {"category": "影像学检查", "findings": "盆腔CT：膀胱充盈良好，壁光滑。子宫及附件区（女性）/前列腺及精囊（男性）未见明显异常占位。盆腔未见肿大淋巴结及游离液体。"},
    "CTPA（肺动脉CTA）": {"category": "影像学检查", "findings": "CT肺动脉造影（CTPA）：肺动脉主干、左右肺动脉及叶段分支显影良好，管腔通畅，未见明显充盈缺损。无肺栓塞征象。右心室大小正常，室间隔无左移。"},
    "主动脉CTA": {"category": "影像学检查", "findings": "主动脉CTA：升主动脉、主动脉弓、降主动脉、腹主动脉及双侧髂总动脉走行自然，管壁光滑，管径正常。未见动脉瘤、夹层、溃疡或明显狭窄。主要分支（头臂干、左颈总、左锁骨下、腹腔干、肠系膜上动脉、双肾动脉）开口未见狭窄。"},
    "冠脉CTA": {"category": "影像学检查", "findings": "冠状动脉CTA：左主干未见狭窄。前降支（LAD）近中段、第一对角支、回旋支（LCX）及钝缘支、右冠状动脉（RCA）及后降支管壁光滑，管腔通畅，未见明显狭窄（狭窄率<25%）。冠脉钙化积分：0。未见心肌桥。"},
    "颈椎CT": {"category": "影像学检查", "findings": "颈椎CT平扫：颈椎序列正常，生理曲度存在。C1-C7椎体形态及骨质密度正常，未见骨折。椎管未见明显狭窄，椎间孔未见明显变小。"},
    "腹部超声": {"category": "影像学检查", "findings": "腹部超声：肝脏大小正常，实质回声均匀，未见占位，门静脉血流正常。胆囊大小正常，壁光滑，未见结石，胆总管直径约5mm。胰腺形态正常。脾脏厚径正常。双肾大小正常，皮质回声均匀，集合系统无分离，未见结石及占位。腹主动脉未见扩张及斑块。"},
    "超声心动图": {"category": "影像学检查", "findings": "超声心动图（经胸，TTE）：左室大小正常，室壁厚度正常，室壁运动协调，左室射血分数EF约60%。各瓣膜形态及启闭正常，微量三尖瓣反流（生理性）。心包未见积液。下腔静脉内径正常，吸气塌陷率>50%。"},
    "盆腔超声": {"category": "影像学检查", "findings": "盆腔超声：子宫大小形态正常，内膜厚度正常，肌层回声均匀。双侧卵巢大小正常，未见明显囊肿或占位。未见游离盆腔积液。"},
    "甲状腺超声": {"category": "影像学检查", "findings": "甲状腺超声：双侧叶大小正常，实质回声均匀，未见明显结节及囊性病变。CDFI：血流分布正常。颈部未见肿大淋巴结。"},
    "颈动脉超声": {"category": "影像学检查", "findings": "颈动脉超声：双侧颈总动脉、颈内动脉、颈外动脉及椎动脉走行正常，内膜光滑，未见明显斑块形成，血流速度及频谱形态正常。"},
    "头颅MRI": {"category": "影像学检查", "findings": "头颅MRI平扫（T1WI/T2WI/FLAIR/DWI）：脑实质信号均匀，灰白质分界清楚。脑室系统形态大小正常，脑沟脑裂无增宽。未见弥散受限、异常信号灶或占位性病变。脑动脉流空信号正常。垂体形态信号正常。"},
    "颈椎MRI": {"category": "影像学检查", "findings": "颈椎MRI：颈椎生理曲度存在，序列正常。椎间盘T2信号正常，未见明显突出或脱出。脊髓形态及信号正常，未见受压或异常信号。椎管内未见占位。"},
    "腰椎MRI": {"category": "影像学检查", "findings": "腰椎MRI：腰椎生理曲度存在，序列正常。椎间盘轻度退变，L4/5及L5/S1椎间盘信号轻度减低，未见明显突出。脊髓圆锥位置正常，终丝未见牵拉。椎管内未见占位。"},
    "腹部MRI": {"category": "影像学检查", "findings": "腹部MRI平扫+增强（含MRCP）：肝、胆、胰、脾、双肾及肾上腺形态信号正常，未见占位。胆道系统未见扩张及充盈缺损，胰管未见扩张。增强后各实质脏器强化均匀，未见异常强化灶。"},
    "乳腺钼靶": {"category": "影像学检查", "findings": "双侧乳腺钼靶（CC+MLO位）：乳腺结构对称，纤维腺体分布正常。未见明显肿块、可疑钙化或结构扭曲。BI-RADS分类：1类（阴性）。"},
    "骨密度": {"category": "影像学检查", "findings": "双能X线骨密度（DXA）：腰椎L1-L4 T值 -0.2，股骨颈T值 -0.4。骨量正常（T值>-1.0）。无骨质疏松或骨量减少。"},

    # ── 心电图 ──
    "心电图": {"category": "心电图", "findings": "窦性心律，心率72次/分。PR间期160ms，QRS时限90ms，QT/QTc 380/420ms。电轴正常（+30°）。ST段等电位线，T波在I、II、aVF、V2-V6直立。未见病理性Q波，未见缺血性ST-T改变。结论：正常窦性心律。"},

    # ── 其他检查 ──
    "肺功能": {"category": "其他", "findings": "肺通气功能：FEV1 3.6L（96%预计值），FVC 4.5L（98%预计值），FEV1/FVC 80%（>0.70）。肺弥散功能：DLCO 92%预计值。支气管舒张试验阴性。结论：肺通气及弥散功能正常，无阻塞性或限制性通气障碍。"},
    "眼底检查": {"category": "其他", "findings": "双眼底：视盘边界清楚，色泽正常，杯盘比约0.3。视网膜血管走行及管径正常，动静脉比约2:3。黄斑区中心凹反光存在，未见出血、渗出或水肿。视网膜未见裂孔或脱离。"},
    "皮肤活检": {"category": "其他", "findings": "皮肤组织病理（HE染色）：表皮角化正常，真皮浅层少量淋巴细胞浸润，未见异型细胞。未见恶性肿瘤细胞。符合良性炎症性皮肤病。"},
    "胃镜": {"category": "其他", "findings": "电子胃镜：食管黏膜光滑，未见溃疡及静脉曲张。贲门开闭正常。胃底、胃体、胃角、胃窦黏膜光滑，色泽正常，未见溃疡、糜烂及占位。幽门圆，开闭正常。十二指肠球部及降部黏膜光滑，未见溃疡及占位。HP快速尿素酶试验阴性。"},
    "肠镜": {"category": "其他", "findings": "电子结肠镜：循腔进镜至回盲部，回盲瓣形态正常。全结肠黏膜光滑，血管纹理清晰，未见溃疡、糜烂、息肉及占位。直肠未见异常。"},
    "支气管镜": {"category": "其他", "findings": "电子支气管镜：声门开闭正常，气管及双侧主支气管黏膜光滑，管腔通畅，未见新生物、出血及狭窄。各级支气管通畅，黏膜色泽正常。灌洗液细胞学：以肺泡巨噬细胞为主，未见恶性细胞。"},
    "腰椎穿刺": {"category": "其他", "findings": "脑脊液：外观清亮透明，压力160mmH2O（参考80-180）。常规：WBC 2×10^6/L，RBC 0，蛋白定性阴性。生化：蛋白 0.35g/L（参考0.15-0.45），葡萄糖 3.8mmol/L（约为血糖的2/3），氯化物 120mmol/L。涂片及培养阴性。"},
    "骨髓穿刺": {"category": "其他", "findings": "骨髓涂片：增生活跃，粒红比约3:1。粒系占55%，各阶段比例正常，未见原始细胞增多。红系占20%，以中晚幼红细胞为主，形态正常。淋巴细胞占20%，形态正常。巨核细胞易见，血小板成簇分布。未见异常细胞及寄生虫。"},
    "动态心电图": {"category": "其他", "findings": "24小时动态心电图：平均心率70次/分，最慢52次/分（睡眠时），最快110次/分（活动时）。窦性心律占99.8%。未见房颤、室上速、室速等严重心律失常。偶见房性早搏2次/24h，室性早搏5次/24h（单发）。ST段未见明显压低或抬高。"},
    "动态血压": {"category": "其他", "findings": "24小时动态血压：平均血压118/74mmHg，白天平均122/76mmHg，夜间平均108/68mmHg，夜间血压下降率约12%（杓型血压）。血压负荷值<15%。"},
    "冠状动脉造影": {"category": "其他", "findings": "冠状动脉造影：左主干未见狭窄。前降支（LAD）近中段、回旋支（LCX）及右冠状动脉（RCA）走行正常，管壁光滑，未见明显狭窄、闭塞或夹层。侧支循环未见。TIMI血流3级。"},
    "PET-CT": {"category": "其他", "findings": "全身PET-CT：大脑、颈部、胸部、腹部及盆腔未见明显异常高代谢病灶（SUVmax<2.5）。各实质脏器FDG分布正常。未见肿大淋巴结及可疑占位性病变。"},
}


def _build_structured_auxiliary_exam(raw: dict | None) -> dict | None:
    """将LLM输出的异常检查结果与固定检查库合并，生成完整的 structured_auxiliary_exam。

    支持两种格式：
    - 新格式：LLM只输出 required_tests + abnormal_findings（≤5项异常检查）
    - 旧格式：LLM已输出完整的 test_results（向后兼容已有病例）
    """
    if not raw or not isinstance(raw, dict):
        return None

    required_tests = raw.get("required_tests", [])

    # 向后兼容：如果 LLM 已输出完整的 test_results（旧格式），直接透传
    old_test_results = raw.get("test_results")
    if old_test_results and isinstance(old_test_results, dict) and len(old_test_results) > 5:
        return {
            "required_tests": required_tests,
            "test_results": old_test_results,
        }

    abnormal_findings = raw.get("abnormal_findings", {})

    # 如果没有异常检查，返回 None（后续会回退到纯文本 auxiliary_exam）
    if not required_tests and not abnormal_findings:
        return None

    test_results: dict[str, dict] = {}

    # 1. 填充固定库中所有检查的默认正常结果
    for name, info in TEST_CATALOG.items():
        test_results[name] = {
            "category": info["category"],
            "status": "normal",
            "findings": info["findings"],
        }

    # 2. 用 LLM 生成的异常结果覆盖对应检查
    for name, findings in abnormal_findings.items():
        if name in test_results:
            test_results[name]["status"] = "abnormal"
            test_results[name]["findings"] = findings
        else:
            # LLM 生成了不在 catalog 中的检查，兜底处理
            test_results[name] = {
                "category": "其他",
                "status": "abnormal",
                "findings": findings,
            }

    # 3. 确保 required_tests 中的检查都被标记为 abnormal（如果 LLM 漏了）
    for name in required_tests:
        if name in test_results and test_results[name]["status"] != "abnormal":
            test_results[name]["status"] = "abnormal"

    return {
        "required_tests": required_tests,
        "test_results": test_results,
    }


class AIService:
    """AI服务类 - 处理LLM对话、评分"""

    def __init__(self):
        self.dialog_histories = {}  # 存储不同会话的对话历史
        self.session_cases = {}  # 存储会话关联的case/exam信息

    def start_session(self, session_id: str, system_prompt: str, case_info: dict = None):
        """开始新的问诊会话

        Args:
            session_id: 会话ID
            system_prompt: 系统提示词
            case_info: case/exam的完整信息（可选），包含name, prompt, voice, scoring等
        """
        # 如果已存在该session_id，先清除旧数据
        if session_id in self.dialog_histories:
            del self.dialog_histories[session_id]
            logger.info(f"清除旧的对话历史: {session_id}")

        if session_id in self.session_cases:
            del self.session_cases[session_id]

        self.dialog_histories[session_id] = [
            {"role": "system", "content": system_prompt}
        ]

        # 存储case信息
        if case_info:
            self.session_cases[session_id] = case_info
            logger.info(f"会话 {session_id} 关联case: {case_info.get('name', 'unknown')}")
    
    def end_session(self, session_id: str):
        """结束问诊会话"""
        if session_id in self.dialog_histories:
            history = self.dialog_histories[session_id].copy()
            # 不删除历史，保留用于评估
            return history
        return []
    
    def append_message(self, session_id: str, role: str, content: str) -> bool:
        """将消息追加到会话的对话历史中（用于 timeline event 等场景）"""
        if session_id not in self.dialog_histories:
            return False
        self.dialog_histories[session_id].append(
            {"role": role, "content": content}
        )
        logger.info(f"追加消息到会话 {session_id}: role={role}, content[:30]={content[:30]}")
        return True

    async def generate_response_stream(self, session_id: str, user_message: str):
        """流式生成AI回复 - 极速响应优化"""
        if session_id not in self.dialog_histories:
            raise ValueError("会话未开始")
        
        logger.info(f"生成回复 - session_id: {session_id}, 用户消息长度: {len(user_message)}")
        
        # 添加用户消息到历史
        self.dialog_histories[session_id].append(
            {"role": "user", "content": user_message}
        )
        
        try:
            stream = client_deepseek.chat.completions.create(
                model=settings.deepseek_model,
                messages=self.dialog_histories[session_id],
                stream=True,
                # 优化首token延迟
                temperature=0.7,
                max_tokens=2048,
                # 添加额外参数优化延迟
                top_p=0.9,
                frequency_penalty=0,
                presence_penalty=0,
            )
            
            full_content = ""
            buffer = ""
            last_yield_time = asyncio.get_event_loop().time()
            first_chunk_sent = False
            
            for chunk in stream:
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta.content or ""
                buffer += delta
                full_content += delta
                
                current_time = asyncio.get_event_loop().time()
                
                # 极速响应策略：
                # 1. 首个字符立即发送（降低首token延迟）
                # 2. 短句快速输出，不等待完整句子
                # 3. 定时强制输出，避免卡顿
                
                should_yield = False
                
                # 策略1：首个字符立即发送
                if not first_chunk_sent and len(buffer) >= 1:
                    should_yield = True
                    first_chunk_sent = True
                # 策略2：遇到标点符号立即输出
                elif buffer and buffer[-1] in '。！？?；;，,':
                    should_yield = True
                # 策略3：缓冲区满15字符立即输出
                elif len(buffer) >= 15:
                    should_yield = True
                # 策略4：超过100ms强制输出（避免卡顿感）
                elif len(buffer) >= 5 and (current_time - last_yield_time) > 0.1:
                    should_yield = True
                
                if should_yield and buffer.strip():
                    yield {"type": "sentence", "content": buffer}
                    buffer = ""
                    last_yield_time = current_time
            
            # 处理剩余内容
            if buffer.strip():
                yield {"type": "sentence", "content": buffer.strip()}
            
            # 添加助手回复到历史
            self.dialog_histories[session_id].append(
                {"role": "assistant", "content": full_content}
            )
            
            yield {"type": "complete", "content": full_content}
            
        except Exception as e:
            logger.error(f"流式生成回复失败: {e}，尝试非流式模式")
            # 流式失败时回退到非流式
            try:
                response = client_deepseek.chat.completions.create(
                    model=settings.deepseek_model,
                    messages=self.dialog_histories[session_id],
                    stream=False,
                    temperature=0.7,
                    max_tokens=2048,
                    top_p=0.9,
                    frequency_penalty=0,
                    presence_penalty=0,
                )
                full_content = response.choices[0].message.content or "抱歉，我目前无法回答这个问题。"
                self.dialog_histories[session_id].append(
                    {"role": "assistant", "content": full_content}
                )
                yield {"type": "sentence", "content": full_content}
                yield {"type": "complete", "content": full_content}
            except Exception as retry_e:
                logger.error(f"非流式重试也失败: {retry_e}")
                yield {"type": "error", "content": f"AI服务暂时不可用，请稍后重试: {str(e)}"}
    
    def generate_evaluation(self, dialog_history: list, scoring_prompt: str) -> str:
        """生成考官评估"""
        try:
            # 构建对话内容
            role_map = {'user': '医生', 'assistant': '患者'}
            conversation = "\n".join([
                f"{role_map.get(msg['role'], msg['role'])}: {msg['content']}"
                for msg in dialog_history
                if msg['role'] in ['user', 'assistant']
            ])

            messages = [
                {"role": "system", "content": scoring_prompt},
                {"role": "user", "content": f"对话内容如下：{conversation}"}
            ]

            response = client_deepseek.chat.completions.create(
                model=settings.deepseek_model,
                messages=messages,
                stream=False
            )

            return response.choices[0].message.content

        except Exception as e:
            logger.error(f"生成评估失败: {e}")
            return f"调用考官时发生错误: {e}"

    def generate_structured_evaluation(self, dialog_history: list, scoring_prompt: str,
                                         body_exam_selections: list = None,
                                         auxiliary_exam_selections: list = None,
                                         outpatient_record: dict = None,
                                         conversation_log: list = None,
                                         timeline_events: list = None,
                                         critical_action_states: dict = None) -> dict:
        """生成结构化评分（medkit_new 风格，六维度综合评估）。

        返回 JSON 包含：global_rating, domain_scores, highlights,
        improvements, narrative。
        如果 JSON 解析失败，回退到自由文本并包含 raw_text。
        """
        import json

        role_map = {'user': '医生', 'assistant': '患者'}
        if conversation_log:
            conversation = "\n".join([
                f"{role_map.get(msg.get('role'), msg.get('role'))}"
                f"{' (第' + str(msg.get('elapsed_minutes')) + '分钟)' if msg.get('elapsed_minutes') is not None else ''}"
                f": {msg.get('content', '')}"
                for msg in conversation_log
                if msg.get('role') in ['user', 'assistant']
            ])
        else:
            conversation = "\n".join([
                f"{role_map.get(msg['role'], msg['role'])}: {msg['content']}"
                for msg in dialog_history
                if msg['role'] in ['user', 'assistant']
            ])

        # 构建学生操作数据段落
        extra_sections = []
        if body_exam_selections:
            extra_sections.append(f"学生进行的体格检查部位：{', '.join(body_exam_selections)}")
        if auxiliary_exam_selections:
            extra_sections.append(f"学生开具的辅助检查：{', '.join(auxiliary_exam_selections)}")
        if outpatient_record:
            record_text = "\n".join([
                f"{k}: {v}" for k, v in outpatient_record.items() if v
            ])
            if record_text:
                extra_sections.append(f"学生书写的门诊病历：\n{record_text}")

        # 时间线事件与危急处理
        timeline_max = 0
        timeline_lines = []
        if timeline_events:
            for evt in timeline_events:
                req = evt.get("required_action") if isinstance(evt, dict) else getattr(evt, 'required_action', None)
                if req:
                    score = req.get("score", 0) if isinstance(req, dict) else getattr(req, 'score', 0)
                    desc = req.get("description", "") if isinstance(req, dict) else getattr(req, 'description', '')
                    keywords = req.get("keywords", []) if isinstance(req, dict) else getattr(req, 'keywords', [])
                    window = req.get("time_window_minutes", 0) if isinstance(req, dict) else getattr(req, 'time_window_minutes', 0)
                    timeline_max += score
                    timeline_lines.append(
                        f"- 事件「{evt.get('description', '') if isinstance(evt, dict) else getattr(evt, 'description', '')}」"
                        f"（触发时间：{evt.get('trigger', '') if isinstance(evt, dict) else getattr(evt, 'trigger', '')}）："
                        f"要求在 {window} 分钟内完成「{desc}」，关键词：{', '.join(keywords)}，分值 {score} 分"
                    )
                else:
                    timeline_lines.append(
                        f"- 事件「{evt.get('description', '') if isinstance(evt, dict) else getattr(evt, 'description', '')}」"
                        f"（触发时间：{evt.get('trigger', '') if isinstance(evt, dict) else getattr(evt, 'trigger', '')}）"
                    )

        action_lines = []
        if critical_action_states:
            for trigger, state in critical_action_states.items():
                completed = state.get("completed") if isinstance(state, dict) else getattr(state, 'completed', False)
                missed = state.get("missed") if isinstance(state, dict) else getattr(state, 'missed', False)
                triggered_at = state.get("triggered_at") if isinstance(state, dict) else getattr(state, 'triggered_at', None)
                completed_at = state.get("completed_at") if isinstance(state, dict) else getattr(state, 'completed_at', None)
                status = "已完成" if completed else ("已错过" if missed else "未处理")
                line = f"- 事件 {trigger}：{status}"
                if completed and completed_at is not None:
                    line += f"，完成于第 {completed_at} 分钟（触发于第 {triggered_at} 分钟）"
                elif missed:
                    line += f"，触发于第 {triggered_at} 分钟，未在规定时间内处理"
                else:
                    line += f"，触发于第 {triggered_at} 分钟，尚无处理记录"
                action_lines.append(line)

        if timeline_lines:
            extra_sections.append("病情演变时间线与要求：\n" + "\n".join(timeline_lines))
        if action_lines:
            extra_sections.append("学生危急处理记录：\n" + "\n".join(action_lines))

        extra_content = "\n\n".join(extra_sections)

        # 动态构建 domain_scores 示例
        domain_scores_example = {
            "病史采集": {"raw": "分数(0-满分)", "max": "满分", "verdict": "met|partially-met|missed"},
            "体格检查": {"raw": "分数", "max": "满分", "verdict": "met|partially-met|missed"},
            "辅助检查": {"raw": "分数", "max": "满分", "verdict": "met|partially-met|missed"},
            "诊断与处置": {"raw": "分数", "max": "满分", "verdict": "met|partially-met|missed"},
            "病历书写": {"raw": "分数", "max": "满分", "verdict": "met|partially-met|missed"},
            "医患沟通": {"raw": "分数", "max": "满分", "verdict": "met|partially-met|missed"},
        }
        if timeline_max > 0:
            domain_scores_example["时效性与危急处理"] = {"raw": "分数", "max": timeline_max, "verdict": "met|partially-met|missed"}

        structured_system = scoring_prompt + f"""

请按以下维度评分，并返回 STRICT JSON（不要包含 markdown 代码块标记）：
{{
  "global_rating": "优秀|良好|合格|边缘|不及格",
  "domain_scores": {json.dumps(domain_scores_example, ensure_ascii=False, indent=2)},
  "competency_scores": {{
    "history_taking": "0-100",
    "diagnosis": "0-100",
    "communication": "0-100",
    "efficiency": "0-100"
  }},
  "weak_tags": ["具体薄弱点1", "薄弱点2"],
  "criteria": [
    {{"criterion_id": "dg-1", "label": "示例标准", "verdict": "met", "evidence": "医生在对话中询问了..."}}
  ],
  "safety_breach": null,
  "highlights": ["做得好的点1", "点2"],
  "improvements": ["改进建议1", "建议2"],
  "narrative": "总体评语（自由文本，以资深主治医师口吻书写）"
}}

评分规则：
- 六个维度满分建议：病史采集 30 分、体格检查 10 分、辅助检查 10 分、诊断与处置 25 分、病历书写 15 分、医患沟通 10 分
{"- 时效性与危急处理（满分 " + str(timeline_max) + " 分）：评估学生在病情恶化时是否及时识别并采取了正确的干预措施。在规定时间内完成得满分，超时完成得部分分，未完成或未识别得0分。" if timeline_max > 0 else ""}
- 体格检查评分依据：学生是否选择了关键查体部位、有无遗漏对诊断有意义的体征检查
- 辅助检查评分依据：学生是否合理选择检查项目（是否覆盖关键检查、是否过度开单）
- 病历书写评分依据：门诊病历的完整性（主诉/现病史/查体/辅助检查/诊断/医嘱是否齐全）、逻辑一致性、医学规范性
- competency_scores 为 0-100 的百分制分数，由六维度映射得出：
  - history_taking: 对应病史采集
  - diagnosis: 对应诊断与处置 × 0.6 + 体格检查 × 0.2 + 辅助检查 × 0.2
  - communication: 对应医患沟通
  - efficiency: 对应病历书写 × 0.5 + 整体流程效率 × 0.5
- weak_tags: 从improvements中提炼出2-3个最具体的薄弱标签
- verdict 判定：达到标准 (met) / 部分达到 (partially-met) / 未达 (missed)
- safety_breach 格式要求：如果不存在安全隐患，必须为 null；如果存在，必须是对象 {{"severity": "critical|major|minor", "description": "具体描述"}}，绝不能是字符串
- global_rating 仅为综合描述，不代表"通过"或"不通过"的考核结论
- 整个评估中不要出现"通过"、"不通过"、"及格"、"不及格"等二元结论性表述
- narrative 用中文书写，口吻为资深临床带教老师，具体且有建设性
"""

        user_content = f"对话内容如下：{conversation}"
        if extra_content:
            user_content += f"\n\n{extra_content}"

        messages = [
            {"role": "system", "content": structured_system},
            {"role": "user", "content": user_content}
        ]

        try:
            response = client_deepseek.chat.completions.create(
                model=settings.deepseek_model,
                messages=messages,
                response_format={"type": "json_object"},
                stream=False
            )
            raw = response.choices[0].message.content
            parsed = _safe_json_parse(raw)

            # 规范化 safety_breach：LLM 可能返回字符串而不是对象
            sb = parsed.get("safety_breach")
            if isinstance(sb, str):
                parsed["safety_breach"] = {"severity": "major", "description": sb}
            elif not isinstance(sb, dict):
                parsed["safety_breach"] = None

            return {"success": True, "evaluation": parsed}
        except json.JSONDecodeError as e:
            logger.error(f"结构化评分 JSON 解析失败: {e}")
            # 回退：尝试从非 JSON 响应中提取
            return {
                "success": False,
                "evaluation": None,
                "raw_text": raw if 'raw' in dir() else "解析失败",
                "message": f"JSON 解析失败: {e}"
            }
        except Exception as e:
            logger.error(f"结构化评分生成失败: {e}")
            return {
                "success": False,
                "evaluation": None,
                "raw_text": str(e),
                "message": f"生成失败: {e}"
            }

    def generate_adventure_evaluation(self, choices_history: list, ending_kind: str,
                                      total_score: int, max_score: int) -> dict:
        """为冒险游戏生成结构化评估报告。

        choices_history 元素应包含：node, stage, domain, choice_code, choice_text,
        score, feedback, red_flags。
        """
        # 构建学生在住院病例中的决策叙事
        lines = []
        for idx, record in enumerate(choices_history, 1):
            stage = record.get("stage", "")
            domain = record.get("domain", "")
            text = record.get("choice_text", "")
            score = record.get("score", 0)
            feedback = record.get("feedback", "")
            red_flags = record.get("red_flags", [])
            lines.append(
                f"第{idx}步（{stage}/{domain}）：选择 '{text}'，得分 {score}。"
                f"反馈：{feedback}"
                + (f" 红旗事件：{', '.join(red_flags)}" if red_flags else "")
            )

        decision_log = "\n".join(lines)

        scoring_prompt = f"""你是一位资深临床带教老师，正在评估一名医学生/住院医完成的住院病例文字冒险训练。

【游戏结局】{ending_kind}（good=顺利出院/成功，bad=病情恶化/失败，neutral=好转但欠规范）
【总分】{total_score} / {max_score}

【学生决策记录】
{decision_log}

请根据上述决策记录，从以下六个维度评估学生的临床思维与决策质量：
- 病史采集：是否优先获取关键病史，是否遗漏重要信息
- 体格检查：查体是否有针对性，是否遗漏关键体征
- 辅助检查：检查选择是否合理，有无过度或不足
- 诊断与处置：诊断思路、治疗方案选择是否正确及时
- 病历书写/病程管理：住院流程管理是否规范（如出院时机、复查安排）
- 医患沟通：知情同意、健康宣教、人文关怀

注意：
- 如果结局为 bad，说明学生在关键节点出现严重失误，评估应重点指出导致恶化的问题。
- 如果结局为 good，评估应肯定关键决策，同时指出仍可改进的细节。
- 如果结局为 neutral，评估应指出哪些地方不够规范但总体方向正确。
"""

        # 构造一个最小 conversation_log 用于复用 generate_structured_evaluation
        conversation_log = [
            {"role": "user", "content": f"冒险游戏决策记录：\n{decision_log}"}
        ]

        return self.generate_structured_evaluation(
            dialog_history=[],
            scoring_prompt=scoring_prompt,
            conversation_log=conversation_log
        )
        """为急诊处置措施生成即时反馈（病情变化、追问细节、家属/护士反应等）。"""
        case_info = self.session_cases.get(session_id, {})
        if not case_info:
            return {"success": False, "message": "会话未关联病例"}

        # 收集病例上下文
        case_name = case_info.get("case", "")
        key_info = case_info.get("key_info", "")
        baseline = case_info.get("abcde_baseline", {})
        timeline_events = case_info.get("timeline_events", [])

        # 计算当前已触发的病情变化
        triggered_events = []
        for evt in timeline_events:
            trigger_raw = evt.get("trigger", "") if isinstance(evt, dict) else getattr(evt, "trigger", "")
            match = __import__("re").search(r"(\d+)", trigger_raw)
            if match:
                trigger_min = int(match.group(1))
                if trigger_min <= elapsed_minutes:
                    desc = evt.get("description", "") if isinstance(evt, dict) else getattr(evt, "description", "")
                    triggered_events.append(f"第{trigger_min}分钟：{desc}")

        # 收集医生此前做过的处置（从对话历史中提取最近5条用户消息）
        history = self.dialog_histories.get(session_id, [])
        prev_actions = []
        for msg in reversed(history):
            if msg.get("role") == "user":
                prev_actions.append(msg.get("content", ""))
                if len(prev_actions) >= 5:
                    break
        prev_actions.reverse()

        system_prompt = f"""你是一位急诊医学模拟系统的即时反馈生成器。请根据医生的处置操作，生成患者病情变化、家属反应、护士汇报或监护仪读数反馈，并给出生命体征变化。

【病例】{case_name}
【关键信息】{key_info}
【初始生命体征】
- 气道：{baseline.get("airway", "未知")}
- 呼吸：{baseline.get("breathing", "未知")}
- 循环：{baseline.get("circulation", "未知")}
- 意识：{baseline.get("disability", "未知")}
- 暴露：{baseline.get("exposure", "未知")}

【已发生的病情变化】
{"\n".join(triggered_events) if triggered_events else "暂无"}

【医生此前做过的处置】
{"\n".join(f"- {a}" for a in prev_actions) if prev_actions else "无"}

【当前时间】第 {elapsed_minutes} 分钟
【医生刚刚执行的处置】{action_text}

请严格返回以下 JSON 格式，不要包含 markdown 代码块：
{{
  "feedback": "1-2句反馈文本（患者/家属/护士/监护仪视角，不超过50字）",
  "vitals_update": {{
    "bp": "如有变化填写新血压，如'92/60'，否则填null",
    "hr": "如有变化填写新心率，如'95'，否则填null",
    "rr": "如有变化填写新呼吸，如'18'，否则填null",
    "spo2": "如有变化填写新血氧，如'96%'，否则填null",
    "temp": "如有变化填写新体温，如'37.2'，否则填null",
    "consciousness": "如有变化填写新意识状态，如'清醒'，否则填null"
  }}
}}

规则：
1. 处置合理且具体（包含药品名称+剂量+用法/途径+速度） → 描述病情改善，vitals_update 给出相应好转的数值
2. 处置方向对但缺少关键细节 → 必须以护士口吻追问，追问内容要明确指出缺什么。以下情况必须追问：
   - 只写药品名未写剂量（如"肾上腺素"→追问"剂量多少？"）
   - 只写药品+剂量未写用法/途径（如"肾上腺素1mg"→追问"静推还是肌注？"）
   - 只写药品未写滴速（如"静滴甘露醇"→追问"滴速多少？125ml多久滴完？"）
   - 只写操作未写具体参数（如"电除颤"→追问"能量选多少焦耳？"）
   vitals_update 全填null
3. 处置不合理 → 描述恶化，vitals_update 可给出恶化数值
4. 数值变化要符合医学常识，不要剧烈跳跃
5. feedback 字段中不要添加任何角色前缀（如"患者："、"护士："等），只写纯反馈文本
6. 只输出 JSON，不要任何解释性文字
"""

        try:
            response = client_deepseek.chat.completions.create(
                model=settings.deepseek_model,
                messages=[{"role": "user", "content": system_prompt}],
                stream=False,
                response_format={"type": "json_object"},
                max_tokens=800,
                temperature=0.5,
            )
            raw = response.choices[0].message.content.strip()
            parsed = _safe_json_parse(raw)
            feedback = parsed.get("feedback", "").strip('"').strip("'")
            vitals_update = parsed.get("vitals_update", {})
            # 过滤掉 null 值
            if vitals_update:
                vitals_update = {k: v for k, v in vitals_update.items() if v is not None and v != "null"}
            # 将反馈追加到对话历史（assistant 角色）
            if feedback:
                if session_id not in self.dialog_histories:
                    self.dialog_histories[session_id] = []
                self.dialog_histories[session_id].append({"role": "assistant", "content": feedback})
            return {"success": True, "feedback": feedback, "vitals_update": vitals_update}
        except Exception as e:
            logger.error(f"处置反馈生成失败: {e}")
            return {"success": False, "message": str(e)}


    def generate_case_from_template(self, template: dict, weak_tags: list = None,
                                     target_complexity: int = 1) -> dict:
        """基于模板动态生成病例

        noise 和 communication 在对话 prompt 中体现（患者说话风格），而非病例数据中。
        病例生成专注临床复杂度：症状典型程度、鉴别诊断数量、合并症。

        Args:
            template: 病例模板
            weak_tags: 用户薄弱点标签
            target_complexity: 目标诊断复杂度 (1-5)

        Returns:
            dict: 生成的病例数据
        """
        import json
        import random
        import uuid

        if weak_tags is None:
            weak_tags = []

        # 随机生成基础属性
        genders = ["男", "女"]
        gender = random.choice(genders)
        age = random.randint(25, 75)
        family_names = ["张", "王", "李", "刘", "陈", "杨", "赵", "黄", "周", "吴"]
        given_names = ["伟", "芳", "娜", "敏", "静", "丽", "强", "磊", "军", "洋", "勇", "艳", "杰", "娟", "涛", "明", "超", "秀", "霞", "平"]
        patient_name = random.choice(family_names) + random.choice(given_names)

        # 主诉根据模板名称生成（覆盖所有模板以免 fallback 时默认为"身体不适"）
        chief_complaint_map = {
            "高血压伴头痛": "反复头痛1周",
            "糖尿病足部麻木": "双足麻木2月",
            "冠心病胸痛": "活动后胸痛1月",
            "COPD急性加重": "咳嗽咳痰加重3天",
            "甲亢心悸消瘦": "心悸消瘦2月",
            "胃溃疡伴黑便": "上腹痛伴黑便1周",
            "房颤合并心衰": "心悸气促2周",
            "系统性红斑狼疮": "面部红斑伴关节痛半年",
            "肺栓塞": "突发胸痛呼吸困难1天",
            "多发性骨髓瘤": "腰背疼痛伴乏力3月",
            "嗜铬细胞瘤": "阵发性头痛心悸1年",
            "感染性心内膜炎": "反复发热伴指端疼痛1月",
            "2型糖尿病血糖控制不佳": "血糖控制不佳1月",
            "上消化道出血": "呕血黑便1天",
            "原发性高血压": "发现血压升高1月",
            "发热待查": "反复发热2周",
            "巨幼细胞性贫血": "头晕乏力伴面色苍白2月",
            "干燥综合征": "口干眼干半年",
            "弥漫大B细胞淋巴瘤": "颈部无痛性肿块1月",
            "强直性脊柱炎": "腰背部疼痛晨僵半年",
            "心房颤动": "心悸心慌1周",
            "急性ST段抬高型心肌梗死": "压榨性胸痛3小时",
            "急性吸入性肺脓肿": "咳嗽咳大量脓痰1周",
            "急性肾小球肾炎": "血尿泡沫尿1周",
            "急性肾损伤": "尿量减少3天",
            "急性肾盂肾炎": "发热伴腰痛3天",
            "急性胰腺炎": "上腹痛伴恶心呕吐2天",
            "急性髓系白血病": "发热乏力伴出血1周",
            "慢性乙型病毒性肝炎": "乏力纳差伴尿黄2周",
            "慢性心力衰竭": "活动后气促2周",
            "慢性肾脏病5期": "乏力纳差伴双下肢水肿1月",
            "慢性胃炎": "上腹隐痛饱胀3月",
            "慢性阻塞性肺疾病急性加重": "咳嗽咳痰气促加重1周",
            "支气管哮喘急性发作": "反复喘息发作3天",
            "支气管扩张症伴感染": "反复咳嗽咳脓痰1周",
            "支气管肺癌": "刺激性干咳3个月",
            "流行性出血热": "发热头痛3天",
            "消化性溃疡": "上腹痛伴反酸1月",
            "溃疡性结肠炎": "反复腹泻便血2月",
            "甲状腺功能减退症": "乏力怕冷体重增加2月",
            "病毒性心肌炎": "心慌胸闷1周",
            "痛风性关节炎": "右足关节红肿痛2天",
            "社区获得性肺炎": "发热咳嗽咳痰5天",
            "稳定型心绞痛": "活动后胸闷胸痛2周",
            "类风湿关节炎": "对称性多关节肿痛3月",
            "结核性胸腔积液": "发热盗汗伴胸痛2周",
            "结核性脑膜炎": "发热头痛伴呕吐1周",
            "缺铁性贫血": "头晕乏力伴面色苍白3月",
            "肝硬化失代偿期": "腹胀乏力伴黄疸1月",
            "肠易激综合征": "反复腹痛腹泻2年",
            "肺结核": "咳嗽咳痰盗汗2周",
            "肺结节病": "干咳气促1月",
            "肾病综合征": "双下肢水肿伴泡沫尿1周",
            "自发性气胸": "突发胸痛呼吸困难1小时",
            "艾滋病合并肺孢子菌肺炎": "发热干咳气促2周",
            "败血症": "高热寒战2天",
            "过敏性支气管肺曲霉病": "反复咳喘5年加重1周",
        }
        chief_complaint = chief_complaint_map.get(template.get("name"), "身体不适")

        # 构建 hidden_info（需要医生主动问诊才能发现的关键信息）
        hidden_info_hints = {
            "家族史": f"患者父亲因{template.get('name', '相关疾病')}于60岁去世，母亲有糖尿病史",
            "用药史": f"患者近1月自行服用'某某保健品'，可能影响病情",
            "生活习惯": f"患者每日吸烟{random.randint(10, 40)}支，饮酒{random.randint(1, 3)}两/天",
            "过敏史": "患者对青霉素过敏，曾出现皮疹",
            "既往手术": f"患者{random.randint(3, 10)}年前因外伤行手术治疗"
        }
        # 根据薄弱标签选择hidden_info
        selected_hidden = []
        if weak_tags:
            for tag in weak_tags:
                for key, hint in hidden_info_hints.items():
                    if key in tag and hint not in selected_hidden:
                        selected_hidden.append(hint)
        if not selected_hidden:
            selected_hidden = [random.choice(list(hidden_info_hints.values()))]
        hidden_info = "；".join(selected_hidden[:2])

        # 填充模板
        base_prompt = template.get("base_prompt", "")
        filled_prompt = base_prompt.format(
            patient_name=patient_name,
            age=age,
            gender=gender,
            chief_complaint=chief_complaint,
            hidden_info=hidden_info
        )

        # 构建LLM生成提示——临床复杂度由外部参数驱动
        difficulty_prompt = self._build_complexity_prompt(target_complexity)

        generation_system = f"""你是一位资深临床教学专家，正在为一个虚拟标准病人（VSP）系统生成病例。

请根据以下病例背景，生成完整的虚拟病人数据，返回 STRICT JSON：

{filled_prompt}

{difficulty_prompt}

请返回以下JSON格式（不要包含markdown代码块）：
{{
  "patient_name": "患者姓名",
  "gender": "男/女",
  "age": 年龄数字,
  "chief_complaint": "主诉",
  "present_illness_history": "现病史（必须包含患者不会主动提及、需医生询问才发现的信息）",
  "past_history": "既往史",
  "personal_history": "个人史",
  "marriage_childbirth_history": "婚育史（如有需要，含月经史及生育史）",
  "family_history": "家族史",
  "physical_exam": "体格检查要点（文本摘要，用于对话prompt）",
  "auxiliary_exam": "辅助检查结果（文本摘要，用于对话prompt）",
  "structured_auxiliary_exam": {{
    "required_tests": ["对诊断真正关键的检查名称列表，不超过5项，如血常规、胸部CT等"],
    "abnormal_findings": {{
      "检查名称1": "该检查的异常结果详细描述（含异常数值、影像学改变等）",
      "检查名称2": "..."
    }}
  }},
  "diagnosis": "最终诊断",
  "key_info": "关键信息摘要（带教老师视角，学生需问出的核心要点）",
  "scoring_criteria": "评分标准，格式：总分100分。每项为「项目名称（XX分）：评分说明」。各项分值之和必须等于100分",
  "timeline_events": [
    {{
      "trigger": "time:数字分钟（如time:10表示问诊开始10分钟后触发）",
      "description": "病情变化的医学描述",
      "vitals_change": {{
        "bp": "变化后的血压（如'75/45 mmHg'）",
        "hr": "变化后的心率",
        "spo2": "变化后的血氧",
        "rr": "变化后的呼吸",
        "temp": "变化后的体温",
        "consciousness": "变化后的意识状态"
      }},
      "ai_message": "患者此时突然对医生说的话（如'医生！我胸口更痛了！喘不上气了！'）"
    }}
  ],
  "regional_exam": {{
    "head": {{"status": "normal或abnormal", "findings": "头部查体：头颅、眼、耳、鼻、口咽的发现"}},
    "neck": {{"status": "normal或abnormal", "findings": "颈部查体：气管、甲状腺、颈静脉、淋巴结的发现"}},
    "chest_lungs": {{"status": "normal或abnormal", "findings": "胸部/肺查体：胸廓、呼吸音、啰音、触觉语颤的发现"}},
    "heart": {{"status": "normal或abnormal", "findings": "心脏查体：心界、心率、心音、杂音、心包摩擦音的发现"}},
    "abdomen": {{"status": "normal或abnormal", "findings": "腹部查体：压痛、反跳痛、肌紧张、肝脾触诊、肠鸣音的发现"}},
    "spine_limbs": {{"status": "normal或abnormal", "findings": "脊柱四肢查体：畸形、压痛、关节、水肿、肌力的发现"}},
    "skin": {{"status": "normal或abnormal", "findings": "皮肤查体：皮疹、黄染、出血点、发绀、瘢痕的发现"}}
  }},
  "emergency_data": {{
    "triage_info": {{
      "arrival_mode": "来院方式（120送入/自行来院/转院）",
      "initial_vitals": {{
        "bp": "血压（如120/80 mmHg）",
        "hr": "心率（次/分）",
        "rr": "呼吸频率（次/分）",
        "spo2": "血氧饱和度（%）",
        "temp": "体温（°C）",
        "consciousness": "意识状态"
      }},
      "chief_complaint": "主诉"
    }},
    "golden_time": {{
      "event": "关键时间窗事件名称",
      "window_minutes": 90,
      "penalty_per_minute": 0.5
    }},
    "abcde_baseline": {{
      "airway": "气道评估",
      "breathing": "呼吸评估（含呼吸频率、氧合）",
      "circulation": "循环评估（含血压、心率、CRT）",
      "disability": "神经评估（GCS评分、瞳孔）",
      "exposure": "暴露评估（皮肤、体温）"
    }},
    "instant_tests": [
      {{"test": "即时检查名称", "result": "检查结果描述"}}
    ],
    "delayed_tests": [
      {{"test": "延迟检查名称", "deliverAt": 30, "result": "检查结果描述"}}
    ],
    "disposition_options": [
      {{"option": "处置选项", "detail": "详细说明"}}
    ]
  }}
}}

要求：病例真实、符合中国临床实际。
1. regional_exam的每个区域status必须严格基于该区域findings文字中描述的体征来判定——有明确病理体征（如啰音、杂音、压痛、皮疹等）才标abnormal，描述正常体征则标normal。注意：患者即使患有某系统疾病（如冠心病、心律失常），该系统的静息查体也可能完全正常。status只反映查体所见，不反映是否存在疾病。每个区域的status只能是"normal"或"abnormal"。
2. structured_auxiliary_exam中只需输出对诊断真正关键的异常检查（required_tests，不超过5项）及其详细异常结果（abnormal_findings）。系统会自动补充其余常见检查的正常结果，因此你无需列出正常检查。每个异常检查的findings必须包含具体异常数值或影像学改变，描述详尽、符合中国临床报告格式。
3. timeline_events为病情动态演变的时间轴事件（仅适用于急诊/危重病例）。每个事件包含触发时间（分钟）、病情变化描述、体征变化和患者突然说出的话。如果病例适合动态演变（如急危重症），请设计1-3个时间轴事件，体现病情恶化或突发变化；如为稳定门诊病例，可留空数组[]。"""


        if weak_tags:
            generation_system += f"\n特别注意：该医生在以下方面存在薄弱：{', '.join(weak_tags)}。请在病例中针对性地设置需要强化训练的点。"

        messages = [
            {"role": "system", "content": generation_system},
            {"role": "user", "content": "请生成上述病例的完整JSON数据。"}
        ]

        try:
            response = client_deepseek.chat.completions.create(
                model=settings.deepseek_case_model,
                messages=messages,
                response_format={"type": "json_object"},
                stream=False,
                temperature=0.8,
                max_tokens=4096
            )
            raw = response.choices[0].message.content
            parsed = _safe_json_parse(raw)

            # 构建最终病例数据
            case_id = f"gen_{uuid.uuid4().hex[:12]}"
            # 用生成时的默认值填充可能遗漏的字段
            parsed.setdefault('patient_name', patient_name)
            parsed.setdefault('gender', gender)
            parsed.setdefault('age', age)
            parsed.setdefault('chief_complaint', chief_complaint)
            parsed.setdefault('diagnosis', template.get('name', ''))
            full_prompt = self._build_patient_persona(parsed)

            r_exam = parsed.get("regional_exam")
            emg_data = parsed.get("emergency_data")
            return {
                "id": case_id,
                "template_id": template.get("id"),
                "patient_name": parsed.get("patient_name", patient_name),
                "gender": parsed.get("gender", gender),
                "age": parsed.get("age", age),
                "chief_complaint": parsed.get("chief_complaint", chief_complaint),
                "prompt": full_prompt,
                "scoring": parsed.get("scoring_criteria", "请评估医生的问诊完整性、诊断思路和沟通技巧。"),
                "voice": "longxiaoxia_v2",
                "avatar": None,
                "hidden_info": hidden_info,
                "diagnostic_complexity": target_complexity,
                "regional_exam": json.dumps(r_exam, ensure_ascii=False) if r_exam else None,
                "structured_auxiliary_exam": json.dumps(_build_structured_auxiliary_exam(parsed.get("structured_auxiliary_exam")), ensure_ascii=False) if parsed.get("structured_auxiliary_exam") else None,
                "timeline_events": json.dumps(parsed.get("timeline_events", []), ensure_ascii=False) if parsed.get("timeline_events") else None,
                "emergency_data": json.dumps(emg_data, ensure_ascii=False) if emg_data else None,
            }
        except json.JSONDecodeError as e:
            logger.error(f"病例生成 JSON 解析失败: {e}")
            # 回退：使用模板直接生成简化病例
            return self._fallback_generate_case(template, patient_name, age, gender, chief_complaint, hidden_info, target_complexity)
        except Exception as e:
            logger.error(f"病例生成失败: {e}")
            return self._fallback_generate_case(template, patient_name, age, gender, chief_complaint, hidden_info, target_complexity)

    def _build_complexity_prompt(self, complexity: int) -> str:
        """根据诊断复杂度构建LLM指令——专注临床难度：症状典型程度、鉴别诊断、合并症"""
        complexity_descriptions = {
            1: "这是一例典型的、教科书式的病例。患者症状非常符合该疾病的经典临床表现，"
               "辅助检查结果明确指向诊断。鉴别诊断范围窄（0-1个），无合并症。医生应能快速准确诊断。",
            2: "这是一例较为典型的病例，但有一个轻微的不典型特征。"
               "诊断路径基本清晰，需要排除1-2个鉴别诊断。可能有一种轻微的合并症。",
            3: "此病例有若干不典型表现。症状可能与其他2-3种疾病重叠，"
               "需要更深入地问诊和解读检查结果才能做出鉴别。至少有一种合并症需要关注。",
            4: "此病例有多处不典型特征，临床表现复杂，合并症较多（2种以上）。"
               "需要综合多项检查结果和详细的病史采集才能逐一排除鉴别诊断，鉴别诊断列表应达3-5个。",
            5: "这是一例高度不典型的病例。患者表现与经典描述有显著偏差，"
               "合并有多种慢性疾病或罕见变异（3种以上合并症），可能存在并发症。"
               "需要广博的鉴别诊断知识（5个以上）和缜密的临床推理，容易误诊。"
        }

        return f"""【教学目标——诊断复杂度设定】

诊断复杂度 Level {complexity}/5：
{complexity_descriptions.get(complexity, complexity_descriptions[1])}

请你严格按照上述复杂度设定来塑造病例的临床表现。核心控制维度：
- 症状典型程度：低复杂度=典型教科书表现，高复杂度=高度不典型
- 鉴别诊断数量：低复杂度=0-1个，高复杂度=5个以上
- 合并症数量与严重程度：低复杂度=无合并症，高复杂度=3种以上合并症+并发症
- 辅助检查结果的明确性：低复杂度=明确指向，高复杂度=模棱两可需综合分析

这是本次病例生成的核心教学要求。"""

    def generate_novel_case(self, specialty: str, existing_names: list,
                             target_complexity: int = 1) -> tuple:
        """生成一个专科内的新疾病病例，并返回可用于保存为模板的信息。

        Args:
            specialty: 专科名称（如"呼吸科"）
            existing_names: 已有模板的疾病名称列表（避免重复）
            target_complexity: 目标诊断复杂度 (1-5)

        Returns:
            tuple: (case_dict, template_info_dict)
        """
        import json
        import random
        import uuid

        difficulty_prompt = self._build_complexity_prompt(target_complexity)

        existing_list = "、".join(existing_names) if existing_names else "（暂无已有疾病）"

        novel_system = f"""你是一位资深临床教学专家，正在扩展一个虚拟标准病人（VSP）系统的病例库。

请为 **{specialty}** 设计一个全新的虚拟病人病例。

重要约束：
1. 诊断疾病**必须是一个新疾病**，不要与以下已有疾病重复：{existing_list}
2. 选择该专科的典型/重要/常见疾病，优先考虑教学价值高的病种
3. 疾病名称应简洁准确（如"支气管哮喘急性发作"、"社区获得性肺炎"）
4. 严格按照诊断复杂度 Level {target_complexity} 来构建病例表现

{difficulty_prompt}

请返回 STRICT JSON（不含 markdown 代码块标记）：
{{
  "template_name": "疾病名称（简洁，用于病例库索引）",
  "base_prompt": "该疾病的简要临床特征描述（100-200字），用于后续模板填充。应包含：典型症状、关键体征、常见检查发现、核心鉴别诊断要点。",
  "patient_name": "患者姓名",
  "gender": "男/女",
  "age": 年龄数字(25-75),
  "chief_complaint": "主诉",
  "present_illness_history": "现病史（须包含需医生主动问诊才能发现的隐藏信息）",
  "past_history": "既往史",
  "personal_history": "个人史（吸烟/饮酒/职业暴露等）",
  "marriage_childbirth_history": "婚育史（如有需要，含月经史及生育史）",
  "family_history": "家族史",
  "physical_exam": "体格检查要点（文本摘要）",
  "auxiliary_exam": "辅助检查结果（文本摘要）",
  "structured_auxiliary_exam": {{
    "required_tests": ["对诊断真正关键的检查名称列表，不超过5项"],
    "abnormal_findings": {{
      "检查名称1": "该检查的异常结果详细描述（含异常数值、影像学改变等）",
      "检查名称2": "..."
    }}
  }},
  "diagnosis": "最终诊断",
  "key_info": "关键信息摘要（带教老师视角，学生需问出的核心要点）",
  "scoring_criteria": "评分标准，格式：总分100分。每项为「项目名称（XX分）：评分说明」。各项分值之和必须等于100分",
  "regional_exam": {{
    "head": {{"status": "normal或abnormal", "findings": "..."}},
    "neck": {{"status": "normal或abnormal", "findings": "..."}},
    "chest_lungs": {{"status": "normal或abnormal", "findings": "..."}},
    "heart": {{"status": "normal或abnormal", "findings": "..."}},
    "abdomen": {{"status": "normal或abnormal", "findings": "..."}},
    "spine_limbs": {{"status": "normal或abnormal", "findings": "..."}},
    "skin": {{"status": "normal或abnormal", "findings": "..."}}
  }}
}}

要求：病例真实、符合中国临床实际。
1. regional_exam每个区域的status严格基于findings文字判定——有明确病理体征才标abnormal，正常体征标normal。注意：患者即使患有某系统疾病，该系统静息查体也可能完全正常。status只反映查体所见，不反映是否存在疾病。base_prompt 需足够详细，使后续基于此模板生成的病例能保持一致性。
2. structured_auxiliary_exam中只需输出对诊断真正关键的异常检查（required_tests，不超过5项）及其详细异常结果（abnormal_findings）。系统会自动补充其余常见检查的正常结果，因此你无需列出正常检查。每个异常检查的findings必须包含具体异常数值或影像学改变，描述详尽、符合中国临床报告格式。"""

        messages = [
            {"role": "system", "content": novel_system},
            {"role": "user", "content": f"请为{specialty}生成一个新疾病病例，不要与已有疾病重复。"}
        ]

        try:
            response = client_deepseek.chat.completions.create(
                model=settings.deepseek_case_model,
                messages=messages,
                response_format={"type": "json_object"},
                stream=False,
                temperature=0.9,
                max_tokens=4096
            )
            raw = response.choices[0].message.content
            parsed = _safe_json_parse(raw)

            case_id = f"gen_{uuid.uuid4().hex[:12]}"

            full_prompt = self._build_patient_persona(parsed)

            r_exam = parsed.get("regional_exam")
            case = {
                "id": case_id,
                "template_id": None,
                "patient_name": parsed.get("patient_name", ""),
                "gender": parsed.get("gender", ""),
                "age": parsed.get("age", 0),
                "chief_complaint": parsed.get("chief_complaint", ""),
                "prompt": full_prompt,
                "scoring": parsed.get("scoring_criteria", "请评估医生的问诊完整性、诊断思路和沟通技巧。"),
                "voice": "longxiaoxia_v2",
                "avatar": None,
                "hidden_info": "",
                "diagnostic_complexity": target_complexity,
                "regional_exam": json.dumps(r_exam, ensure_ascii=False) if r_exam else None,
                "structured_auxiliary_exam": json.dumps(_build_structured_auxiliary_exam(parsed.get("structured_auxiliary_exam")), ensure_ascii=False) if parsed.get("structured_auxiliary_exam") else None,
            }

            template_info = {
                "name": parsed.get("template_name", f"{specialty}新病例"),
                "base_prompt": parsed.get("base_prompt", ""),
            }

            return case, template_info

        except Exception as e:
            logger.error(f"新颖病例生成失败: {e}")
            raise

    def _build_patient_persona(self, parsed: dict) -> str:
        """从LLM返回的病例数据构建患者人设prompt"""
        marriage_childbirth = parsed.get('marriage_childbirth_history', '')
        marriage_childbirth_section = f"\n\n婚育史：{marriage_childbirth}" if marriage_childbirth else ""

        return f"""你是一位患者，名叫{parsed.get('patient_name', '')}，{parsed.get('gender', '')}，{parsed.get('age', '')}岁。

主诉：{parsed.get('chief_complaint', '')}

现病史：{parsed.get('present_illness_history', '')}

既往史：{parsed.get('past_history', '')}

个人史：{parsed.get('personal_history', '')}{marriage_childbirth_section}

家族史：{parsed.get('family_history', '')}"""

    def generate_regional_exam_for_case(self, case_data: dict) -> dict:
        """为已有病例（无regional_exam）按需生成结构化区域查体数据"""
        import json

        sys_prompt = f"""你是一位资深临床教学专家。请根据以下患者信息，生成该患者的结构化体格检查发现（7区域）。

患者姓名：{case_data.get('patient_name', '')}
性别：{case_data.get('gender', '')}
年龄：{case_data.get('age', '')}
主诉：{case_data.get('chief_complaint', '')}

请返回 STRICT JSON（不含 markdown 代码块）：
{{
  "head": {{"status": "normal或abnormal", "findings": "头部查体发现"}},
  "neck": {{"status": "normal或abnormal", "findings": "颈部查体发现"}},
  "chest_lungs": {{"status": "normal或abnormal", "findings": "胸部/肺查体发现"}},
  "heart": {{"status": "normal或abnormal", "findings": "心脏查体发现"}},
  "abdomen": {{"status": "normal或abnormal", "findings": "腹部查体发现"}},
  "spine_limbs": {{"status": "normal或abnormal", "findings": "脊柱四肢查体发现"}},
  "skin": {{"status": "normal或abnormal", "findings": "皮肤查体发现"}}
}}

要求：每个区域status必须严格基于该区域findings文字描述的体征来判定——有明确病理体征（如啰音、杂音、压痛、皮疹等）才标abnormal，描述正常体征则标normal。注意：患者即使患有某系统疾病，该系统静息查体也可能完全正常。status只反映查体所见。每个区域必须填写，status只能是normal或abnormal。"""

        response = client_deepseek.chat.completions.create(
            model=settings.deepseek_case_model,
            messages=[
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": "请生成该患者的区域体格检查数据。"}
            ],
            response_format={"type": "json_object"},
            stream=False,
            temperature=0.7,
            max_tokens=2048
        )
        return _safe_json_parse(response.choices[0].message.content)

    def _fallback_generate_case(self, template: dict, patient_name: str, age: int, gender: str,
                                  chief_complaint: str, hidden_info: str,
                                  target_complexity: int = 1) -> dict:
        """LLM生成失败时的回退方案"""
        import uuid
        case_id = f"gen_{uuid.uuid4().hex[:12]}"
        base_prompt = template.get("base_prompt", "").format(
            patient_name=patient_name, age=age, gender=gender,
            chief_complaint=chief_complaint, hidden_info=hidden_info
        )
        return {
            "id": case_id,
            "template_id": template.get("id"),
            "patient_name": patient_name,
            "gender": gender,
            "age": age,
            "chief_complaint": chief_complaint,
            "prompt": base_prompt,
            "scoring": "请评估医生的问诊完整性、诊断思路和沟通技巧。",
            "voice": "longxiaoxia_v2",
            "avatar": None,
            "hidden_info": hidden_info,
            "diagnostic_complexity": target_complexity,
            "regional_exam": None,
            "structured_auxiliary_exam": None,
            "timeline_events": None,
            "emergency_data": None,
        }


ai_service = AIService()
