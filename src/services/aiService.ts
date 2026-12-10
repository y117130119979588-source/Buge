import * as SecureStore from 'expo-secure-store';
import { File } from 'expo-file-system';
import type {
  AIActionEnvelope,
  AIProviderConfig,
  AIProviderPresetId,
  SemesterConfig,
  TaskItem,
} from '../domain/types.ts';
import { extractAndValidateAIEnvelope } from '../domain/aiJsonParser.ts';
import { getCurrentAcademicWeek } from '../domain/timetableMath.ts';

const AI_CONFIG_STORE_KEY = 'campus_ai_provider_config_v1';

export interface ProviderPresetMeta {
  id: AIProviderPresetId;
  name: string;
  subtitle: string;
  baseUrl: string;
  visionModel: string;
  textModel: string;
  supportsVision: boolean;
  visionCandidates: string[];
  textCandidates: string[];
}

export const AI_PROVIDER_PRESETS: ProviderPresetMeta[] = [
  {
    id: 'gemini',
    name: 'Google AI Studio · Gemini 4 / 3.5',
    subtitle: '支持 gemini-4-hydrogen 旗舰与 gemini-3.5-flash；识别时需开梯子',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    visionModel: 'gemini-3.5-flash',
    textModel: 'gemini-3.5-flash',
    supportsVision: true,
    visionCandidates: [
      'gemini-4-hydrogen',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
    ],
    textCandidates: [
      'gemini-4-hydrogen',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 BigModel · GLM-5 / GLM-4',
    subtitle: '支持最新旗舰 glm-5.4 / glm-5.3-flash，亦保留免费 glm-4v-flash',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    visionModel: 'glm-5.3-flash',
    textModel: 'glm-5.3-flash',
    supportsVision: true,
    visionCandidates: ['glm-5.4', 'glm-5.3-flash', 'glm-4.5v', 'glm-4v-flash'],
    textCandidates: ['glm-5.4', 'glm-5.3', 'glm-5.3-flash', 'glm-4-flash'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek 官方 · V4 (国内直连 · 图文全能)',
    subtitle: 'deepseek-flash (V4.1) 原生支持看图，deepseek-v4-pro 旗舰强推理',
    baseUrl: 'https://api.deepseek.com/v1',
    visionModel: 'deepseek-flash',
    textModel: 'deepseek-flash',
    supportsVision: true,
    visionCandidates: ['deepseek-flash', 'deepseek-v4-pro'],
    textCandidates: [
      'deepseek-v4-pro',
      'deepseek-flash',
      'deepseek-chat',
      'deepseek-reasoner',
    ],
  },
  {
    id: 'dashscope',
    name: '阿里百炼 · 通义千问 Qwen 4',
    subtitle: '国内直连极稳，qwen4-max / qwen-vl-max-latest 看课表精度拉满',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    visionModel: 'qwen-vl-max-latest',
    textModel: 'qwen4-max',
    supportsVision: true,
    visionCandidates: [
      'qwen4-max',
      'qwen-vl-max-latest',
      'qwen4-35b-a3b',
    ],
    textCandidates: ['qwen4-max', 'qwen4-35b-a3b', 'qwen-plus', 'qwen-turbo'],
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    subtitle: '聚合 Qwen / DeepSeek 开源大模型 + 免费 SenseVoice 极速语音转写',
    baseUrl: 'https://api.siliconflow.cn/v1',
    visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    textModel: 'deepseek-ai/DeepSeek-V3',
    supportsVision: true,
    visionCandidates: [
      'Qwen/Qwen2.5-VL-72B-Instruct',
      'Pro/Qwen/Qwen2.5-VL-7B-Instruct',
      'deepseek-ai/deepseek-vl2',
    ],
    textCandidates: [
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
      'Qwen/Qwen2.5-72B-Instruct',
    ],
  },
  {
    id: 'doubao',
    name: '火山引擎 · 豆包 Seed 2.1',
    subtitle: '字节方舟最新 doubao-seed-evolving / 2.1-pro（亦支持填接入点 ep-xxxx）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    visionModel: 'doubao-seed-evolving',
    textModel: 'doubao-seed-evolving',
    supportsVision: true,
    visionCandidates: [
      'doubao-seed-evolving',
      'doubao-seed-2-1-pro-260915',
      'doubao-1-5-vision-pro-32k-250115',
    ],
    textCandidates: [
      'doubao-seed-evolving',
      'doubao-seed-2-1-pro-260915',
      'doubao-1-5-pro-32k-250115',
    ],
  },
  {
    id: 'custom',
    name: '自定义 OpenAI 兼容接口 / 中转站',
    subtitle: '预置 GPT-6.2 / Claude 5.5 / Gemini 4 旗舰，支持一键拉取中转站全部模型',
    baseUrl: 'https://api.openai.com/v1',
    visionModel: 'gpt-6.2-sol',
    textModel: 'gpt-6.2-sol',
    supportsVision: true,
    visionCandidates: [
      'gpt-6.2-astra',
      'gpt-6.2-sol',
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'gemini-4-hydrogen',
    ],
    textCandidates: [
      'gpt-6.2-astra',
      'gpt-6.2-sol',
      'claude-fable-5-2',
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'gemini-4-hydrogen',
    ],
  },
];

export async function fetchAvailableModels(
  baseUrl: string,
  apiKey: string
): Promise<string[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('请先填写当前平台的 API Key 再拉取模型列表');
  }
  const base = baseUrl.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(`${base}/models`, {
      headers: {
        Authorization: `Bearer ${key}`,
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`该接口暂不支持自动拉取模型列表 (HTTP ${resp.status})，请直接选用下方推荐模型或手填模型名`);
    }
    const json = (await resp.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };
    const list = Array.isArray(json.data)
      ? json.data.map((m) => String(m.id ?? '').trim())
      : Array.isArray(json.models)
        ? json.models.map((m) => String(m.id ?? m.name ?? '').replace(/^models\//, '').trim())
        : [];
    const unique = Array.from(new Set(list.filter(Boolean))).sort();
    if (unique.length === 0) {
      throw new Error('未返回可用模型，请直接手填模型 ID');
    }
    return unique.slice(0, 60);
  } finally {
    clearTimeout(timer);
  }
}

export function getDefaultAIConfig(): AIProviderConfig {
  const preset = AI_PROVIDER_PRESETS[0];
  return {
    presetId: preset.id,
    baseUrl: preset.baseUrl,
    apiKey: '',
    visionModel: preset.visionModel,
    textModel: preset.textModel,
    asrBaseUrl: 'https://api.siliconflow.cn/v1',
    asrApiKey: '',
    asrModel: 'FunAudioLLM/SenseVoiceSmall',
    profiles: {},
  };
}

export async function loadAIConfig(): Promise<AIProviderConfig> {
  try {
    const raw = await SecureStore.getItemAsync(AI_CONFIG_STORE_KEY);
    if (!raw) return getDefaultAIConfig();
    const merged: AIProviderConfig = {
      ...getDefaultAIConfig(),
      ...(JSON.parse(raw) as Partial<AIProviderConfig>),
    };
    const upgradeModel = (m: string) =>
      m.trim() === 'gemini-2.5-flash' ? 'gemini-3.5-flash-lite' : m;

    merged.visionModel =
      merged.presetId === 'deepseek' && merged.visionModel.trim() === 'deepseek-chat'
        ? 'deepseek-flash'
        : upgradeModel(merged.visionModel);
    merged.textModel = upgradeModel(merged.textModel);

    const profiles = { ...(merged.profiles ?? {}) };
    if (profiles.deepseek && profiles.deepseek.visionModel.trim() === 'deepseek-chat') {
      profiles.deepseek = {
        ...profiles.deepseek,
        visionModel: 'deepseek-flash',
      };
    }
    if (profiles.gemini) {
      profiles.gemini = {
        ...profiles.gemini,
        visionModel: upgradeModel(profiles.gemini.visionModel),
        textModel: upgradeModel(profiles.gemini.textModel),
      };
    }
    if (!profiles[merged.presetId] && merged.apiKey) {
      profiles[merged.presetId] = {
        baseUrl: merged.baseUrl,
        apiKey: merged.apiKey,
        visionModel: merged.visionModel,
        textModel: merged.textModel,
      };
    }
    return { ...merged, profiles };
  } catch {
    return getDefaultAIConfig();
  }
}

export async function saveAIConfig(config: AIProviderConfig): Promise<void> {
  const normalized: AIProviderConfig = {
    ...config,
    profiles: {
      ...(config.profiles ?? {}),
      [config.presetId]: {
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        visionModel: config.visionModel,
        textModel: config.textModel,
      },
    },
  };
  await SecureStore.setItemAsync(AI_CONFIG_STORE_KEY, JSON.stringify(normalized));
}

export type ParseIntentHint = 'auto' | 'timetable' | 'bell_schedule' | 'alarm';

export interface MultimodalAnalyzeInput {
  text?: string;
  imageBase64?: string;
  imagesBase64?: string[];
  imageMimeType?: string;
  hint?: ParseIntentHint;
  activeTasks: TaskItem[];
  semester: SemesterConfig;
  now?: Date;
  signal?: AbortSignal;
}

function buildSystemPrompt(
  activeTasks: TaskItem[],
  semester: SemesterConfig,
  hint: ParseIntentHint,
  now: Date
): string {
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const currentWeek = getCurrentAcademicWeek(now, semester.firstMondayDate);
  const localNowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')} (${weekdays[now.getDay()]}, 当前为第 ${currentWeek} 教学周, 第1周周一为 ${
    semester.firstMondayDate
  })`;

  const compactTasks = activeTasks
    .filter((t) => t.status !== 'done')
    .slice(0, 35)
    .map((t) => ({
      id: t.id,
      title: t.title,
      courseName: t.courseName,
      dueAt: t.dueAt,
      location: t.location,
      notes: t.notes.slice(0, 80),
    }));

  const bellSummary = semester.bellSchedule
    .map((b) => `第${b.period}节:${b.startTime}-${b.endTime}`)
    .join(', ');

  return `你是一名专为中国大学生服务的智能日程、课表与闹钟管家 AI。
当前本地精确时间：${localNowStr}
学校每节课作息时间表：${bellSummary}
用户操作模式提示：${hint}

【当前本地未完成的已有 DDL 事项列表（用于判断是否属于已有事项的变更/顺延/改教室）】：
${JSON.stringify(compactTasks)}

请仔细分析用户发来的文字或截图（微信/QQ群通知、教务通知、课表照片、口头闹钟指令），**只输出严格合法的 JSON 对象**（不要输出多余解释），结构如下：
{
  "summary": "简短中文总结识别结果",
  "actions": [
    // 1. 新建 DDL / 作业 / 考试 / 活动日程（同时支持单点截止与时间段窗口）：
    // 【极其重要 - 规则 A：同一个事项的时间段必须合并在 1 张卡片上，严禁拆成两张！】
    //   只要是同一个事项的起止时间段（例如“第一轮选课时间为 12月15日 8:00 ~ 12月20日 16:30”、“12月12日 14:00-16:00 竞赛答辩”、“明天 9:00 到 11:30 考试”），
    //   必须输出为 **1 张** CREATE_TASK 卡片，同时填写 "startAt"（开始时间）和 "dueAt"（结束/截止时间）！
    //   绝对禁止把“开始时间”和“结束时间”拆成两张卡片！
    // 【极其重要 - 规则 B：前置要求 / 注意事项放进 subtasks 和 notes，严禁脑补新卡片！】
    //   通知里的前置条件或注意事项（例如“注意：只有完成教学评价后才能选课”、“选课前请仔细阅读选课须知”、“请提前带好校园卡”），
    //   只要没有独立标注另一个截止日期，严禁凭空拆成另一张 DDL 卡片！请把它们放进这张卡片的 "subtasks"（待办清单数组）和 "notes" 中。
    // 【极其重要 - 规则 C：仅当通知明确包含 2 个及以上“不同阶段/不同事项”的各自时间时，才拆成多张卡片】
    //   例如：“12月12日报名截止” + “12月18日 14:00-16:00 正式比赛”，或“初赛交稿” + “决赛答辩”，此时拆成 2 张 CREATE_TASK（每张如果是时间段就各自填 startAt 和 dueAt）。
    {
      "type": "CREATE_TASK",
      "task": {
        "title": "下学期第一轮选课",
        "courseName": "选课通知",
        "startAt": "2026-12-15T08:00:00+08:00", // 时间段型任务填开始时间（带 +08:00 的完整 ISO）；单点截止 DDL 留空 ""
        "dueAt": "2026-12-20T16:30:00+08:00", // 必须带 +08:00 时区的完整 ISO 时间（单点为截止时间，时间段为结束时间）；若只说某天未说几点，默认当天 23:59:00+08:00
        "location": "教务系统",
        "priority": "high" | "medium" | "low",
        "notes": "只有完成教学评价后才能选课；选课前请仔细阅读选课须知",
        "subtasks": ["完成教学评价", "阅读选课须知"], // 可选：前置要求/准备步骤列表，没有则填 []
        "remindOffsetsMin": [1440, 180, 30]
      }
    },
    // 2. 更新/顺延/修改已有事项（当消息明显是对上方已有 DDL 列表中某一项的延期、提前、改地点、补充要求或已完成时，必须优先使用 UPDATE_TASK 并填入对应 targetTaskId）：
    {
      "type": "UPDATE_TASK",
      "targetTaskId": "匹配到的已有事项 id",
      "confidence": 0.95,
      "reason": "群消息通知大物实验报告顺延至下周二晚10点并改交实验楼402",
      "patch": {
        "dueAt": "2026-12-15T22:00:00+08:00",
        "location": "实验楼402"
      }
    },
    // 3. 定手机系统闹钟（当用户说“定个闹钟”、“明早7点半叫我起床”、“下午两点定闹钟抢课”或 hint="alarm" 时）：
    {
      "type": "SET_ALARM",
      "alarm": {
        "hour": 7,
        "minute": 30,
        "label": "起床抢体育课",
        "isoDaysOfWeek": [], // 单次闹钟填 []；若说每周一三五填 [1,3,5]，其中 1=周一 ... 7=周日
        "skipUi": true
      }
    },
    // 4. 课表图片解析 & 自由时段会议/日程（当图片是大学课程表，或 hint="timetable"，或用户明确说要安排某时段会议/活动如"明天12:00-13:00开会"时）：
    // 【极其重要 - 课表识图防错规则】：
    //   a) 必须逐列（周一→周日）严格对照顶部星期列标题扫描，严禁把相邻列的课程复制或串行到空白列！淡粉色/淡绿色色块也要严格向上追踪到顶部星期文字确认是周几！
    //   b) 绝对不要默认所有课都是 2 节！仔细比对每个彩色色块的顶部边界和底部边界对应的左侧节次数字：
    //      大学课表经常出现 3 节连堂（如 5-7 节、9-11 节）、4 节连堂或 1 节单课；请在每门课里先输出 "_gridCheck" 核对顶/底行号与星期列，再填准确的 dayOfWeek/startPeriod/endPeriod！
    //   c) 【周次防错】：如果课表顶部只写着当前查看的是“第14周”，而单个课程格子里没有标明周次范围，严禁把所有课的 weekExpr 都填成"第14周"（那会导致第15周全变非本周）！未标周次的常规课程必须默认填 "1-16周"；classroom 字段不要带开头的 "@" 符号！
    //   d) 如果课表截图左侧时间轴印有每小节的精确上下课时间（如 第1节 08:00-08:45、第12节 20:30-22:00），必须同时在 actions 里输出 PARSE_BELL_SCHEDULE！
    //   e) 如果是不在课序号内的自定义时间活动/会议（例如 12:00-13:00 开会），请设置 itemType="event"，并填 customStartTime="12:00"、customEndTime="13:00"（一次性会议同时填 specificDate="YYYY-MM-DD"）！
    {
      "type": "PARSE_TIMETABLE",
      "_columnAudit": {
        "周一": ["5-6:大学体育"],
        "周二": ["3-4:电路原理(2)", "5-7:概率统计A"],
        "周三": [],
        "周四": [],
        "周五": ["3-4:数字电子技术实验"],
        "周六": [],
        "周日": []
      },
      "courses": [
        {
          "_gridCheck": "列=周二, 顶=第5节, 底=第7节(3节连堂)",
          "name": "高等数学A",
          "teacher": "张老师",
          "classroom": "教三-201",
          "dayOfWeek": 1, // 1=周一 ... 7=周日
          "startPeriod": 5, // 精确开始节次 1..12
          "endPeriod": 7,   // 精确结束节次 1..12（3节连堂务必填 5..7，不可误写成 5..6）
          "weekExpr": "1-16周", // 如 "1-16周", "1-15单周", "2-16双周", "1-8,10-14周"
          "itemType": "course", // 课程填 "course"，非课序号会议/活动填 "event"
          "customStartTime": "", // 仅非课序号会议/活动填 "HH:mm"，如 "12:00"
          "customEndTime": "",   // 仅非课序号会议/活动填 "HH:mm"，如 "13:00"
          "specificDate": ""     // 若仅某一天一次性活动，填 "YYYY-MM-DD"
        }
      ]
    },
    // 5. 学校作息时间表解析（只要课表截图左侧或作息表图片里出现了每节课的具体起止时间，务必输出此项；若图里只标了大节如 1-2节 08:20-10:00，请按每节45分钟或均分推算出第1节与第2节时间）：
    {
      "type": "PARSE_BELL_SCHEDULE",
      "periods": [
        { "period": 1, "startTime": "08:20", "endTime": "09:05" },
        { "period": 2, "startTime": "09:15", "endTime": "10:00" }
      ]
    }
  ]
}`;
}

export async function analyzeWithMultimodalAI(
  config: AIProviderConfig,
  input: MultimodalAnalyzeInput
): Promise<AIActionEnvelope> {
  if (!config.apiKey.trim()) {
    throw new Error('MISSING_API_KEY');
  }

  const now = input.now ?? new Date();
  const hint = input.hint ?? 'auto';
  const allImages: string[] = [
    ...(input.imagesBase64 ?? []),
    ...(input.imageBase64 ? [input.imageBase64] : []),
  ].filter(Boolean);
  const hasImage = allImages.length > 0;

  const presetMeta = AI_PROVIDER_PRESETS.find((p) => p.id === config.presetId);
  if (hasImage && presetMeta && !presetMeta.supportsVision) {
    throw new Error(
      `当前选择的「${presetMeta.name}」不支持图片识别，请在设置中切换为 Gemini、智谱 GLM-4V-Flash 或通义千问 Qwen-VL`
    );
  }

  const model = hasImage ? config.visionModel.trim() : config.textModel.trim();
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const systemPrompt = buildSystemPrompt(
    input.activeTasks,
    input.semester,
    hint,
    now
  );

  const userContent: Array<Record<string, unknown>> = [];
  if (hasImage) {
    const mime = input.imageMimeType || 'image/jpeg';
    for (const imgB64 of allImages) {
      userContent.push({
        type: 'image_url',
        image_url: {
          url: `data:${mime};base64,${imgB64}`,
        },
      });
    }
  }

  const multiImageNote =
    allImages.length > 1
      ? `\n（提示：以上共 ${allImages.length} 张图片，可能是同一张长截屏自上而下的高清分段切片且相邻有轻微重叠，请完整通读所有切片并自动去重合并，不要遗漏顶部或底部内容。）`
      : '';

  const textInstruction =
    (input.text?.trim() ||
      (hint === 'timetable'
        ? '请严格按以下两步解析这张大学课表图片：第1步，先在 PARSE_TIMETABLE 中输出 "_columnAudit" 对象，逐列列出 周一、周二、周三、周四、周五、周六、周日 每一列的课程（空白列必须明确写 []，严禁跳过空白列导致右侧课程向左串列！）；第2步，再依据 "_columnAudit" 逐门生成精确的 courses 数组（重点核对 3 节连堂如 5-7 节、9-11 节的真实底边行号），并同时输出 PARSE_BELL_SCHEDULE 同步左侧每小节的精确起止时间。'
        : hint === 'bell_schedule'
        ? '请把这张学校作息时间表解析为 PARSE_BELL_SCHEDULE JSON 数据。'
        : '请识别图中所有通知、DDL变更、日程或闹钟信息，并输出标准 JSON。同一事项的起止时间段必须合并在 1 张卡片中（同时填 startAt 和 dueAt，前置要求放进 subtasks）；仅当存在不同阶段的独立时间（如报名截止 + 正式比赛）时才拆分为多条 CREATE_TASK。')) +
    multiImageNote;

  userContent.push({
    type: 'text',
    text: textInstruction,
  });

  const payload = {
    model,
    temperature: hint === 'timetable' ? 0 : 0.1,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: hasImage ? userContent : textInstruction,
      },
    ],
  };

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 45000);

  const onExternalAbort = () => controller.abort();
  if (input.signal) {
    if (input.signal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('已取消本次 AI 识别');
    }
    input.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error(
        'AI 请求超过 45 秒未响应（可能是梯子断流、图片过大或模型拥堵），已自动停止。请检查网络后重试。'
      );
    }
    if (controller.signal.aborted) {
      throw new Error('已取消本次 AI 识别');
    }
    throw new Error(
      `网络连接失败：${err instanceof Error ? err.message : '请检查手机网络或梯子状态'}`
    );
  } finally {
    clearTimeout(timeoutId);
    if (input.signal) {
      input.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `AI 接口请求失败 (HTTP ${response.status})：${errText.slice(0, 180) || '请检查 API Key 和模型名称是否正确'}`
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawReply = data.choices?.[0]?.message?.content ?? '';
  const firstEnvelope = extractAndValidateAIEnvelope(rawReply, now);

  // Pass 2: Automatic Visual Self-Audit for timetable images to eliminate column-shift and span errors
  const firstTimetable = firstEnvelope.actions.find(
    (a) => a.type === 'PARSE_TIMETABLE'
  );
  if (
    hint === 'timetable' &&
    hasImage &&
    firstTimetable &&
    firstTimetable.type === 'PARSE_TIMETABLE' &&
    firstTimetable.courses.length > 0 &&
    !input.signal?.aborted
  ) {
    try {
      const weekdayLabels = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      const candidateLines = firstTimetable.courses
        .map(
          (c, i) =>
            `${i + 1}. ${weekdayLabels[c.dayOfWeek] || `周${c.dayOfWeek}`} 第${c.startPeriod}-${c.endPeriod}节 | ${c.name} | 教室:${c.classroom || '无'} | 周次:${c.weekExpr || '1-16周'}`
        )
        .join('\n');

      const auditUserContent: Array<Record<string, unknown>> = [
        ...userContent.filter((p) => p.type === 'image_url'),
        {
          type: 'text',
          text: `【第2轮严格逐列视觉复查】
下面是第1轮识别出的课表初稿：
${candidateLines}

请你重新仔细看原图，像人工校对一样逐列（周一→周日）逐行（第1→12节）核对上面每一门课，重点抓错：
1. 【防串列】：每一门课垂直向上看顶部星期标题，是不是真在那一列？有没有因为中间某列空白（例如周四某时段没课）而把周五的课错填到了周四，或把周二的课错填到周一？
2. 【防跨度错】：每个色块的上边缘和下边缘分别对齐左侧哪两个节次数字？有没有把 3 节连堂（如 5-7 节、9-11 节）误写成 2 节？
3. 【防漏课/重课】：图上所有彩色课程块是否都已识别且没有凭空重复？
4. 【教室与周次】：教室号不要带开头的 @，未标周次的课统一填 "1-16周"。

请直接输出修正后的最终标准 JSON（包含 summary 和 actions 里的 PARSE_TIMETABLE）。`,
        },
      ];

      const auditController = new AbortController();
      const auditTimer = setTimeout(() => auditController.abort(), 35000);
      const onAuditAbort = () => auditController.abort();
      input.signal?.addEventListener('abort', onAuditAbort, { once: true });

      try {
        const auditResp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey.trim()}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: auditUserContent },
            ],
          }),
          signal: auditController.signal,
        });

        if (auditResp.ok) {
          const auditData = (await auditResp.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const auditRaw = auditData.choices?.[0]?.message?.content ?? '';
          const auditedEnvelope = extractAndValidateAIEnvelope(auditRaw, now);
          const auditedTimetable = auditedEnvelope.actions.find(
            (a) => a.type === 'PARSE_TIMETABLE'
          );
          if (
            auditedTimetable &&
            auditedTimetable.type === 'PARSE_TIMETABLE' &&
            auditedTimetable.courses.length > 0
          ) {
            // Preserve PARSE_BELL_SCHEDULE from Pass 1 if Pass 2 didn't re-emit it
            const hasBellInAudited = auditedEnvelope.actions.some(
              (a) => a.type === 'PARSE_BELL_SCHEDULE'
            );
            const firstBell = firstEnvelope.actions.find(
              (a) => a.type === 'PARSE_BELL_SCHEDULE'
            );
            return {
              summary: `${auditedEnvelope.summary}（已完成双轮视觉校对）`,
              actions:
                !hasBellInAudited && firstBell
                  ? [...auditedEnvelope.actions, firstBell]
                  : auditedEnvelope.actions,
            };
          }
        }
      } finally {
        clearTimeout(auditTimer);
        input.signal?.removeEventListener('abort', onAuditAbort);
      }
    } catch {
      // Gracefully keep Pass 1 result if Pass 2 times out or fails
    }
  }

  return firstEnvelope;
}

function buildMultipartAudioBody(
  audioBytes: Uint8Array,
  filename: string,
  mimeType: string,
  model: string,
  boundary: string
): ArrayBuffer {
  const enc = new TextEncoder();
  const part1 = enc.encode(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`
  );
  const part2 = enc.encode(
    `\r\n--${boundary}\r\n` +
      `Content-Disposition: form-data; name="model"\r\n\r\n` +
      `${model}\r\n` +
      `--${boundary}--\r\n`
  );
  const buffer = new ArrayBuffer(part1.length + audioBytes.length + part2.length);
  const combined = new Uint8Array(buffer);
  combined.set(part1, 0);
  combined.set(audioBytes, part1.length);
  combined.set(part2, part1.length + audioBytes.length);
  return buffer;
}

/**
 * Cloud ASR voice transcription:
 * 1) If user uses Gemini and hasn't provided a separate sk-... SiliconFlow ASR key,
 *    transcribes directly with Gemini native multimodal audio (zero extra key needed!).
 * 2) Otherwise uploads raw multipart/form-data bytes to OpenAI-compatible /audio/transcriptions
 *    (avoids Expo SDK 58 "Unsupported FormDataPart implementation" error on { uri } objects).
 */
export async function transcribeVoiceAudio(
  config: AIProviderConfig,
  audioUri: string
): Promise<string> {
  const customAsrKey = config.asrApiKey.trim();
  const mainKey = config.apiKey.trim();
  const audioFile = new File(audioUri);

  // Route 1: Native Gemini audio transcription when using Gemini without a separate sk-... ASR key
  if (
    config.presetId === 'gemini' &&
    mainKey &&
    (!customAsrKey || !customAsrKey.startsWith('sk-'))
  ) {
    const audioBase64 = await audioFile.base64();
    const geminiModel = (config.visionModel || config.textModel || 'gemini-3.5-flash').trim();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      geminiModel
    )}:generateContent?key=${encodeURIComponent(mainKey)}`;

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: '请把这段中文/英文语音精确转写为纯文本，只输出说话内容本身，不要加任何说明或引号。',
              },
              {
                inlineData: {
                  mimeType: 'audio/mp4',
                  data: audioBase64,
                },
              },
            ],
          },
        ],
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(
        `Gemini 语音识别失败 (HTTP ${resp.status})：${errBody.slice(0, 140) || '请检查网络连接或 API Key'}`
      );
    }

    const data = (await resp.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = (
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('') ?? ''
    ).trim();
    if (!text) {
      throw new Error('没有听清楚语音内容，请靠近麦克风再说一次');
    }
    return text;
  }

  // Route 2: Standard OpenAI-compatible /audio/transcriptions (SiliconFlow SenseVoiceSmall, Whisper, etc.)
  const asrKey = customAsrKey || mainKey;
  const asrBase = (config.asrBaseUrl.trim() || 'https://api.siliconflow.cn/v1').replace(
    /\/+$/,
    ''
  );
  const asrModel = config.asrModel.trim() || 'FunAudioLLM/SenseVoiceSmall';

  if (!asrKey) {
    throw new Error(
      '语音转文字需要先在「设置」里填写语音 API Key（推荐使用硅基流动免费 Key，支持 SenseVoiceSmall 秒级中文识别）'
    );
  }

  const audioBytes = await audioFile.bytes();
  const boundary = `----BugeAudioBoundary${Date.now()}`;
  const multipartBody = buildMultipartAudioBody(
    audioBytes,
    'voice_command.m4a',
    'audio/mp4',
    asrModel,
    boundary
  );

  const response = await fetch(`${asrBase}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${asrKey}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(
      `语音识别失败 (HTTP ${response.status})：${errBody.slice(0, 140) || '请检查语音识别接口 Key（可在设置中填入硅基流动 Key）'}`
    );
  }

  const json = (await response.json()) as { text?: string };
  const text = (json.text ?? '').trim();
  if (!text) {
    throw new Error('没有听清楚语音内容，请靠近麦克风再说一次');
  }
  return text;
}

/**
 * Zero-key offline interactive demo generator so the user can test-drive
 * Diff Confirmation Cards, Timetable Grid Preview, and True System Alarms immediately!
 */
export function buildInteractiveDemoEnvelope(
  mode: 'ddl_and_diff' | 'timetable' | 'alarm',
  existingTasks: TaskItem[],
  now = new Date()
): AIActionEnvelope {
  if (mode === 'alarm') {
    const nextTime = new Date(now.getTime() + 10 * 60 * 1000);
    return {
      summary: `演示：已为您准备 ${String(nextTime.getHours()).padStart(2, '0')}:${String(
        nextTime.getMinutes()
      ).padStart(2, '0')} 的系统真闹钟`,
      actions: [
        {
          type: 'SET_ALARM',
          alarm: {
            hour: nextTime.getHours(),
            minute: nextTime.getMinutes(),
            label: '抢通识选修课（测试闹钟）',
            isoDaysOfWeek: [],
            skipUi: true,
          },
        },
      ],
    };
  }

  if (mode === 'timetable') {
    return extractAndValidateAIEnvelope(
      JSON.stringify({
        summary: '演示：从教务课表截图中识别出 5 门典型大学课程（含单双周）',
        actions: [
          {
            type: 'PARSE_TIMETABLE',
            courses: [
              {
                name: '高等数学A',
                teacher: '张明远',
                classroom: '教三-201',
                dayOfWeek: 1,
                startPeriod: 1,
                endPeriod: 2,
                weekExpr: '1-16周',
              },
              {
                name: '数据结构与算法',
                teacher: '陈思源',
                classroom: '信科楼-304',
                dayOfWeek: 2,
                startPeriod: 3,
                endPeriod: 4,
                weekExpr: '1-16周',
              },
              {
                name: '大学英语(三)',
                teacher: '林婉清',
                classroom: '外语楼-108',
                dayOfWeek: 3,
                startPeriod: 1,
                endPeriod: 2,
                weekExpr: '1-16周',
              },
              {
                name: '大学物理实验',
                teacher: '王建国',
                classroom: '理学实验楼-402',
                dayOfWeek: 3,
                startPeriod: 5,
                endPeriod: 6,
                weekExpr: '1-15单周',
              },
              {
                name: '形势与政策',
                teacher: '赵老师',
                classroom: '大礼堂-B102',
                dayOfWeek: 5,
                startPeriod: 7,
                endPeriod: 8,
                weekExpr: '2-16双周',
              },
            ],
          },
        ],
      }),
      now
    );
  }

  const firstActive = existingTasks.find((t) => t.status !== 'done');
  const tomorrow = new Date(now.getTime() + 28 * 60 * 60 * 1000);
  tomorrow.setHours(22, 0, 0, 0);
  const postponed = new Date(now.getTime() + 96 * 60 * 60 * 1000);
  postponed.setHours(23, 59, 0, 0);

  if (firstActive) {
    return {
      summary: `演示：识别到「${firstActive.title}」截止时间变更 + 1 项新 DDL`,
      actions: [
        {
          type: 'UPDATE_TASK',
          targetTaskId: firstActive.id,
          confidence: 0.96,
          reason: `模拟群聊新通知：「${firstActive.title}」顺延并更改提交要求`,
          patch: {
            dueAt: postponed.toISOString(),
            location: '教三-201 课代表处（附电子版发学习通）',
            priority: 'high',
          },
        },
        {
          type: 'CREATE_TASK',
          task: {
            title: '期末小组汇报 PPT 终稿提交',
            courseName: '数据结构与算法',
            dueAt: tomorrow.toISOString(),
            location: '课程学习通作业区',
            priority: 'high',
            notes: '命名格式：组号+姓名+题目.pdf',
            remindOffsetsMin: [1440, 180, 30],
          },
        },
      ],
    };
  }

  return {
    summary: '演示：识别到 2 项大学 DDL 事项（创建后再次点击演示即可体验“变更对比卡片”）',
    actions: [
      {
        type: 'CREATE_TASK',
        task: {
          title: '高等数学第三章课后习题',
          courseName: '高等数学A',
          dueAt: tomorrow.toISOString(),
          location: '周五早八课前交课代表',
          priority: 'high',
          notes: 'P86 第 3、5、8、12 题写清过程',
          remindOffsetsMin: [1440, 180, 30],
        },
      },
      {
        type: 'CREATE_TASK',
        task: {
          title: '大学物理实验预习报告',
          courseName: '大学物理实验',
          dueAt: postponed.toISOString(),
          location: '理学实验楼-402',
          priority: 'medium',
          notes: '需提前画好数据记录表格',
          remindOffsetsMin: [1440, 180],
        },
      },
    ],
  };
}

export async function extractStudyResourceKeyPoints(params: {
  title: string;
  subject: string;
  kind: 'image' | 'text';
  imageBase64?: string;
  textContent?: string;
  config: AIProviderConfig;
}): Promise<string> {
  const { config } = params;
  if (!config.apiKey.trim()) {
    throw new Error('MISSING_API_KEY');
  }

  const base = config.baseUrl.replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions')
    ? base
    : `${base}/chat/completions`;

  const isImage = params.kind === 'image' && Boolean(params.imageBase64);
  const model = (isImage ? config.visionModel : config.textModel).trim();
  const sysPrompt =
    '你是一名擅长整理大学课程复习笔记的学霸助教。请用简洁清晰的中文要点（3~6条，带核心概念、公式或考点关键词）总结这份学习资料，方便考前速览和关键词检索。不要输出多余寒暄。';

  const userContent = isImage
    ? [
        {
          type: 'image_url',
          image_url: {
            url: `data:image/jpeg;base64,${params.imageBase64}`,
          },
        },
        {
          type: 'text',
          text: `课程：${params.subject}，资料名：${params.title}。请识别这张课堂板书/笔记图片中的核心知识点、公式与考点，整理成简洁要点。`,
        },
      ]
    : `课程：${params.subject}，资料名：${params.title}。\n以下是资料内容（节选）：\n${(
        params.textContent || ''
      ).slice(0, 6000)}\n\n请提炼 3~6 条核心复习重点。`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userContent },
        ],
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`AI 提炼失败 (HTTP ${resp.status}): ${errText.slice(0, 120)}`);
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('AI 未返回有效重点内容');
    }
    return content;
  } finally {
    clearTimeout(timer);
  }
}
