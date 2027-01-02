// Corse Trilingual Internationalization Engine (zh-CN / en / ja)
// Two-layer architecture:
// 1. Explicit semantic dictionary t(key, vars) for updater, language UI & parameterized labels
// 2. Non-destructive WeakMap-backed live DOM/attribute localizer (zero innerHTML rebuilds, zero #sessionList flicker)

export const SUPPORTED_LOCALES = ["zh-CN", "en", "ja"];

export const LOCALE_META = {
  "zh-CN": { code: "zh-CN", label: "简体中文", nativeLabel: "简体中文", short: "中", htmlLang: "zh-CN" },
  en: { code: "en", label: "English", nativeLabel: "English", short: "EN", htmlLang: "en" },
  ja: { code: "ja", label: "日本語", nativeLabel: "日本語", short: "日", htmlLang: "ja" },
};

const STORAGE_KEY = "corse_locale";

export function normalizeLocale(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s.startsWith("ja")) return "ja";
  if (s.startsWith("zh")) return "zh-CN";
  if (s.startsWith("en")) return "en";
  return "zh-CN";
}

function detectInitialLocale() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LOCALES.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  const nav = (typeof navigator !== "undefined" && (navigator.language || navigator.languages?.[0])) || "zh-CN";
  const lower = String(nav).toLowerCase();
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("zh")) return "zh-CN";
  return "en";
}

let currentLocale = detectInitialLocale();
const listeners = new Set();

export function getLocale() {
  return currentLocale;
}

export function onLocaleChange(fn) {
  if (typeof fn === "function") listeners.add(fn);
  return () => listeners.delete(fn);
}

// ==================== Explicit Semantic Keys (Updater / Language / Core) ====================
const KEY_DICT = {
  "zh-CN": {
    "lang.tooltip": "切换语言 (中 / EN / 日)",
    "lang.title": "界面语言",
    "lang.switched": "已切换为简体中文",
    "updater.tooltip": "检查更新",
    "updater.tooltipAvailable": "发现新版本 v{version}，点击更新",
    "updater.title": "软件更新",
    "updater.currentVersion": "当前版本",
    "updater.latestVersion": "最新版本",
    "updater.checking": "正在检查 GitHub Releases...",
    "updater.upToDate": "已是最新版本",
    "updater.upToDateDesc": "你正在使用最新的 Corse 桌面端。",
    "updater.available": "发现新版本 v{version}",
    "updater.defaultNotes": "包含性能与体验优化，建议更新以获取最新能力。",
    "updater.downloading": "正在下载更新包...",
    "updater.installing": "校验签名并安装，即将重启...",
    "updater.errorTitle": "检查更新失败",
    "updater.errorOffline": "无法连接 GitHub Releases，请检查网络后重试。",
    "updater.devNotice": "当前为本地开发/预览模式，请在正式打包的桌面客户端中使用自动更新。",
    "updater.btnCheck": "重新检查",
    "updater.btnDownload": "下载并重启安装",
    "updater.btnBusyWarn": "当前有模型正在推理中，请等待完成或停止后再安装更新。",
    "updater.toastFound": "发现 Corse 新版本 v{version}，点击顶栏更新图标查看",
    "updater.toastUpToDate": "当前已是最新版本 v{version}",
  },
  en: {
    "lang.tooltip": "Language (中文 / EN / 日本語)",
    "lang.title": "Display Language",
    "lang.switched": "Switched to English",
    "updater.tooltip": "Check for Updates",
    "updater.tooltipAvailable": "Update v{version} available",
    "updater.title": "Software Update",
    "updater.currentVersion": "Current",
    "updater.latestVersion": "Latest",
    "updater.checking": "Checking GitHub Releases...",
    "updater.upToDate": "Up to Date",
    "updater.upToDateDesc": "You are running the latest version of Corse.",
    "updater.available": "Update Available: v{version}",
    "updater.defaultNotes": "Includes performance improvements and refinements.",
    "updater.downloading": "Downloading update package...",
    "updater.installing": "Verifying signature & installing...",
    "updater.errorTitle": "Update Check Failed",
    "updater.errorOffline": "Could not reach GitHub Releases. Please check your network and retry.",
    "updater.devNotice": "Auto-updater is active in packaged desktop builds.",
    "updater.btnCheck": "Check Again",
    "updater.btnDownload": "Download & Restart",
    "updater.btnBusyWarn": "A generation is currently running. Please wait or stop it before installing.",
    "updater.toastFound": "Corse v{version} is available — click the update icon in the top bar",
    "updater.toastUpToDate": "Corse v{version} is already up to date",
  },
  ja: {
    "lang.tooltip": "言語を切り替え (中 / EN / 日)",
    "lang.title": "表示言語",
    "lang.switched": "日本語に切り替えました",
    "updater.tooltip": "アップデートを確認",
    "updater.tooltipAvailable": "新しいバージョン v{version} があります",
    "updater.title": "ソフトウェアアップデート",
    "updater.currentVersion": "現在",
    "updater.latestVersion": "最新",
    "updater.checking": "GitHub Releases を確認中...",
    "updater.upToDate": "最新バージョンです",
    "updater.upToDateDesc": "最新の Corse をご利用いただいています。",
    "updater.available": "新バージョン v{version} が利用可能",
    "updater.defaultNotes": "パフォーマンスと体験の改善が含まれています。",
    "updater.downloading": "アップデートをダウンロード中...",
    "updater.installing": "署名を検証してインストール中...",
    "updater.errorTitle": "アップデート確認に失敗",
    "updater.errorOffline": "GitHub Releases に接続できません。ネットワークをご確認のうえ再試行してください。",
    "updater.devNotice": "自動アップデートはパッケージ版デスクトップアプリで動作します。",
    "updater.btnCheck": "再確認",
    "updater.btnDownload": "ダウンロードして再起動",
    "updater.btnBusyWarn": "生成処理が実行中です。完了または停止してからインストールしてください。",
    "updater.toastFound": "Corse v{version} が公開されました。上部バーの更新アイコンから確認できます",
    "updater.toastUpToDate": "Corse v{version} はすでに最新です",
  },
};

export function t(key, vars = null) {
  const dict = KEY_DICT[currentLocale] || KEY_DICT["zh-CN"];
  let str = dict[key] ?? KEY_DICT["zh-CN"][key] ?? key;
  if (vars && typeof vars === "object") {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v ?? ""));
    }
  }
  return str;
}

// ==================== Exact Phrase Map (zh-CN canonical -> [en, ja]) ====================
const PHRASES = {
  // Topbar & Sidebars
  "收起 / 展开左侧创作历史": ["Toggle History Sidebar", "履歴サイドバーを切替"],
  "收起 / 展开右侧 Tracing 面板": ["Toggle TRACING Panel", "TRACING パネルを切替"],
  "点击展开本地模型库抽屉": ["Open Local Model Library", "ローカルモデル庫を開く"],
  "正在连接 MLX 引擎...": ["Connecting MLX Engine...", "MLX エンジンに接続中..."],
  "MLX 常驻内存就绪": ["MLX Ready (Resident)", "MLX 常駐待機中"],
  "MLX 推理中...": ["MLX Generating...", "MLX 推論中..."],
  "MLX 推理异常": ["MLX Error", "MLX 推論エラー"],
  "MLX 启动失败": ["MLX Launch Failed", "MLX 起動失敗"],
  "正在重启 MLX 引擎...": ["Restarting MLX Engine...", "MLX エンジン再起動中..."],
  "初始化引擎中...": ["Initializing Engine...", "エンジン初期化中..."],
  "作品目录": ["Outputs", "出力フォルダ"],
  "重置引擎": ["Reset Engine", "エンジン再起動"],
  "稍后部署，先逛工作台": ["Skip for Now", "あとで導入して開く"],
  "新对话": ["New Chat", "新規チャット"],
  "新模型 PK": ["New Model PK", "新規モデル PK"],
  "返回对话": ["Back", "戻る"],
  "返回活跃对话列表": ["Back to Active Chats", "チャット一覧へ戻る"],
  "返回活跃对话": ["Back to Chats", "チャットへ戻る"],
  "已归档": ["Archived", "アーカイブ"],
  "查看与恢复已归档对话": ["View & Restore Archived Chats", "アーカイブ済みを表示"],
  "归档对话": ["Archive Chat", "アーカイブ"],
  "归档此对话": ["Archive this chat", "このチャットをアーカイブ"],
  "恢复对话": ["Restore Chat", "復元"],
  "恢复到对话列表": ["Restore to Active List", "一覧に復元"],
  "恢复到活跃对话列表": ["Restore to Active Chats", "アクティブ一覧に復元"],
  "删除记录": ["Delete", "削除"],
  "删除此对话记录": ["Delete this conversation", "この履歴を削除"],
  "永久删除此记录": ["Permanently delete", "完全に削除"],
  "今天": ["Today", "今日"],
  "昨天": ["Yesterday", "昨日"],
  "更早": ["Earlier", "それ以前"],
  "暂无已归档对话": ["No archived chats", "アーカイブはありません"],
  "暂无活跃对话，点击上方「新对话」开始创作": ["No active chats. Click New Chat above to start.", "チャットがありません。「新規チャット」から始めましょう。"],
  "左右拖动调整历史栏宽度（双击复位）": ["Drag to resize sidebar (double-click to reset)", "ドラッグで幅を調整（ダブルクリックでリセット）"],
  "左右拖动调整 Tracing 面板宽度（双击复位）": ["Drag to resize TRACING panel (double-click to reset)", "ドラッグで TRACING 幅を調整（ダブルクリックでリセット）"],
  "该对话已归档（直接发送新指令也会自动恢复）": ["This chat is archived (sending a prompt restores it)", "アーカイブ済みです（送信すると自動復元されます）"],
  "多模型 PK 会话": ["Multi-Model PK Session", "マルチモデル PK セッション"],

  // S1 Modes & Center Empty State
  "创作模式切换": ["Creation Mode", "作成モード切替"],
  "生图": ["Image", "画像生成"],
  "模型 PK": ["Model PK", "モデル PK"],
  "视频": ["Video", "動画"],
  "最新": ["Latest", "最新"],
  "回到底部": ["Scroll to Bottom", "最下部へ"],
  "Corse · 对话式本地生图": ["Corse · Conversational Local Generation", "Corse · 対話型ローカル画像生成"],
  "在底部输入中文描述直接出图；出图后可直接围绕当前图片继续多轮对话修改，或切换「模型 PK」在同一对话内并排横评多款模型。": [
    "Describe your scene below to generate locally on Apple Silicon. Continue refining in multi-turn chat, or switch to Model PK to compare models side-by-side.",
    "下部の入力欄にプロンプトを入力してローカル生成。生成後はそのまま対話形式で微調整でき、「モデル PK」で複数モデルを横並び比較できます。",
  ],

  // Arena PK
  "多模型 PK · 共享 Seed 串行横评": ["Multi-Model PK · Shared Seed Benchmark", "マルチモデル PK · 同一 Seed 比較"],
  "底部输入框保持统一，发送同一条提示词即可在 32GB 显存内零 OOM 对比画质与 Tracing。": [
    "Send one prompt to benchmark multiple models serially with the same seed and zero OOM on unified memory.",
    "1つのプロンプトと共通 Seed で複数モデルを順次ベンチマーク。ユニファイドメモリで OOM なく画質と TRACING を比較できます。",
  ],
  "Seed 随机": ["Random Seed", "ランダム Seed"],
  "同 Seed": ["Same Seed", "同一 Seed"],
  "随机同步 Seed": ["Sync Random Seed", "ランダム同期 Seed"],
  "点击勾选参与模型 PK 的模型": ["Select models for Model PK", "モデル PK に参加するモデルを選択"],
  "勾选参与模型 PK 的模型": ["Select models for Model PK", "モデル PK のモデルを選択"],
  "模型 PK 共享种子与步数策略": ["Shared Seed & Step Strategy", "共通 Seed とステップ設定"],
  "模型 PK 评测参数": ["Model PK Parameters", "モデル PK 設定"],
  "共享种子（-1 随机同步）": ["Shared Seed (-1 for random)", "共通 Seed（-1 でランダム）"],
  "按各模型官方推荐步数（Z-Image 9 / FLUX.3 16 / FLUX.2 4）": [
    "Use each model's recommended steps (Z-Image 9 / FLUX.3 16 / FLUX.2 4)",
    "各モデルの推奨ステップ数を使用（Z-Image 9 / FLUX.3 16 / FLUX.2 4）",
  ],
  "暂无已选的对比模型": ["No models selected yet", "比較モデルが未選択です"],
  "点击底部「已选对比模型」勾选至少 1 款本机模型，或打开右上角模型库一键部署更多模型。": [
    "Select at least 1 installed model below, or open the Model Library to deploy more.",
    "下部から導入済みモデルを1つ以上選択するか、右上のモデル庫から追加導入してください。",
  ],
  "尚未选择对比模型 · 点此勾选": ["No models selected · Click to choose", "比較モデル未選択 · クリックして選択"],
  "模型 PK 串行推理中...": ["Running Model PK serially...", "モデル PK 順次推論中..."],
  "32GB 显存安全调度中...": ["Scheduling safely in unified memory...", "メモリ安全スケジューリング中..."],
  "排队等待 32GB 显存串行切换...": ["Queued for serial memory handoff...", "順次メモリ切替を待機中..."],
  "排队中": ["Queued", "待機中"],
  "等待串行调度": ["Waiting in queue", "順番待ち"],
  "此模型未完成本次同题对比": ["Model did not complete this run", "このモデルは未完了です"],
  "按同题模型再 PK 一次": ["Re-run Model PK", "同じモデルで再 PK"],
  "再 PK 一次": ["Re-run PK", "再 PK"],
  "最快": ["Fastest", "最速"],
  "最慢": ["Slowest", "最長"],

  // Video Studio
  "LTX-2.3 Distilled 本地音画同步视频": ["LTX-2.3 Distilled Local Audio-Video", "LTX-2.3 Distilled ローカル音声付き動画"],
  "Lightricks · 4-bit MLX + 原生 48kHz 音频 · 精简拉取省 39 GB": [
    "Lightricks · 4-bit MLX + Native 48kHz Audio · Pruned download saves 39 GB",
    "Lightricks · 4-bit MLX + ネイティブ 48kHz 音声 · 軽量取得で 39 GB 節約",
  ],
  "文生视频 (T2V)": ["Text-to-Video (T2V)", "テキストから動画 (T2V)"],
  "图生视频 (I2V)": ["Image-to-Video (I2V)", "画像から動画 (I2V)"],
  "LTX-2.3 已就绪": ["LTX-2.3 Ready", "LTX-2.3 準備完了"],
  "一键部署 LTX-2.3 (28.5 GB)": ["Deploy LTX-2.3 (28.5 GB)", "LTX-2.3 を導入 (28.5 GB)"],
  "3. 2× 超分": ["3. 2× Upscale", "3. 2× 超解像"],
  "5. VAE 音频": ["5. VAE Audio", "5. VAE 音声"],
  "准备就绪": ["Ready", "準備完了"],
  "在底部统一输入框输入画面与声音描述并点击红色发送钮，或在「生图 / 模型 PK」成图上点「转视频」挂载首帧。": [
    "Describe motion and audio below and click Send, or click Video on any generated image to animate it as the first frame.",
    "下部に映像と音声の説明を入力して送信するか、生成画像の「動画化」から先頭フレームとして取り込みます。",
  ],
  "实时采样帧预览": ["Live frame preview", "リアルタイムプレビュー"],
  "用系统播放器打开": ["Open in System Player", "システムプレーヤーで開く"],
  "在访达中显示": ["Reveal in Finder", "Finder で表示"],
  "访达显示": ["Finder", "Finder"],
  "本机视频作品记录": ["Local Video History", "ローカル動画履歴"],
  "暂无已生成的本地视频（输出路径 outputs/videos/）": ["No local videos yet (saved to outputs/videos/)", "生成済みの動画はありません（outputs/videos/）"],
  "LTX-2.3 视频分辨率": ["LTX-2.3 Resolution", "LTX-2.3 解像度"],
  "视频分辨率": ["Video Resolution", "動画解像度"],
  "推荐高速": ["Fast", "高速推奨"],
  "高清横屏": ["HD Landscape", "HD 横長"],
  "电影宽屏": ["Cinema Wide", "シネマワイド"],
  "竖屏短片": ["Vertical Reel", "縦長ショート"],
  "视频时长、帧率、首帧强度与低显存保护": ["Duration, FPS, first-frame lock & low-RAM guard", "長さ・FPS・先頭フレーム強度・省メモリ"],
  "LTX-2.3 视频参数": ["LTX-2.3 Video Settings", "LTX-2.3 動画パラメータ"],
  "帧数 / 时长": ["Frames / Duration", "フレーム / 長さ"],
  "帧率": ["Frame Rate", "フレームレート"],
  "首帧锁定强度": ["First-Frame Lock", "先頭フレーム強度"],
  "首帧参考图": ["First frame reference", "先頭フレーム参照画像"],
  "点击调节首帧锁定强度": ["Adjust first-frame lock strength", "先頭フレーム強度を調整"],
  "移除首帧，切回文生视频": ["Remove first frame (switch to T2V)", "先頭フレームを解除（T2Vへ）"],
  "启用": ["Enable", "有効化"],
  "（自动释放生图显存）": ["(auto-unloads image models)", "（画像モデルを自動解放）"],
  "点击打开模型库管理 LTX-2.3": ["Manage LTX-2.3 in Model Library", "モデル庫で LTX-2.3 を管理"],
  "LTX-2.3 视频渲染中...": ["Rendering LTX-2.3 video...", "LTX-2.3 動画レンダリング中..."],
  "正在自动卸载生图显存并启动 LTX-2.3 MLX 视频进程...": ["Unloading image weights and launching LTX-2.3 MLX worker...", "画像モデルを解放し LTX-2.3 プロセスを起動中..."],
  "正在加载 Gemma-3-12B 文本编码器与 LTX-2.3 Distilled 主干...": ["Loading Gemma-3-12B encoder & LTX-2.3 Distilled backbone...", "Gemma-3-12B と LTX-2.3 モデルを読み込み中..."],

  // Composer & Popovers
  "统一创作输入框": ["Prompt Composer", "プロンプト入力欄"],
  "描述你想生成的画面，输入 / 唤起预设模板，⌘V 粘贴参考图，⌘ + Enter 发送...": [
    "Describe your image, type / for presets, ⌘V to paste a reference, ⌘ + Enter to generate...",
    "生成したい画像を入力、/ でテンプレート呼出、⌘V で参照画像貼付、⌘ + Enter で送信...",
  ],
  "输入同一条提示词，或输入 / 选择经典横评模板，⌘ + Enter 发起模型 PK...": [
    "Enter one prompt or type / for benchmark presets, then press ⌘ + Enter to start Model PK...",
    "共通プロンプトを入力（または / で比較テンプレート選択）、⌘ + Enter でモデル PK 開始...",
  ],
  "描述镜头动态与环境音效，或输入 / 选择视频镜头模板，⌘ + Enter 生成视频...": [
    "Describe camera motion and ambient audio, or type / for presets, then press ⌘ + Enter...",
    "カメラワークと環境音を入力（または / で動画テンプレート選択）、⌘ + Enter で生成...",
  ],
  "输入 / 唤起模板 · ⌘ + Enter 发送": ["Type / for presets · ⌘ + Enter to send", "/ でテンプレート · ⌘ + Enter で送信"],
  "输入 / 唤起模板 · ⌘ + Enter 模型 PK": ["Type / for presets · ⌘ + Enter for PK", "/ でテンプレート · ⌘ + Enter で PK"],
  "输入 / 唤起模板 · ⌘ + Enter 生成视频": ["Type / for presets · ⌘ + Enter for Video", "/ でテンプレート · ⌘ + Enter で動画生成"],
  "参考图": ["Reference", "参照画像"],
  "点击预览当前参考图": ["Preview reference image", "参照画像をプレビュー"],
  "点击调节重绘幅度": ["Adjust img2img strength", "再描画強度を調整"],
  "移除参考图，切回文生图": ["Remove reference (switch to text-to-image)", "参照画像を解除（テキスト生成へ）"],
  "从本机选择参考图片": ["Choose reference image", "参照画像を選択"],
  "从本机选择首帧参考图（图生视频 I2V）": ["Choose first-frame image (I2V)", "先頭フレーム画像を選択 (I2V)"],
  "选择参考图片（图生图 / 二次修改）": ["Select reference image (img2img)", "参照画像を選択（画像から画像）"],
  "选择首帧参考图（图生视频 I2V）": ["Select first-frame image (I2V)", "先頭フレーム画像を選択 (I2V)"],
  "预设模板与快捷指令 (/)": ["Presets & Slash Commands (/)", "テンプレート＆スラッシュコマンド (/)"],
  "预设模板与快捷指令": ["Presets & Slash Commands", "テンプレート＆スラッシュコマンド"],
  "画幅比例与像素尺寸": ["Aspect Ratio & Resolution", "アスペクト比と解像度"],
  "画幅与尺寸": ["Aspect Ratio & Size", "比率とサイズ"],
  "宽": ["W", "幅"],
  "高": ["H", "高"],
  "去噪过程预览清晰度": ["Denoise Preview Mode", "デノイズプレビュー設定"],
  "去噪过程预览": ["Denoise Preview", "デノイズプレビュー"],
  "极速潜空间预览": ["Fast Latent Preview", "高速潜在プレビュー"],
  "~5ms/步": ["~5ms/step", "~5ms/歩"],
  "高清 VAE 逐步解码": ["HD Per-Step VAE Decode", "高精細 VAE 逐次デコード"],
  "+1.8s/步": ["+1.8s/step", "+1.8s/歩"],
  "仅记录 Tracing": ["Tracing Only", "TRACING 記録のみ"],
  "不解码中间帧": ["No intermediate frames", "中間フレームなし"],
  "采样步数、Seed、float16 与重绘强度": ["Steps, Seed, float16 & img2img Strength", "ステップ・Seed・float16・再描画強度"],
  "引擎参数调校": ["Inference Parameters", "推論パラメータ"],
  "采样步数": ["Sampling Steps", "ステップ数"],
  "二次修改重绘强度": ["Img2Img Strength", "再描画強度"],
  "随机种子（-1 随机）": ["Seed (-1 = Random)", "シード値（-1 でランダム）"],
  "重置随机": ["Randomize", "ランダム"],
  "硬件加速": ["Acceleration", "高速化"],
  "切换生图模型与量化精度": ["Switch Image Model & Quantization", "画像モデルと量子化を切替"],
  "发送生成": ["Generate", "生成"],
  "发送生成 (⌘ + Enter)": ["Generate (⌘ + Enter)", "生成を送信 (⌘ + Enter)"],
  "开始多模型 PK (⌘ + Enter)": ["Start Model PK (⌘ + Enter)", "モデル PK を開始 (⌘ + Enter)"],
  "开始生成 LTX-2.3 音画视频 (⌘ + Enter)": ["Generate LTX-2.3 Video (⌘ + Enter)", "LTX-2.3 動画を生成 (⌘ + Enter)"],
  "停止当前生成（不卸载模型）": ["Stop generation (keep model resident)", "生成を停止（モデルは常駐維持）"],
  "停止当前模型 PK": ["Stop Model PK", "モデル PK を停止"],
  "停止当前视频渲染": ["Stop video rendering", "動画レンダリングを停止"],

  // M1 Model Picker & Model Visuals
  "本机就绪 · 立即可用": ["Installed · Ready Locally", "導入済み · すぐ利用可能"],
  "本机就绪 · 点击多选参与模型 PK": ["Installed · Select Models for PK", "導入済み · 複数選択して PK"],
  "扩展生图模型 · 未下载": ["Available Image Models", "追加画像モデル · 未導入"],
  "ModelScope / HF 镜像": ["ModelScope / HF Mirror", "ModelScope / HF ミラー"],
  "打开模型库 →": ["Model Library →", "モデル庫を開く →"],
  "32GB 显存串行切换 · 零 OOM 公平对比": ["Serial memory swap · Zero OOM benchmark", "メモリ順次切替 · OOM ゼロの公平比較"],
  "使用中": ["Active", "使用中"],
  "已就绪": ["Ready", "導入済"],
  "未下载": ["Not Installed", "未導入"],
  "尚未下载": ["Not Installed", "未導入"],
  "↓ 一键部署": ["↓ Deploy", "↓ ワンクリック導入"],
  "继续续传": ["Resume", "再開"],
  "● 当前常驻": ["● Resident", "● 常駐中"],
  "切换": ["Use", "切替"],
  "视频台": ["Video", "動画へ"],
  "释放": ["Remove", "削除"],
  "清理": ["Clean", "削除"],
  "释放本机磁盘空间": ["Free local disk space", "ディスク容量を解放"],
  "默认推荐": ["Recommended", "推奨"],
  "高精量化": ["High Precision", "高精度量子化"],
  "BFL 轻量写实旗舰": ["BFL Photoreal Flagship", "BFL 写実フラッグシップ"],
  "极致轻量": ["Ultra-Light", "超軽量"],
  "中文海报排版天花板": ["Typography Master", "文字レイアウト特化"],
  "胶片自然肤质美学": ["Film & Skin Aesthetic", "フィルム・肌質感特化"],
  "音画同步视频生成": ["Audio-Video Generation", "音声同期動画生成"],
  "支持图生图 · 中文排版精准": ["Img2Img · Sharp CJK/EN typography", "Img2Img 対応 · 高精度タイポグラフィ"],
  "更高纹理精度 · 支持图生图": ["Higher detail & texture · Img2Img", "高精細テクスチャ · Img2Img 対応"],
  "写实材质与构图旗舰": ["Flagship materials & composition", "写実的な質感と構図のフラッグシップ"],
  "立体光影与欧美写实摄影": ["4-step speed · crisp studio lighting", "4ステップ超高速・立体ライティング"],
  "Qwen3-VL 极小中文排版天花板": ["Qwen3-VL · intricate typography", "Qwen3-VL 搭載・微細文字レイアウト"],
  "顶级胶片审美与自然肤质": ["Organic film grain & natural skin", "自然な肌質感とフィルム美学"],
  "文生 / 图生视频同步音频": ["T2V / I2V with native 48kHz audio", "T2V / I2V ネイティブ 48kHz 音声同期"],
  "原生中文理解与中英文招牌书法最准，开箱即用首选。": [
    "Fast 9-step generation, crisp typography & img2img. Best default.",
    "9ステップ高速生成と高精度な文字表現、Img2Img 対応の定番。",
  ],
  "8-bit 高精度量化版，细节锐度与色彩层次更出色，支持图生图。": [
    "8-bit higher-precision quantization for richer micro-detail & img2img.",
    "8-bit 高精度量子化版。細部の解像感と階調表現が向上。",
  ],
  "高精度材质与光影构图表现极强，适合写实摄影与产品渲染。": [
    "6-bit photorealistic lighting, rich materials & product renders.",
    "6-bit による精密な質感と光影表現。実写・プロダクトに最適。",
  ],
  "体积最轻、4 步极速出图，低内存 Mac 快速体验首选。": [
    "Ultra-light 4-step instant generation — ideal for 16GB Macs.",
    "最軽量・4ステップ即座生成。16GB Mac の体験に最適。",
  ],
  "搭载 Qwen3-VL 视觉语言编码器，复杂中文排版与极小文字渲染极准。": [
    "Powered by Qwen3-VL encoder for complex poster layouts and crisp small text.",
    "Qwen3-VL エンコーダ搭載。複雑なポスター組版や微細文字に強い。",
  ],
  "顶级胶片质感与自然肤质，去除 AI 塑料感，人像摄影首选。": [
    "Authentic analog film texture and natural skin tones without plastic artifacts.",
    "フィルム調の質感と自然な肌表現。ポートレート撮影に最適。",
  ],
  "32GB Mac 最快开源视频模型，精简拉取省 39 GB 冗余权重。": [
    "Fastest open audio-video model on 32GB Mac; pruned download saves 39 GB.",
    "32GB Mac 最速クラスの音声付き動画モデル。軽量取得で 39 GB 節約。",
  ],
  "阿里通义 Tongyi-MAI": ["Alibaba Tongyi-MAI", "Alibaba Tongyi-MAI"],
  "阿里千问 Qwen": ["Alibaba Qwen", "Alibaba Qwen"],
  "HF-Mirror 高速源": ["HF-Mirror Fast", "HF-Mirror 高速"],
  "ModelScope 魔搭直下": ["ModelScope Direct", "ModelScope 直結"],
  "混合高速源": ["Hybrid Fast Mirror", "高速ハイブリッド"],

  // Tracing Panel
  "等待推理记录": ["Waiting for trace", "推論レコード待機中"],
  "在访达中定位 JSONL 文件": ["Reveal .trace.jsonl in Finder", "Finder で JSONL を表示"],
  "收起 Tracing 面板": ["Close TRACING Panel", "TRACING パネルを閉じる"],
  "总耗时": ["Total Time", "総時間"],
  "端到端": ["End-to-End", "エンドツーエンド"],
  "TTFT 首帧": ["TTFT", "TTFT 初回"],
  "首步出图": ["First Step", "初回ステップ"],
  "Token 消耗": ["Tokens", "トークン数"],
  "Token 速度": ["Token Speed", "トークン速度"],
  "单步均耗": ["Avg / Step", "平均 / ステップ"],
  "/ 步": ["/ step", "/ ステップ"],
  "峰值显存": ["Peak Memory", "ピークメモリ"],
  "活跃 —": ["Active —", "使用中 —"],
  "Span 层级调用树": ["Span Waterfall", "Span 呼び出しツリー"],
  "发送提示词生成图片，或点击聊天记录中的「查看 Tracing」加载完整调用树与耗时占比。": [
    "Generate an image or click Tracing on any result card to inspect the full span waterfall and memory telemetry.",
    "画像を生成するか、各カードの「TRACING」をクリックすると実行ツリーとメモリ計測が表示されます。",
  ],
  "点击上方任意 Span 行检视该步潜空间预览、张量统计与显存读数。": [
    "Click any span above to inspect its latent preview, tensor stats, and memory readings.",
    "上の任意の Span 行をクリックすると、潜在プレビュー・テンソル統計・メモリ使用量を確認できます。",
  ],
  "加载模型权重": ["Load Model Weights", "モデル重み読込"],
  "加载模型权重中": ["Loading Weights", "重み読込中"],
  "加载权重中": ["Loading Weights", "重み読込中"],
  "编码提示词": ["Prompt Encoding", "プロンプト符号化"],
  "融合多轮上下文": ["Context Fusion", "文脈融合"],
  "Qwen3 融合改写": ["Qwen3 Rewrite", "Qwen3 文脈再構成"],
  "初始化潜空间": ["Init Latent", "潜在空間初期化"],
  "S3-DiT 扩散": ["S3-DiT Diffusion", "S3-DiT 拡散"],
  "VAE 像素解码": ["VAE Decode", "VAE デコード"],
  "PNG 落盘与 Trace 保存": ["Save PNG & Trace", "PNG・Trace 保存"],
  "Step 0 · 初始潜空间噪声": ["Step 0 · Initial Latent Noise", "Step 0 · 初期ノイズ"],
  "Final · 16通道 VAE 成片": ["Final · 16ch VAE Render", "Final · 16ch VAE 出力"],
  "实时去噪预览": ["Live Denoise Preview", "リアルタイムプレビュー"],
  "尚未生成潜空间预览": ["No latent preview captured", "潜在プレビューなし"],
  "历史 Trace": ["Saved Trace", "保存済み Trace"],
  "历史旧图（无 Trace 记录）": ["Legacy image (no trace)", "履歴画像（Trace なし）"],
  "LIVE 推理中": ["LIVE", "推論中"],
  "含首次 Shader 编译": ["incl. Metal shader compile", "初回シェーダコンパイル含む"],
  "提示词缓存命中": ["Prompt cache hit", "キャッシュヒット"],
  "MLX 空闲待命 · 已释放显存": ["MLX Idle · Memory Freed", "MLX 待機中 · メモリ解放済"],
  "热缓存命中": ["Warm Cache Hit", "キャッシュヒット"],
  "冷加载": ["Cold Load", "コールド読込"],
  "命中": ["HIT", "HIT"],
  "缓存状态": ["Cache Status", "キャッシュ状態"],
  "历史累计命中率": ["Cumulative Hit Rate", "累計ヒット率"],
  "加载耗时": ["Load Time", "読込時間"],
  "分词器类型": ["Tokenizer Class", "トークナイザ種別"],
  "Query / 总 Token": ["Query / Total Tok", "クエリ / 総トークン"],
  "原文字符数": ["Prompt Chars", "文字数"],
  "模板开销": ["Template Overhead", "テンプレート分"],
  "收起分词 ▴": ["Hide Tokens ▴", "トークンを閉じる ▴"],
  "Query 原文实际断词边界": ["Query Segmentation Boundaries", "クエリ分割境界"],
  "逐 Token 词表 ID 编号明细（点击复制）": ["Token Vocabulary #ID Breakdown (click to copy)", "トークン語彙 #ID 一覧（クリックでコピー）"],
  "DiT 吞吐": ["DiT Throughput", "DiT スループット"],
  "RGB 输出": ["RGB Output", "RGB 出力"],
  "编码速度": ["Encode Speed", "符号化速度"],
  "融合速度": ["Fusion Speed", "融合速度"],
  "上下文模式": ["Context Mode", "文脈モード"],
  "首轮直出": ["First Turn", "初回生成"],
  "沿用上文": ["Carry Context", "文脈継続"],
  "无损沿用上文": ["Lossless Context Reuse", "文脈をそのまま継続"],
  "融合上文": ["Merged Context", "文脈統合"],
  "最终提示词": ["Effective Prompt", "最終プロンプト"],
  "耗时": ["Duration", "所要時間"],
  "加载": ["Load", "読込"],
  "分词": ["Tokenize", "トークン化"],
  "编码": ["Encode", "符号化"],
  "标题生成": ["Title", "タイトル生成"],
  "浓缩标题": ["Auto Title", "タイトル要約"],
  "上下文": ["Context", "コンテキスト"],
  "预览": ["Preview", "プレビュー"],

  // Image Card Actions & Lightbox
  "查看 Tracing": ["Inspect TRACING", "TRACING を表示"],
  "查看 Tracing 瀑布图": ["Inspect TRACING waterfall", "TRACING ツリーを表示"],
  "右侧 TRACING 检视中": ["Inspecting in TRACING", "TRACING で表示中"],
  "右侧检视中": ["Inspecting", "表示中"],
  "全屏放大": ["Zoom Fullscreen", "フルスクリーン拡大"],
  "全屏放大对比": ["Zoom & Compare", "拡大比較"],
  "全屏查看高清原图": ["View Full Resolution", "原寸大で表示"],
  "点击放大查看": ["Click to zoom", "クリックして拡大"],
  "查看原图": ["Inspect Image", "原寸表示"],
  "引用修改": ["Refine Image", "参照して修正"],
  "修改此图": ["Refine Image", "この画像を修正"],
  "引用此图二次修改": ["Use as reference for img2img", "この画像を参照して修正"],
  "引用此图继续修改": ["Use as reference to refine", "この画像を参照して修正"],
  "引用此图继续单图修改": ["Refine in Image mode", "画像モードで続けて修正"],
  "转视频": ["To Video", "動画化"],
  "用作首帧转视频": ["Animate as Video First Frame", "動画の先頭フレームに設定"],
  "以此图为首帧转视频": ["Animate as Video First Frame", "動画の先頭フレームに設定"],
  "以此图为首帧生成视频 (LTX-2.3)": ["Animate with LTX-2.3 Video", "LTX-2.3 で動画化"],
  "锁定种子": ["Lock Seed", "シード固定"],
  "重新生成": ["Regenerate", "再生成"],
  "按原参数重新生成": ["Regenerate with same settings", "同じ設定で再生成"],
  "▶ 播放演化": ["▶ Play Evolution", "▶ 過程を再生"],
  "⏸ 暂停": ["⏸ Pause", "⏸ 一時停止"],
  "返回成片": ["Final Image", "完成画像へ"],
  "返回最后帧": ["Latest Frame", "最新フレームへ"],
  "缩小 (-)": ["Zoom Out (-)", "縮小 (-)"],
  "缩小": ["Zoom Out", "縮小"],
  "放大 (+)": ["Zoom In (+)", "拡大 (+)"],
  "放大": ["Zoom In", "拡大"],
  "1:1 原始像素 (0 复原)": ["1:1 Actual Pixels (0 to Fit)", "1:1 実寸ピクセル (0 で戻す)"],
  "适应窗口 (0)": ["Fit to Window (0)", "ウィンドウに合わせる (0)"],
  "切换 1:1 原始像素与适应窗口": ["Toggle 1:1 Actual Pixels / Fit", "1:1 実寸と全体表示を切替"],
  "复制到剪贴板 (⌘C)": ["Copy Image (⌘C)", "クリップボードにコピー (⌘C)"],
  "复制到剪贴板": ["Copy Image", "クリップボードにコピー"],
  "另存为... (⌘S)": ["Save As... (⌘S)", "別名で保存... (⌘S)"],
  "另存为": ["Save As", "別名で保存"],
  "用系统预览打开": ["Open in Preview", "プレビューで開く"],
  "关闭 (Esc)": ["Close (Esc)", "閉じる (Esc)"],
  "关闭": ["Close", "閉じる"],
  "上一张 (←)": ["Previous (←)", "前の画像 (←)"],
  "上一张": ["Previous", "前へ"],
  "下一张 (→)": ["Next (→)", "次の画像 (→)"],
  "下一张": ["Next", "次へ"],
  "原图预览": ["Full-resolution preview", "原寸プレビュー"],

  // S4 Model Library Drawer
  "本地模型库": ["Model Library", "ローカルモデル庫"],
  "安装新模型": ["Add Model", "モデルを追加"],
  "+ 新增模型": ["+ Add Model", "+ モデル追加"],
  "新增模型": ["Add Model", "モデル追加"],
  "模型库 →": ["Library →", "モデル庫 →"],
  "发现并安装更多本地模型": ["Discover & Install More Models", "さらにモデルを探す・導入"],
  "浏览全部分类模型并按本机硬件智能推荐": ["Browse all categories with hardware-fit recommendations", "全カテゴリを閲覧し本機向け推奨を確認"],
  "浏览全部开源 MLX 模型并按本机硬件智能推荐安装": ["Browse all open MLX models matched to your Mac hardware", "Mac のスペックに合った MLX モデルを探して導入"],
  "发现与安装本地 AI 模型": ["Discover & Install Local AI Models", "ローカル AI モデルを探す・導入"],
  "返回工作台": ["Back to Studio", "ワークスペースへ戻る"],
  "全部": ["All", "すべて"],
  "已安装": ["Installed", "導入済"],
  "未安装": ["Not Installed", "未導入"],
  "✓ 已安装": ["✓ Installed", "✓ 導入済"],
  "✓ 使用中": ["✓ Active", "✓ 使用中"],
  "未安装 · 已选": ["New · Selected", "未導入 · 選択中"],
  "安装中": ["Installing", "導入中"],
  "本机已就绪 · 无需重装": ["Installed · No re-download", "導入済 · 再取得不要"],
  "本机已安装 · 无需重装": ["Installed locally", "本機に導入済み"],
  "本机已安装 · 立即可用": ["Installed · Ready Locally", "導入済み · すぐ利用可能"],
  "本机已安装 · 点击多选参与模型 PK": ["Installed · Select Models for PK", "導入済み · 複数選択して PK"],
  "未安装 · 推荐本地模型一键安装": ["Not Installed · 1-Click Starter Models", "未導入 · ワンクリック推奨モデル"],
  "打开视频台": ["Open Video", "動画台へ"],
  "继续安装": ["Resume", "再開"],
  "查看进度": ["View Progress", "進捗を見る"],
  "写实与通用": ["Photoreal & General", "写実・汎用"],
  "中文与设计": ["CJK & Design", "デザイン・文字"],
  "二次元动漫": ["Anime & 2D", "アニメ・2D"],
  "指令改图": ["Instruction Edit", "指示編集"],
  "音画视频": ["Audio-Video", "音声付き動画"],
  "✦ 仅看本机推荐": ["✦ Recommended for This Mac", "✦ 本機おすすめのみ"],
  "仅看未安装": ["Not Installed Only", "未導入のみ"],
  "↓ 一键安装": ["↓ Install", "↓ 導入"],
  "立即使用": ["Use Now", "今すぐ使う"],
  "已就绪 · 立即使用": ["Ready · Use Now", "導入済 · 使う"],
  "当前筛选条件下暂无模型，试试切回「全部」分类或取消筛选。": [
    "No models match this filter. Try switching back to All or clearing filters.",
    "条件に一致するモデルがありません。「すべて」に戻すかフィルタを解除してください。",
  ],
  "算力探测中": ["Detecting Hardware", "ハードウェア検出中"],
  "工作室旗舰档位": ["Studio Flagship Tier", "スタジオ上位ティア"],
  "专业主力机档位": ["Pro Workstation Tier", "プロ向け主力ティア"],
  "均衡创作档位": ["Balanced Creator Tier", "バランス制作ティア"],
  "轻量便携档位": ["Compact Portable Tier", "軽量ポータブルティア"],
  "入门尝鲜档位": ["Entry Starter Tier", "エントリーティア"],
  "✦ 本机极速推荐": ["✦ Best for This Mac", "✦ 本機で最適"],
  "本机流畅运行": ["Smooth on This Mac", "本機で快適動作"],
  "显存偏紧 · 建议单跑": ["Tight RAM · Run Solo", "メモリやや逼迫・単独推奨"],
  "超出本机显存上限": ["Exceeds Unified Memory", "メモリ上限超過"],
  "本机最佳": ["Best Fit", "本機最適"],
  "流畅运行": ["Smooth", "快適"],
  "显存偏紧": ["Tight RAM", "メモリ注意"],
  "需更高显存": ["Needs More RAM", "要大容量メモリ"],
  "建议清理磁盘": ["Low Disk Space", "空き容量不足"],
  "SSD 空间偏紧": ["SSD Tight", "SSD 空き僅少"],
  "正在探测本机 Apple Silicon 硬件配置...": ["Detecting Apple Silicon hardware...", "Apple Silicon ハードウェアを検出中..."],
  "系统将根据你的芯片、统一内存与 SSD 剩余空间自动推荐最适合本机运行的模型。": [
    "Corse evaluates your chip, unified memory, and SSD space to recommend the best local models.",
    "チップ・ユニファイドメモリ・SSD 空き容量に応じて最適なローカルモデルを自動推奨します。",
  ],
  "9B 4步均衡旗舰": ["9B 4-Step Flagship", "9B 4ステップ上位版"],
  "4步极速 · 构图与细节兼具": ["4-step speed · stronger structure & detail", "4ステップ高速・構図と細部を両立"],
  "无 VAE 像素空间架构": ["VAE-Free Pixel Diffusion", "VAE不要ピクセル空間"],
  "像素空间直出 · 极致锐利细节": ["Direct pixel-space diffusion · razor-sharp detail", "ピクセル空間直出力・鋭いディテール"],
  "世界级英文排版": ["Top English Typography", "世界最高峰の英字組版"],
  "海报标语与精准 Logo 渲染": ["Posters, slogans & crisp logo typography", "ポスター見出し・正確なロゴ描画"],
  "蚂蚁百灵设计模型": ["Ant InclusionAI Design", "Ant InclusionAI デザイン"],
  "平面视觉与中文海报设计": ["Graphic design & CJK/EN poster layouts", "グラフィックデザイン・ポスター組版"],
  "百度文心生图": ["Baidu ERNIE Image", "Baidu ERNIE 画像生成"],
  "中文语境理解与写实速出": ["Native Chinese semantics & fast photoreal", "高い文脈理解と高速な写実生成"],
  "复旦开源指令生图": ["OpenMOSS Instruction T2I", "OpenMOSS 指示生成"],
  "自然语言长提示词高遵循": ["High adherence to complex long prompts", "複雑な長文プロンプトへの高い追従性"],
  "二次元极速番剧": ["Fast Anime 8-bit", "高速アニメ 8-bit"],
  "8-bit 极轻 3.7GB · 动漫插画": ["Ultra-light 3.7 GB 8-bit · anime illustration", "超軽量 3.7 GB 8-bit・アニメ調イラスト"],
  "二次元唯美精绘": ["Aesthetic Anime Art", "美麗アニメ精細画"],
  "光影构图与唯美动漫人设": ["Luminous lighting & aesthetic anime characters", "繊細な光影と美麗キャラクター表現"],
  "原图一致性编辑": ["Consistent Image Edit", "一貫性のある画像編集"],
  "指令改图 · 保持人物场景一致": ["Instruction edit preserving identity & scene", "人物や背景を保ったまま自然言語で編集"],
  "4步极速指令修图": ["4-Step Pro Edit", "4ステップ高速編集"],
  "必选参考图 · 4步商业级改图": ["Requires ref image · 4-step commercial edit", "参照画像必須・4ステップ商用レタッチ"],
  "该模型为纯修图引擎，请先点击输入框左侧 + 上传参考图": [
    "This is an edit-only model. Click + on the left to attach a reference image first.",
    "編集専用モデルです。左側の + ボタンから参照画像を添付してください。",
  ],
  "刷新": ["Refresh", "更新"],
  "重新扫描内置 SSD 模型目录": ["Rescan local SSD models", "ローカル SSD モデルを再スキャン"],
  "关闭模型库抽屉 (Esc)": ["Close Model Library (Esc)", "モデル庫を閉じる (Esc)"],
  "SSD 已用 — / 剩余 — GB": ["SSD Used — / Free — GB", "SSD 使用 — / 空き — GB"],
  "国内高速源": ["CN Fast Mirror", "高速ミラー"],
  "官方源": ["Official HF", "公式ソース"],
  "HF 官方源": ["HF Official", "HF 公式"],
  "点击切换国内高速源 / HuggingFace 官方源": ["Switch between Mirror and HuggingFace Official", "高速ミラー / HuggingFace 公式を切替"],
  "正在下载模型...": ["Downloading model...", "モデルをダウンロード中..."],
  "暂停": ["Pause", "一時停止"],
  "图像生成模型 · MLX 原生": ["Image Models · Native MLX", "画像生成モデル · MLX ネイティブ"],
  "音画同步视频模型 · LTX-2.3": ["Audio-Video Model · LTX-2.3", "音声同期動画モデル · LTX-2.3"],
  "打开模型目录": ["Models Folder", "モデルフォルダ"],
  "首次部署向导": ["Setup Wizard", "初期導入ガイド"],
  "高速拉取中": ["Downloading", "ダウンロード中"],

  // Onboarding & Compact Welcome Window (780x580)
  "欢迎使用 Corse": ["Welcome to Corse", "Corse へようこそ"],
  "把顶级开源 AI 模型装进你的 Mac · 100% 本地 Apple Silicon 离线创作": [
    "Top open-source AI models inside your Mac · 100% offline on Apple Silicon",
    "最先端オープンソース AI モデルを Mac へ · 100% オフライン Apple Silicon 制作",
  ],
  "SSD 检测中...": ["Checking SSD...", "SSD 確認中..."],
  "内置 SSD 模型目录": ["Local SSD models folder", "ローカル SSD モデルフォルダ"],
  "Python / MLX 自动配置": ["Auto Python / MLX Setup", "Python / MLX 自動構成"],
  "Python / MLX 已就绪": ["Python / MLX Ready", "Python / MLX 準備完了"],
  "其余 4 款模型（含 Qwen-Image-2.1、Krea 2、LTX-2.3 音画视频）进入工作台后可随时在模型库一键扩展": [
    "4 more models (Qwen-Image-2.1, Krea 2, LTX-2.3 Audio-Video) are one click away in the Model Library.",
    "他 4 モデル（Qwen-Image-2.1・Krea 2・LTX-2.3 動画）はワークスペースのモデル庫からいつでも追加できます。",
  ],
  "默认从 HuggingFace 社区获取 · 网络较慢？": [
    "Downloads from HuggingFace by default · Slow connection?",
    "既定で HuggingFace から取得します · 通信が遅い場合は",
  ],
  "切换国内加速镜像": ["Switch to Fast Mirror", "高速ミラーへ切替"],
  "已切换国内加速镜像 (ModelScope / HF-Mirror) ·": [
    "Using Fast Mirror (ModelScope / HF-Mirror) ·",
    "高速ミラー使用中 (ModelScope / HF-Mirror) ·",
  ],
  "切回 HuggingFace 官方源": ["Use HuggingFace Official", "HuggingFace 公式に戻す"],
  "关联已有目录": ["Open Local Folder", "既存フォルダを開く"],
  "自动配置本地 Python / MLX 运行环境": [
    "Configure local Python / MLX runtime automatically",
    "ローカル Python / MLX 環境を自動構成",
  ],
  "从 HuggingFace 拉取模型权重分片": [
    "Download starter model weights from HuggingFace",
    "HuggingFace からモデル重みをダウンロード",
  ],
  "启动常驻 MLX 引擎并展开完整工作台": [
    "Launch resident MLX engine & expand Studio",
    "常駐 MLX エンジンを起動してワークスペースを展開",
  ],
  "HuggingFace 社区官方源 · 支持断点续传与后台继续": [
    "HuggingFace Official · Resumable & runs in background",
    "HuggingFace 公式 · レジューム・バックグラウンド対応",
  ],
  "国内加速镜像 (ModelScope / HF-Mirror) · 支持断点续传与后台继续": [
    "Fast Mirror (ModelScope / HF-Mirror) · Resumable & background",
    "高速ミラー (ModelScope / HF-Mirror) · レジューム対応",
  ],
  "下载较慢或网络受限？": ["Slow download or restricted network?", "ダウンロードが遅い・接続しづらい場合は？"],
  "当前使用国内加速镜像 (ModelScope / HF-Mirror)": [
    "Currently using Fast Mirror (ModelScope / HF-Mirror)",
    "現在、高速ミラー (ModelScope / HF-Mirror) を使用中",
  ],
  "一键切换国内加速镜像继续断点续传": [
    "Switch to Fast Mirror & resume",
    "高速ミラーに切替えて再開",
  ],
  "← 重选模型": ["← Choose Model", "← モデル再選択"],
  "后台继续，先进入工作台 →": ["Continue in Background →", "バックグラウンドで継続 →"],
  "配置中...": ["Setting up...", "構成中..."],
  "创建环境...": ["Creating .venv...", "環境作成中..."],
  "安装依赖...": ["Installing MLX...", "依存導入中..."],
  "启动引擎...": ["Starting MLX...", "エンジン起動中..."],
  "失败": ["Failed", "失敗"],
  "首次启动一键部署引导": ["First-Run Setup Wizard", "初回ワンクリック導入ガイド"],
  "一键部署本地 Apple Silicon 创作引擎": ["One-Click Local Apple Silicon Studio", "Apple Silicon 制作エンジンをワンクリック導入"],
  "离线本地推理 · 自动配置 Python / MLX 环境 · 实时 Tracing 性能遥测": [
    "100% Offline Inference · Auto Python / MLX Setup · Real-Time TRACING Telemetry",
    "完全オフライン推論 · Python / MLX 自動構成 · リアルタイム TRACING 計測",
  ],
  "芯片与统一内存": ["Chip & Unified Memory", "チップとユニファイドメモリ"],
  "推荐全系流畅运行": ["Ready for all models", "全モデルを快適に実行可能"],
  "32GB+ 统一内存 · 推荐全系流畅运行": ["32GB+ Unified Memory · Ready for all models", "32GB+ メモリ · 全モデル快適動作"],
  "16GB 统一内存 · 推荐 4-bit 轻量模型": ["16GB Unified Memory · Recommended 4-bit models", "16GB メモリ · 4-bit 軽量モデル推奨"],
  "建议优先部署 4B 轻量起步模型": ["Recommended: 4B lightweight starter model", "4B 軽量モデルからの導入を推奨"],
  "内置 SSD 存储": ["Internal SSD Storage", "内蔵 SSD ストレージ"],
  "检测中...": ["Checking...", "確認中..."],
  "内置 SSD 就绪": ["Internal SSD Ready", "内蔵 SSD 準備完了"],
  "本地 MLX 运行环境": ["Local MLX Runtime", "ローカル MLX 実行環境"],
  "✓ 自动": ["✓ Auto", "✓ 自動"],
  "✓ 已就绪": ["✓ Ready", "✓ 準備完了"],
  "✓ 就绪": ["✓ Ready", "✓ 完了"],
  "✓ 完整": ["✓ Verified", "✓ 検証済"],
  "✓ 本机已就绪": ["✓ Installed", "✓ 導入済"],
  "Python / MLX 引擎": ["Python / MLX Engine", "Python / MLX エンジン"],
  "将自动一键验证 · 零命令行": ["Auto-verified · Zero CLI required", "自動検証 · コマンド不要"],
  "将自动一键配置 · 零命令行": ["Auto-configured · Zero CLI required", "自動構成 · コマンド不要"],
  "本地 .venv 与 Apple MLX 运行时就绪": ["Local .venv & Apple MLX runtime ready", "ローカル .venv と MLX ランタイム準備完了"],
  "选择起步模型": ["Choose a Starter Model", "初期モデルを選択"],
  "部署后可在右上角随时按需扩展其余模型": ["Add more models anytime from the Model Library", "導入後も右上のモデル庫からいつでも追加可能"],
  "展开其余 3 款模型": ["Show more models", "他のモデルを表示"],
  "收起其余 3 款模型": ["Hide extra models", "他のモデルを閉じる"],
  "国内高速源 (ModelScope / HF-Mirror)": ["Fast Mirror (ModelScope / HF-Mirror)", "高速ミラー (ModelScope / HF-Mirror)"],
  "HuggingFace 官方源 (huggingface.co)": ["HuggingFace Official (huggingface.co)", "HuggingFace 公式 (huggingface.co)"],
  "HuggingFace 官方源": ["HuggingFace Official", "HuggingFace 公式"],
  "关联本机已有目录": ["Open Local Models Folder", "既存モデルフォルダを開く"],
  "Apple Silicon MLX 原生权重 · 支持断点续传，可随时切入后台": [
    "Native Apple Silicon MLX weights · Resumable download, runs in background anytime",
    "Apple Silicon MLX ネイティブ重み · レジューム対応、バックグラウンド継続可",
  ],
  "检查本地 Python / MLX 运行时与磁盘空间": ["Verify local Python / MLX runtime & disk space", "ローカル Python / MLX 環境と空き容量を確認"],
  "校验中...": ["Verifying...", "検証中..."],
  "自检中...": ["Checking...", "確認中..."],
  "等待中": ["Pending", "待機中"],
  "连接中...": ["Connecting...", "接続中..."],
  "连接源...": ["Connecting...", "接続中..."],
  "连接引擎...": ["Connecting...", "接続中..."],
  "高速传输中...": ["Downloading...", "高速転送中..."],
  "校验 Safetensors 权重结构与本地索引": ["Verify Safetensors weights & local index", "Safetensors 構造とローカル索引を検証"],
  "连接常驻 MLX 引擎并载入工作台": ["Connect resident MLX engine & enter Studio", "常駐 MLX エンジンへ接続してワークスペースを起動"],
  "[MLX] 正在准备 Apple Silicon 推理环境...": ["[MLX] Preparing Apple Silicon runtime...", "[MLX] Apple Silicon 推論環境を準備中..."],
  "暂停下载": ["Pause Download", "ダウンロード一時停止"],
  "← 返回重选": ["← Back", "← モデル再選択"],
  "转入后台继续，先进入工作台 →": ["Continue in Background & Open Studio →", "バックグラウンドで継続して開く →"],
  "已暂停": ["Paused", "一時停止"],
  "已暂停（保留断点）": ["Paused (checkpoint saved)", "一時停止（レジューム保存済）"],
  "下载中断": ["Interrupted", "中断"],
  "出错": ["Error", "エラー"],
  "启动失败": ["Launch Failed", "起動失敗"],

  // Slash Command Palette
  "快捷动作": ["Actions", "クイックアクション"],
  "其他模式模板": ["Other Mode Presets", "他モードのテンプレート"],
  "生图推荐模板": ["Image Presets", "画像生成テンプレート"],
  "模型 PK推荐模板": ["Model PK Presets", "モデル PK テンプレート"],
  "视频推荐模板": ["Video Presets", "動画テンプレート"],
  "生图模板": ["Image", "画像"],
  "PK 模板": ["PK", "PK"],
  "视频模板": ["Video", "動画"],
  "江南茶馆": ["Jiangnan Tea House", "江南の茶館"],
  "山茶香水": ["Camellia Perfume", "椿の香水マクロ"],
  "国潮橘猫": ["Retro Orange Cat", "レトロ茶トラ猫"],
  "赛博山城": ["Cyberpunk Chongqing", "サイバー山城夜景"],
  "富士胶片": ["Fujifilm Desk", "富士フィルム写真"],
  "声音之形字体": ["Shape of Sound Poster", "音のカタチ・タイポ"],
  "江南书法茶馆": ["Jiangnan Calligraphy Tea House", "江南書道茶館"],
  "山茶香水摄影": ["Camellia Perfume Product", "椿の香水プロダクト"],
  "胶片人像光影": ["Tokyo Dusk Film Portrait", "東京夕暮れフィルム人物"],
  "赛博山城夜景": ["Cyberpunk Chongqing Night", "サイバー山城の雨夜"],
  "声音之形字体横评": ["Typography Poster Benchmark", "タイポグラフィ比較"],
  "江南雨夜推镜": ["Jiangnan Rainy Canal Dolly", "江南雨夜のドリーショット"],
  "山茶露珠微距": ["Camellia Dewdrop Macro", "椿と朝露のマクロ動画"],
  "富士胶片街景": ["Tokyo Shibuya Film Street", "渋谷雨上がりの街景"],
  "切换宽屏画幅 16:9": ["Switch to 16:9 Widescreen", "16:9 ワイド画面に切替"],
  "切换竖屏画幅 9:16": ["Switch to 9:16 Vertical", "9:16 縦画面に切替"],
  "切换方形画幅 1:1": ["Switch to 1:1 Square", "1:1 正方形に切替"],
  "切换海报画幅 3:4": ["Switch to 3:4 Portrait", "3:4 ポスター比率に切替"],
  "切换 2K 超清画幅": ["Switch to 2K Ultra HD", "2K 高解像度に切替"],
  "重置随机种子": ["Reset Random Seed", "シードをランダムにリセット"],
  "打开本地模型库": ["Open Model Library", "ローカルモデル庫を開く"],
  "清空输入与参考图": ["Clear Prompt & Reference", "入力と参照画像をクリア"],
  "将输出尺寸切换为 1280×720（电影宽银幕比例）": ["Set output resolution to 1280×720 (widescreen)", "出力サイズを 1280×720 に変更"],
  "将输出尺寸切换为 720×1280（竖屏海报/壁纸比例）": ["Set output resolution to 720×1280 (vertical)", "出力サイズを 720×1280 に変更"],
  "将输出尺寸复位为 1024×1024 标准方图": ["Reset output resolution to 1024×1024 square", "出力サイズを 1024×1024 に変更"],
  "将输出尺寸切换为 896×1152（经典竖构图海报）": ["Set output resolution to 896×1152 (portrait poster)", "出力サイズを 896×1152 に変更"],
  "将输出尺寸切换为 1536×1536 超清分辨率": ["Set output resolution to 1536×1536 2K", "出力サイズを 1536×1536 2K に変更"],
  "解除种子锁定并恢复为每次随机 (-1)": ["Unlock seed and restore random (-1)", "シード固定を解除してランダム (-1) に戻す"],
  "展开右侧 S4 本地模型库抽屉管理本地权重": ["Open the right-hand Model Library drawer", "右側のローカルモデル庫ドロワーを開く"],
  "清空当前输入框文本并移除挂载的参考底图": ["Clear prompt input and detach reference image", "入力テキストと参照画像をすべてクリア"],

  // Toasts & Statuses
  "已复制原图到剪贴板，可直接 ⌘V 粘贴": ["Copied full-res image to clipboard (⌘V to paste)", "原寸画像をクリップボードにコピーしました (⌘V)"],
  "已引用该图片作为底图，输入修改指令即可二次创作": ["Attached as reference image — enter instructions to refine", "参照画像として設定しました。修正指示を入力してください"],
  "已引用该图片作为底图，输入修改指令即可继续精修": ["Attached as reference image — ready to refine", "参照画像として設定しました"],
  "已载入该图片作为 LTX-2.3 首帧（图生视频模式）": ["Loaded as LTX-2.3 first frame (Image-to-Video)", "LTX-2.3 の先頭フレームに設定しました (I2V)"],
  "已挂载首帧参考图（图生视频 I2V）": ["First frame attached (I2V)", "先頭フレームを設定しました (I2V)"],
  "已切换为 HuggingFace 官方源": ["Switched to HuggingFace Official", "HuggingFace 公式ソースに切替ました"],
  "已切换为国内高速源 (ModelScope / HF-Mirror)": ["Switched to Fast Mirror (ModelScope / HF-Mirror)", "高速ミラー (ModelScope / HF-Mirror) に切替ました"],
  "已刷新本地模型库状态": ["Model Library refreshed", "モデル庫の状態を更新しました"],
  "已加入「模型 PK」对比列表": ["Added to Model PK", "モデル PK に追加しました"],
  "已转入后台高速拉取，点击右上角状态胶囊可随时查看进度": ["Downloading in background — check progress in the top bar", "バックグラウンドで継続中。上部ステータスから確認できます"],
  "已暂停下载（保留断点）": ["Download paused (checkpoint kept)", "ダウンロードを一時停止しました"],
  "模型下载完成，已就绪！": ["Model downloaded and ready!", "モデルのダウンロードが完了しました！"],
  "模型下载出错": ["Model download failed", "モデルダウンロードエラー"],
  "已清空输入框与参考图": ["Prompt and reference cleared", "入力と参照画像をクリアしました"],
  "已重置为随机种子 (-1)": ["Seed reset to random (-1)", "ランダムシード (-1) にリセットしました"],
  "已移除该对话记录": ["Conversation deleted", "履歴を削除しました"],
  "已停止当前生成": ["Generation stopped", "生成を停止しました"],
  "已停止当前 PK": ["Model PK stopped", "モデル PK を停止しました"],
  "已停止视频生成": ["Video rendering stopped", "動画レンダリングを停止しました"],
  "已手动停止": ["Stopped", "停止済み"],
  "已中断": ["Cancelled", "中断"],
  "已中断或失败": ["Cancelled or failed", "中断または失敗"],
  "已中断退出": ["Cancelled", "中断"],
  "生成中": ["Generating", "生成中"],
  "准备中": ["Preparing", "準備中"],
  "正在采样...": ["Sampling...", "サンプリング中..."],
  "正在停止当前生成...": ["Stopping generation...", "生成を停止中..."],
  "正在停止推理...": ["Stopping inference...", "推論を停止中..."],
  "正在发送指令至 Apple MLX 引擎...": ["Dispatching to Apple MLX engine...", "Apple MLX エンジンへ送信中..."],
  "正在优雅中断当前采样步骤...": ["Gracefully stopping current step...", "現在のステップ完了後に停止します..."],
  "正在优雅中断当前采样步骤（当前步结束后立即停止）...": ["Stopping gracefully after current step...", "現在のステップ終了後に停止します..."],
  "正在优雅中断当前模型 PK 任务...": ["Stopping Model PK gracefully...", "モデル PK を停止中..."],
  "正在停止视频渲染进程...": ["Stopping video worker...", "動画レンダリングを停止中..."],
  "正在暂停下载（已下载分片自动保留）...": ["Pausing download (progress preserved)...", "一時停止中（取得済みデータは保持）..."],
  "正在等待当前采样步结束并停止...": ["Finishing current step before stopping...", "現在のステップ完了を待機して停止中..."],
  "已结合上下文融合新提示词，准备分词编码...": ["Context merged — encoding prompt...", "文脈を統合しました。符号化中..."],
  "已自动沿用上一轮完整提示词，准备渲染...": ["Reusing previous prompt — starting render...", "前回プロンプトを引き継ぎレンダリング中..."],
  "生图出现异常": ["Generation failed", "生成エラー"],
  "生成异常": ["Error", "エラー"],
  "PK 推理出现异常": ["Model PK error", "モデル PK エラー"],
  "视频生成出错": ["Video generation failed", "動画生成エラー"],
  "未完成": ["Incomplete", "未完了"],
  "请先输入中文画面描述或修改指令": ["Please enter a prompt or refinement instruction", "プロンプトまたは修正指示を入力してください"],
  "请先在底部输入框输入模型 PK 提示词": ["Please enter a prompt for Model PK", "モデル PK のプロンプトを入力してください"],
  "请先在底部输入框输入视频画面与声音描述": ["Please enter a video & audio description", "映像と音声の説明を入力してください"],
  "请至少勾选 1 个已下载的生图模型": ["Select at least 1 installed image model", "導入済みの画像モデルを1つ以上選択してください"],
  "尚未安装 LTX-2.3，已为你打开模型库抽屉": ["LTX-2.3 is not installed — opened Model Library", "LTX-2.3 が未導入のためモデル庫を開きました"],
  "当前已有推理任务正在运行，请先等待或停止": ["Inference in progress — please wait or stop first", "推論が実行中です。完了または停止してください"],
  "当前已有生图任务在运行，请先等待或停止": ["Image generation is running — please wait or stop first", "画像生成が実行中です。完了または停止してください"],
  "「模型 PK」正在运行中，请先等待完成或停止": ["Model PK is running — please wait or stop first", "モデル PK が実行中です。完了または停止してください"],
  "对话生图正在运行中，请先等待完成或停止": ["Image chat is running — please wait or stop first", "画像生成が実行中です。完了または停止してください"],
  "视频渲染正在运行中，请先等待完成或停止": ["Video rendering is running — please wait or stop first", "動画レンダリングが実行中です。完了または停止してください"],
  "新视频创作": ["New Video", "新規動画"],
  "文生图": ["Text-to-Image", "テキストから画像"],
  "已手动停止或中断": ["Stopped or interrupted", "停止または中断"],
  "已手动停止或前序中断": ["Stopped or skipped", "停止または未実行"],
  "MLX 推理引擎已断开": ["MLX Inference Engine Disconnected", "MLX 推論エンジンが切断されました"],
  "MLX 引擎已断开": ["MLX Disconnected", "MLX 切断"],
  "MLX 环境未就绪": ["MLX Env Missing", "MLX 環境未構成"],
  "修复运行环境": ["Repair Runtime", "実行環境を修復"],
  "⚡ 一键重启引擎": ["⚡ Restart Engine", "⚡ エンジンを再起動"],
  "⚡ 重启引擎": ["⚡ Restart Engine", "⚡ エンジン再起動"],
  "↓ 打开模型库": ["↓ Open Model Library", "↓ モデル庫を開く"],
  "清除失效参考图": ["Clear broken reference", "無効な参照画像を解除"],
  "暂时关闭提示": ["Dismiss banner", "通知を閉じる"],
  "↻ 原地重试": ["↻ Retry In-Place", "↻ その場で再試行"],
  "↻ 原地重试本轮": ["↻ Retry Round", "↻ このラウンドを再試行"],
  "↻ 原地重新渲染": ["↻ Re-render Here", "↻ その場で再レンダリング"],
  "↻ 单独补跑": ["↻ Retry Model", "↻ このモデルを再実行"],
  "全部重跑": ["Re-run All", "すべて再実行"],
  "⌫ 删掉此轮，回填重来": ["⌫ Delete & Edit Prompt", "⌫ この回を削除して再編集"],
  "⌫ 移除此轮": ["⌫ Remove Turn", "⌫ この回を削除"],
  "删掉此轮并回填提示词": ["Delete failed turn & restore prompt", "この回を削除してプロンプトを復元"],
  "原地重新生成": ["Retry in-place", "その場で再生成"],
  "原地重新运行本轮 PK": ["Re-run this PK round in-place", "この PK ラウンドを再実行"],
  "本地原图文件已不存在": ["Local image file is missing", "ローカル画像ファイルが見つかりません"],
  "本地原图文件已被移动或删除": ["Local image file was moved or deleted", "ローカル画像ファイルが移動または削除されました"],
  "本次生成遇到异常": ["Generation encountered an error", "生成中にエラーが発生しました"],
  "本次视频渲染未能完成": ["Video rendering did not complete", "動画レンダリングが完了しませんでした"],
  "已手动停止本次生成": ["Generation stopped", "生成を停止しました"],
  "已手动停止视频渲染": ["Video rendering stopped", "動画レンダリングを停止しました"],
  "上次应用退出时推理尚未完成": ["App exited before inference finished", "前回の終了時に推論が未完了でした"],
  "上次退出时视频尚未渲染完成": ["App exited before video finished", "前回の終了時に動画が未完了でした"],
  "所需本地模型权重尚未就绪": ["Model weights are not installed yet", "ローカルモデルの重みが未導入です"],
  "引用的本地参考图片已不存在": ["Referenced local image no longer exists", "参照元の画像ファイルが存在しません"],
  "本地 Python / MLX 推理环境未就绪": ["Local Python / MLX runtime is not ready", "ローカル Python / MLX 環境が未準備です"],
  "本地 MLX 推理引擎连接已断开": ["Local MLX engine connection dropped", "ローカル MLX エンジンとの接続が切れました"],
  "统一内存峰值不足导致推理中断": ["Inference stopped due to unified memory pressure", "ユニファイドメモリ不足により中断されました"],
  "已清除失败记录并回填提示词，可自由调整参数或切换模式": [
    "Cleared failed turn and restored prompt — adjust settings or switch modes freely",
    "失敗した記録を削除しプロンプトを復元しました。設定変更やモード切替が可能です",
  ],
  "已移除该轮失败记录，原提示词已回填至输入框": [
    "Removed failed turn and restored prompt to the composer",
    "失敗した記録を削除し、プロンプトを入力欄に復元しました",
  ],
  "点击切换当前生图模型": ["Click to switch current image model", "クリックして画像モデルを切り替え"],
  "已新建视频会话并挂载该图片作为 LTX-2.3 首帧": ["Started a new Video session with this image as the first frame", "この画像を先頭フレームにして新規動画セッションを開始しました"],
  "新对话发送前可在下方自由切换「生图 / 模型 PK / 视频」模式；发送首条消息后该对话将固定为对应模式，出图后可围绕当前图片继续多轮对话修改。": [
    "Switch freely between Image, Model PK, and Video before your first message. Once sent, this chat locks to that mode for multi-turn refinement.",
    "最初のメッセージ送信前は「画像生成 / モデル PK / 動画」を自由に切り替えられます。送信後はそのモードに固定され、マルチターン編集を続けられます。",
  ],
  "视频中断": ["Video stopped", "動画中断"],
  "再生成一次": ["Regenerate", "再生成"],
  "锁定视频种子": ["Lock video seed", "動画 Seed を固定"],
  "生成失败": ["Failed", "生成失敗"],
  "已完成": ["Done", "完了"],
  "I2V 首帧视频生成中": ["Generating I2V video", "I2V 動画を生成中"],
  "T2V 音画视频生成中": ["Generating T2V video", "T2V 動画を生成中"],
  "Apple MLX 正在渲染视频与 48kHz 同步音轨...": ["Rendering video and 48kHz audio on Apple MLX...", "Apple MLX で映像と 48kHz 音声を生成中..."],
  "本次视频渲染未完成，可点击右下角重试图标按原参数重新生成。": ["Video did not finish — click Retry below to run again.", "動画生成が未完了です。右下の再生成ボタンでやり直せます。"],
  "在当前对话流中创作本地音画视频": ["Create local audio-video in this conversation", "このチャットでローカル音声付き動画を生成"],
  "在底部输入框描述镜头动态与环境声音，或在任意图片卡片点击「转视频」挂载首帧；所有视频创作均会与生图、模型 PK 一样自动保存在左侧历史栏中。": ["Describe motion and sound below, or click Video on any image card to use it as the first frame. All video sessions are saved in the left history sidebar alongside Image and Model PK.", "下の入力欄に動きと音を入力するか、画像の「動画化」から先頭フレームを指定してください。生成した動画は画像・モデル PK と同じく左の履歴欄で一元管理されます。"],
  "Lightricks · 4-bit MLX + 原生 48kHz 音频 · 生成记录统一在左侧历史栏管理": ["Lightricks · 4-bit MLX + native 48kHz audio · Managed in the left sidebar", "Lightricks · 4-bit MLX + 48kHz 音声 · 左の履歴欄で一元管理"],
  "正在自动卸载生图显存并启动 LTX-2.3 MLX 视频进程...": ["Freeing image VRAM and launching LTX-2.3 MLX worker...", "画像メモリを解放し LTX-2.3 MLX を起動中..."],
  "正在启动 LTX-2.3 MLX 视频进程...": ["Starting LTX-2.3 MLX worker...", "LTX-2.3 MLX ワーカーを起動中..."],
  "正在推理中的会话暂不可删除": ["Cannot delete a session while generating", "推論中のセッションは削除できません"],
  "正在推理中的会话暂不可归档": ["Cannot archive a session while generating", "推論中のセッションはアーカイブできません"],
  "当前没有可导出的 Trace JSONL 文件": ["No .trace.jsonl file available to export", "エクスポート可能な Trace JSONL がありません"],
  "当前正在生成中，点击右下角停止图标可中断生成": ["Generating — click Stop in the bottom-right to cancel", "生成中 — 右下の停止ボタンで中断できます"],
  "模型 PK 正在运行中，点击右下角停止图标可中断": ["Model PK running — click Stop to cancel", "モデル PK 実行中 — 右下の停止ボタンで中断できます"],
  "视频正在渲染中，点击右下角停止图标可中断": ["Rendering video — click Stop to cancel", "動画レンダリング中 — 右下の停止ボタンで中断できます"],
  "图片文件不存在": ["Image file not found", "画像ファイルが見つかりません"],
  "图片文件": ["Images", "画像ファイル"],
  "粘贴": ["Paste", "ペースト"],
  "拖入": ["Drop", "ドロップ"],
};

// ==================== Dynamic Pattern Rules (zh-CN -> en / ja) ====================
const PATTERN_RULES = [
  // Steps & frames
  {
    re: /^(\d+)\s*步$/,
    en: (_, n) => `${n} steps`,
    ja: (_, n) => `${n} ステップ`,
  },
  {
    re: /^(\d+)帧·([\d.]+s)$/,
    en: (_, f, s) => `${f}f · ${s}`,
    ja: (_, f, s) => `${f}f · ${s}`,
  },
  {
    re: /^(\d+)\s*帧\s*·\s*([\d.]+s)$/,
    en: (_, f, s) => `${f} frames · ${s}`,
    ja: (_, f, s) => `${f} フレーム · ${s}`,
  },
  {
    re: /^(\d+\/\d+)\s*就绪$/,
    en: (_, r) => `${r} Ready`,
    ja: (_, r) => `${r} 準備完了`,
  },
  {
    re: /^(\d+)\s*款已装$/,
    en: (_, n) => `${n} ready`,
    ja: (_, n) => `${n} 導入済`,
  },
  {
    re: /^对比\s*(\d+)\s*款$/,
    en: (_, n) => `Compare ${n}`,
    ja: (_, n) => `${n} モデル比較`,
  },
  {
    re: /^已选\s*(\d+)\/(\d+)\s*款参与\s*PK$/,
    en: (_, a, b) => `${a}/${b} selected`,
    ja: (_, a, b) => `${a}/${b} 選択中`,
  },
  {
    re: /^已选\s*(\d+)\s*款对比\s*·\s*(.+)$/,
    en: (_, n, names) => `${n} selected · ${names.replace(/\s*等$/, "…")}`,
    ja: (_, n, names) => `${n} モデル比較 · ${names.replace(/\s*等$/, " ほか")}`,
  },
  {
    re: /^含\s*LTX-2\.3\s*音画视频等全部\s*(\d+)\s*款模型$/,
    en: (_, n) => `All ${n} models incl. LTX-2.3 A/V`,
    ja: (_, n) => `LTX-2.3 動画含む全 ${n} モデル`,
  },
  {
    re: /^SSD 已用\s*([^·/]+?)\s*[·/]\s*剩余\s*(.+)$/,
    en: (_, u, f) => `SSD Used ${u.trim()} · Free ${f}`,
    ja: (_, u, f) => `SSD 使用 ${u.trim()} · 空き ${f}`,
  },
  {
    re: /^我\s*·\s*(.+)$/,
    en: (_, t) => `You · ${t}`,
    ja: (_, t) => `あなた · ${t}`,
  },
  {
    re: /^(\d+)\s*款模型同题横评(.*)$/,
    en: (_, n, rest) => `${n}-Model PK${rest.replace(/共享\s*Seed/, "Shared Seed")}`,
    ja: (_, n, rest) => `${n}モデル比較${rest.replace(/共享\s*Seed/, "共通 Seed")}`,
  },
  {
    re: /^(\d+)\/(\d+)\s*完成(.*)$/,
    en: (_, d, t, rest) => `${d}/${t} Done${rest}`,
    ja: (_, d, t, rest) => `${d}/${t} 完了${rest}`,
  },
  {
    re: /^SSD 可用\s*([\d.]+\s*GB)$/,
    en: (_, g) => `SSD ${g} free`,
    ja: (_, g) => `SSD 空き ${g}`,
  },
  {
    re: /^一键安装并开始创作\s*\((.+)\)$/,
    en: (_, sz) => `Install & Start Creating (${sz})`,
    ja: (_, sz) => `インストールして開始 (${sz})`,
  },
  {
    re: /^继续断点安装\s*(.+)$/,
    en: (_, m) => `Resume Install ${m}`,
    ja: (_, m) => `インストールを再開: ${m}`,
  },
  {
    re: /^已就绪\s*·\s*使用\s*(.+)\s*进入工作台$/,
    en: (_, m) => `Ready · Enter Studio with ${m}`,
    ja: (_, m) => `準備完了 · ${m} で開始`,
  },
  {
    re: /^正在安装\s*(.+)$/,
    en: (_, m) => `Installing ${m}`,
    ja: (_, m) => `${m} をインストール中`,
  },
  {
    re: /^从\s*HuggingFace\s*拉取\s*(.+)\s*权重分片$/,
    en: (_, m) => `Downloading ${m} from HuggingFace`,
    ja: (_, m) => `HuggingFace から ${m} を取得中`,
  },
  {
    re: /^从国内加速镜像拉取\s*(.+)\s*权重分片$/,
    en: (_, m) => `Downloading ${m} from Fast Mirror`,
    ja: (_, m) => `高速ミラーから ${m} を取得中`,
  },
  {
    re: /^可用\s*([\d.]+\s*GB)$/,
    en: (_, g) => `${g} free`,
    ja: (_, g) => `空き ${g}`,
  },
  {
    re: /^活跃\s*(.+)$/,
    en: (_, v) => `Active ${v}`,
    ja: (_, v) => `使用中 ${v}`,
  },
  {
    re: /^引用当前图\s*·\s*(.*)$/,
    en: (_, v) => (v ? `Ref image · ${v}` : "Ref image · "),
    ja: (_, v) => (v ? `参照画像 · ${v}` : "参照画像 · "),
  },
  {
    re: /^首帧已挂载\s*·\s*(.*)$/,
    en: (_, v) => (v ? `First frame · ${v}` : "First frame · "),
    ja: (_, v) => (v ? `先頭フレーム · ${v}` : "先頭フレーム · "),
  },
  {
    re: /^一键部署环境与\s*(.+)$/,
    en: (_, m) => `One-Click Deploy ${m}`,
    ja: (_, m) => `ワンクリック導入: ${m}`,
  },
  {
    re: /^继续断点部署\s*(.+)$/,
    en: (_, m) => `Resume Deploy ${m}`,
    ja: (_, m) => `導入を再開: ${m}`,
  },
  {
    re: /^已就绪\s*·\s*立即使用\s*(.+)\s*进入工作台$/,
    en: (_, m) => `Ready · Enter Studio with ${m}`,
    ja: (_, m) => `準備完了 · ${m} で開始`,
  },
  {
    re: /^正在部署\s*(.+)$/,
    en: (_, m) => `Deploying ${m}`,
    ja: (_, m) => `${m} を導入中`,
  },
  {
    re: /^拉取\s*(.+)\s*权重分片（(.+)）$/,
    en: (_, m, s) => `Downloading ${m} weights (${s === "官方源" ? "Official HF" : "Fast Mirror"})`,
    ja: (_, m, s) => `${m} の重みを取得中（${s === "官方源" ? "公式ソース" : "高速ミラー"}）`,
  },
  {
    re: /^下载\s*(.+)\s*(\d+%)$/,
    en: (_, m, p) => `Downloading ${m} ${p}`,
    ja: (_, m, p) => `取得中 ${m} ${p}`,
  },
  {
    re: /^已下\s*([\d.]+)\s*GB\s*·\s*可续传$/,
    en: (_, g) => `${g} GB saved · Resume`,
    ja: (_, g) => `${g} GB 済 · 再開可`,
  },
  {
    re: /^展开其余\s*(\d+)\s*款模型$/,
    en: (_, n) => `Show ${n} more models`,
    ja: (_, n) => `他 ${n} モデルを表示`,
  },
  {
    re: /^收起其余\s*(\d+)\s*款模型$/,
    en: (_, n) => `Hide ${n} models`,
    ja: (_, n) => `他 ${n} モデルを閉じる`,
  },
  {
    re: /^最耗时[:：]\s*(.+)$/,
    en: (_, rest) => `Bottleneck: ${rest.replace("主体扩散", "Diffusion").replace("像素解码", "VAE Decode")}`,
    ja: (_, rest) => `最長: ${rest.replace("主体扩散", "拡散").replace("像素解码", "VAE デコード")}`,
  },
  {
    re: /^锁定种子\s*(\d+)$/,
    en: (_, s) => `Lock Seed ${s}`,
    ja: (_, s) => `Seed ${s} を固定`,
  },
  {
    re: /^(\d+)\s*项$/,
    en: (_, n) => `${n} items`,
    ja: (_, n) => `${n} 件`,
  },
  {
    re: /^快捷指令与预设模板\s*·\s*已置顶「(.+)」$/,
    en: (_, m) => `Slash Commands & Presets · Pinned "${translateUiString(m, "en")}"`,
    ja: (_, m) => `コマンド＆テンプレート · 「${translateUiString(m, "ja")}」優先`,
  },
  {
    re: /^未找到匹配「\/(.+)」的指令或模板$/,
    en: (_, q) => `No command or preset matching "/${q}"`,
    ja: (_, q) => `「/${q}」に一致するコマンドはありません`,
  },
  {
    re: /^PK\s*·\s*(\d+)模型$/,
    en: (_, n) => `PK · ${n}`,
    ja: (_, n) => `PK · ${n}`,
  },
  {
    re: /^视频\s*·\s*([\d.]+s)$/,
    en: (_, s) => `Video · ${s}`,
    ja: (_, s) => `動画 · ${s}`,
  },
  {
    re: /^视频\s*·\s*(\d+)条$/,
    en: (_, n) => `Video · ${n}`,
    ja: (_, n) => `動画 · ${n}本`,
  },
  {
    re: /^视频\s*(\d+%)$/,
    en: (_, p) => `Video ${p}`,
    ja: (_, p) => `動画 ${p}`,
  },
  {
    re: /^图生视频\s*\(I2V\)\s*·\s*强度\s*([\d.]+)$/,
    en: (_, s) => `Image-to-Video (I2V) · Strength ${s}`,
    ja: (_, s) => `画像から動画 (I2V) · 強度 ${s}`,
  },
  {
    re: /^48kHz 音画同步\s*·\s*(I2V|T2V)$/,
    en: (_, m) => `48kHz Audio-Video · ${m}`,
    ja: (_, m) => `48kHz 音声同期 · ${m}`,
  },
  {
    re: /^锁定视频种子\s*(\d+)$/,
    en: (_, s) => `Lock video seed ${s}`,
    ja: (_, s) => `動画 Seed ${s} を固定`,
  },
  {
    re: /^已锁定视频种子:\s*(\d+)$/,
    en: (_, s) => `Locked video seed: ${s}`,
    ja: (_, s) => `動画 Seed を固定: ${s}`,
  },
  {
    re: /^LTX-2\.3 视频\s*·\s*(.+)$/,
    en: (_, rest) => `LTX-2.3 Video · ${rest}`,
    ja: (_, rest) => `LTX-2.3 動画 · ${rest}`,
  },
  {
    re: /^历史生成视频\s*·\s*(.+)$/,
    en: (_, f) => `Generated video · ${f}`,
    ja: (_, f) => `生成済み動画 · ${f}`,
  },
  {
    re: /^当前对话已固定为「(.+)」，点击左上角「\+ 新对话」可切换模式$/,
    en: (_, m) => `Locked to "${translateUiString(m, "en")}" — click "+ New Chat" to switch modes`,
    ja: (_, m) => `「${translateUiString(m, "ja")}」に固定中 — モード切替は左上の「+ 新規チャット」へ`,
  },
  {
    re: /^当前对话已固定为「(.+)」，请点击左上角「\+ 新对话」切换其他模式$/,
    en: (_, m) => `This chat is locked to "${translateUiString(m, "en")}" — click "+ New Chat" to use another mode`,
    ja: (_, m) => `このチャットは「${translateUiString(m, "ja")}」に固定されています。別モードは「+ 新規チャット」から開始してください`,
  },
  {
    re: /^已新建生图对话并引用\s+(.+)\s+成图作为底图$/,
    en: (_, m) => `Started a new Image chat using ${m} output as reference`,
    ja: (_, m) => `${m} の出力を参照画像にして新規画像チャットを開始しました`,
  },
  {
    re: /^推理失败:\s*(.+)$/,
    en: (_, e) => `Inference failed: ${e}`,
    ja: (_, e) => `推論エラー: ${e}`,
  },
  {
    re: /^↻ 仅补跑未完成 \((\d+)\)$/,
    en: (_, n) => `↻ Retry Incomplete (${n})`,
    ja: (_, n) => `↻ 未完了のみ再実行 (${n})`,
  },
  {
    re: /^有 (\d+) 款模型未完成本轮对比$/,
    en: (_, n) => `${n} model(s) did not complete this PK round`,
    ja: (_, n) => `${n} 個のモデルが未完了です`,
  },
  {
    re: /^本轮 (\d+) 款模型均未完成$/,
    en: (_, n) => `All ${n} models in this PK round failed or stopped`,
    ja: (_, n) => `このラウンドの全 ${n} モデルが未完了です`,
  },
  {
    re: /^去噪过程\s*·\s*已记录\s*(\d+)\s*帧$/,
    en: (_, n) => `Denoise Filmstrip · ${n} frames`,
    ja: (_, n) => `デノイズ過程 · ${n} フレーム`,
  },
  {
    re: /^模型\s*PK\s*完成\s*·\s*共\s*(\d+)\s*款模型(.*)$/,
    en: (_, n, r) => `Model PK Done · ${n} models${r.replace(/共享\s*Seed/, "Shared Seed").replace(/总计/, "Total")}`,
    ja: (_, n, r) => `モデル PK 完了 · ${n} モデル${r.replace(/共享\s*Seed/, "共通 Seed").replace(/总计/, "合計")}`,
  },
  {
    re: /^共\s*(\d+)\s*款模型\s*·\s*(.+)$/,
    en: (_, n, r) => `${n} models · ${r.replace(/共享\s*Seed/, "Shared Seed").replace(/总计/, "Total").replace(/模型\s*PK\s*完成/, "Done")}`,
    ja: (_, n, r) => `${n} モデル · ${r.replace(/共享\s*Seed/, "共通 Seed").replace(/总计/, "合計").replace(/模型\s*PK\s*完成/, "完了")}`,
  },
  {
    re: /^([\d.]+)\s*GB\s*·\s*(\d+)\s*步\s*·\s*(.+)$/,
    en: (_, gb, st, rest) => `${gb} GB · ${st} steps · ${translateUiString(rest, "en")}`,
    ja: (_, gb, st, rest) => `${gb} GB · ${st} ステップ · ${translateUiString(rest, "ja")}`,
  },
  {
    re: /^([\d.]+)\s*GB\s*·\s*([^·]+?)\s*·\s*(\d+)\s*步(.*)$/,
    en: (_, gb, q, st, tail) => `${gb} GB · ${q.trim()} · ${st} steps${tail ? "" : ""}`,
    ja: (_, gb, q, st) => `${gb} GB · ${q.trim()} · ${st} ステップ`,
  },
  {
    re: /^(\d+)\s*步\s*·\s*(.+)$/,
    en: (_, st, rest) => `${st} steps · ${translateUiString(rest, "en")}`,
    ja: (_, st, rest) => `${st} ステップ · ${translateUiString(rest, "ja")}`,
  },
  {
    re: /^预计耗时\s*(.+)$/,
    en: (_, v) => `Est. ${v.replace("分钟", "min")}`,
    ja: (_, v) => `目安 ${v.replace("分钟", "分")}`,
  },
  {
    re: /^已保存至\s*(.+)$/,
    en: (_, p) => `Saved to ${p}`,
    ja: (_, p) => `${p} に保存しました`,
  },
  {
    re: /^已锁定种子\s*(\d+)$/,
    en: (_, s) => `Seed ${s} locked`,
    ja: (_, s) => `シード ${s} を固定しました`,
  },
  {
    re: /^已切换模型为\s*(.+)$/,
    en: (_, m) => `Switched model to ${m}`,
    ja: (_, m) => `モデルを ${m} に切替ました`,
  },
  {
    re: /^加载\s+(.+)$/,
    en: (_, m) => `Load ${m}`,
    ja: (_, m) => `${m} 読込`,
  },
  {
    re: /^(.+)\s*文本编码(.*)$/,
    en: (_, m, r) => `${m.trim()} Text Encode${r}`,
    ja: (_, m, r) => `${m.trim()} テキスト符号化${r}`,
  },
  {
    re: /^([\d.]+s)\s*·\s*(\d+)\s*步$/,
    en: (_, sec, st) => `${sec} · ${st} steps`,
    ja: (_, sec, st) => `${sec} · ${st} ステップ`,
  },
  {
    re: /^已切换画幅为\s*(.+)$/,
    en: (_, r) => `Aspect ratio set to ${r}`,
    ja: (_, r) => `比率を ${r} に変更しました`,
  },
  {
    re: /^全部\s*(\d+)\s*款\s*Apple Silicon MLX\s*原生模型\s*·\s*按本机硬件算力智能推荐，一键安装即可在\s*Corse\s*使用$/,
    en: (_, n) => `All ${n} native Apple Silicon MLX models · Ranked for your Mac hardware, 1-click install in Corse`,
    ja: (_, n) => `全 ${n} 種の Apple Silicon MLX モデル · 本機のスペックに合わせて自動推奨、ワンクリックで導入`,
  },
  {
    re: /^已为你收录\s*(\d+)\s*款\s*Apple Silicon MLX\s*本地离线模型\s*·\s*按你的\s*Mac\s*资源自动推荐，一键安装即可创作$/,
    en: (_, n) => `${n} offline Apple Silicon MLX models · Auto-matched to your Mac resources for 1-click setup`,
    ja: (_, n) => `${n} 種のオフライン MLX モデルを収録 · Mac のリソースに応じて自動推奨、すぐ制作を開始`,
  },
  {
    re: /^(\d+)\s*\/\s*(\d+)\s*已就绪$/,
    en: (_, a, b) => `${a} / ${b} Ready`,
    ja: (_, a, b) => `${a} / ${b} 導入済`,
  },
  {
    re: /^(\d+)\/(\d+)\s*已安装$/,
    en: (_, a, b) => `${a}/${b} Installed`,
    ja: (_, a, b) => `${a}/${b} 導入済`,
  },
  {
    re: /^✓ 已安装\s*(\d+)$/,
    en: (_, n) => `✓ Installed ${n}`,
    ja: (_, n) => `✓ 導入済 ${n}`,
  },
  {
    re: /^✓ 已安装\s*\((\d+)\)$/,
    en: (_, n) => `✓ Installed (${n})`,
    ja: (_, n) => `✓ 導入済 (${n})`,
  },
  {
    re: /^未安装\s*(\d+)$/,
    en: (_, n) => `Not Installed ${n}`,
    ja: (_, n) => `未導入 ${n}`,
  },
  {
    re: /^未安装\s*\((\d+)\)$/,
    en: (_, n) => `Not Installed (${n})`,
    ja: (_, n) => `未導入 (${n})`,
  },
  {
    re: /^(\d+)\s*未安装\s*→$/,
    en: (_, n) => `${n} new →`,
    ja: (_, n) => `未導入 ${n} →`,
  },
  {
    re: /^已安装\s*(\d+)\s*款\s*·\s*另有\s*(\d+)\s*款未安装可一键添加$/,
    en: (_, a, b) => `${a} installed · ${b} more available to install`,
    ja: (_, a, b) => `${a} 種導入済 · 他 ${b} 種をワンクリック追加可能`,
  },
  {
    re: /^续传\s*·\s*([\d.]+)\s*GB?$/,
    en: (_, g) => `Resume · ${g}G`,
    ja: (_, g) => `再開 · ${g}G`,
  },
  {
    re: /^安装中\s*(\d+%)$/,
    en: (_, p) => `Installing ${p}`,
    ja: (_, p) => `導入中 ${p}`,
  },
  {
    re: /^✓ 已安装\s*·\s*直接使用\s*(.+)$/,
    en: (_, m) => `✓ Installed · Use ${m} Now`,
    ja: (_, m) => `✓ 導入済 · ${m} をすぐ使う`,
  },
  {
    re: /^✓ 已安装\s*·\s*前往视频台使用\s*(.+)$/,
    en: (_, m) => `✓ Installed · Open Video with ${m}`,
    ja: (_, m) => `✓ 導入済 · ${m} で動画台を開く`,
  },
  {
    re: /^「(.+)」已安装，已直接为你切换使用（无需重复下载）$/,
    en: (_, m) => `"${m}" is already installed — switched directly (no re-download)`,
    ja: (_, m) => `「${m}」は導入済みのため、そのまま切り替えました（再ダウンロード不要）`,
  },
  {
    re: /^「(.+)」已在本机安装，无需重复下载$/,
    en: (_, m) => `"${m}" is already installed locally — no re-download needed`,
    ja: (_, m) => `「${m}」は本機に導入済みのため再ダウンロード不要です`,
  },
  {
    re: /^另有\s*(\d+)\s*款已验证\s*MLX\s*模型支持一键安装$/,
    en: (_, n) => `${n} more verified MLX models ready for 1-click install`,
    ja: (_, n) => `他 ${n} 種の検証済み MLX モデルをワンクリック導入可能`,
  },
  {
    re: /^另有\s*(\d+)\s*款可一键安装$/,
    en: (_, n) => `${n} more available`,
    ja: (_, n) => `他 ${n} 種を追加可能`,
  },
  {
    re: /^已切换为\s*(.+?)（需先上传参考图进行指令修图）$/,
    en: (_, m) => `Switched to ${m} (attach a reference image to edit)`,
    ja: (_, m) => `${m} に切替ました（編集には参照画像を添付してください）`,
  },
];

// Inline token replacements for mixed telemetry / compound strings (only when locale != zh-CN)
const INLINE_SUBS = {
  en: [
    ["48kHz 音画", "48kHz A/V"],
    ["· 步", "· steps"],
    [" 步", " steps"],
    ["峰值 ", "Peak "],
    ["耗时 ", "Time "],
    ["单步 ", "Step "],
    ["活跃 ", "Active "],
    ["预览 ", "Preview "],
    ["共享 Seed", "Shared Seed"],
    ["总计 ", "Total "],
    ["选择 · ", "Select · "],
    [" 填入", " Insert"],
    [" 关闭", " Close"],
    ["· 已下载", "· Installed"],
    ["国内高速源", "Fast Mirror"],
    ["HuggingFace 官方源", "HuggingFace Official"],
    ["支持后台继续与断点续传", "Resumable · Background supported"],
    ["预计 ", "Est. "],
    ["分钟", " min"],
  ],
  ja: [
    ["48kHz 音画", "48kHz 音声"],
    [" 步", " ステップ"],
    ["峰值 ", "ピーク "],
    ["耗时 ", "時間 "],
    ["单步 ", "単歩 "],
    ["活跃 ", "使用中 "],
    ["预览 ", "プレビュー "],
    ["共享 Seed", "共通 Seed"],
    ["总计 ", "合計 "],
    ["选择 · ", "選択 · "],
    [" 填入", " 挿入"],
    [" 关闭", " 閉じる"],
    ["国内高速源", "高速ミラー"],
    ["HuggingFace 官方源", "HuggingFace 公式"],
    ["支持后台继续与断点续传", "レジューム・バックグラウンド対応"],
    ["预计 ", "目安 "],
    ["分钟", " 分"],
  ],
};

const CJK_RE = /[\u4e00-\u9fff]/;

export function translateUiString(raw, loc = currentLocale) {
  if (!raw || typeof raw !== "string" || loc === "zh-CN") return raw;
  const trimmed = raw.trim();
  if (!trimmed || !CJK_RE.test(trimmed)) return raw;

  const lead = raw.match(/^\s*/)?.[0] || "";
  const trail = raw.match(/\s*$/)?.[0] || "";

  // 1. Exact phrase table
  const exact = PHRASES[trimmed];
  if (exact) {
    const mapped = loc === "ja" ? exact[1] : exact[0];
    return `${lead}${mapped}${trail}`;
  }

  // 2. Pattern rules
  for (const rule of PATTERN_RULES) {
    const m = trimmed.match(rule.re);
    if (m) {
      const fn = loc === "ja" ? rule.ja : rule.en;
      return `${lead}${fn(...m)}${trail}`;
    }
  }

  // 3. Inline compound telemetry substitutions (only if string matches known telemetry structure)
  let out = trimmed;
  const subs = INLINE_SUBS[loc] || [];
  for (const [from, to] of subs) {
    if (out.includes(from)) out = out.replaceAll(from, to);
  }
  return out === trimmed ? raw : `${lead}${out}${trail}`;
}

// ==================== Non-Destructive Live DOM Localizer ====================
const sourceTextMap = new WeakMap();
const appliedTextMap = new WeakMap();
const sourceAttrMap = new WeakMap();
const appliedAttrMap = new WeakMap();
const LOCALIZED_ATTRS = ["data-tip", "title", "placeholder", "aria-label", "alt"];

// Selectors whose text content is user-authored or model output and must NEVER be auto-translated
const SKIP_TEXT_SELECTOR =
  "script, style, code, pre, textarea, .msg-user-text, .msg-prompt-preview, .shc-prompt, .shc-title, .slash-desc, .onb-log-line, [data-i18n-skip='1']";

function isUserContentTextNode(node) {
  const el = node.parentElement;
  if (!el) return true;
  if (el.closest(SKIP_TEXT_SELECTOR)) {
    // Allow explicit slash command action descriptions (kind=action) to localize
    if (el.classList.contains("slash-desc") && el.dataset.slashKind === "action") {
      return false;
    }
    return true;
  }
  // Session titles are user-derived unless they are exact default placeholders
  if (el.classList.contains("session-title")) {
    const src = sourceTextMap.get(node) ?? node.nodeValue ?? "";
    const tr = src.trim();
    return tr !== "新对话" && tr !== "新模型 PK";
  }
  return false;
}

let isApplyingDom = false;

function localizeTextNode(node) {
  if (!node || node.nodeType !== Node.TEXT_NODE) return;
  if (isUserContentTextNode(node)) return;

  const cur = node.nodeValue || "";
  if (!cur.trim()) return;

  let canonical = sourceTextMap.get(node);
  if (canonical === undefined) {
    canonical = cur;
    sourceTextMap.set(node, canonical);
  } else {
    // Only treat cur as a brand-new canonical string if it differs from what WE last wrote!
    const lastWritten = appliedTextMap.get(node);
    if (lastWritten !== undefined && cur !== lastWritten) {
      canonical = cur;
      sourceTextMap.set(node, canonical);
    }
  }

  const target = translateUiString(canonical, currentLocale);
  appliedTextMap.set(node, target);
  if (node.nodeValue !== target) {
    node.nodeValue = target;
  }
}

function localizeElementAttrs(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
  // Explicit data-i18n-key support (used by updater / language switcher)
  if (el.dataset.i18nKey) {
    const txt = t(el.dataset.i18nKey);
    if (el.textContent !== txt) el.textContent = txt;
  }
  if (el.dataset.i18nTipKey) {
    const tip = t(el.dataset.i18nTipKey);
    if (el.getAttribute("data-tip") !== tip) el.setAttribute("data-tip", tip);
    if (el.getAttribute("aria-label") !== tip) el.setAttribute("aria-label", tip);
  }

  let map = sourceAttrMap.get(el);
  let appMap = appliedAttrMap.get(el);
  for (const attr of LOCALIZED_ATTRS) {
    if (attr === "data-tip" && el.dataset.i18nTipKey) continue;
    if (attr === "aria-label" && el.dataset.i18nTipKey) continue;
    const val = el.getAttribute(attr);
    if (!val) continue;
    if (!map) {
      map = {};
      sourceAttrMap.set(el, map);
    }
    if (!appMap) {
      appMap = {};
      appliedAttrMap.set(el, appMap);
    }
    let canonical = map[attr];
    if (canonical === undefined) {
      canonical = val;
      map[attr] = canonical;
    } else if (appMap[attr] !== undefined && val !== appMap[attr]) {
      canonical = val;
      map[attr] = canonical;
    }
    const target = translateUiString(canonical, currentLocale);
    appMap[attr] = target;
    if (val !== target) {
      el.setAttribute(attr, target);
    }
  }
}

export function localizeSubtree(root = document.body) {
  if (!root) return;
  isApplyingDom = true;
  try {
    if (root.nodeType === Node.TEXT_NODE) {
      localizeTextNode(root);
      return;
    }
    if (root.nodeType === Node.ELEMENT_NODE) {
      localizeElementAttrs(root);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let cur = walker.nextNode();
    while (cur) {
      if (cur.nodeType === Node.TEXT_NODE) {
        localizeTextNode(cur);
      } else if (cur.nodeType === Node.ELEMENT_NODE) {
        localizeElementAttrs(cur);
      }
      cur = walker.nextNode();
    }
  } finally {
    isApplyingDom = false;
  }
}

let observerInstalled = false;
let pendingRoots = new Set();
let flushScheduled = false;

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  queueMicrotask(() => {
    flushScheduled = false;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    if (!roots.length) return;
    isApplyingDom = true;
    try {
      for (const r of roots) {
        if (!r || !r.isConnected) continue;
        if (r.nodeType === Node.TEXT_NODE) localizeTextNode(r);
        else localizeSubtree(r);
      }
    } finally {
      isApplyingDom = false;
    }
  });
}

export function installLiveI18n() {
  document.documentElement.lang = LOCALE_META[currentLocale]?.htmlLang || "zh-CN";
  localizeSubtree(document.body);

  if (observerInstalled) return;
  observerInstalled = true;

  const mo = new MutationObserver((mutations) => {
    if (isApplyingDom) return;
    for (const m of mutations) {
      if (m.type === "characterData") {
        pendingRoots.add(m.target);
      } else if (m.type === "attributes") {
        pendingRoots.add(m.target);
      } else if (m.type === "childList") {
        for (const n of m.addedNodes) {
          pendingRoots.add(n);
        }
      }
    }
    if (pendingRoots.size) scheduleFlush();
  });

  mo.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: LOCALIZED_ATTRS,
  });
}

export async function setLocale(nextLocale, invoke = null) {
  const norm = normalizeLocale(nextLocale);
  const changed = norm !== currentLocale;
  currentLocale = norm;
  try {
    localStorage.setItem(STORAGE_KEY, norm);
  } catch {
    // ignore
  }
  document.documentElement.lang = LOCALE_META[norm]?.htmlLang || "zh-CN";
  localizeSubtree(document.body);

  if (invoke) {
    try {
      await invoke("set_app_locale", { locale: norm });
    } catch {
      // ignore in non-tauri browser preview
    }
  }

  if (changed) {
    listeners.forEach((fn) => {
      try {
        fn(norm);
      } catch {
        // ignore listener error
      }
    });
  }
}

export function initLanguageSwitcher({ invoke, showToast, onOpenPopover }) {
  const btn = document.getElementById("langBtn");
  const pop = document.getElementById("langPopover");
  if (!btn || !pop) return { close: () => {}, sync: () => {} };

  function syncMenu() {
    btn.setAttribute("data-tip", t("lang.tooltip"));
    btn.setAttribute("aria-label", t("lang.tooltip"));
    const badge = document.getElementById("langBtnBadge");
    if (badge) badge.textContent = LOCALE_META[currentLocale]?.short || "中";

    pop.querySelectorAll("[data-lang-opt]").forEach((opt) => {
      const sel = opt.dataset.langOpt === currentLocale;
      opt.classList.toggle("selected", sel);
      opt.setAttribute("aria-checked", sel ? "true" : "false");
    });
  }

  function close() {
    pop.classList.remove("is-open");
    pop.setAttribute("aria-hidden", "true");
    btn.classList.remove("is-active");
  }

  function toggle() {
    const nextOpen = !pop.classList.contains("is-open");
    if (nextOpen && onOpenPopover) onOpenPopover("lang");
    pop.classList.toggle("is-open", nextOpen);
    pop.setAttribute("aria-hidden", nextOpen ? "false" : "true");
    btn.classList.toggle("is-active", nextOpen);
    if (nextOpen) syncMenu();
  }

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggle();
  });

  pop.addEventListener("click", async (e) => {
    e.stopPropagation();
    const opt = e.target.closest("[data-lang-opt]");
    if (!opt) return;
    const next = opt.dataset.langOpt;
    close();
    await setLocale(next, invoke);
    syncMenu();
    if (showToast) showToast(t("lang.switched"));
  });

  document.addEventListener("click", (e) => {
    if (!pop.classList.contains("is-open")) return;
    if (pop.contains(e.target) || btn.contains(e.target)) return;
    close();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pop.classList.contains("is-open")) {
      close();
    }
  });

  onLocaleChange(syncMenu);
  syncMenu();

  // Sync initial locale to Rust macOS native menu bar
  if (invoke) {
    invoke("set_app_locale", { locale: currentLocale }).catch(() => {});
  }

  return { close, sync: syncMenu };
}
