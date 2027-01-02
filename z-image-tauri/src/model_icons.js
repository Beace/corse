// Official brand logos: Tongyi-MAI official HuggingFace transparent mark + clean monochrome/brand vector SVGs
// Unified vendor badge, category registry & real-hardware recommendation evaluator for Corse
import tongyiMaiLogoUrl from "./assets/tongyi-mai.png";

export const MODEL_GROUPS = [
  { id: "all", label: "全部" },
  { id: "photoreal", label: "写实与通用" },
  { id: "design", label: "中文与设计" },
  { id: "anime", label: "二次元动漫" },
  { id: "editing", label: "指令改图" },
  { id: "video", label: "音画视频" },
];

export const MODEL_GROUP_LABELS = Object.fromEntries(MODEL_GROUPS.map((g) => [g.id, g.label]));

const SVG_ICONS = {
  flux: `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="M0 20.683L12.01 2.5 24 20.683h-2.233L12.009 5.878 3.471 18.806h12.122l1.239 1.877H0z"/><path d="M8.069 16.724l2.073-3.115 2.074 3.115H8.069zM18.24 20.683l-5.668-8.707h2.177l5.686 8.707h-2.196zM19.74 11.676l2.13-3.19 2.13 3.19h-4.26z"/></svg>`,
  bfl: `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="M17.113 10.248H14.56l-2.553-3.616-7.963 11.27h2.558l5.405-7.654h2.552l-5.404 7.653h2.565l5.392-7.653L24 20 19.97 20v-2.091l-2.857-4.044-2.842 4.037V20H0L12.008 3l5.105 7.249z"/></svg>`,
  qwen: `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="M19.713 2.825h-5.907c0-.251-.066-.503-.196-.728L12.819.728A1.46 1.46 0 0 0 11.559 0h-1.58c-.52 0-1 .275-1.26.728l-2.42 4.19a1.45 1.45 0 0 0 0 1.453l.791 1.37c.26.448.74.727 1.26.727h11.36c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-.79-1.37a1.46 1.46 0 0 0-1.26-.728zM.195 9.905l2.951 5.115a1.46 1.46 0 0 0-.531.531l-.791 1.37a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h4.84c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451L5.086 7.083a1.46 1.46 0 0 0-1.26-.728h-1.58c-.52 0-1 .276-1.26.728l-.79 1.37a1.45 1.45 0 0 0 0 1.452m15.888 13.367 2.951-5.115c.217.125.469.196.728.196h1.582c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-2.42-4.191a1.46 1.46 0 0 0-1.259-.728h-1.582c-.52 0-1 .276-1.259.728l-5.678 9.838a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h1.582c.52 0 1-.275 1.26-.728z"/></svg>`,
  krea: `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="M7.421.017c1.956-.137 3.68 1.224 3.932 3.103.24 1.784-.982 3.51-2.818 3.915-.46.102-.97.073-1.458.135a5.126 5.126 0 00-3.042 1.483l-.01.005-.01-.001-.007-.006-.003-.01a.03.03 0 01.005-.017.044.044 0 00.008-.025 485.376 485.376 0 01-.011-5.028C4.01 1.711 5.478.155 7.42.017z"/><path d="M7.627 15.562c-2.488-.02-4.271-2.47-3.405-4.761a3.665 3.665 0 013.052-2.336c.425-.045.936-.034 1.345-.109 2.104-.39 3.73-2 4.058-4.049.073-.454.034-.996.142-1.478.497-2.232 3.055-3.484 5.203-2.476 1.119.527 1.87 1.522 2.056 2.71.037.243.05.545.037.905-.243 6.468-5.768 11.647-12.488 11.592m3.135 1.03a.044.044 0 01-.024-.022v-.007l.002-.006c0-.003 0-.004.003-.005l.006-.003c2.553-.585 4.764-1.76 6.635-3.526.033-.031.064-.029.092.007.299.396.613.82.863 1.225a11.736 11.736 0 011.755 5.414c.027.391.036.693.026.907-.093 1.888-1.672 3.41-3.665 3.421-1.763.011-3.313-1.192-3.647-2.875-.08-.399-.056-.95-.122-1.371-.208-1.295-.841-2.344-1.899-3.144l-.025-.015zm-3.73 7.352c-1.498-.26-2.703-1.424-2.972-2.871a5.537 5.537 0 01-.055-.905V15.38c0-.016.005-.018.017-.008.979.87 2.009 1.402 3.353 1.49l.36.011c1.751.057 3.234 1.204 3.576 2.87.506 2.464-1.724 4.645-4.28 4.2z"/></svg>`,
  ltx: `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="M19.667 13.243c.003 0 .003 0 0 0 .542-1.219.934-2.374 1.084-3.342.192-1.237.008-2.213-.552-2.903-.67-.827-1.714-1.057-2.756-1.065-.766 0-1.663.133-2.621.358C14.147 3.695 12.762 0 10.162 0 7.157 0 4.773 5.317 3.378 9.996 2.867 11.716 2 15.134 2 16.813 2 20.775 5.133 24 8.984 24c4.36 0 12.7-2.8 12.7-7.187 0-1.355-.793-2.553-2.017-3.57zm-2.23-5.72c.543.004 1.277.076 1.61.52.302.404.273 1.097.194 1.605-.138.894-.495 1.876-.845 2.7a16.88 16.88 0 00-2.71-1.325 39.005 39.005 0 00-.51-3.19c.838-.196 1.612-.31 2.262-.31zm-1.576 5.265c.65.284 1.267.596 1.872.974a32.689 32.689 0 01-1.753 3.028c.039-1.03.01-2.435-.119-4.002zm-1.783-2.317c-1.402-.42-2.801-.693-4.018-.797A30.579 30.579 0 0113.7 8.24c.149.733.274 1.485.378 2.23zM5.897 7.292c1.402-3.572 3-5.703 4.274-5.703 1.633 0 2.747 3.473 3.175 5.108A31.777 31.777 0 008.582 8.64c-1.48.744-2.966 1.738-3.97 2.573.314-1.272.98-3.137 1.285-3.922zm3.05 15.119c-2.99-.02-5.415-2.525-5.415-5.598 0-3.09 2.446-5.601 5.454-5.601 1.547 0 3.478.365 5.296.97.2 2.05.24 3.928.138 5.121-.256 3.002-2.813 5.1-5.473 5.108zm7.244-1.722c-.586.27-1.207.516-1.845.73 1.542-1.637 3.321-4.213 4.624-6.727.766.703 1.183 1.428 1.183 2.12.002 1.301-1.444 2.714-3.962 3.877z"/></svg>`,
  ideogram: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="4.2" height="16" rx="2.1"/><circle cx="15.2" cy="8.2" r="4.2"/><path d="M11 15.2c0-1.16.94-2.1 2.1-2.1h4.2c1.16 0 2.1.94 2.1 2.1V18a2 2 0 0 1-2 2h-4.3a2.1 2.1 0 0 1-2.1-2.1v-2.7z"/></svg>`,
  ming: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 19V5.5c0-.83.95-1.3 1.6-.78L12 10.6l7.4-5.88c.65-.52 1.6-.05 1.6.78V19h-3.2V10.1l-5.8 4.6-5.8-4.6V19H3z"/></svg>`,
  ernie: `<svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="8.2" cy="6.6" rx="2.3" ry="3.1"/><ellipse cx="15.8" cy="6.6" rx="2.3" ry="3.1"/><ellipse cx="4.5" cy="12" rx="2.1" ry="2.7"/><ellipse cx="19.5" cy="12" rx="2.1" ry="2.7"/><path d="M12 11.4c-3.2 0-5.8 2.5-5.8 5.5 0 2.1 1.6 3.6 3.7 3.6 1 0 1.6-.3 2.1-.3s1.1.3 2.1.3c2.1 0 3.7-1.5 3.7-3.6 0-3-2.6-5.5-5.8-5.5z"/></svg>`,
  moss: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/><line x1="12" y1="3.5" x2="12" y2="7"/><line x1="12" y1="17" x2="12" y2="20.5"/><line x1="3.5" y1="12" x2="7" y2="12"/><line x1="17" y1="12" x2="20.5" y2="12"/></svg>`,
  anima: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.2l2.6 6.4 6.9.6-5.2 4.5 1.6 6.8L12 16.9l-5.9 3.6 1.6-6.8-5.2-4.5 6.9-.6L12 2.2z"/></svg>`,
  fibo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><line x1="14" y1="4" x2="14" y2="20"/><line x1="14" y1="12" x2="21" y2="12"/><path d="M14 12a5 5 0 0 1-5-5"/></svg>`,
  iris: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 12s3.8-6.5 9.8-6.5S21.8 12 21.8 12s-3.8 6.5-9.8 6.5S2.2 12 2.2 12z"/><circle cx="12" cy="12" r="3.1" fill="currentColor"/></svg>`,
  modelscope: `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="M2.667 5.3H8v2.667H5.333v2.666H2.667V8.467H.5v2.166h2.167V13.3H0V7.967h2.667V5.3zM2.667 13.3h2.666v2.667H8v2.666H2.667V13.3zM8 10.633h2.667V13.3H8v-2.667zM13.333 13.3v2.667h-2.666V13.3h2.666zM13.333 13.3v-2.667H16V13.3h-2.667z"/><path clip-rule="evenodd" d="M21.333 13.3v-2.667h-2.666V7.967H16V5.3h5.333v2.667H24V13.3h-2.667zm0-2.667H23.5V8.467h-2.167v2.166z"/><path d="M21.333 13.3v5.333H16v-2.666h2.667V13.3h2.666z"/></svg>`,
};

export const MODEL_VISUALS = {
  "z-image-turbo": {
    iconKey: "tongyi-mai",
    themeClass: "v-tongyi-mai",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "Z-Image-Turbo 4-bit (6B)",
    shortTitle: "Z-Image 4-bit",
    vendor: "阿里通义 Tongyi-MAI",
    paramTag: "6B · 4-bit",
    badgeTag: "默认推荐",
    specCompact: "5.5 GB · 4-bit · 9 步极速",
    estTime: "预计耗时 ~3 分钟",
    mirrorShort: "ModelScope / HF-Mirror",
    tagline: "支持图生图 · 中文排版精准",
    cardDesc: "原生中文理解与中英文招牌书法最准，开箱即用首选。",
    starterOrder: 1,
    featuredStarter: true,
    minRamGb: 8,
    recRamGb: 16,
  },
  "z-image-turbo-q8": {
    iconKey: "tongyi-mai",
    themeClass: "v-tongyi-mai",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "Z-Image-Turbo 8-bit (6B)",
    shortTitle: "Z-Image 8-bit",
    vendor: "阿里通义 Tongyi-MAI",
    paramTag: "6B · 8-bit",
    badgeTag: "高精量化",
    specCompact: "10.2 GB · 8-bit · 9 步高精",
    estTime: "预计耗时 ~5 分钟",
    mirrorShort: "ModelScope 魔搭直下",
    tagline: "更高纹理精度 · 支持图生图",
    cardDesc: "8-bit 高精度量化版，细节锐度与色彩层次更出色，支持图生图。",
    starterOrder: 2,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 24,
  },
  "flux3-image-klein": {
    iconKey: "flux",
    themeClass: "v-flux",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "FLUX.3 Image Klein (5.6B)",
    shortTitle: "FLUX.3 Klein",
    vendor: "Black Forest Labs",
    paramTag: "5.6B · 6-bit",
    badgeTag: "写实旗舰",
    specCompact: "7.6 GB · 6-bit · 16 步",
    estTime: "预计耗时 ~4 分钟",
    mirrorShort: "ModelScope 魔搭直下",
    tagline: "写实材质与构图旗舰",
    cardDesc: "高精度材质与光影构图表现极强，适合写实摄影与产品渲染。",
    starterOrder: 3,
    featuredStarter: true,
    minRamGb: 16,
    recRamGb: 16,
  },
  "flux2-klein-4b": {
    iconKey: "bfl",
    themeClass: "v-bfl",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "FLUX.2 Klein 4B",
    shortTitle: "FLUX.2 Klein 4B",
    vendor: "Black Forest Labs",
    paramTag: "4B · 4-bit",
    badgeTag: "极致轻量",
    specCompact: "4.3 GB · 4-bit · 4 步秒出",
    estTime: "预计耗时 ~2 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "立体光影与欧美写实摄影",
    cardDesc: "体积最轻、4 步极速出图，低内存 Mac 快速体验首选。",
    starterOrder: 4,
    featuredStarter: true,
    minRamGb: 8,
    recRamGb: 16,
  },
  "flux2-klein-9b": {
    iconKey: "bfl",
    themeClass: "v-bfl",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "FLUX.2 Klein 9B",
    shortTitle: "FLUX.2 Klein 9B",
    vendor: "Black Forest Labs",
    paramTag: "9B · 4-bit",
    badgeTag: "4 步进阶主力",
    specCompact: "8.9 GB · 4-bit · 4 步",
    estTime: "预计耗时 ~5 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "4 步高细节写实进阶版",
    cardDesc: "FLUX.2 Klein 4B 加强版，同样 4 步秒出但细节与光影厚重度跃升。",
    starterOrder: 5,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 24,
  },
  "krea-2": {
    iconKey: "krea",
    themeClass: "v-krea",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "Krea 2 Turbo (12B)",
    shortTitle: "Krea 2 Turbo",
    vendor: "Krea",
    paramTag: "12B · 4-bit",
    badgeTag: "胶片人像美学",
    specCompact: "15.8 GB · 4-bit · 8 步",
    estTime: "预计耗时 ~9 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "顶级胶片审美与自然肤质",
    cardDesc: "顶级胶片质感与自然肤质，去除 AI 塑料感，人像摄影首选。",
    starterOrder: 6,
    featuredStarter: false,
    minRamGb: 24,
    recRamGb: 32,
  },
  "iris-3b-turbo": {
    iconKey: "iris",
    themeClass: "v-iris",
    group: "photoreal",
    groupLabel: "写实与通用",
    title: "Iris-3B Turbo (无 VAE)",
    shortTitle: "Iris-3B Turbo",
    vendor: "Sperid Labs",
    paramTag: "3B · 8-bit",
    badgeTag: "纯像素空间",
    specCompact: "7.5 GB · 8-bit · 8 步",
    estTime: "预计耗时 ~4 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "纯像素空间扩散 · 零 VAE 伪影",
    cardDesc: "直接在像素空间去噪无需 VAE 解码，色彩锐利无潜空间偏色。",
    starterOrder: 7,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 16,
  },
  "qwen-image-2.1-turbo": {
    iconKey: "qwen",
    themeClass: "v-qwen",
    group: "design",
    groupLabel: "中文与设计",
    title: "Qwen-Image-2.1 (7B)",
    shortTitle: "Qwen-Image-2.1",
    vendor: "阿里千问 Qwen",
    paramTag: "7B · 4-bit",
    badgeTag: "中文排版天花板",
    specCompact: "10.6 GB · 4-bit · 8 步",
    estTime: "预计耗时 ~6 分钟",
    mirrorShort: "ModelScope 魔搭直下",
    tagline: "Qwen3-VL 极小中文排版天花板",
    cardDesc: "搭载 Qwen3-VL 编码器，复杂中文排版与极小文字渲染极准。",
    starterOrder: 8,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 24,
  },
  "ideogram-4.6-dev": {
    iconKey: "ideogram",
    themeClass: "v-ideogram",
    group: "design",
    groupLabel: "中文与设计",
    title: "Ideogram 4.6 Dev",
    shortTitle: "Ideogram 4.6",
    vendor: "Ideogram AI",
    paramTag: "4-bit MLX",
    badgeTag: "平面与 Logo 旗舰",
    specCompact: "10.0 GB · 4-bit · 12 步",
    estTime: "预计耗时 ~5 分钟",
    mirrorShort: "ModelScope 魔搭直下",
    tagline: "Logo / 海报排版与英文文字王者",
    cardDesc: "平面设计、品牌 Logo 与精准英文排版业界顶级，审美出众。",
    starterOrder: 9,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 24,
  },
  "ming-image-design": {
    iconKey: "ming",
    themeClass: "v-ming",
    group: "design",
    groupLabel: "中文与设计",
    title: "Ming-Image Design (6B)",
    shortTitle: "Ming-Image",
    vendor: "蚂蚁 inclusionAI",
    paramTag: "6B · 4-bit",
    badgeTag: "UI / 信息图专精",
    specCompact: "12.6 GB · 4-bit · 12 步",
    estTime: "预计耗时 ~7 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "UI 界面、信息图与中文海报专精",
    cardDesc: "蚂蚁 inclusionAI 打造，专为 UI 稿、信息图与多元素排版优化。",
    starterOrder: 10,
    featuredStarter: false,
    minRamGb: 24,
    recRamGb: 32,
  },
  "ernie-image-turbo": {
    iconKey: "ernie",
    themeClass: "v-ernie",
    group: "design",
    groupLabel: "中文与设计",
    title: "ERNIE-Image Turbo",
    shortTitle: "ERNIE Turbo",
    vendor: "百度文心 Baidu",
    paramTag: "4-bit · 8 步",
    badgeTag: "国产中文极速",
    specCompact: "6.2 GB · 4-bit · 8 步",
    estTime: "预计耗时 ~4 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "8 步蒸馏 DiT · 中文指令稳健",
    cardDesc: "百度文心 8 步蒸馏单流架构，中文理解稳健轻巧，Apache 2.0 协议。",
    starterOrder: 11,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 16,
  },
  "moss-image-sft": {
    iconKey: "moss",
    themeClass: "v-moss",
    group: "design",
    groupLabel: "中文与设计",
    title: "MOSS-Image SFT (5B)",
    shortTitle: "MOSS-Image",
    vendor: "复旦 OpenMOSS",
    paramTag: "5B · 4-bit",
    badgeTag: "4K 超长提示词",
    specCompact: "7.0 GB · 4-bit · 24 步",
    estTime: "预计耗时 ~4 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "4K Token 长剧本与精细空间布局",
    cardDesc: "支持高达 4K Token 细致长文描述与精细构图控制，Apache 2.0 开源。",
    starterOrder: 12,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 16,
  },
  "anima-turbo": {
    iconKey: "anima",
    themeClass: "v-anima",
    group: "anime",
    groupLabel: "二次元动漫",
    title: "Anima Turbo (2B)",
    shortTitle: "Anima Turbo",
    vendor: "CircleStone × Comfy-Org",
    paramTag: "2B · 8-bit",
    badgeTag: "二次元口碑第一",
    specCompact: "3.7 GB · 8-bit · 8 步",
    estTime: "预计耗时 ~2 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "二次元角色与日系插画小钢炮",
    cardDesc: "8-bit 满血仅 3.7 GB，支持 (tag:1.3) 权重语法，几秒出高质量动漫图。",
    starterOrder: 13,
    featuredStarter: false,
    minRamGb: 8,
    recRamGb: 16,
  },
  "anima-aesthetic": {
    iconKey: "anima",
    themeClass: "v-anima",
    group: "anime",
    groupLabel: "二次元动漫",
    title: "Anima Aesthetic (2B)",
    shortTitle: "Anima Aesthetic",
    vendor: "CircleStone × Comfy-Org",
    paramTag: "2B · 8-bit",
    badgeTag: "高审美插画",
    specCompact: "3.7 GB · 8-bit · 20 步",
    estTime: "预计耗时 ~2 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "精致二次元光影与插画氛围",
    cardDesc: "Anima 艺术插画精调版，线条干净细腻、色彩与构图张力更强。",
    starterOrder: 14,
    featuredStarter: false,
    minRamGb: 8,
    recRamGb: 16,
  },
  "flux1-kontext-dev": {
    iconKey: "bfl",
    themeClass: "v-kontext",
    group: "editing",
    groupLabel: "指令改图",
    title: "FLUX.1 Kontext Dev",
    shortTitle: "FLUX Kontext",
    vendor: "Black Forest Labs",
    paramTag: "12B · 4-bit",
    badgeTag: "一致性改图标杆",
    specCompact: "9.0 GB · 4-bit · 20 步",
    estTime: "预计耗时 ~5 分钟",
    mirrorShort: "ModelScope 魔搭直下",
    tagline: "自然语言换装/换背景严格锁脸",
    cardDesc: "指令级精准改图标杆，局部改造同时稳定保留原图人物与构图。",
    starterOrder: 15,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 24,
  },
  "fibo-2.0-edit-turbo": {
    iconKey: "fibo",
    themeClass: "v-fibo",
    group: "editing",
    groupLabel: "指令改图",
    title: "FIBO 2.0 Edit Turbo (8B)",
    shortTitle: "FIBO 2.0 Edit",
    vendor: "Bria AI",
    paramTag: "8B · 4-bit",
    badgeTag: "4 步极速修图",
    specCompact: "6.7 GB · 4-bit · 4 步",
    estTime: "预计耗时 ~4 分钟",
    mirrorShort: "HF-Mirror 高速源",
    tagline: "4 步自然语言指令修图 · 版权合规",
    cardDesc: "仅需 4 步的指令修图神器，挂载参考图即可快速换背景与材质。",
    starterOrder: 16,
    featuredStarter: false,
    minRamGb: 16,
    recRamGb: 16,
  },
  "ltx-2.3-video": {
    iconKey: "ltx",
    themeClass: "v-ltx",
    group: "video",
    groupLabel: "音画视频",
    title: "LTX-2.3 Distilled",
    shortTitle: "LTX-2.3 音画视频",
    vendor: "Lightricks (MLX)",
    paramTag: "4-bit + 48kHz",
    badgeTag: "音画同步视频",
    specCompact: "28.5 GB · 4-bit + 48kHz",
    estTime: "预计耗时 ~16 分钟",
    mirrorShort: "魔搭 + HF 精简混合源",
    tagline: "文生 / 图生视频同步 48kHz 音频",
    cardDesc: "32GB Mac 最快开源视频模型，精简拉取省 39 GB 冗余权重。",
    starterOrder: 17,
    featuredStarter: false,
    minRamGb: 24,
    recRamGb: 32,
  },
};

export function getModelVisual(modelId) {
  return (
    MODEL_VISUALS[modelId] || {
      iconKey: "qwen",
      themeClass: "v-qwen",
      group: "photoreal",
      groupLabel: "写实与通用",
      title: modelId || "Unknown Model",
      shortTitle: modelId || "Model",
      vendor: "Apple MLX",
      paramTag: "4-bit MLX",
      badgeTag: "本地 MLX",
      specCompact: "MLX",
      estTime: "",
      mirrorShort: "HF-Mirror",
      tagline: "Apple Silicon MLX 原生加速",
      cardDesc: "本地 Apple Silicon MLX 原生加速模型。",
      minRamGb: 16,
      recRamGb: 24,
    }
  );
}

/**
 * 基于真实探测到的本机硬件规格（memory_gb / usable_vram_gb / disk_free_gb）动态评估任意模型的适配度与推荐标签。
 */
export function evaluateModelHardwareFit(modelMeta, hwInfo) {
  const vis = getModelVisual(modelMeta?.id);
  const memGb = Number(hwInfo?.memory_gb || 0);
  const usableGb = Number(hwInfo?.usable_vram_gb || (memGb > 0 ? Math.round(memGb * 0.72 * 10) / 10 : 23));
  const diskFreeGb = hwInfo?.disk_free_gb != null ? Number(hwInfo.disk_free_gb) : null;

  const sizeGb = Number(modelMeta?.size_gb ?? 6.0);
  const minRam = Number(modelMeta?.min_ram_gb ?? vis.minRamGb ?? 16);
  const recRam = Number(modelMeta?.rec_ram_gb ?? vis.recRamGb ?? 24);
  const diskTight = Boolean(!modelMeta?.installed && diskFreeGb != null && diskFreeGb < sizeGb + 2.5);

  if (!memGb) {
    return {
      level: "good",
      label: "本地 MLX 支持",
      shortLabel: "支持运行",
      recommended: true,
      diskTight,
    };
  }

  if (memGb < minRam) {
    return {
      level: "heavy",
      label: `需 ${minRam}GB+ 内存`,
      shortLabel: `需 ${minRam}G+`,
      recommended: false,
      diskTight,
    };
  }

  // Video model on 32GB+ runs smoothly with --low-ram; on 24GB it's tight
  if (modelMeta?.category === "video") {
    if (memGb >= 32) {
      return {
        level: "good",
        label: "本机流畅运行",
        shortLabel: "流畅运行",
        recommended: true,
        diskTight,
      };
    }
    return {
      level: "tight",
      label: "显存偏紧 · 需低显存模式",
      shortLabel: "显存偏紧",
      recommended: false,
      diskTight,
    };
  }

  if (memGb >= recRam && sizeGb <= usableGb * 0.52) {
    return {
      level: "best",
      label: "✦ 本机极速推荐",
      shortLabel: "极速推荐",
      recommended: true,
      diskTight,
    };
  }

  if (memGb >= recRam || sizeGb <= usableGb * 0.85) {
    return {
      level: "good",
      label: "本机流畅运行",
      shortLabel: "流畅运行",
      recommended: true,
      diskTight,
    };
  }

  return {
    level: "tight",
    label: "显存偏紧 · 建议单跑",
    shortLabel: "显存偏紧",
    recommended: false,
    diskTight,
  };
}

/**
 * 基于真实硬件探测生成设备档位结论与推荐文案。
 */
export function getHardwareRecommendationSummary(hwInfo, catalog = []) {
  const chip = hwInfo?.chip_name || "Apple Silicon";
  const memGb = Number(hwInfo?.memory_gb || 0);
  const cpuCores = Number(hwInfo?.cpu_cores || 0);
  const gpuCores = Number(hwInfo?.gpu_cores || 0);
  const usableGb = Number(hwInfo?.usable_vram_gb || (memGb ? Math.round(memGb * 0.72 * 10) / 10 : 0));
  const diskFreeGb = hwInfo?.disk_free_gb != null ? Number(hwInfo.disk_free_gb) : null;

  const coreParts = [];
  if (cpuCores > 0) coreParts.push(`${cpuCores} 核 CPU`);
  if (gpuCores > 0) coreParts.push(`${gpuCores} 核 GPU`);

  const specParts = [chip];
  if (coreParts.length) specParts.push(coreParts.join(" / "));
  if (memGb > 0) specParts.push(`${memGb} GB 统一内存（安全显存池 ~${usableGb} GB）`);
  if (diskFreeGb != null) specParts.push(`SSD 可用 ${diskFreeGb} GB`);

  const recCount = catalog.filter((m) => evaluateModelHardwareFit(m, hwInfo).recommended).length;

  let tierName = "Apple Silicon 本地算力";
  let advice = "已完成硬件探测，系统已按你的统一内存与磁盘空间自动标出最适合本机运行的模型。";
  if (memGb >= 64) {
    tierName = "旗舰工作站档位";
    advice = `全部 ${catalog.length || 17} 款 MLX 图像、指令改图与 LTX-2.3 音画视频均可无压力畅跑，推荐直接体验高精度 6/8-bit 模型。`;
  } else if (memGb >= 32) {
    tierName = "专业主力机档位";
    advice = `本机可流畅驾驭全部 ${recCount || 17} 款 MLX 模型（含 Krea 2 12B 与 LTX-2.3 音画视频），支持多模型同题 PK 自动零 OOM 切换。`;
  } else if (memGb >= 24) {
    tierName = "高配进阶机档位";
    advice = `推荐优先安装 ≤13 GB 的 4-bit / 6-bit 模型（共 ${recCount} 款标记推荐），涵盖写实、中文设计、二次元与指令改图。`;
  } else if (memGb >= 16) {
    tierName = "轻量创作机档位";
    advice = `推荐优先安装 ≤10 GB 的 4-bit 轻量极速模型（共 ${recCount} 款标记推荐，如 Z-Image、FLUX.2/3、Anima、FIBO Edit、Ideogram 4.6）。`;
  } else if (memGb > 0) {
    tierName = "入门 8GB 内存档位";
    advice = `建议优先选择 ≤5.5 GB 的超轻量模型（FLUX.2 Klein 4B、Anima Turbo、Z-Image 4-bit），并关闭多余大型应用。`;
  }

  return {
    specLine: specParts.join(" · "),
    tierName,
    advice,
    recCount,
  };
}

export function renderModelBadgeHtml(modelId, size = "md") {
  const vis = getModelVisual(modelId);
  if (vis.iconKey === "tongyi-mai") {
    return `<span class="v-badge ${size} ${vis.themeClass}" aria-hidden="true"><img class="v-badge-img" src="${tongyiMaiLogoUrl}" alt="" decoding="async" /></span>`;
  }
  const svg = SVG_ICONS[vis.iconKey] || SVG_ICONS.qwen;
  return `<span class="v-badge ${size} ${vis.themeClass}" aria-hidden="true">${svg}</span>`;
}

export function renderModelScopeIconHtml() {
  return `<span class="ms-source-icon" aria-hidden="true">${SVG_ICONS.modelscope}</span>`;
}
