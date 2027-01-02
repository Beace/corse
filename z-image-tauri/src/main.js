import "./styles.css";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { initStudioModules, shortModelLabel } from "./studio_modules.js";
import { initOnboarding } from "./onboarding.js";
import { getModelVisual, renderModelBadgeHtml } from "./model_icons.js";
import { renderModelPickerPopover } from "./model_picker.js";
import { initSlashCommands } from "./slash_commands.js";
import {
  installLiveI18n,
  initLanguageSwitcher,
  onLocaleChange,
  translateUiString,
} from "./i18n.js";
import { initAutoUpdater } from "./updater.js";

const KIND_COLOR = {
  root: "#64748B",
  model: "#64748B",
  context: "#38BDF8",
  title: "#38BDF8",
  tokenize: "#60A5FA",
  encoder: "#60A5FA",
  latent: "#818CF8",
  loop: "#CC0000",
  dit_step: "#CC0000",
  transformer: "#CC0000",
  scheduler: "#D97706",
  preview: "#14B8A6",
  vae: "#34D399",
  io: "#52525B",
};

const RATIO_SVGS = {
  "1:1": `<svg viewBox="0 0 16 16" fill="none"><rect x="2.5" y="2.5" width="11" height="11" rx="2" stroke="currentColor" stroke-width="1.4"/></svg>`,
  "9:16": `<svg viewBox="0 0 16 16" fill="none"><rect x="4.5" y="1.5" width="7" height="13" rx="1.5" stroke="currentColor" stroke-width="1.4"/></svg>`,
  "3:4": `<svg viewBox="0 0 16 16" fill="none"><rect x="3.5" y="2" width="9" height="12" rx="1.5" stroke="currentColor" stroke-width="1.4"/></svg>`,
  "4:3": `<svg viewBox="0 0 16 16" fill="none"><rect x="2" y="3.5" width="12" height="9" rx="1.5" stroke="currentColor" stroke-width="1.4"/></svg>`,
  "16:9": `<svg viewBox="0 0 16 16" fill="none"><rect x="1.5" y="4.5" width="13" height="7" rx="1.5" stroke="currentColor" stroke-width="1.4"/></svg>`,
  "2K": `<svg viewBox="0 0 16 16" fill="none"><rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.2 1.5"/></svg>`,
};

// ==================== APP STATE ====================
let sessions = [];
let activeSessionId = null;
let sidebarView = "active"; // "active" | "archived"
let inspectedImagePath = null; // 哪张图片正在右侧 Tracing 中被检视
let traceCache = new Map(); // image_path -> { header, spans, stepFrames }

let isGenerating = false;
let isCancelling = false;
let pendingGen = null; // { reqId, sessionId, msgId, startMs, stepFrames, currentPreview, percent, statusText, timerId }
let pendingArena = null; // { reqId, sessionId, msgId, startMs, timerId }
let pendingVideo = null; // { reqId, sessionId, msgId, startMs, phase, percent, log, timerId }
let replayState = { msgId: null, timerId: null };
let reqCounter = 1;
let inspectSeq = 0;

const VIDEO_PHASES_META = [
  { id: "gemma_encode", label: "1. Gemma" },
  { id: "stage1_denoise", label: "2. Stage 1" },
  { id: "spatial_upscale", label: "3. 2× 超分" },
  { id: "stage2_refine", label: "4. Stage 2" },
  { id: "vae_audio_decode", label: "5. VAE 音频" },
  { id: "ffmpeg_mux", label: "6. MP4" },
];

const DRAFT_SESSION_TITLES = new Set(["新对话", "新模型 PK", "新视频创作"]);

function getDraftTitleForMode(mode) {
  if (mode === "arena") return "新模型 PK";
  if (mode === "video") return "新视频创作";
  return "新对话";
}

function getSessionKindForMode(mode) {
  if (mode === "arena") return "arena";
  if (mode === "video") return "video";
  return null;
}

function getSessionLockedMode(s) {
  if (!s || !Array.isArray(s.messages) || s.messages.length === 0) return null;
  if (isArenaSession(s)) return "arena";
  if (isVideoSession(s)) return "video";
  return "chat";
}

function prepareCrossModeSession(targetMode) {
  const cur = getActiveSession();
  const lockedMode = getSessionLockedMode(cur);
  const targetKind = getSessionKindForMode(targetMode);
  const targetTitle = getDraftTitleForMode(targetMode);

  if (!lockedMode) {
    if (cur) {
      cur.session_kind = targetKind;
      if (DRAFT_SESSION_TITLES.has(cur.title)) {
        cur.title = targetTitle;
      }
      if (targetMode !== "chat") setRefImage(null);
      renderSessionList();
      if (targetMode === "chat") renderChatFeed(false);
    }
    return;
  }

  if (lockedMode === targetMode) return;

  sidebarView = "active";
  let draft = sessions.find((s) => !s.archived && s.messages.length === 0);
  if (draft) {
    draft.session_kind = targetKind;
    draft.title = targetTitle;
    activeSessionId = draft.id;
  } else {
    const now = Date.now();
    draft = {
      id: `sess_${now}`,
      title: targetTitle,
      created_at_ms: now,
      updated_at_ms: now,
      messages: [],
      session_kind: targetKind,
      archived: false,
      archived_at_ms: null,
    };
    sessions.unshift(draft);
    activeSessionId = draft.id;
  }
  if (targetMode !== "chat") setRefImage(null);
  inspectedImagePath = null;
  resetActiveTrace();
  saveUiSnapshot();
  renderSessionList();
  renderChatFeed(false);
}

function isArenaSession(s) {
  if (!s) return false;
  if (s.session_kind === "arena") return true;
  return Array.isArray(s.messages) && s.messages.some((m) => m.kind === "arena");
}

function isVideoSession(s) {
  if (!s) return false;
  if (s.session_kind === "video") return true;
  return (
    Array.isArray(s.messages) &&
    s.messages.some((m) => m.kind === "video" || Boolean(m.video_path))
  );
}

function getLatestVideoAssistantMsg(s) {
  if (!s || !Array.isArray(s.messages)) return null;
  for (let i = s.messages.length - 1; i >= 0; i--) {
    const m = s.messages[i];
    if (m.role === "assistant" && (m.kind === "video" || m.video_path)) return m;
  }
  return null;
}

function getSessionVideoInfo(s) {
  const latestVideo = getLatestVideoAssistantMsg(s);
  const videoMsgs = (s?.messages || []).filter(
    (m) => m.role === "assistant" && (m.kind === "video" || m.video_path)
  );
  const doneMsgs = videoMsgs.filter((m) => m.status === "done" && m.video_path);
  let thumbSrc = "";
  let videoPath = "";
  for (let i = videoMsgs.length - 1; i >= 0; i--) {
    const m = videoMsgs[i];
    if (!thumbSrc) {
      if (m.partial_preview_b64) thumbSrc = m.partial_preview_b64;
      else if (m.ref_image) thumbSrc = assetUrl(m.ref_image);
    }
    if (!videoPath && m.video_path) {
      videoPath = m.video_path;
    }
    if (thumbSrc && videoPath) break;
  }
  const durationSec =
    latestVideo?.duration_sec != null
      ? latestVideo.duration_sec
      : latestVideo?.frames && latestVideo?.fps
      ? Math.round((latestVideo.frames / latestVideo.fps) * 10) / 10
      : null;
  return {
    latestVideo,
    count: doneMsgs.length || videoMsgs.length,
    thumbSrc,
    videoPath,
    durationSec,
    isI2V: latestVideo?.video_mode === "i2v" || Boolean(latestVideo?.ref_image),
    pct: Number(latestVideo?.stopped_percent) || 0,
  };
}

function getLatestArenaAssistantMsg(s) {
  if (!s || !Array.isArray(s.messages)) return null;
  for (let i = s.messages.length - 1; i >= 0; i--) {
    const m = s.messages[i];
    if (m.role === "assistant" && m.kind === "arena") return m;
  }
  return null;
}

function getSessionArenaInfo(s) {
  const latestArena = getLatestArenaAssistantMsg(s);
  const results = Array.isArray(latestArena?.arena_results) ? latestArena.arena_results : [];
  const srcs = [];
  let doneCount = 0;
  for (const r of results) {
    if (r.status === "done") doneCount++;
    const src = r.image_path ? assetUrl(r.image_path) : r.partial_preview_b64 || "";
    if (src && srcs.length < 4) srcs.push(src);
  }
  const modelIds =
    (Array.isArray(latestArena?.arena_models) && latestArena.arena_models.length
      ? latestArena.arena_models
      : results.map((r) => r.model_id)) || [];
  return {
    latestArena,
    results,
    srcs,
    doneCount,
    totalCount: modelIds.length || results.length || 2,
    modelIds,
  };
}

// Composer parameters
const cfg = {
  model_id: "z-image-turbo",
  ratio: "1:1",
  width: 1024,
  height: 1024,
  quantize: 4,
  steps: 9,
  seed: -1,
  use_fp16: true,
  preview_mode: "fast",
  ref_image: null,
  ref_strength: 0.35,
};

let studioApi = null;
let onboardingApi = null;
let langApi = null;
let updaterApi = null;
let slashApi = null;
let modelCatalog = [];
let lastCompletedMsgId = null;

function updateEngineStatus(dotClass, text) {
  if (studioApi?.setEngineStatus) {
    studioApi.setEngineStatus(dotClass, text);
    return;
  }
  const dot = $("statusDot");
  const txt = $("engineStatusText");
  if (dot && dotClass != null) dot.className = dotClass;
  if (txt && text != null) txt.textContent = text;
}

// ==================== 全链路容错诊断、引擎自愈横幅 & 回退恢复辅助 ====================
function showEngineFaultBanner({ title, desc, showEnvRepair = false } = {}) {
  const banner = $("engineFaultBanner");
  if (!banner) return;
  if ($("efbTitle") && title) $("efbTitle").textContent = title;
  if ($("efbDesc") && desc) $("efbDesc").textContent = desc;
  if ($("efbEnvRepairBtn")) $("efbEnvRepairBtn").hidden = !showEnvRepair;
  banner.hidden = false;
}

function hideEngineFaultBanner() {
  const banner = $("engineFaultBanner");
  if (banner) banner.hidden = true;
}

function diagnoseFaultReason(rawReason, status = "error", mode = "chat") {
  const raw = String(rawReason || "").trim();
  const low = raw.toLowerCase();

  if (status === "cancelled") {
    return {
      headline: mode === "video" ? "已手动停止视频渲染" : "已手动停止本次生成",
      detail: "",
      hint: "可直接按原参数原地重试，或删掉本轮记录（原提示词会自动回填到输入框方便你修改重来）。",
      smartAction: null,
    };
  }

  if (status === "interrupted" && !raw) {
    return {
      headline: mode === "video" ? "上次退出时视频尚未渲染完成" : "上次应用退出时推理尚未完成",
      detail: "",
      hint: "已完整保留当时的会话上下文，可点击「原地重试」继续出图，或删掉此轮回填提示词重新开始。",
      smartAction: null,
    };
  }

  if (/尚未下载|未下载|not installed|model_path/.test(raw)) {
    return {
      headline: "所需本地模型权重尚未就绪",
      detail: raw,
      hint: "请先在右侧模型库下载对应模型权重，完成后即可直接原地重试。",
      smartAction: "open_models",
    };
  }

  if (/参考底图不存在|no such file.*paste_|reference image/i.test(raw)) {
    return {
      headline: "引用的本地参考图片已不存在",
      detail: raw,
      hint: "原参考图可能已被移动或删除，可一键清除失效参考图后重新发送。",
      smartAction: "clear_ref",
    };
  }

  if (/\.venv-video|未找到本地 Python|未检测到本地.*环境|env_missing/.test(raw)) {
    return {
      headline: "本地 Python / MLX 推理环境未就绪",
      detail: raw,
      hint: mode === "video"
        ? "本地视频环境 (.venv-video) 尚未就绪，也可删掉此轮切回生图模式。"
        : "可点击「修复运行环境」自动重建本地 .venv 依赖。",
      smartAction: "repair_env",
    };
  }

  if (/引擎未运行|引擎已断开|意外退出|意外断开|broken pipe|eof|发送命令至 mlx 引擎失败/i.test(raw)) {
    return {
      headline: "本地 MLX 推理引擎连接已断开",
      detail: raw,
      hint: "请先点击「重启引擎」拉起后台常驻进程，恢复就绪后即可原地重试。",
      smartAction: "restart_engine",
    };
  }

  if (/memory|oom|137|bad_alloc|metal|insufficient/i.test(low)) {
    return {
      headline: "统一内存峰值不足导致推理中断",
      detail: raw,
      hint: mode === "video"
        ? "建议删掉此轮回填提示词后，将帧数调低至 49 帧或开启自动释放生图显存再试。"
        : "建议删掉此轮回填提示词后，将画幅调回 1024×1024 或改用 4-bit 轻量模型再试。",
      smartAction: "restart_engine",
    };
  }

  return {
    headline: mode === "video" ? "本次视频渲染未能完成" : "本次生成遇到异常",
    detail: raw || "推理进程返回异常状态",
    hint: "可尝试原地重新生成，或删掉本轮记录回填提示词修改后再试。",
    smartAction: null,
  };
}

function buildSmartRecoveryBtnHtml(smartAction) {
  if (smartAction === "open_models") {
    return `<button type="button" class="rec-action-btn" data-recover-open-models="1">↓ 打开模型库</button>`;
  }
  if (smartAction === "restart_engine") {
    return `<button type="button" class="rec-action-btn" data-recover-restart-engine="1">⚡ 重启引擎</button>`;
  }
  if (smartAction === "clear_ref") {
    return `<button type="button" class="rec-action-btn" data-recover-clear-ref="1">清除失效参考图</button>`;
  }
  if (smartAction === "repair_env") {
    return `<button type="button" class="rec-action-btn" data-recover-repair-env="1">修复运行环境</button>`;
  }
  return "";
}

async function abortHungTasksOnEngineFault(reasonText = "MLX 推理引擎已重置或意外断开") {
  let touched = false;

  if (pendingGen) {
    const sess = sessions.find((s) => s.id === pendingGen.sessionId);
    const msg = sess?.messages.find((m) => m.id === pendingGen.msgId);
    if (msg) {
      msg.status = "error";
      msg.badge_text = reasonText;
      touched = true;
    }
    liveTrace = null;
    inspectingLive = false;
    cleanupPending();
    setSendingState(false);
  }

  if (pendingArena) {
    const ctx = getPendingArenaMsg();
    if (ctx) {
      ctx.msg.status = "error";
      for (const r of ctx.msg.arena_results || []) {
        if (r.status === "running") {
          r.status = "failed";
          r.badge_text = reasonText;
        } else if (r.status === "queued") {
          r.status = "interrupted";
          r.badge_text = "前序引擎断开未执行";
        }
      }
      touched = true;
    }
    cleanupPendingArena();
  }

  if (pendingVideo) {
    const ctx = getPendingVideoMsg();
    if (ctx) {
      ctx.msg.status = "error";
      ctx.msg.badge_text = reasonText;
      touched = true;
    }
    cleanupPendingVideo();
  }

  studioApi?.forceResetBusyStates?.();
  syncUnifiedSendBtn();

  if (touched) {
    await persistSessions();
    renderSessionList();
    renderChatFeed(false);
  }
}

async function restartEngineCleanly() {
  const btn = $("efbRestartBtn");
  if (btn) btn.disabled = true;
  await abortHungTasksOnEngineFault("手动重启引擎中断了未完成任务");
  updateEngineStatus("status-dot", "正在重启 MLX 引擎...");
  try {
    await invoke("restart_engine");
    await studioApi?.refreshCatalog?.();
    hideEngineFaultBanner();
    showToast("正在重新拉起 MLX 常驻推理引擎...");
  } catch (err) {
    showToast("重启引擎失败: " + err, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function discardTurnAndRestorePrompt(sess, assistMsgId) {
  if (!sess || !assistMsgId) return;
  if (isGenerating || pendingArena || pendingVideo) {
    showToast("当前有任务正在运行，请先停止后再清理记录", true);
    return;
  }
  const idx = sess.messages.findIndex((m) => m.id === assistMsgId);
  if (idx < 0) return;
  const assistMsg = sess.messages[idx];
  const prevMsg = idx > 0 && sess.messages[idx - 1]?.role === "user" ? sess.messages[idx - 1] : null;
  const restoredPrompt = (prevMsg?.prompt || assistMsg?.prompt || "").trim();

  if (prevMsg) {
    sess.messages.splice(idx - 1, 2);
  } else {
    sess.messages.splice(idx, 1);
  }
  sess.updated_at_ms = Date.now();

  if (restoredPrompt && $("promptInput")) {
    $("promptInput").value = restoredPrompt;
  }
  if (assistMsg.kind === "video") {
    if (assistMsg.ref_image) {
      studioApi?.setVideoRefImage(assistMsg.ref_image, assistMsg.ref_strength ?? null);
    }
  } else if (assistMsg.kind !== "arena" && assistMsg.ref_image) {
    setRefImage(assistMsg.ref_image, assistMsg.ref_strength ?? cfg.ref_strength);
  }

  // 若删除后该会话回到 0 条消息，自动回退为空对话解锁态，允许用户改参数、换模型或直接切模式！
  if (sess.messages.length === 0) {
    const curMode = studioApi?.getCurrentMode() || "chat";
    sess.session_kind = getSessionKindForMode(curMode);
    sess.title = getDraftTitleForMode(curMode);
    inspectedImagePath = null;
    resetActiveTrace();
    await persistSessions();
    saveUiSnapshot();
    renderSessionList();
    renderChatFeed(false);
    studioApi?.switchMode(curMode, { fromSessionSync: true });
    studioApi?.syncModeLockUI?.();
    $("promptInput")?.focus();
    showToast("已清除失败记录并回填提示词，可自由调整参数或切换模式");
    return;
  }

  await persistSessions();
  saveUiSnapshot();
  renderSessionList();
  renderChatFeed(false);
  studioApi?.syncModeLockUI?.();
  $("promptInput")?.focus();
  showToast("已移除该轮失败记录，原提示词已回填至输入框");
}

async function retryArenaSubsetInPlace(sess, msg, targetModelIds = null) {
  if (!sess || !msg || !Array.isArray(msg.arena_results)) return;
  if (isGenerating || pendingArena || pendingVideo) {
    showToast("当前已有推理任务正在运行，请先等待或停止", true);
    return;
  }

  const subset =
    Array.isArray(targetModelIds) && targetModelIds.length > 0
      ? targetModelIds
      : msg.arena_results.map((r) => r.model_id);

  const subsetSet = new Set(subset);
  for (const r of msg.arena_results) {
    if (subsetSet.has(r.model_id)) {
      r.status = "queued";
      r.stopped_percent = 4;
      r._percent = 4;
      r.badge_text = "等待串行补跑...";
      if (!targetModelIds) {
        r.image_path = null;
        r.filename = null;
        r.partial_preview_b64 = null;
        r.elapsed_sec = null;
        r.ttft_ms = null;
      }
    }
  }

  msg.status = "generating";
  sess.updated_at_ms = Date.now();
  await persistSessions();

  const reqId = `arena_retry_${Date.now()}_${reqCounter++}`;
  cleanupPendingArena();
  pendingArena = {
    reqId,
    sessionId: sess.id,
    msgId: msg.id,
    startMs: Date.now(),
    timerId: setInterval(() => {
      if (!pendingArena) return;
      const lbl = $("liveArenaElapsed");
      if (lbl) lbl.textContent = `${((Date.now() - pendingArena.startMs) / 1000).toFixed(1)}s`;
    }, 250),
  };

  renderSessionList();
  renderChatFeed(false);

  const started = await studioApi?.runArenaSubset({
    reqId,
    models: subset,
    prompt: msg.prompt,
    width: msg.width || cfg.width,
    height: msg.height || cfg.height,
    seed: msg.seed != null ? msg.seed : -1,
  });

  if (!started) {
    cleanupPendingArena();
    msg.status = "error";
    for (const r of msg.arena_results) {
      if (subsetSet.has(r.model_id) && r.status === "queued") {
        r.status = "failed";
      }
    }
    await persistSessions();
    renderSessionList();
    renderChatFeed(false);
  }
}

function getModelDisplayName(modelId) {
  const id = modelId || "z-image-turbo";
  const found = modelCatalog.find((m) => m.id === id);
  return found ? found.name : id === "z-image-turbo" ? "Z-Image-Turbo" : id;
}

function renderModelPopover(catalog) {
  if (Array.isArray(catalog)) modelCatalog = catalog;
  renderModelPickerPopover($("quantPopover"), {
    mode: "single",
    catalog: modelCatalog,
    activeModelId: cfg.model_id,
    activeQuantize: cfg.quantize,
  });
}

function selectImageModel(modelId, quantOverride = null) {
  const meta = modelCatalog.find((m) => m.id === modelId);
  if (meta && !meta.installed) {
    onboardingApi?.openOnboarding(1, { compactWindow: false, mode: "add", focusModelId: modelId });
    showToast(`「${meta.name}」尚未安装，已打开安装引导页`);
    return false;
  }
  cfg.model_id = modelId || "z-image-turbo";
  if (cfg.model_id === "z-image-turbo-q8") {
    cfg.quantize = 8;
    cfg.steps = 9;
  } else if (cfg.model_id === "z-image-turbo") {
    cfg.quantize = quantOverride === 8 ? 8 : 4;
    if (cfg.quantize === 8) cfg.model_id = "z-image-turbo-q8";
    cfg.steps = 9;
  } else if (meta) {
    cfg.quantize = Number(meta.quantize) || (cfg.model_id === "flux3-image-klein" ? 6 : 4);
    cfg.steps = meta.default_steps || 8;
    if (meta.requires_ref_image && !cfg.ref_image) {
      showToast(`${meta.name} 为指令改图模型，请先挂载一张参考图再发送修改指令`);
    } else if (!meta.supports_img2img && cfg.ref_image) {
      showToast(`${meta.name} 当前以文生图为主，已提示保留参考图设置`);
    }
  }
  if ($("stepsSlider")) $("stepsSlider").value = String(cfg.steps);
  syncComposerDisplay();
  renderModelPopover(modelCatalog);
  studioApi?.renderModelsView();
  const curSess = getActiveSession();
  if (!curSess || curSess.messages.length === 0) {
    renderChatFeed(false);
  }
  return true;
}

// Right-panel active Trace state (strictly separated from liveTrace!)
let activeTrace = createEmptyTrace();
let liveTrace = null; // 正在生成中的实时 Trace，切换历史记录绝不被覆盖
let inspectingLive = false;

function traceKeyForMsg(msg) {
  return msg?.image_path || msg?.partial_trace_path || null;
}

let isRestoringUi = false;

function saveUiSnapshot() {
  if (isRestoringUi) return;
  try {
    localStorage.setItem(
      "corse_ui_snapshot",
      JSON.stringify({
        activeSessionId,
        prompt: $("promptInput")?.value || "",
        cfg: {
          model_id: cfg.model_id,
          ratio: cfg.ratio,
          width: cfg.width,
          height: cfg.height,
          quantize: cfg.quantize,
          steps: cfg.steps,
          seed: cfg.seed,
          use_fp16: cfg.use_fp16,
          preview_mode: cfg.preview_mode,
          ref_image: cfg.ref_image,
          ref_strength: cfg.ref_strength,
        },
      })
    );
  } catch (_) {}
}

function restoreUiSnapshot() {
  isRestoringUi = true;
  try {
    const raw = localStorage.getItem("corse_ui_snapshot");
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (snap.cfg) {
      Object.assign(cfg, snap.cfg);
      if (cfg.model_id === "z-image-turbo" && cfg.quantize === 8) {
        cfg.model_id = "z-image-turbo-q8";
      }
      const curMeta = modelCatalog.find((m) => m.id === cfg.model_id);
      if (curMeta && !curMeta.installed) cfg.model_id = "z-image-turbo";
      syncComposerDisplay();
      renderModelPopover(modelCatalog);
      $("stepsSlider").value = String(cfg.steps);
      $("strengthSlider").value = String(cfg.ref_strength);
      $("seedInput").value = String(cfg.seed);
      $("fp16Check").checked = Boolean(cfg.use_fp16);
      $("aspectPopover")
        .querySelectorAll(".menu-opt")
        .forEach((el) => el.classList.toggle("selected", el.dataset.ratio === cfg.ratio));
      $("previewPopover")
        .querySelectorAll(".menu-opt")
        .forEach((el) => el.classList.toggle("selected", el.dataset.preview === cfg.preview_mode));
      if (cfg.ref_image) setRefImage(cfg.ref_image, cfg.ref_strength);
    }
    if (typeof snap.prompt === "string" && snap.prompt) {
      $("promptInput").value = snap.prompt;
    }
    return snap.activeSessionId || null;
  } catch (_) {
    return null;
  } finally {
    isRestoringUi = false;
  }
}

function createEmptyTrace() {
  return {
    trace_id: null,
    image_path: null,
    started_at: null,
    meta: null,
    summary: null,
    spans: new Map(),
    order: [],
    collapsed: new Set(),
    selectedSpanId: null,
    liveNowMs: 0,
    ttft_ms: null,
    stepFrames: [],
  };
}

// 本机历史累计缓存命中统计（启动时从 outputs/traces/*.trace.jsonl 聚合，每轮生图实时累加）
const cacheStats = {
  model_hits: 0,
  model_total: 0,
  encode_hits: 0,
  encode_total: 0,
};
let tokenDetailExpanded = false;
let engineIdleUnloaded = false;

function syncCacheStats(incoming) {
  if (!incoming || typeof incoming !== "object") return;
  if (typeof incoming.model_hits === "number") cacheStats.model_hits = incoming.model_hits;
  if (typeof incoming.model_total === "number") cacheStats.model_total = incoming.model_total;
  if (typeof incoming.encode_hits === "number") cacheStats.encode_hits = incoming.encode_hits;
  if (typeof incoming.encode_total === "number") cacheStats.encode_total = incoming.encode_total;
}

function formatModelCacheRateText() {
  if (!cacheStats.model_total) return "累计命中率 —";
  const pct = ((cacheStats.model_hits / cacheStats.model_total) * 100).toFixed(1);
  return `累计命中率 <strong>${pct}%</strong> (${cacheStats.model_hits}/${cacheStats.model_total})`;
}

function formatCacheTooltipText() {
  const mPct = cacheStats.model_total
    ? `${((cacheStats.model_hits / cacheStats.model_total) * 100).toFixed(1)}% (${cacheStats.model_hits}/${cacheStats.model_total})`
    : "暂无记录";
  const ePct = cacheStats.encode_total
    ? `${((cacheStats.encode_hits / cacheStats.encode_total) * 100).toFixed(1)}% (${cacheStats.encode_hits}/${cacheStats.encode_total})`
    : "暂无记录";
  return `模型权重热缓存累计命中率: ${mPct} · 提示词编码缓存累计命中率: ${ePct}`;
}

function formatVisibleTokenPiece(raw) {
  const s = String(raw ?? "");
  if (!s) return "∅";
  if (/^\s+$/.test(s)) {
    return s.replaceAll("\n", "↵").replaceAll("\t", "⇥").replaceAll(" ", "␣");
  }
  return s.replaceAll("\n", "↵");
}

/**
 * 从 tokenize Span 中提取纯净的用户 Query 分词切片与词表 ID（同时无缝兼容新版 query_tokens 与历史旧版 tokens）。
 */
function extractQueryTokenizerData(tokenizeSpan) {
  if (!tokenizeSpan || !tokenizeSpan.attributes) return null;
  const attrs = tokenizeSpan.attributes;
  const queryText =
    attrs.query_text ||
    activeTrace?.meta?.effective_prompt ||
    activeTrace?.meta?.prompt ||
    "";
  const family =
    attrs.tokenizer_family ||
    activeTrace?.summary?.tokenizer_family ||
    (tokenizeSpan.name?.includes("vl") ? "Qwen3-VL" : "Qwen3-4B");

  if (Array.isArray(attrs.query_tokens) && attrs.query_tokens.length > 0) {
    return {
      family,
      tokenizerClass: attrs.tokenizer_class || "Qwen2TokenizerFast",
      queryText,
      queryTokenCount: attrs.query_token_count || attrs.query_tokens.length,
      totalTokens: attrs.token_count ?? null,
      templateTokens: attrs.template_token_count ?? null,
      maxTokens: attrs.max_tokens ?? 512,
      truncated: Boolean(attrs.query_tokens_truncated),
      items: attrs.query_tokens.map((t, i) => ({
        idx: t.idx ?? i,
        id: t.id,
        text: String(t.text ?? ""),
        start: typeof t.start === "number" ? t.start : null,
        end: typeof t.end === "number" ? t.end : null,
        part: t.part || null,
      })),
    };
  }

  // 兼容旧版落盘 .trace.jsonl：剥离前导 <|im_start|>user\n 与尾部 <|im_end|>... 还原用户 Query 分词与字符偏移
  if (Array.isArray(attrs.tokens) && attrs.tokens.length > 0) {
    const rawList = attrs.tokens;
    let startIdx = 0;
    if (
      rawList[0]?.text === "<|im_start|>" &&
      (rawList[1]?.text === "user" || rawList[1]?.text === "system")
    ) {
      startIdx = rawList[2]?.text === "\n" ? 3 : 2;
    }
    const stripped = [];
    for (let i = startIdx; i < rawList.length; i++) {
      const tk = rawList[i];
      if (!tk) continue;
      const tx = String(tk.text ?? "");
      if (tx === "<|im_end|>" || tx === "<|endoftext|>" || tx.startsWith("<|im_")) {
        break;
      }
      stripped.push(tk);
    }

    let cursor = 0;
    const items = stripped.map((tk, idx) => {
      const tx = String(tk.text ?? "");
      let s = null;
      let e = null;
      if (tx && queryText && !tx.includes("\ufffd")) {
        const pos = queryText.indexOf(tx, cursor);
        if (pos !== -1 && pos <= cursor + 6) {
          s = pos;
          e = pos + tx.length;
          cursor = e;
        }
      }
      return {
        idx,
        id: tk.id,
        text: tx,
        start: s,
        end: e,
        part: null,
      };
    });

    if (items.length > 0) {
      return {
        family,
        tokenizerClass: attrs.tokenizer_class || "Qwen2TokenizerFast",
        queryText,
        queryTokenCount: items.length,
        totalTokens: attrs.token_count ?? null,
        templateTokens:
          attrs.token_count != null ? Math.max(0, attrs.token_count - items.length) : null,
        maxTokens: attrs.max_tokens ?? 512,
        truncated: Boolean(attrs.tokens_truncated),
        items,
      };
    }
  }

  return null;
}

const $ = (id) => document.getElementById(id);

function assetUrl(absPath) {
  if (!absPath) return "";
  if (absPath.startsWith("data:") || absPath.startsWith("http://") || absPath.startsWith("https://") || absPath.startsWith("/")) {
    // Allow direct asset paths in browser preview mode, otherwise convert via Tauri asset protocol
    if (absPath.startsWith("data:") || absPath.startsWith("http://") || absPath.startsWith("https://")) {
      return absPath;
    }
  }
  return convertFileSrc(absPath);
}

function fmtMs(ms) {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function fmtTimeShort(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `${hh}:${mm}`;
  const diffDays = Math.floor((now.setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  if (diffDays === 1) return "昨天";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function fmtDayGroup(ms) {
  const d = new Date(ms);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ms >= todayStart) return "今天";
  if (ms >= todayStart - 86400000) return "昨天";
  return "更早";
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(msg, isError = false) {
  const el = $("toast");
  el.textContent = translateUiString(String(msg ?? ""));
  el.className = "toast show" + (isError ? " error" : "");
  clearTimeout(el._tid);
  el._tid = setTimeout(() => {
    el.className = "toast";
  }, 3400);
}

function getActiveSession() {
  return sessions.find((s) => s.id === activeSessionId) || null;
}

async function persistSessions() {
  try {
    await invoke("save_sessions", { sessions });
  } catch (err) {
    console.error("save_sessions failed:", err);
  }
}

function summarizeTitle(prompt) {
  const clean = prompt.replace(/\s+/g, " ").trim();
  return clean.length <= 14 ? clean : clean.slice(0, 14) + "…";
}

// ==================== LEFT & RIGHT RESIZABLE SPLITTERS ====================
function initSplitters() {
  const workspace = $("workspace");
  const leftPane = $("leftPane");
  const rightPane = $("rightPane");
  const leftSplitter = $("leftSplitter");
  const rightSplitter = $("rightSplitter");
  const toggleLeftBtn = $("toggleLeftBtn");
  const toggleRightBtn = $("toggleRightBtn");

  const savedLeft = Math.max(180, Math.min(360, Number(localStorage.getItem("corse_left_w") || 240)));
  const savedRight = Math.max(300, Math.min(580, Number(localStorage.getItem("corse_right_w") || 392)));
  leftPane.dataset.expandedW = String(savedLeft);
  rightPane.dataset.expandedW = String(savedRight);
  leftPane.style.width = `${savedLeft}px`;
  rightPane.style.width = `${savedRight}px`;

  function setLeftOpen(openState) {
    leftPane.classList.toggle("collapsed", !openState);
    leftSplitter.classList.toggle("hidden", !openState);
    toggleLeftBtn.classList.toggle("active", openState);
    if (openState) {
      leftPane.style.width = `${leftPane.dataset.expandedW || savedLeft}px`;
    }
    setTimeout(() => studioApi?.syncS1Thumb(false), 320);
  }

  function setRightOpen(openState) {
    rightPane.classList.toggle("collapsed", !openState);
    rightSplitter.classList.toggle("hidden", !openState);
    toggleRightBtn.classList.toggle("active", openState);
    if (openState) {
      rightPane.style.width = `${rightPane.dataset.expandedW || savedRight}px`;
    }
    setTimeout(() => studioApi?.syncS1Thumb(false), 320);
  }

  setLeftOpen(localStorage.getItem("corse_left_collapsed") !== "1");
  setRightOpen(localStorage.getItem("corse_right_collapsed") !== "1");

  toggleLeftBtn.addEventListener("click", () => {
    const next = leftPane.classList.contains("collapsed");
    setLeftOpen(next);
    localStorage.setItem("corse_left_collapsed", next ? "0" : "1");
  });

  toggleRightBtn.addEventListener("click", () => {
    const next = rightPane.classList.contains("collapsed");
    setRightOpen(next);
    localStorage.setItem("corse_right_collapsed", next ? "0" : "1");
  });

  $("closeRightBtn").addEventListener("click", () => {
    setRightOpen(false);
    localStorage.setItem("corse_right_collapsed", "1");
  });

  // Expose helper to open right tracing pane when clicking a message's Tracing button
  window.__ensureRightPaneOpen = () => {
    if (rightPane.classList.contains("collapsed")) {
      setRightOpen(true);
      localStorage.setItem("corse_right_collapsed", "0");
    }
  };

  function bindDrag(splitter, pane, side, minW, maxW, defaultW, storageKey) {
    let dragging = false;
    let startX = 0;
    let startW = 0;

    splitter.addEventListener("pointerdown", (e) => {
      dragging = true;
      startX = e.clientX;
      startW = pane.getBoundingClientRect().width;
      splitter.classList.add("dragging");
      workspace?.classList.add("is-dragging-split");
      splitter.setPointerCapture(e.pointerId);
      document.body.style.cursor = "col-resize";
      e.preventDefault();
    });

    splitter.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const wsW = workspace.getBoundingClientRect().width;
      const otherW =
        side === "left"
          ? rightPane.classList.contains("collapsed")
            ? 0
            : rightPane.getBoundingClientRect().width
          : leftPane.classList.contains("collapsed")
          ? 0
          : leftPane.getBoundingClientRect().width;
      const maxAllowed = Math.min(maxW, Math.max(minW, wsW - otherW - 440));
      const nextW = side === "left" ? startW + dx : startW - dx;
      const clamped = Math.round(Math.max(minW, Math.min(maxAllowed, nextW)));
      pane.style.width = `${clamped}px`;
      pane.dataset.expandedW = String(clamped);
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      splitter.classList.remove("dragging");
      workspace?.classList.remove("is-dragging-split");
      try {
        splitter.releasePointerCapture(e.pointerId);
      } catch (_) {}
      document.body.style.cursor = "";
      const finalW = Math.round(pane.getBoundingClientRect().width);
      pane.dataset.expandedW = String(finalW);
      localStorage.setItem(storageKey, String(finalW));
      studioApi?.syncS1Thumb(false);
    };

    splitter.addEventListener("pointerup", endDrag);
    splitter.addEventListener("pointercancel", endDrag);
    splitter.addEventListener("dblclick", () => {
      pane.style.width = `${defaultW}px`;
      pane.dataset.expandedW = String(defaultW);
      localStorage.setItem(storageKey, String(defaultW));
      setTimeout(() => studioApi?.syncS1Thumb(false), 300);
    });
  }

  bindDrag(leftSplitter, leftPane, "left", 180, 360, 240, "corse_left_w");
  bindDrag(rightSplitter, rightPane, "right", 300, 580, 392, "corse_right_w");
}

// ==================== SCROLL EDGES & SMART AUTO-SCROLL ====================
function updateScrollBottomBtn() {
  const feed = $("chatFeed");
  const btn = $("scrollBottomBtn");
  if (!feed || !btn) return;
  const dist = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
  btn.classList.toggle("is-visible", dist > 96);
}

function initScrollEdges() {
  const bindTopEdge = (scrollId, edgeId) => {
    const sc = $(scrollId);
    const edge = $(edgeId);
    if (!sc || !edge) return;
    const sync = () => edge.classList.toggle("is-scrolled", sc.scrollTop > 4);
    sc.addEventListener("scroll", sync, { passive: true });
    sync();
  };

  bindTopEdge("sessionList", "leftScrollEdge");
  bindTopEdge("waterfallBody", "wfScrollEdge");
  bindTopEdge("s4DrawerBody", "drawerScrollEdge");

  const feed = $("chatFeed");
  if (feed) {
    feed.addEventListener("scroll", updateScrollBottomBtn, { passive: true });
  }
  $("scrollBottomBtn")?.addEventListener("click", () => {
    if (!feed) return;
    feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
  });
}

// ==================== COMPOSER POPOVERS & CONTROLS ====================
const POPOVER_IDS = [
  "aspectPopover",
  "previewPopover",
  "tunePopover",
  "quantPopover",
  "arenaModelsPopover",
  "arenaTunePopover",
  "videoResPopover",
  "videoTunePopover",
];

const POPOVER_BTN_IDS = [
  "aspectBtn",
  "previewModeBtn",
  "tuneBtn",
  "quantBtn",
  "arenaModelsBtn",
  "arenaTuneBtn",
  "videoResBtn",
  "videoTuneBtn",
];

function hasOpenPopover() {
  return POPOVER_IDS.some((id) => $(id)?.classList.contains("is-open"));
}

function closeAllPopovers() {
  POPOVER_IDS.forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.classList.remove("is-open");
    el.setAttribute("aria-hidden", "true");
  });
  POPOVER_BTN_IDS.forEach((id) => {
    $(id)?.classList.remove("open");
  });
  langApi?.close();
  updaterApi?.close();
}

function togglePopover(btnId, popId) {
  const pop = $(popId);
  if (!pop) return;
  const wasClosed = !pop.classList.contains("is-open");
  slashApi?.close();
  closeAllPopovers();
  if (wasClosed) {
    pop.classList.add("is-open");
    pop.setAttribute("aria-hidden", "false");
    $(btnId)?.classList.add("open");
  }
}

function syncComposerTopVisibility() {
  const top = $("composerTop");
  if (!top) return;
  const mode = studioApi?.getCurrentMode() || "chat";
  const hasChip =
    mode === "arena" ||
    (mode === "chat" && Boolean(cfg.ref_image)) ||
    (mode === "video" && Boolean($("videoRefChip") && !$("videoRefChip").hidden));
  top.hidden = !hasChip;
}

function setRefImage(path, strength = null) {
  cfg.ref_image = path || null;
  if (strength != null) {
    cfg.ref_strength = strength;
    $("strengthSlider").value = String(strength);
    $("strengthValLabel").textContent = Number(strength).toFixed(2);
  }
  const chip = $("refChip");
  if (cfg.ref_image) {
    $("refChipThumb").src = assetUrl(cfg.ref_image);
    $("refChipStrengthVal").textContent = Number(cfg.ref_strength).toFixed(2);
    if (chip) chip.hidden = false;
  } else {
    if (chip) chip.hidden = true;
  }
  syncComposerTopVisibility();
  saveUiSnapshot();
}

function syncComposerDisplay() {
  $("aspectBtnLabel").textContent = cfg.ratio;
  $("aspectBtnIcon").innerHTML = RATIO_SVGS[cfg.ratio] || RATIO_SVGS["1:1"];
  $("customWidthInput").value = cfg.width;
  $("customHeightInput").value = cfg.height;
  if ($("quantBtnIcon")) $("quantBtnIcon").innerHTML = renderModelBadgeHtml(cfg.model_id, "xs");
  $("quantBtnLabel").textContent = shortModelLabel(cfg.model_id, cfg.quantize);
  $("stepsValLabel").textContent = `${cfg.steps} 步`;
  if ($("tuneBtnBadge")) $("tuneBtnBadge").textContent = `${cfg.steps} 步`;
  $("strengthValLabel").textContent = Number(cfg.ref_strength).toFixed(2);
  $("refChipStrengthVal").textContent = Number(cfg.ref_strength).toFixed(2);
  saveUiSnapshot();
}

// ==================== LEFT SIDEBAR SESSION RENDERING (Keyed DOM Reconciler — 零整栏重绘/零闪烁) ====================
const sessionNodeCache = new Map(); // sessionId -> HTMLElement (持久化缓存已解码缩略图 <img> 节点)
const groupLabelCache = new Map(); // `${mode}:${groupName}` -> HTMLElement

function syncArchiveChrome() {
  const archivedCount = sessions.filter((s) => s.archived).length;
  const badge = $("archivedCountBadge");
  if (badge) badge.textContent = String(archivedCount);
  const inArchive = sidebarView === "archived";
  if ($("newSessionBtn")) $("newSessionBtn").hidden = inArchive;
  if ($("archiveViewHeader")) $("archiveViewHeader").hidden = !inArchive;
  if ($("archiveFooterBtn")) $("archiveFooterBtn").classList.toggle("active", inArchive);
  if ($("archiveFooterLabel")) $("archiveFooterLabel").textContent = inArchive ? "返回活跃对话" : "已归档";
}

function getOrCreateGroupLabelEl(cacheKey, text) {
  let el = groupLabelCache.get(cacheKey);
  if (!el) {
    el = document.createElement("div");
    el.className = "session-group-label";
    groupLabelCache.set(cacheKey, el);
  }
  if (el.textContent !== text) el.textContent = text;
  return el;
}

function createSessionRowEl(sid) {
  const row = document.createElement("div");
  row.className = "session-item";
  row.dataset.sessionId = sid;

  const thumbSlot = document.createElement("div");
  thumbSlot.className = "session-thumb";
  thumbSlot.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;

  const meta = document.createElement("div");
  meta.className = "session-meta";
  const titleEl = document.createElement("div");
  titleEl.className = "session-title";
  const subEl = document.createElement("div");
  subEl.className = "session-sub";
  meta.append(titleEl, subEl);

  const actionsEl = document.createElement("div");
  actionsEl.className = "session-row-actions";

  row.append(thumbSlot, meta, actionsEl);
  row._thumbEl = thumbSlot;
  row._titleEl = titleEl;
  row._subEl = subEl;
  row._actionsEl = actionsEl;
  row.dataset.thumbSrc = "";
  row.dataset.subKey = "";
  row.dataset.actKey = "";
  return row;
}

function patchSessionRowEl(row, s, inArchive) {
  const arenaSess = isArenaSession(s);
  const videoSess = !arenaSess && isVideoSession(s);
  row.classList.toggle("active", s.id === activeSessionId);
  row.classList.toggle("is-archived", inArchive);
  row.classList.toggle("is-arena-session", arenaSess);
  row.classList.toggle("is-video-session", videoSess);

  const timeStr = fmtTimeShort(inArchive ? s.archived_at_ms || s.updated_at_ms : s.updated_at_ms || s.created_at_ms);

  if (arenaSess) {
    const info = getSessionArenaInfo(s);
    const isLiveArena = Boolean(pendingArena && pendingArena.sessionId === s.id);
    const isArenaInterrupted =
      !isLiveArena &&
      (info.latestArena?.status === "interrupted" || info.latestArena?.status === "cancelled");

    const mosaicKey = info.srcs.length > 0 ? `arena:${info.srcs.join("|")}` : "arena:empty";
    if (row.dataset.thumbSrc !== mosaicKey) {
      row.dataset.thumbSrc = mosaicKey;
      const box = document.createElement("div");
      if (info.srcs.length >= 2) {
        const cls = info.srcs.length === 2 ? "cols-2" : "grid-4";
        box.className = `session-thumb session-thumb-mosaic ${cls}`;
        box.innerHTML = info.srcs
          .slice(0, 4)
          .map((src) => `<img src="${src}" alt="" decoding="async" />`)
          .join("");
      } else if (info.srcs.length === 1) {
        box.className = "session-thumb session-thumb-mosaic cols-1";
        box.innerHTML = `<img src="${info.srcs[0]}" alt="" decoding="async" /><span class="stm-pk-dot">PK</span>`;
      } else {
        box.className = "session-thumb is-arena-placeholder";
        box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/></svg><span class="stm-red-spark"></span>`;
      }
      row._thumbEl.replaceWith(box);
      row._thumbEl = box;
    }

    if (row._titleEl.textContent !== s.title) {
      row._titleEl.textContent = s.title;
    }

    const subState = isLiveArena
      ? `live:${info.doneCount}/${info.totalCount}`
      : isArenaInterrupted
      ? `int:${info.doneCount}/${info.totalCount}`
      : `pk:${info.totalCount}`;
    const subKey = `${timeStr}|${subState}`;
    if (row.dataset.subKey !== subKey) {
      row.dataset.subKey = subKey;
      const badgeHtml = isLiveArena
        ? `<span class="session-status-tag live">PK ${info.doneCount}/${info.totalCount}</span>`
        : isArenaInterrupted
        ? `<span class="session-status-tag">PK ${info.doneCount}/${info.totalCount}</span>`
        : `<span class="session-pk-tag">PK · ${info.totalCount}模型</span>`;
      row._subEl.innerHTML = `<span>${escapeHtml(timeStr)}</span>${badgeHtml}`;
    }
  } else if (videoSess) {
    const info = getSessionVideoInfo(s);
    const isLiveVideo = Boolean(pendingVideo && pendingVideo.sessionId === s.id);
    const isVideoInterrupted =
      !isLiveVideo &&
      (info.latestVideo?.status === "interrupted" ||
        info.latestVideo?.status === "cancelled" ||
        info.latestVideo?.status === "error");

    const vidThumbKey = info.thumbSrc
      ? `vid-img:${info.thumbSrc}`
      : info.videoPath
      ? `vid-mp4:${info.videoPath}`
      : "vid:empty";
    if (row.dataset.thumbSrc !== vidThumbKey) {
      row.dataset.thumbSrc = vidThumbKey;
      const box = document.createElement("div");
      if (info.thumbSrc) {
        box.className = "session-thumb session-thumb-video";
        box.innerHTML = `<img src="${info.thumbSrc}" alt="" decoding="async" /><span class="stv-play-badge" aria-hidden="true">▶</span>`;
      } else if (info.videoPath) {
        box.className = "session-thumb session-thumb-video";
        box.innerHTML = `<video src="${escapeHtml(assetUrl(info.videoPath))}#t=0.05" muted preload="metadata" playsinline></video><span class="stv-play-badge" aria-hidden="true">▶</span>`;
      } else {
        box.className = "session-thumb is-video-placeholder";
        box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`;
      }
      row._thumbEl.replaceWith(box);
      row._thumbEl = box;
    }

    if (row._titleEl.textContent !== s.title) {
      row._titleEl.textContent = s.title;
    }

    const livePct = isLiveVideo ? Math.max(4, Math.min(99, Number(pendingVideo?.percent) || info.pct || 4)) : 0;
    const subState = isLiveVideo
      ? `vid-live:${livePct}`
      : isVideoInterrupted
      ? "vid-int"
      : info.count > 1
      ? `vid-cnt:${info.count}`
      : info.durationSec != null
      ? `vid-dur:${Number(info.durationSec).toFixed(1)}`
      : "vid-done";
    const subKey = `${timeStr}|${subState}`;
    if (row.dataset.subKey !== subKey) {
      row.dataset.subKey = subKey;
      const badgeHtml = isLiveVideo
        ? `<span class="session-status-tag live">视频 ${livePct}%</span>`
        : isVideoInterrupted
        ? `<span class="session-status-tag">视频中断</span>`
        : info.count > 1
        ? `<span class="session-video-tag">视频 · ${info.count}条</span>`
        : info.durationSec != null
        ? `<span class="session-video-tag">视频 · ${Number(info.durationSec).toFixed(1)}s</span>`
        : `<span class="session-video-tag">视频</span>`;
      row._subEl.innerHTML = `<span>${escapeHtml(timeStr)}</span>${badgeHtml}`;
    }
  } else {
    const latestImgMsg = [...s.messages].reverse().find((m) => m.image_path || m.partial_preview_b64);
    const latestAssist = [...s.messages].reverse().find((m) => m.role === "assistant");
    const hasTrace = s.messages.some((m) => m.has_trace || m.partial_trace_path);
    const isLiveSess = Boolean(pendingGen && pendingGen.sessionId === s.id);
    const isInterrupted = !isLiveSess && (latestAssist?.status === "interrupted" || latestAssist?.status === "cancelled");
    const thumbSrc = latestImgMsg?.image_path
      ? assetUrl(latestImgMsg.image_path)
      : latestImgMsg?.partial_preview_b64 || "";

    // 仅当缩略图源真正变化时才更新 <img>，绝不销毁重建已有图片节点
    if (row.dataset.thumbSrc !== thumbSrc) {
      row.dataset.thumbSrc = thumbSrc;
      if (thumbSrc) {
        if (row._thumbEl.tagName === "IMG") {
          row._thumbEl.src = thumbSrc;
        } else {
          const img = document.createElement("img");
          img.className = "session-thumb";
          img.alt = "";
          img.decoding = "async";
          img.src = thumbSrc;
          row._thumbEl.replaceWith(img);
          row._thumbEl = img;
        }
      } else if (
        row._thumbEl.tagName === "IMG" ||
        row._thumbEl.classList.contains("session-thumb-mosaic") ||
        row._thumbEl.classList.contains("is-arena-placeholder") ||
        row._thumbEl.classList.contains("session-thumb-video") ||
        row._thumbEl.classList.contains("is-video-placeholder")
      ) {
        const placeholder = document.createElement("div");
        placeholder.className = "session-thumb";
        placeholder.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
        row._thumbEl.replaceWith(placeholder);
        row._thumbEl = placeholder;
      }
    }

    if (row._titleEl.textContent !== s.title) {
      row._titleEl.textContent = s.title;
    }

    const dimSub = latestImgMsg?.width ? `${latestImgMsg.width}×${latestImgMsg.height}` : "";
    const badgeType = isLiveSess ? "live" : isInterrupted ? "interrupted" : hasTrace ? "trace" : dimSub ? `dim:${dimSub}` : "";
    const subKey = `${timeStr}|${badgeType}`;
    if (row.dataset.subKey !== subKey) {
      row.dataset.subKey = subKey;
      const badgeHtml = isLiveSess
        ? `<span class="session-status-tag live">生成中</span>`
        : isInterrupted
        ? `<span class="session-status-tag">已中断</span>`
        : hasTrace
        ? `<span class="session-trace-tag">TRACE</span>`
        : dimSub
        ? `<span>${escapeHtml(dimSub)}</span>`
        : "";
      row._subEl.innerHTML = `<span>${escapeHtml(timeStr)}</span>${badgeHtml}`;
    }
  }

  const actKey = inArchive ? "archived" : "active";
  if (row.dataset.actKey !== actKey) {
    row.dataset.actKey = actKey;
    row._actionsEl.innerHTML = inArchive
      ? `
          <button type="button" class="session-act-btn restore" data-restore-session="${escapeHtml(s.id)}" title="恢复到活跃对话列表" aria-label="恢复对话">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>
          </button>
          <button type="button" class="session-act-btn danger" data-del-session="${escapeHtml(s.id)}" title="永久删除此记录" aria-label="删除记录">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        `
      : `
          <button type="button" class="session-act-btn" data-archive-session="${escapeHtml(s.id)}" title="归档此对话" aria-label="归档对话">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5" rx="1"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
          </button>
          <button type="button" class="session-act-btn danger" data-del-session="${escapeHtml(s.id)}" title="删除此对话记录" aria-label="删除记录">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        `;
  }
}

function renderSessionList() {
  syncArchiveChrome();
  const container = $("sessionList");
  const inArchive = sidebarView === "archived";

  // 清理已被永久删除会话的 DOM 缓存，防止内存滞留
  const liveIds = new Set(sessions.map((s) => s.id));
  for (const cachedId of sessionNodeCache.keys()) {
    if (!liveIds.has(cachedId)) sessionNodeCache.delete(cachedId);
  }

  const visible = sessions.filter((s) => Boolean(s.archived) === inArchive);
  const desiredNodes = [];

  if (!visible.length) {
    const emptyEl = getOrCreateGroupLabelEl(
      inArchive ? "__empty_archived__" : "__empty_active__",
      inArchive ? "暂无已归档对话" : "暂无活跃对话，点击上方「新对话」开始创作"
    );
    emptyEl.style.textAlign = "center";
    emptyEl.style.paddingTop = "26px";
    desiredNodes.push(emptyEl);
  } else {
    const ordered = inArchive
      ? [...visible].sort((a, b) => (b.archived_at_ms || b.updated_at_ms || 0) - (a.archived_at_ms || a.updated_at_ms || 0))
      : visible;

    const groups = new Map();
    for (const s of ordered) {
      const g = inArchive
        ? fmtDayGroup(s.archived_at_ms || s.updated_at_ms || s.created_at_ms)
        : fmtDayGroup(s.updated_at_ms || s.created_at_ms);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(s);
    }

    for (const [groupName, list] of groups.entries()) {
      const labelText = inArchive ? `归档于 ${groupName}` : groupName;
      desiredNodes.push(getOrCreateGroupLabelEl(`${inArchive ? "arch" : "act"}:${groupName}`, labelText));
      for (const s of list) {
        let row = sessionNodeCache.get(s.id);
        if (!row) {
          row = createSessionRowEl(s.id);
          sessionNodeCache.set(s.id, row);
        }
        patchSessionRowEl(row, s, inArchive);
        desiredNodes.push(row);
      }
    }
  }

  // 原地差量同步 container.children：仅移除消失节点、仅插入/调整变动位置，未变动行与缩略图零重建零闪烁
  const desiredSet = new Set(desiredNodes);
  for (const child of Array.from(container.children)) {
    if (!desiredSet.has(child)) {
      child.remove();
    }
  }
  for (let i = 0; i < desiredNodes.length; i++) {
    const target = desiredNodes[i];
    const current = container.children[i];
    if (current !== target) {
      container.insertBefore(target, current || null);
    }
  }
}

async function archiveSession(sid) {
  if (
    (isGenerating && pendingGen?.sessionId === sid) ||
    (pendingArena && pendingArena.sessionId === sid) ||
    (pendingVideo && pendingVideo.sessionId === sid)
  ) {
    showToast("正在推理中的会话暂不可归档", true);
    return;
  }
  const sess = sessions.find((s) => s.id === sid);
  if (!sess || sess.archived) return;
  sess.archived = true;
  sess.archived_at_ms = Date.now();
  await persistSessions();
  renderSessionList();
  if (activeSessionId === sid) {
    const nextActive = sessions.find((s) => !s.archived);
    activeSessionId = null;
    if (nextActive) {
      selectSession(nextActive.id, false, true);
    } else {
      setRefImage(null);
      inspectedImagePath = null;
      resetActiveTrace();
      renderChatFeed();
      studioApi?.switchMode("chat", { fromSessionSync: true });
      studioApi?.syncModeLockUI?.();
    }
  }
  showToast(`已归档「${sess.title}」，可在左下角「已归档」恢复`);
}

async function restoreSession(sid, switchToActive = false) {
  const sess = sessions.find((s) => s.id === sid);
  if (!sess || !sess.archived) return;
  sess.archived = false;
  sess.archived_at_ms = null;
  await persistSessions();

  const remainingArchived = sessions.filter((s) => s.archived).length;
  if (switchToActive || remainingArchived === 0) {
    sidebarView = "active";
  }
  renderSessionList();
  if (sidebarView === "active") {
    selectSession(sess.id, false, true);
  } else if (activeSessionId === sid) {
    renderChatFeed(false);
  }
  showToast(`已恢复「${sess.title}」到对话列表`);
}

function setSidebarView(view) {
  if (sidebarView === view) return;
  sidebarView = view;
  renderSessionList();
  const visible = sessions.filter((s) => Boolean(s.archived) === (view === "archived"));
  if (visible.length > 0 && !visible.some((s) => s.id === activeSessionId)) {
    const first = view === "archived"
      ? [...visible].sort((a, b) => (b.archived_at_ms || b.updated_at_ms || 0) - (a.archived_at_ms || a.updated_at_ms || 0))[0]
      : visible[0];
    selectSession(first.id, false, true);
  }
}

function syncActiveSessionItem(sessionId) {
  const container = $("sessionList");
  const prev = container.querySelector(".session-item.active");
  if (prev && prev.dataset.sessionId !== sessionId) {
    prev.classList.remove("active");
  }
  if (sessionId) {
    const next = container.querySelector(`.session-item[data-session-id="${CSS.escape(sessionId)}"]`);
    if (next) {
      next.classList.add("active");
    } else {
      // 兜底：若目标 DOM 节点尚未渲染则重建列表
      renderSessionList();
    }
  }
}

function patchSessionTitle(sessionId, title) {
  const item = $("sessionList")?.querySelector(`.session-item[data-session-id="${CSS.escape(sessionId)}"]`);
  const titleEl = item?.querySelector(".session-title");
  if (titleEl) {
    titleEl.textContent = title;
  }
}

function findLatestTraceKeyInSession(sess) {
  if (!sess || !Array.isArray(sess.messages)) return null;
  for (let i = sess.messages.length - 1; i >= 0; i--) {
    const m = sess.messages[i];
    if (m.role === "assistant" && m.kind === "arena" && Array.isArray(m.arena_results)) {
      for (let j = m.arena_results.length - 1; j >= 0; j--) {
        if (m.arena_results[j]?.image_path) return m.arena_results[j].image_path;
      }
    }
    const k = traceKeyForMsg(m);
    if (k) return k;
  }
  return null;
}

function selectSession(sessionId, autoAttachLatest = false, forceReload = false, syncMode = true) {
  if (!forceReload && sessionId === activeSessionId) {
    // 即使点当前会话，也要切回对应对话流展示（比如刚在视频/PK预览页）
    const curSess = getActiveSession();
    if (syncMode && studioApi && curSess) {
      if (isArenaSession(curSess) && curSess.messages.length > 0) {
        studioApi.switchMode("arena", { showConversation: true, fromSessionSync: true });
      } else if (isVideoSession(curSess) && curSess.messages.length > 0) {
        studioApi.switchMode("video", { showConversation: true, fromSessionSync: true });
      } else if (curSess.session_kind === "video" && curSess.messages.length === 0) {
        studioApi.switchMode("video", { fromSessionSync: true });
      } else if (curSess.session_kind === "arena" && curSess.messages.length === 0) {
        studioApi.switchMode("arena", { fromSessionSync: true });
      } else if (studioApi.getCurrentMode() !== "chat") {
        studioApi.switchMode("chat", { fromSessionSync: true });
      }
      studioApi.syncModeLockUI?.();
    }
    return;
  }
  stopStepReplay();
  activeSessionId = sessionId;
  saveUiSnapshot();
  syncActiveSessionItem(sessionId);
  renderChatFeed();

  const sess = getActiveSession();
  if (!sess) {
    inspectingLive = false;
    setRefImage(null);
    resetActiveTrace();
    studioApi?.syncModeLockUI?.();
    return;
  }

  if (syncMode && studioApi) {
    if (isArenaSession(sess) && sess.messages.length > 0) {
      studioApi.switchMode("arena", { showConversation: true, fromSessionSync: true });
    } else if (sess.session_kind === "arena" && sess.messages.length === 0) {
      studioApi.switchMode("arena", { fromSessionSync: true });
    } else if (isVideoSession(sess) && sess.messages.length > 0) {
      studioApi.switchMode("video", { showConversation: true, fromSessionSync: true });
    } else if (sess.session_kind === "video" && sess.messages.length === 0) {
      studioApi.switchMode("video", { fromSessionSync: true });
    } else {
      studioApi.switchMode("chat", { fromSessionSync: true });
    }
    studioApi.syncModeLockUI?.();
  }

  const latestImgMsg = [...sess.messages].reverse().find((m) => m.image_path);
  if (autoAttachLatest && !isArenaSession(sess) && !isVideoSession(sess) && latestImgMsg?.image_path) {
    setRefImage(latestImgMsg.image_path);
  } else if (!sess.messages.length || isArenaSession(sess) || isVideoSession(sess)) {
    setRefImage(null);
  }

  // 若该会话正有实时渲染进行中，切回时直接接管实时 liveTrace，绝不丢失任何 Span
  if (pendingGen && pendingGen.sessionId === sess.id && liveTrace) {
    inspectSeq++;
    inspectingLive = true;
    inspectedImagePath = pendingGen.partialTracePath || "__live__";
    activeTrace = liveTrace;
    renderTracingPanel();
    return;
  }

  const traceKey = findLatestTraceKeyInSession(sess);
  if (traceKey) {
    inspectMessageTrace(traceKey, false);
  } else {
    inspectingLive = false;
    inspectedImagePath = null;
    resetActiveTrace();
  }
}

function createNewSession() {
  if (isGenerating || pendingArena || pendingVideo) {
    showToast("请先等待或停止当前推理任务", true);
    return;
  }
  const curMode = studioApi?.getCurrentMode() || "chat";
  const stayArena = curMode === "arena";
  const stayVideo = curMode === "video";
  sidebarView = "active";
  const targetKind = stayArena ? "arena" : stayVideo ? "video" : null;
  const targetTitle = stayArena ? "新模型 PK" : stayVideo ? "新视频创作" : "新对话";
  const existingEmpty = sessions.find((s) => !s.archived && s.messages.length === 0);
  if (existingEmpty) {
    existingEmpty.session_kind = targetKind;
    existingEmpty.title = targetTitle;
    renderSessionList();
    selectSession(existingEmpty.id, false, true, false);
    setRefImage(null);
    studioApi?.switchMode(stayArena ? "arena" : stayVideo ? "video" : "chat", { fromSessionSync: true });
    studioApi?.syncModeLockUI?.();
    $("promptInput").focus();
    return;
  }
  const now = Date.now();
  const s = {
    id: `sess_${now}`,
    title: targetTitle,
    created_at_ms: now,
    updated_at_ms: now,
    messages: [],
    session_kind: targetKind,
    archived: false,
    archived_at_ms: null,
  };
  sessions.unshift(s);
  activeSessionId = s.id;
  setRefImage(null);
  inspectedImagePath = null;
  resetActiveTrace();
  renderSessionList();
  renderChatFeed();
  studioApi?.switchMode(stayArena ? "arena" : stayVideo ? "video" : "chat", { fromSessionSync: true });
  studioApi?.syncModeLockUI?.();
  $("promptInput").focus();
}

// ==================== CENTER PURE CHAT STREAM RENDERING ====================
function stopStepReplay() {
  const prevMsgId = replayState.msgId;
  if (replayState.timerId) {
    clearInterval(replayState.timerId);
    replayState = { msgId: null, timerId: null };
  }
  if (prevMsgId) {
    const btn = $("chatFeed")?.querySelector(`[data-replay-msg="${CSS.escape(prevMsgId)}"]`);
    if (btn) btn.textContent = "▶ 播放演化";
  }
}

function buildDenoiseStripHtml(msg, frames) {
  if (!frames || !frames.length) return "";
  const activePreviewLabel = msg._previewFrameLabel || null;
  return `
    <div class="denoise-strip" data-strip-msg="${escapeHtml(msg.id)}">
      <div class="denoise-head">
        <span class="denoise-title">去噪过程 · ${frames.length} 帧</span>
        <button type="button" class="btn-play-steps" data-replay-msg="${escapeHtml(msg.id)}">
          ${replayState.msgId === msg.id ? "⏸ 暂停" : "▶ 播放演化"}
        </button>
      </div>
      <div class="denoise-frames">
        ${frames
          .map((f, idx) => {
            const isSel = activePreviewLabel
              ? activePreviewLabel === f.label
              : idx === frames.length - 1;
            return `
              <button type="button" class="step-thumb-btn ${isSel ? "active" : ""}" data-step-msg="${escapeHtml(
                msg.id
              )}" data-step-idx="${idx}" title="${escapeHtml(f.title)}">
                <img src="${f.preview_b64}" alt="${escapeHtml(f.label)}" decoding="async" />
                <span>${escapeHtml(f.label)}</span>
              </button>
            `;
          })
          .join("")}
      </div>
    </div>
  `;
}

// 局部更新中栏 Trace 状态与去噪胶片条，绝不重建已有成图 <img> 节点
function patchChatFeedTraceUI(imagePath) {
  const feed = $("chatFeed");
  if (!feed) return;
  const sess = getActiveSession();
  if (!sess) return;

  feed.querySelectorAll(".msg-trace-bar").forEach((bar) => {
    const barPath = bar.dataset.inspectPath || "";
    const isNow = Boolean(inspectedImagePath && barPath === inspectedImagePath);
    bar.classList.toggle("inspecting", isNow);
    const statusEl = bar.querySelector(".msg-trace-status");
    if (statusEl) {
      statusEl.innerHTML = isNow
        ? `<span class="active-red-dot"></span><span>右侧检视中</span>`
        : `<span>查看 Tracing</span>`;
    }
  });

  // 同步多模型 PK 卡片内的 Tracing 图标高亮与 Tooltip，零重建 <img>
  feed.querySelectorAll(".arena-cell-trace-btn[data-arena-trace-path]").forEach((btn) => {
    const p = btn.dataset.arenaTracePath || "";
    const isNow = Boolean(inspectedImagePath && p === inspectedImagePath);
    btn.classList.toggle("inspecting", isNow);
    btn.dataset.tip = isNow ? "右侧 TRACING 检视中" : "查看 Tracing 瀑布图";
    const cell = btn.closest(".arena-cell");
    if (cell) cell.classList.toggle("is-inspecting", isNow);
  });

  if (!imagePath) return;
  const cached = traceCache.get(imagePath);
  const frames = cached?.stepFrames || [];
  if (!frames.length) return;

  for (const msg of sess.messages) {
    if (msg.role !== "assistant" || traceKeyForMsg(msg) !== imagePath) continue;
    const card = feed.querySelector(`.msg-ai-card[data-msg-id="${CSS.escape(msg.id)}"]`);
    if (!card || card.querySelector(".denoise-strip")) continue;
    const traceBar = card.querySelector(".msg-trace-bar");
    if (traceBar) {
      traceBar.insertAdjacentHTML("beforebegin", buildDenoiseStripHtml(msg, frames));
    }
  }
}

// 局部切换单步潜空间预览，绝不重建整条对话流 DOM
function patchMessageStepPreview(msg) {
  const card = $("chatFeed")?.querySelector(`.msg-ai-card[data-msg-id="${CSS.escape(msg.id)}"]`);
  if (!card) return;
  const img = card.querySelector(".msg-image");
  const displaySrc = msg._previewFrameSrc || (msg.image_path ? assetUrl(msg.image_path) : msg.partial_preview_b64 || "");
  if (img && displaySrc && img.getAttribute("src") !== displaySrc) {
    img.src = displaySrc;
  }

  const wrap = card.querySelector(".msg-image-wrap");
  if (wrap) {
    let pill = wrap.querySelector(".live-overlay-pill");
    let backBtn = wrap.querySelector(".preview-back-btn");
    if (msg._previewFrameLabel) {
      if (!pill) {
        pill = document.createElement("div");
        pill.className = "live-overlay-pill";
        wrap.appendChild(pill);
      }
      pill.innerHTML = `<span class="dot"></span><span>预览 ${escapeHtml(msg._previewFrameLabel)}</span>`;
      if (!backBtn) {
        backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "preview-back-btn";
        backBtn.dataset.resetPreview = msg.id;
        backBtn.textContent = msg.image_path ? "返回成片" : "返回最后帧";
        wrap.appendChild(backBtn);
      }
    } else {
      pill?.remove();
      backBtn?.remove();
    }
  }

  const tKey = traceKeyForMsg(msg);
  const cached = tKey ? traceCache.get(tKey) : null;
  const frames = cached?.stepFrames || [];
  const label = msg._previewFrameLabel || null;
  card.querySelectorAll(".step-thumb-btn").forEach((btn, idx) => {
    const f = frames[idx];
    const isSel = label ? f?.label === label : idx === frames.length - 1;
    btn.classList.toggle("active", isSel);
  });

  const replayBtn = card.querySelector(`[data-replay-msg="${CSS.escape(msg.id)}"]`);
  if (replayBtn) {
    replayBtn.textContent = replayState.msgId === msg.id ? "⏸ 暂停" : "▶ 播放演化";
  }
}

// 局部高亮右侧瀑布树选中行并刷新底部检视器，避免重绘整个右侧面板
function syncSelectedSpanRow() {
  const body = $("waterfallBody");
  if (body) {
    const prev = body.querySelector(".wf-row.selected");
    if (prev && prev.dataset.spanId !== activeTrace.selectedSpanId) {
      prev.classList.remove("selected");
    }
    if (activeTrace.selectedSpanId) {
      const next = body.querySelector(`.wf-row[data-span-id="${CSS.escape(activeTrace.selectedSpanId)}"]`);
      next?.classList.add("selected");
    }
  }
  const selSp = activeTrace.selectedSpanId ? activeTrace.spans.get(activeTrace.selectedSpanId) : null;
  if (selSp?.kind === "tokenize" && !tokenDetailExpanded) {
    tokenDetailExpanded = true;
    renderTracingPanel();
    return;
  }
  renderSpanInspector(activeTrace.selectedSpanId);
}

function computePlaceholderBoxSize(w, h) {
  const rw = Math.max(256, Number(w) || 1024);
  const rh = Math.max(256, Number(h) || 1024);
  const scale = Math.min(376 / rw, 340 / rh);
  return {
    width: Math.max(240, Math.round(rw * scale)),
    height: Math.max(220, Math.round(rh * scale)),
  };
}

function getLivePlaceholderCopy(p) {
  const elapsedSec = ((Date.now() - p.startMs) / 1000).toFixed(1);
  const total = p.totalSteps || p.steps || 9;
  if (p.percent >= 95) {
    return {
      phaseTag: "VAE DECODE",
      stepHeadline: "VAE 像素解码",
      subHint: `正在将潜空间还原为 ${p.width}×${p.height} 高清成图 · ${elapsedSec}s`,
    };
  }
  if (p.stepDone > 0) {
    return {
      phaseTag: "DIFFUSION",
      stepHeadline: `Step ${p.stepDone} / ${total}`,
      subHint: `Apple MLX 扩散采样中 · 已耗时 ${elapsedSec}s`,
    };
  }
  const st = p.statusText || "";
  if (st.includes("加载")) {
    return { phaseTag: "MODEL LOAD", stepHeadline: "加载模型权重", subHint: `正在加载至本地显存 · ${elapsedSec}s` };
  }
  if (st.includes("上下文")) {
    return { phaseTag: "CONTEXT", stepHeadline: "融合多轮上下文", subHint: `正在解析关联语义描述 · ${elapsedSec}s` };
  }
  if (st.includes("分词") || st.includes("编码")) {
    return { phaseTag: "ENCODING", stepHeadline: "编码提示词", subHint: `正在计算文本语义向量 · ${elapsedSec}s` };
  }
  return {
    phaseTag: "INITIALIZING",
    stepHeadline: "初始化潜空间",
    subHint: `正在准备 ${p.width}×${p.height} 扩散画布 · ${elapsedSec}s`,
  };
}

function buildLiveViewportInnerHtml(p) {
  const copy = getLivePlaceholderCopy(p);
  const pct = Math.max(3, Math.min(100, Number(p.percent) || 3));
  if (p.currentPreview) {
    return `
      <div class="live-preview-stage" id="livePreviewStage">
        <img class="msg-image" id="livePreviewImg" src="${p.currentPreview}" alt="实时去噪预览" />
        <div class="live-overlay-pill"><span class="dot"></span><span id="liveBadgeText">${escapeHtml(p.badgeText || "LIVE 推理中")}</span></div>
        <div class="gbp-hud gbp-hud-overlay">
          <div class="gbp-hud-row">
            <span class="gbp-hud-status" id="liveStatusText">${escapeHtml(p.statusText)}</span>
            <span class="gbp-hud-pct mono-val" id="livePctText">${pct}%</span>
          </div>
          <div class="gbp-track">
            <div class="gbp-fill" id="liveProgressFill" style="width:${pct}%"></div>
          </div>
        </div>
      </div>
    `;
  }
  const box = computePlaceholderBoxSize(p.width, p.height);
  return `
    <div class="gen-breath-placeholder" id="liveBreathPlaceholder" style="width:${box.width}px;height:${box.height}px;">
      <div class="gbp-grid" aria-hidden="true"></div>
      <div class="gbp-aura" aria-hidden="true"></div>
      <div class="gbp-sweep" aria-hidden="true"></div>
      <div class="gbp-top">
        <span class="gbp-chip mono-val"><span class="gbp-live-dot"></span><span id="livePhaseTag">${escapeHtml(copy.phaseTag)}</span></span>
        <span class="gbp-dim mono-val">${p.width}×${p.height} · ${p.quantize}-bit</span>
      </div>
      <div class="gbp-core">
        <div class="gbp-rings" aria-hidden="true">
          <span class="gbp-ring outer"></span>
          <span class="gbp-ring mid"></span>
          <span class="gbp-core-dot"></span>
        </div>
        <div class="gbp-step mono-val" id="liveStepHeadline">${escapeHtml(copy.stepHeadline)}</div>
        <div class="gbp-sub" id="liveSubHint">${escapeHtml(copy.subHint)}</div>
      </div>
      <div class="gbp-hud">
        <div class="gbp-hud-row">
          <span class="gbp-hud-status" id="liveStatusText">${escapeHtml(p.statusText)}</span>
          <span class="gbp-hud-pct mono-val" id="livePctText">${pct}%</span>
        </div>
        <div class="gbp-track">
          <div class="gbp-fill" id="liveProgressFill" style="width:${pct}%"></div>
        </div>
      </div>
    </div>
  `;
}

// 原地差量更新实时生图卡片：切步与状态刷新绝不重建占位符 DOM，确保呼吸动画 60fps 丝滑连贯、零闪烁
function patchLiveGenCard() {
  if (!pendingGen || activeSessionId !== pendingGen.sessionId) return;
  const card = $("liveGenCard");
  if (!card) {
    renderChatFeed(true);
    return;
  }
  const p = pendingGen;
  const pct = Math.max(3, Math.min(100, Number(p.percent) || 3));
  const elapsedStr = ((Date.now() - p.startMs) / 1000).toFixed(1);
  const elapsedEl = $("liveElapsedLabel");
  if (elapsedEl) elapsedEl.textContent = `${elapsedStr}s`;

  const wrap = $("liveImageWrap");
  const hasPreviewDom = Boolean($("livePreviewStage"));
  const wantsPreview = Boolean(p.currentPreview);
  if (wrap && hasPreviewDom !== wantsPreview) {
    wrap.innerHTML = buildLiveViewportInnerHtml(p);
  } else if (wantsPreview) {
    const img = $("livePreviewImg");
    if (img && img.getAttribute("src") !== p.currentPreview) img.src = p.currentPreview;
    const badge = $("liveBadgeText");
    if (badge) badge.textContent = p.badgeText || "LIVE 推理中";
  } else {
    const copy = getLivePlaceholderCopy(p);
    const phaseEl = $("livePhaseTag");
    if (phaseEl && phaseEl.textContent !== copy.phaseTag) phaseEl.textContent = copy.phaseTag;
    const headEl = $("liveStepHeadline");
    if (headEl && headEl.textContent !== copy.stepHeadline) headEl.textContent = copy.stepHeadline;
    const subEl = $("liveSubHint");
    if (subEl) subEl.textContent = copy.subHint;
  }

  const stEl = $("liveStatusText");
  if (stEl && stEl.textContent !== p.statusText) stEl.textContent = p.statusText;
  const pctEl = $("livePctText");
  if (pctEl) pctEl.textContent = `${pct}%`;
  const fillEl = $("liveProgressFill");
  if (fillEl) fillEl.style.width = `${pct}%`;

  // 增量追加实时去噪缩略帧，不重建已有缩略图 <img>
  if (p.stepFrames.length > 0) {
    let strip = $("liveDenoiseStrip");
    if (!strip) {
      strip = document.createElement("div");
      strip.className = "denoise-strip";
      strip.id = "liveDenoiseStrip";
      strip.innerHTML = `<div class="denoise-head"><span class="denoise-title" id="liveDenoiseTitle"></span></div><div class="denoise-frames" id="liveDenoiseFrames"></div>`;
      card.appendChild(strip);
    }
    const titleEl = $("liveDenoiseTitle");
    if (titleEl) titleEl.textContent = `去噪过程 · 已捕获 ${p.stepFrames.length} 帧`;
    const framesBox = $("liveDenoiseFrames");
    if (framesBox) {
      for (let i = framesBox.children.length; i < p.stepFrames.length; i++) {
        const f = p.stepFrames[i];
        const cell = document.createElement("div");
        cell.className = "step-thumb-btn";
        cell.innerHTML = `<img src="${f.preview_b64}" alt="${escapeHtml(f.label)}" /><span>${escapeHtml(f.label)}</span>`;
        framesBox.appendChild(cell);
      }
      Array.from(framesBox.children).forEach((el, idx) => {
        el.classList.toggle("active", idx === p.stepFrames.length - 1);
      });
    }
  }
}

function buildArenaCellInnerHtml(msgId, item, fastestModelId, revealFresh = false) {
  const vis = getModelVisual(item.model_id);
  const meta = modelCatalog.find((m) => m.id === item.model_id);
  const title = vis.title || item.model_name || meta?.name || item.model_id;
  const pct = Math.max(4, Math.min(100, Number(item.stopped_percent ?? item._percent) || 4));
  const isRunning = item.status === "running";
  const isDone = item.status === "done";
  const isFastest = Boolean(isDone && fastestModelId && fastestModelId === item.model_id);
  const isInspecting = Boolean(inspectedImagePath && item.image_path && inspectedImagePath === item.image_path);

  let badgeText = "排队中";
  let badgeCls = "arena-cell-badge mono-val";
  if (isRunning) {
    badgeText = `推理中 ${pct}%`;
    badgeCls += " is-running";
  } else if (isDone) {
    badgeText = `${item.elapsed_sec ?? "—"}s${item.steps ? ` · ${item.steps} 步` : ""}`;
    badgeCls += " is-done";
  } else if (item.status === "cancelled" || item.status === "interrupted") {
    badgeText = "已中断";
    badgeCls += " is-warn";
  } else if (item.status === "failed") {
    badgeText = "未完成";
    badgeCls += " is-warn";
  }

  const displaySrc = item.image_path ? assetUrl(item.image_path) : item.partial_preview_b64 || "";
  let stageHtml = "";
  if (displaySrc) {
    const revCls = revealFresh ? " reveal-sharp" : "";
    stageHtml = `
      <img class="arena-cell-img${revCls}" src="${displaySrc}" alt="${escapeHtml(title)}" decoding="async" data-arena-cell-zoom="${escapeHtml(msgId)}|${escapeHtml(item.model_id)}" />
      ${
        isRunning
          ? `<div class="gbp-hud gbp-hud-overlay">
               <div class="gbp-hud-row">
                 <span class="gbp-hud-status">${escapeHtml(item.badge_text || "正在采样...")}</span>
                 <span class="gbp-hud-pct mono-val">${pct}%</span>
               </div>
               <div class="gbp-track"><div class="gbp-fill" style="width:${pct}%"></div></div>
             </div>`
          : ""
      }
    `;
  } else if (isRunning) {
    const stepLine =
      item._step && item._total_steps
        ? `Step ${item._step} / ${item._total_steps}`
        : "加载模型权重中";
    const subLine = item._elapsed
      ? `Apple MLX 串行推理中 · ${item._elapsed}s`
      : "32GB 显存安全调度中...";
    stageHtml = `
      <div class="gen-breath-placeholder arena-breath-placeholder">
        <div class="gbp-grid" aria-hidden="true"></div>
        <div class="gbp-aura" aria-hidden="true"></div>
        <div class="gbp-sweep" aria-hidden="true"></div>
        <div class="gbp-top">
          <span class="gbp-chip mono-val"><span class="gbp-live-dot"></span><span>PK DIFFUSION</span></span>
          <span class="gbp-dim mono-val">${escapeHtml(meta?.quant_label || "MLX")}</span>
        </div>
        <div class="gbp-core">
          <div class="gbp-rings" aria-hidden="true">
            <span class="gbp-ring outer"></span>
            <span class="gbp-ring mid"></span>
            <span class="gbp-core-dot"></span>
          </div>
          <div class="gbp-step mono-val">${escapeHtml(stepLine)}</div>
          <div class="gbp-sub">${escapeHtml(subLine)}</div>
        </div>
        <div class="gbp-hud">
          <div class="gbp-hud-row">
            <span class="gbp-hud-status">${escapeHtml(item.badge_text || "正在采样...")}</span>
            <span class="gbp-hud-pct mono-val">${pct}%</span>
          </div>
          <div class="gbp-track"><div class="gbp-fill" style="width:${pct}%"></div></div>
        </div>
      </div>
    `;
  } else {
    const isCellIncomplete =
      item.status === "failed" || item.status === "cancelled" || item.status === "interrupted";
    const emptyText =
      item.status === "failed"
        ? item.badge_text || "此模型未完成本次同题对比"
        : item.status === "cancelled" || item.status === "interrupted"
        ? item.badge_text || "已手动停止或前序中断"
        : "排队等待 32GB 显存串行切换...";
    const cellRetryBtn = isCellIncomplete
      ? `<button type="button" class="rec-action-btn rec-btn-xs" data-retry-arena-cell="${escapeHtml(msgId)}|${escapeHtml(item.model_id)}">↻ 单独补跑</button>`
      : "";
    stageHtml = `<div class="arena-cell-empty"><span>${escapeHtml(emptyText)}</span>${cellRetryBtn}</div>`;
  }

  const metricParts = [];
  if (isDone) {
    if (item.peak_mem_gb != null) metricParts.push(`峰值 ${item.peak_mem_gb} GB`);
    if (item.ttft_ms != null) metricParts.push(`TTFT ${fmtMs(item.ttft_ms)}`);
  } else if (isRunning) {
    metricParts.push(item._elapsed ? `已耗时 ${item._elapsed}s` : "加载权重中");
    if (item.peak_mem_gb != null) metricParts.push(`${item.peak_mem_gb} GB`);
  } else {
    metricParts.push(meta ? `${meta.quant_label} · 推荐 ${meta.default_steps} 步` : "等待中");
  }

  const cellKey = `${escapeHtml(msgId)}|${escapeHtml(item.model_id)}`;
  const readyImg = Boolean(item.image_path);

  return `
    <div class="arena-cell-head">
      <div class="arena-cell-brand">
        ${renderModelBadgeHtml(item.model_id, "sm")}
        <span class="arena-cell-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
        ${isFastest ? `<span class="arena-fastest-pill">最快</span>` : ""}
      </div>
      <span class="${badgeCls}">${escapeHtml(badgeText)}</span>
    </div>
    <div class="arena-cell-stage">${stageHtml}</div>
    <div class="arena-cell-foot">
      <span class="arena-cell-metrics mono-val" title="${escapeHtml(metricParts.join(" · "))}">${escapeHtml(metricParts.join(" · "))}</span>
      <div class="arena-cell-actions">
        <button type="button" class="btn-icon-action btn-icon-xs arena-cell-trace-btn ${isInspecting ? "inspecting" : ""}" data-arena-cell-trace="${cellKey}" data-arena-trace-path="${escapeHtml(item.image_path || "")}" data-tip="${isInspecting ? "右侧 TRACING 检视中" : "查看 Tracing 瀑布图"}" aria-label="查看 Tracing" ${readyImg ? "" : "disabled"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
        </button>
        <button type="button" class="btn-icon-action btn-icon-xs" data-arena-cell-zoom="${cellKey}" data-tip="全屏放大对比" aria-label="全屏放大" ${readyImg ? "" : "disabled"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
        </button>
        <button type="button" class="btn-icon-action btn-icon-xs" data-arena-cell-edit="${cellKey}" data-tip="引用此图继续单图修改" aria-label="引用修改" ${readyImg ? "" : "disabled"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </button>
        <button type="button" class="btn-icon-action btn-icon-xs" data-arena-cell-video="${cellKey}" data-tip="以此图为首帧转视频" aria-label="转视频" ${readyImg ? "" : "disabled"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
        </button>
        <button type="button" class="btn-icon-action btn-icon-xs" data-arena-cell-finder="${cellKey}" data-tip="在访达中显示" aria-label="访达显示" ${readyImg ? "" : "disabled"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
        </button>
      </div>
    </div>
  `;
}

function findFastestArenaModelId(results) {
  const doneList = (results || []).filter((r) => r.status === "done" && r.elapsed_sec != null);
  if (doneList.length < 2) return null;
  doneList.sort((a, b) => Number(a.elapsed_sec) - Number(b.elapsed_sec));
  return doneList[0].model_id;
}

function buildArenaMessageCardHtml(msg) {
  const results = Array.isArray(msg.arena_results) ? msg.arena_results : [];
  const total = results.length || (msg.arena_models?.length || 0);
  const doneCount = results.filter((r) => r.status === "done").length;
  const incompleteItems = results.filter((r) => r.status !== "done");
  const incompleteCount = incompleteItems.length;
  const isLive = Boolean(pendingArena && pendingArena.msgId === msg.id);
  const fastestId = findFastestArenaModelId(results);

  const stackedLogos = results
    .slice(0, 4)
    .map((r) => renderModelBadgeHtml(r.model_id, "xs"))
    .join("");

  const metaParts = [
    `${total} 款模型同题横评`,
    msg.width && msg.height ? `${msg.width}×${msg.height}` : null,
    msg.seed != null ? `共享 Seed ${msg.seed}` : "随机同步 Seed",
  ].filter(Boolean);

  const rightStatus = isLive
    ? `<span class="arena-msg-live-pill mono-val" id="liveArenaHeadStatus"><span class="gbp-live-dot"></span><span>PK ${doneCount}/${total} · <span id="liveArenaElapsed">${((Date.now() - pendingArena.startMs) / 1000).toFixed(1)}s</span></span></span>`
    : `<span class="arena-msg-done-pill ${incompleteCount > 0 ? "is-partial" : ""} mono-val">${doneCount}/${total} 完成${msg.elapsed_sec != null ? ` · ${msg.elapsed_sec}s` : ""}</span>`;

  let recoveryBarHtml = "";
  if (!isLive && incompleteCount > 0) {
    const firstErr = incompleteItems.find((r) => r.status === "failed" && r.badge_text)?.badge_text || "";
    const diag = firstErr ? diagnoseFaultReason(firstErr, "error", "arena") : null;
    const recTitle =
      doneCount === 0
        ? `本轮 ${total} 款模型均未完成`
        : `有 ${incompleteCount} 款模型未完成本轮对比`;
    const recSub =
      diag?.detail
        ? `${diag.detail} · ${diag.hint}`
        : doneCount > 0
        ? "可仅补跑未完成的模型（保留已出图结果），或删掉本轮回填提示词重新选择。"
        : "可原地重新运行本轮对比，或删掉此轮回填提示词重新调整参数或切换模式。";

    recoveryBarHtml = `
      <div class="arena-recovery-bar">
        <div class="arb-copy">
          <div class="arb-title">${escapeHtml(recTitle)}</div>
          <div class="arb-sub">${escapeHtml(recSub)}</div>
        </div>
        <div class="arb-actions">
          ${
            doneCount > 0
              ? `<button type="button" class="rec-action-btn rec-btn-primary" data-retry-arena-failed="${escapeHtml(msg.id)}">↻ 仅补跑未完成 (${incompleteCount})</button>
                 <button type="button" class="rec-action-btn" data-retry-arena-inplace="${escapeHtml(msg.id)}">全部重跑</button>`
              : `<button type="button" class="rec-action-btn rec-btn-primary" data-retry-arena-inplace="${escapeHtml(msg.id)}">↻ 原地重试本轮</button>`
          }
          ${diag ? buildSmartRecoveryBtnHtml(diag.smartAction) : ""}
          <button type="button" class="rec-action-btn rec-btn-ghost" data-discard-turn="${escapeHtml(msg.id)}">⌫ 删掉此轮，回填重来</button>
        </div>
      </div>
    `;
  }

  return `
    <article class="msg-arena-card ${isLive ? "is-live" : ""}" data-msg-id="${escapeHtml(msg.id)}" data-arena-msg="1">
      <div class="arena-msg-head">
        <div class="arena-msg-head-left">
          <span class="arena-pk-badge mono-val">PK</span>
          <span class="arena-msg-logos">${stackedLogos}</span>
          <span class="arena-msg-meta mono-val" data-arena-head-meta="${escapeHtml(msg.id)}">${escapeHtml(metaParts.join(" · "))}</span>
        </div>
        <div class="arena-msg-head-right">
          ${rightStatus}
          ${
            !isLive
              ? `<button type="button" class="btn-icon-action" data-retry-arena-msg="${escapeHtml(msg.id)}" data-tip="${incompleteCount > 0 ? "原地重新运行本轮 PK" : "按同题模型再 PK 一次"}" aria-label="再 PK 一次">
                   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                 </button>
                 ${
                   incompleteCount > 0
                     ? `<button type="button" class="btn-icon-action" data-discard-turn="${escapeHtml(msg.id)}" data-tip="删掉此轮并回填提示词" aria-label="删掉此轮">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                        </button>`
                     : ""
                 }`
              : ""
          }
        </div>
      </div>

      ${recoveryBarHtml}

      <div class="arena-msg-grid">
        ${results
          .map((item) => {
            const isInspecting = Boolean(inspectedImagePath && item.image_path && inspectedImagePath === item.image_path);
            return `<div class="arena-cell ${item.status === "running" ? "is-running" : ""} ${item.status === "done" ? "is-done" : ""} ${isInspecting ? "is-inspecting" : ""}" data-arena-cell="${escapeHtml(msg.id)}:${escapeHtml(item.model_id)}">${buildArenaCellInnerHtml(msg.id, item, fastestId, false)}</div>`;
          })
          .join("")}
      </div>
    </article>
  `;
}

// 原地局部刷新单个 PK 模型格子，绝不销毁重建同一轮中已完成的兄弟模型图片 <img>
function patchArenaMessageCell(sessionId, msgId, modelId, revealFresh = false) {
  if (activeSessionId !== sessionId) return;
  const sess = getActiveSession();
  const msg = sess?.messages.find((m) => m.id === msgId);
  if (!msg || !Array.isArray(msg.arena_results)) return;
  const item = msg.arena_results.find((r) => r.model_id === modelId);
  if (!item) return;

  const cell = $("stageChat")?.querySelector(
    `.arena-cell[data-arena-cell="${CSS.escape(`${msgId}:${modelId}`)}"]`
  );
  if (!cell) {
    renderChatFeed(false);
    return;
  }

  const fastestId = findFastestArenaModelId(msg.arena_results);
  const isInspecting = Boolean(inspectedImagePath && item.image_path && inspectedImagePath === item.image_path);
  cell.classList.toggle("is-running", item.status === "running");
  cell.classList.toggle("is-done", item.status === "done");
  cell.classList.toggle("is-inspecting", isInspecting);
  cell.innerHTML = buildArenaCellInnerHtml(msgId, item, fastestId, revealFresh);

  // 同步更新卡片头部的完成进度
  const doneCount = msg.arena_results.filter((r) => r.status === "done").length;
  const total = msg.arena_results.length;
  const headStatus = $("liveArenaHeadStatus");
  if (headStatus && pendingArena && pendingArena.msgId === msgId) {
    const elSec = ((Date.now() - pendingArena.startMs) / 1000).toFixed(1);
    headStatus.innerHTML = `<span class="gbp-live-dot"></span><span>PK ${doneCount}/${total} · <span id="liveArenaElapsed">${elSec}s</span></span>`;
  }
}

function patchArenaMessageHead(sessionId, msgId) {
  if (activeSessionId !== sessionId) return;
  const sess = getActiveSession();
  const msg = sess?.messages.find((m) => m.id === msgId);
  if (!msg) return;
  const card = $("stageChat")?.querySelector(`.msg-arena-card[data-msg-id="${CSS.escape(msgId)}"]`);
  if (!card) return;
  const metaEl = card.querySelector(`[data-arena-head-meta="${CSS.escape(msgId)}"]`);
  if (metaEl) {
    const total = msg.arena_results?.length || msg.arena_models?.length || 0;
    const parts = [
      `${total} 款模型同题横评`,
      msg.width && msg.height ? `${msg.width}×${msg.height}` : null,
      msg.seed != null ? `共享 Seed ${msg.seed}` : "随机同步 Seed",
    ].filter(Boolean);
    metaEl.textContent = parts.join(" · ");
  }
}

function buildVideoPhaseStripHtml(activePhaseId, completedAll = false) {
  const activeIdx = VIDEO_PHASES_META.findIndex((p) => p.id === activePhaseId);
  return `
    <div class="video-phase-strip video-msg-phases">
      ${VIDEO_PHASES_META.map((p, idx) => {
        const cls =
          completedAll || (activeIdx >= 0 && idx < activeIdx)
            ? "done"
            : idx === activeIdx
            ? "active"
            : "";
        return `<span class="video-phase-pill ${cls}" data-live-vphase="${escapeHtml(p.id)}">${escapeHtml(p.label)}</span>`;
      }).join("")}
    </div>
  `;
}

function buildVideoMessageCardHtml(msg) {
  const isLive = Boolean(pendingVideo && pendingVideo.msgId === msg.id);
  const isDone = msg.status === "done" && Boolean(msg.video_path);
  const isIncomplete = !isLive && !isDone;
  const pct = isLive
    ? Math.max(4, Math.min(99, Number(pendingVideo.percent) || 4))
    : Number(msg.stopped_percent) || 0;
  const elapsedDisplay = isLive
    ? `${((Date.now() - pendingVideo.startMs) / 1000).toFixed(1)}s`
    : msg.elapsed_sec != null
    ? `${msg.elapsed_sec}s`
    : null;
  const durDisplay =
    msg.duration_sec != null
      ? `${Number(msg.duration_sec).toFixed(1)}s`
      : msg.frames && msg.fps
      ? `${(msg.frames / msg.fps).toFixed(1)}s`
      : null;

  const specParts = [
    msg.model_name || "LTX-2.3 Distilled",
    msg.width && msg.height ? `${msg.width}×${msg.height}` : null,
    msg.frames ? `${msg.frames} 帧` : null,
    msg.fps ? `${msg.fps}fps` : null,
    durDisplay,
  ].filter(Boolean);

  const rightStatus = isLive
    ? `<span class="video-msg-live-pill mono-val"><span class="gbp-live-dot"></span><span>渲染中 <span id="liveVideoPct">${pct}%</span> · <span id="liveVideoElapsed">${elapsedDisplay}</span></span></span>`
    : isDone
    ? `<span class="video-msg-done-pill mono-val">${[elapsedDisplay, msg.file_size_mb != null ? `${msg.file_size_mb} MB` : null].filter(Boolean).join(" · ") || "已完成"}</span>`
    : `<span class="status-badge-interrupted">${
        msg.status === "cancelled" ? "已手动停止" : msg.status === "error" ? "生成失败" : "已中断退出"
      }${pct > 0 ? ` (${pct}%)` : ""}</span>`;

  let bodyHtml = "";
  if (isLive) {
    const previewHtml = msg.partial_preview_b64
      ? `<img id="liveVideoPreviewImg" class="video-msg-live-img" src="${msg.partial_preview_b64}" alt="实时采样帧预览" />`
      : `<div class="gen-breath-placeholder video-breath-placeholder" id="liveVideoBreath">
           <div class="gbp-grid" aria-hidden="true"></div>
           <div class="gbp-aura" aria-hidden="true"></div>
           <div class="gbp-sweep" aria-hidden="true"></div>
           <div class="gbp-top">
             <span class="gbp-chip mono-val"><span class="gbp-live-dot"></span><span>LTX-2.3 VIDEO</span></span>
             <span class="gbp-dim mono-val">${escapeHtml(msg.width && msg.height ? `${msg.width}×${msg.height}` : "704×480")}</span>
           </div>
           <div class="gbp-core">
             <div class="gbp-rings" aria-hidden="true">
               <span class="gbp-ring outer"></span>
               <span class="gbp-ring mid"></span>
               <span class="gbp-core-dot"></span>
             </div>
             <div class="gbp-step mono-val" id="liveVideoStageTitle">${escapeHtml(msg.video_mode === "i2v" ? "I2V 首帧视频生成中" : "T2V 音画视频生成中")}</div>
             <div class="gbp-sub" id="liveVideoStageSub">Apple MLX 正在渲染视频与 48kHz 同步音轨...</div>
           </div>
         </div>`;
    bodyHtml = `
      <div class="video-msg-live-wrap">
        ${buildVideoPhaseStripHtml(pendingVideo.phase || msg.video_phase || "gemma_encode", false)}
        <div class="video-msg-live-stage" id="liveVideoStageBox">${previewHtml}</div>
        <div class="video-msg-prog">
          <div class="gen-progress-row">
            <span id="liveVideoLogLine" class="video-log-line mono-val">${escapeHtml(pendingVideo.log || "正在启动 LTX-2.3 MLX 视频进程...")}</span>
            <span class="mono-val" id="liveVideoPctRight">${pct}%</span>
          </div>
          <div class="gen-progress-track">
            <div id="liveVideoFill" class="gen-progress-fill active-sheen" style="width:${pct}%"></div>
          </div>
        </div>
      </div>
    `;
  } else if (isDone) {
    bodyHtml = `
      <div class="video-msg-stage">
        <span class="video-audio-pill mono-val">48kHz 音画同步${msg.video_mode === "i2v" ? " · I2V" : " · T2V"}</span>
        <video class="msg-video-player" controls playsinline preload="metadata" src="${escapeHtml(assetUrl(msg.video_path))}"></video>
      </div>
    `;
  } else {
    const fallbackPrev = msg.partial_preview_b64 || (msg.ref_image ? assetUrl(msg.ref_image) : "");
    const vDiag = diagnoseFaultReason(msg.badge_text, msg.status || "error", "video");
    bodyHtml = `
      <div class="video-msg-incomplete">
        ${fallbackPrev ? `<img class="video-msg-live-img is-dim" src="${fallbackPrev}" alt="" />` : ""}
        <div class="inline-recovery-box">
          <div class="irb-title">${escapeHtml(vDiag.headline)}</div>
          ${vDiag.detail ? `<div class="irb-reason mono-val">${escapeHtml(vDiag.detail)}</div>` : ""}
          <div class="irb-hint">${escapeHtml(vDiag.hint)}</div>
          <div class="irb-actions">
            <button type="button" class="rec-action-btn rec-btn-primary" data-retry-video-msg="${escapeHtml(msg.id)}">↻ 原地重新渲染</button>
            ${buildSmartRecoveryBtnHtml(vDiag.smartAction)}
            <button type="button" class="rec-action-btn" data-discard-turn="${escapeHtml(msg.id)}">⌫ 删掉此轮，回填重来</button>
          </div>
        </div>
      </div>
    `;
  }

  const footParts = [
    msg.seed != null ? `Seed ${msg.seed}` : null,
    durDisplay ? `时长 ${durDisplay}` : null,
    msg.file_size_mb != null ? `${msg.file_size_mb} MB` : null,
    msg.filename || null,
  ].filter(Boolean);

  const hasFile = Boolean(msg.video_path);

  return `
    <article class="msg-video-card ${isLive ? "is-live" : ""}" data-msg-id="${escapeHtml(msg.id)}" data-video-msg-card="1">
      <div class="video-msg-head">
        <div class="video-msg-head-left">
          ${renderModelBadgeHtml("ltx-2.3-video", "sm")}
          <span class="video-msg-spec mono-val" title="${escapeHtml(specParts.join(" · "))}">${escapeHtml(specParts.join(" · "))}</span>
        </div>
        <div class="video-msg-head-right">
          ${rightStatus}
        </div>
      </div>
      ${bodyHtml}
      <div class="video-msg-foot">
        <span class="video-msg-metrics mono-val" title="${escapeHtml(footParts.join(" · "))}">${escapeHtml(footParts.join(" · ") || "outputs/videos/")}</span>
        <div class="video-msg-actions">
          <button type="button" class="btn-icon-action btn-icon-xs" data-video-open-sys="${escapeHtml(msg.id)}" data-tip="用系统播放器打开" aria-label="用系统播放器打开" ${hasFile ? "" : "disabled"}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          </button>
          <button type="button" class="btn-icon-action btn-icon-xs" data-video-finder="${escapeHtml(msg.id)}" data-tip="在访达中显示" aria-label="在访达中显示" ${hasFile ? "" : "disabled"}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          </button>
          <button type="button" class="btn-icon-action btn-icon-xs" data-video-seed="${escapeHtml(msg.id)}" data-tip="${msg.seed != null ? `锁定视频种子 ${escapeHtml(String(msg.seed))}` : "锁定视频种子"}" aria-label="锁定视频种子" ${msg.seed != null ? "" : "disabled"}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </button>
          <button type="button" class="btn-icon-action btn-icon-xs" data-retry-video-msg="${escapeHtml(msg.id)}" data-tip="${isIncomplete ? "原地重新渲染" : "再生成一次"}" aria-label="再生成一次" ${isLive ? "disabled" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
          ${
            isIncomplete
              ? `<button type="button" class="btn-icon-action btn-icon-xs" data-discard-turn="${escapeHtml(msg.id)}" data-tip="删掉此轮并回填提示词" aria-label="删掉此轮">
                   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                 </button>`
              : ""
          }
        </div>
      </div>
    </article>
  `;
}

// 原地更新正在渲染中的视频卡片进度、阶段与实时帧预览，绝不重建同对话内已完成的 <video> / <img>
function patchLiveVideoCard(sessionId, msgId) {
  if (!pendingVideo || pendingVideo.sessionId !== sessionId || pendingVideo.msgId !== msgId) return;
  if (activeSessionId !== sessionId) return;

  const card = $("stageChat")?.querySelector(
    `.msg-video-card[data-msg-id="${CSS.escape(msgId)}"]`
  );
  if (!card) {
    renderChatFeed(true);
    return;
  }

  const pct = Math.max(4, Math.min(99, Number(pendingVideo.percent) || 4));
  const elapsedStr = `${((Date.now() - pendingVideo.startMs) / 1000).toFixed(1)}s`;
  const elEl = $("liveVideoElapsed");
  if (elEl) elEl.textContent = elapsedStr;
  const pctEl = $("liveVideoPct");
  if (pctEl) pctEl.textContent = `${pct}%`;
  const pctR = $("liveVideoPctRight");
  if (pctR) pctR.textContent = `${pct}%`;
  const fill = $("liveVideoFill");
  if (fill) fill.style.width = `${pct}%`;
  const logEl = $("liveVideoLogLine");
  if (logEl && pendingVideo.log && logEl.textContent !== pendingVideo.log) {
    logEl.textContent = pendingVideo.log;
  }

  const activeIdx = VIDEO_PHASES_META.findIndex((p) => p.id === pendingVideo.phase);
  card.querySelectorAll("[data-live-vphase]").forEach((pill, idx) => {
    pill.classList.toggle("done", activeIdx >= 0 && idx < activeIdx);
    pill.classList.toggle("active", idx === activeIdx);
  });

  if (pendingVideo.previewB64) {
    const stageBox = $("liveVideoStageBox");
    let img = $("liveVideoPreviewImg");
    if (!img && stageBox) {
      stageBox.innerHTML = `<img id="liveVideoPreviewImg" class="video-msg-live-img" src="${pendingVideo.previewB64}" alt="实时采样帧预览" />`;
    } else if (img && img.getAttribute("src") !== pendingVideo.previewB64) {
      img.src = pendingVideo.previewB64;
    }
  }
}

function renderChatFeed(scrollToBottom = true) {
  const feed = $("chatFeed");
  const stageChat = $("stageChat") || feed;
  const sess = getActiveSession();

  if (!sess || (sess.messages.length === 0 && !(pendingGen && pendingGen.sessionId === sess.id))) {
    const curMeta = modelCatalog.find((m) => m.id === cfg.model_id);
    const curVis = getModelVisual(cfg.model_id);
    const curModelTitle = curVis.title || curMeta?.name || "Z-Image-Turbo 4-bit (6B)";
    const curModelSpec = [
      curMeta?.quant_label || `${cfg.quantize}-bit MLX`,
      `${cfg.steps} 步`,
      curMeta?.supports_img2img !== false ? "支持图生图" : "文生图",
    ].join(" · ");
    stageChat.innerHTML = `
      <div class="chat-welcome">
        <button type="button" class="welcome-model-pill" data-welcome-pick-model="1" title="点击切换当前生图模型">
          ${renderModelBadgeHtml(cfg.model_id, "xs")}
          <span class="wmp-name">${escapeHtml(curModelTitle)}</span>
          <span class="wmp-sep">·</span>
          <span class="wmp-spec mono-val">${escapeHtml(curModelSpec)}</span>
        </button>
        <div class="welcome-title">Corse · 对话式本地生图</div>
        <div class="welcome-desc">
          新对话发送前可在下方自由切换「生图 / 模型 PK / 视频」模式；发送首条消息后该对话将固定为对应模式，出图后可围绕当前图片继续多轮对话修改。
        </div>
      </div>
    `;
    updateScrollBottomBtn();
    return;
  }

  const blocks = [];
  if (sess.archived) {
    blocks.push(`
      <div class="archived-chat-banner">
        <span class="archived-banner-left">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5" rx="1"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
          <span>该对话已归档（直接发送新指令也会自动恢复）</span>
        </span>
        <button type="button" class="btn-restore-banner" data-restore-banner="${escapeHtml(sess.id)}">恢复到对话列表</button>
      </div>
    `);
  }
  for (const msg of sess.messages) {
    if (msg.role === "user") {
      let leftTagHtml = `<span></span>`;
      if (msg.kind === "arena") {
        const mids = Array.isArray(msg.arena_models) ? msg.arena_models : [];
        const icons = mids
          .slice(0, 4)
          .map((id) => renderModelBadgeHtml(id, "xs"))
          .join("");
        leftTagHtml = `<span class="msg-pk-chip"><span class="msg-pk-icons">${icons}</span><span>模型 PK · ${mids.length || 2} 模型</span></span>`;
      } else if (msg.kind === "video") {
        if (msg.ref_image) {
          leftTagHtml = `<span class="msg-video-chip"><img src="${assetUrl(msg.ref_image)}" alt="" /><span>图生视频 (I2V) · 强度 ${Number(
            msg.ref_strength ?? 0.95
          ).toFixed(2)}</span></span>`;
        } else {
          leftTagHtml = `<span class="msg-video-chip">${renderModelBadgeHtml("ltx-2.3-video", "xs")}<span>文生视频 (T2V)</span></span>`;
        }
      } else if (msg.ref_image) {
        leftTagHtml = `<span class="msg-ref-badge"><img src="${assetUrl(msg.ref_image)}" alt="" /><span>引用图片 · 重绘 ${Number(
          msg.ref_strength ?? 0.35
        ).toFixed(2)}</span></span>`;
      }
      blocks.push(`
        <div class="msg-user-row">
          <div class="msg-user-bubble ${msg.kind === "arena" ? "is-arena-bubble" : msg.kind === "video" ? "is-video-bubble" : ""}">
            <div class="msg-user-head">
              ${leftTagHtml}
              <span>我 · ${escapeHtml(fmtTimeShort(msg.created_at_ms))}</span>
            </div>
            <div class="msg-user-text">${escapeHtml(msg.prompt)}</div>
          </div>
        </div>
      `);
    } else if (msg.role === "assistant" && msg.kind === "arena") {
      blocks.push(buildArenaMessageCardHtml(msg));
    } else if (msg.role === "assistant" && (msg.kind === "video" || msg.video_path)) {
      blocks.push(buildVideoMessageCardHtml(msg));
    } else if (msg.role === "assistant") {
      // 正在进行中的消息直接跳过，由下方实时卡片接管渲染，避免重复
      if (msg.status === "generating" && pendingGen && pendingGen.msgId === msg.id) {
        continue;
      }

      const tKey = traceKeyForMsg(msg);
      const isInspecting = Boolean(inspectedImagePath && tKey && inspectedImagePath === tKey);
      const cachedTrace = tKey ? traceCache.get(tKey) : null;
      const frames = cachedTrace?.stepFrames || [];
      const activePreviewSrc = msg._previewFrameSrc || null;
      const activePreviewLabel = msg._previewFrameLabel || null;
      const isIncomplete = !msg.image_path && (msg.status === "interrupted" || msg.status === "cancelled" || msg.status === "error" || msg.status === "generating");
      const displaySrc = activePreviewSrc || (msg.image_path ? assetUrl(msg.image_path) : msg.partial_preview_b64 || "");

      const metaParts = [
        msg.model_name || getModelDisplayName(msg.model_id),
        msg.width && msg.height ? `${msg.width}×${msg.height}` : null,
        msg.steps ? `${msg.steps} 步` : null,
        msg.elapsed_sec != null ? `${msg.elapsed_sec}s` : null,
      ].filter(Boolean);

      const traceSummaryParts = [
        "Tracing",
        msg.elapsed_sec != null ? `${msg.elapsed_sec}s` : null,
        msg.peak_mem_gb != null ? `${msg.peak_mem_gb} GB` : null,
        msg.token_count != null ? `${msg.token_count} tok` : null,
      ].filter(Boolean);

      const framesHtml = buildDenoiseStripHtml(msg, frames);
      const contextPillHtml =
        msg.context_mode === "carryover"
          ? `<span class="context-badge" title="已自动沿用上文提示词：${escapeHtml(
              msg.effective_prompt || ""
            )}">沿用上文</span>`
          : msg.context_mode === "rewrite"
          ? `<span class="context-badge" title="已融合多轮上下文：${escapeHtml(
              msg.effective_prompt || ""
            )}">融合上文</span>`
          : "";
      const statusPillHtml = isIncomplete
        ? `<span class="status-badge-interrupted">${
            msg.status === "cancelled" ? "已手动停止" : msg.status === "error" ? "生成异常" : "已中断退出"
          }${msg.stopped_step != null && msg.steps ? ` · Step ${msg.stopped_step}/${msg.steps}` : ""}${
            msg.stopped_percent != null ? ` (${msg.stopped_percent}%)` : ""
          }</span>`
        : "";

      const actionsHtml = isIncomplete
        ? `
            <button type="button" class="btn-icon-action" data-retry-msg="${escapeHtml(msg.id)}" data-tip="原地重新生成" aria-label="重新生成">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
            <button type="button" class="btn-icon-action" data-discard-turn="${escapeHtml(msg.id)}" data-tip="删掉此轮并回填提示词" aria-label="删掉此轮">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
            </button>
            ${
              msg.seed != null
                ? `<button type="button" class="btn-icon-action" data-seed-msg="${escapeHtml(msg.id)}" data-tip="锁定种子 ${escapeHtml(String(msg.seed))}" aria-label="锁定种子">
                     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                   </button>`
                : ""
            }
          `
        : `
            <button type="button" class="btn-icon-action" data-edit-msg="${escapeHtml(msg.id)}" data-tip="引用此图二次修改" aria-label="修改此图">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="btn-icon-action" data-video-msg="${escapeHtml(msg.id)}" data-tip="以此图为首帧生成视频 (LTX-2.3)" aria-label="转视频">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
            </button>
            <button type="button" class="btn-icon-action" data-zoom-msg="${escapeHtml(msg.id)}" data-tip="全屏查看高清原图" aria-label="查看原图">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
            </button>
            <button type="button" class="btn-icon-action" data-finder-msg="${escapeHtml(msg.id)}" data-tip="在访达中显示" aria-label="访达显示">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
            </button>
            ${
              msg.seed != null
                ? `<button type="button" class="btn-icon-action" data-seed-msg="${escapeHtml(msg.id)}" data-tip="锁定种子 ${escapeHtml(String(msg.seed))}" aria-label="锁定种子">
                     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                   </button>`
                : ""
            }
          `;

      const imgDiag = isIncomplete ? diagnoseFaultReason(msg.error_reason || msg.badge_text, msg.status || "error", "chat") : null;
      const incompleteRecoveryHtml = isIncomplete && imgDiag
        ? `
          <div class="inline-recovery-box ${displaySrc ? "is-below-preview" : ""}">
            <div class="irb-title">${escapeHtml(imgDiag.headline)}</div>
            ${imgDiag.detail ? `<div class="irb-reason mono-val">${escapeHtml(imgDiag.detail)}</div>` : ""}
            <div class="irb-hint">${escapeHtml(imgDiag.hint)}</div>
            <div class="irb-actions">
              <button type="button" class="rec-action-btn rec-btn-primary" data-retry-msg="${escapeHtml(msg.id)}">↻ 原地重试</button>
              ${buildSmartRecoveryBtnHtml(imgDiag.smartAction)}
              <button type="button" class="rec-action-btn" data-discard-turn="${escapeHtml(msg.id)}">⌫ 删掉此轮，回填重来</button>
            </div>
          </div>
        `
        : "";

      const revealCls = lastCompletedMsgId && msg.id === lastCompletedMsgId ? " reveal-sharp" : "";
      blocks.push(`
        <article class="msg-ai-card" data-msg-id="${escapeHtml(msg.id)}">
          <div class="msg-ai-head">
            <span class="msg-ai-meta">${renderModelBadgeHtml(msg.model_id || "z-image-turbo", "xs")}<span>${escapeHtml(metaParts.join(" · "))}</span> ${contextPillHtml} ${statusPillHtml}</span>
            <div class="msg-ai-actions">
              ${actionsHtml}
            </div>
          </div>

          <div class="msg-image-wrap">
            ${
              displaySrc
                ? `<img class="msg-image${revealCls}" src="${displaySrc}" alt="" decoding="async" data-zoom-msg="${escapeHtml(msg.id)}" data-fallback-msg="${escapeHtml(msg.id)}" />`
                : isIncomplete
                ? incompleteRecoveryHtml
                : `<div class="inline-recovery-box">
                     <div class="irb-title">本地原图文件已不存在</div>
                     <div class="irb-hint">该图片文件可能已被移动或删除，可按原参数原地重新生成或移除此条记录。</div>
                     <div class="irb-actions">
                       <button type="button" class="rec-action-btn rec-btn-primary" data-retry-msg="${escapeHtml(msg.id)}">↻ 重新生成</button>
                       <button type="button" class="rec-action-btn" data-discard-turn="${escapeHtml(msg.id)}">⌫ 移除此轮</button>
                     </div>
                   </div>`
            }
            ${
              activePreviewLabel
                ? `<div class="live-overlay-pill"><span class="dot"></span><span>预览 ${escapeHtml(activePreviewLabel)}</span></div>
                   <button type="button" class="preview-back-btn" data-reset-preview="${escapeHtml(msg.id)}">${
                     msg.image_path ? "返回成片" : "返回最后帧"
                   }</button>`
                : isIncomplete && msg.badge_text && displaySrc && !msg.error_reason
                ? `<div class="live-overlay-pill"><span>${escapeHtml(msg.badge_text)}</span></div>`
                : ""
            }
          </div>

          ${displaySrc && isIncomplete ? incompleteRecoveryHtml : ""}

          ${framesHtml}

          ${
            tKey
              ? `
                <button type="button" class="msg-trace-bar ${isInspecting ? "inspecting" : ""}" data-inspect-path="${escapeHtml(
                  tKey
                )}">
                  <span class="msg-trace-left">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                    <span>${escapeHtml(traceSummaryParts.join(" · "))}</span>
                  </span>
                  <span class="msg-trace-status">
                    ${
                      isInspecting
                        ? `<span class="active-red-dot"></span><span>右侧检视中</span>`
                        : `<span>查看 Tracing</span>`
                    }
                  </span>
                </button>
              `
              : ""
          }
        </article>
      `);
    }
  }

  // Live generating assistant card inside this active session
  if (pendingGen && pendingGen.sessionId === sess.id) {
    const p = pendingGen;
    const elapsedStr = ((Date.now() - p.startMs) / 1000).toFixed(1);
    const liveFramesHtml = p.stepFrames.length
      ? `
        <div class="denoise-strip" id="liveDenoiseStrip">
          <div class="denoise-head">
            <span class="denoise-title" id="liveDenoiseTitle">去噪过程 · 已捕获 ${p.stepFrames.length} 帧</span>
          </div>
          <div class="denoise-frames" id="liveDenoiseFrames">
            ${p.stepFrames
              .map(
                (f, idx) => `
              <div class="step-thumb-btn ${idx === p.stepFrames.length - 1 ? "active" : ""}">
                <img src="${f.preview_b64}" alt="${escapeHtml(f.label)}" />
                <span>${escapeHtml(f.label)}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    blocks.push(`
      <article class="msg-ai-card" id="liveGenCard">
        <div class="msg-ai-head">
          <span class="msg-ai-meta">${renderModelBadgeHtml(p.model_id || "z-image-turbo", "xs")}<span>${escapeHtml(p.model_name || getModelDisplayName(p.model_id))} · ${p.width}×${p.height} · ${p.steps} 步 · ${p.quantize}-bit</span></span>
          <span class="msg-ai-meta" id="liveElapsedLabel">${elapsedStr}s</span>
        </div>

        <div class="msg-image-wrap" id="liveImageWrap">
          ${buildLiveViewportInnerHtml(p)}
        </div>

        ${liveFramesHtml}
      </article>
    `);
  }

  stageChat.innerHTML = blocks.join("");
  lastCompletedMsgId = null;
  if (scrollToBottom && (!studioApi || studioApi.getCurrentMode() !== "video")) {
    feed.scrollTop = feed.scrollHeight;
  }
  updateScrollBottomBtn();
}

// ==================== RIGHT TRACING OBSERVABILITY RENDERING ====================
function resetActiveTrace() {
  activeTrace = createEmptyTrace();
  renderTracingPanel();
}

function getTraceTotalMs() {
  const root = activeTrace.spans.get("root");
  if (root && root.end_ms != null && root.end_ms > 0) return root.end_ms;
  let maxEnd = activeTrace.liveNowMs || 0;
  for (const sp of activeTrace.spans.values()) {
    if (sp.end_ms != null && sp.end_ms > maxEnd) maxEnd = sp.end_ms;
    if (sp.start_ms != null && sp.start_ms > maxEnd) maxEnd = sp.start_ms;
  }
  return Math.max(10, maxEnd);
}

function computeLiveBottleneck(totalMs) {
  if (activeTrace.summary?.bottleneck) return activeTrace.summary.bottleneck;
  let slowest = null;
  for (const sp of activeTrace.spans.values()) {
    if (!["dit_step", "model", "encoder", "vae", "latent"].includes(sp.kind)) continue;
    if (sp.duration_ms == null) continue;
    if (!slowest || sp.duration_ms > slowest.duration_ms) slowest = sp;
  }
  if (!slowest) return null;
  const pct = Number(((slowest.duration_ms / Math.max(totalMs, 1)) * 100).toFixed(1));
  let hint = slowest.kind === "dit_step" ? "S3-DiT 扩散" : slowest.name;
  if (slowest.span_id === "step_1") {
    const s2 = activeTrace.spans.get("step_2");
    if (s2?.duration_ms && slowest.duration_ms > s2.duration_ms * 1.25) {
      hint = "含首次 Shader 编译";
    }
  }
  return {
    span_id: slowest.span_id,
    name: slowest.name,
    label: slowest.label,
    duration_ms: slowest.duration_ms,
    percent: pct,
    hint,
  };
}

function renderTracingPanel() {
  const hasSpans = activeTrace.spans.size > 0;
  const totalMs = hasSpans ? getTraceTotalMs() : 0;

  // Header Trace ID
  if (activeTrace.trace_id) {
    const shortId = activeTrace.trace_id.replace(/^tr_\d{8}_/, "tr_");
    const ts = activeTrace.started_at ? activeTrace.started_at.slice(11, 16) + " · " : "";
    $("traceIdLabel").textContent = `${ts}${shortId}`;
  } else {
    $("traceIdLabel").textContent = "等待推理记录";
  }

  // Extract observability KPIs from spans & summary
  let ttftMs = activeTrace.ttft_ms ?? activeTrace.summary?.ttft_ms ?? null;
  let tokCount = activeTrace.summary?.token_count ?? null;
  let queryTokCount = activeTrace.summary?.query_token_count ?? null;
  let tokFamily = activeTrace.summary?.tokenizer_family ?? null;
  let maxTok = activeTrace.summary?.max_tokens ?? 512;
  let tokSpeed = activeTrace.summary?.token_speed_tps ?? null;
  let encodeCacheHit = activeTrace.summary?.encode_cache_hit ?? false;
  let modelCacheHit = activeTrace.summary?.model_cache_hit ?? null;
  let modelLoadMs = activeTrace.summary?.load_sec != null ? activeTrace.summary.load_sec * 1000 : null;
  let peakMem = activeTrace.summary?.peak_mem_gb ?? 0;
  let activeMem = activeTrace.summary?.active_mem_gb ?? 0;
  let tokenizeSpan = null;
  const stepDurs = [];

  for (const sp of activeTrace.spans.values()) {
    if (sp.mem_peak_gb > peakMem) peakMem = sp.mem_peak_gb;
    if (sp.mem_active_gb > 0) activeMem = sp.mem_active_gb;
    if (sp.kind === "model") {
      if (sp.attributes?.cache_hit != null) modelCacheHit = Boolean(sp.attributes.cache_hit);
      if (sp.duration_ms != null) modelLoadMs = sp.duration_ms;
      else if (sp.attributes?.load_sec != null) modelLoadMs = sp.attributes.load_sec * 1000;
    }
    if (sp.kind === "tokenize" && sp.attributes) {
      tokenizeSpan = sp;
      if (sp.attributes.token_count != null) tokCount = sp.attributes.token_count;
      if (sp.attributes.query_token_count != null) queryTokCount = sp.attributes.query_token_count;
      if (sp.attributes.tokenizer_family) tokFamily = sp.attributes.tokenizer_family;
      if (sp.attributes.max_tokens != null) maxTok = sp.attributes.max_tokens;
    }
    if (sp.kind === "encoder" && sp.attributes) {
      if (sp.attributes.token_count != null && tokCount == null) tokCount = sp.attributes.token_count;
      if (sp.attributes.max_tokens != null && !tokenizeSpan) maxTok = sp.attributes.max_tokens;
      if (sp.attributes.token_speed_tps != null) tokSpeed = sp.attributes.token_speed_tps;
      if (sp.attributes.encode_cache_hit != null) encodeCacheHit = sp.attributes.encode_cache_hit;
    }
    if (sp.kind === "dit_step") {
      if (sp.duration_ms != null) stepDurs.push(sp.duration_ms);
      if (sp.span_id === "step_1" && sp.attributes?.ttft_ms != null) ttftMs = sp.attributes.ttft_ms;
      if (sp.span_id === "step_1" && ttftMs == null && sp.end_ms != null) ttftMs = sp.end_ms;
    }
  }

  // 兼容旧版 .trace.jsonl：若未显式记录 token_speed_tps，按真实编码耗时自动反算
  if (tokSpeed == null && tokCount > 0) {
    const encSpan = activeTrace.spans.get("text_encode") || activeTrace.spans.get("prompt_encode");
    if (encSpan?.duration_ms > 1) {
      tokSpeed = Number((tokCount / (encSpan.duration_ms / 1000)).toFixed(1));
    }
  }

  const tokData = extractQueryTokenizerData(tokenizeSpan);
  if (queryTokCount == null && tokData) queryTokCount = tokData.queryTokenCount;
  if (!tokFamily && tokData) tokFamily = tokData.family;

  const avgStepMs =
    stepDurs.length > 0 ? stepDurs.reduce((a, b) => a + b, 0) / stepDurs.length : null;

  $("kpiTotal").textContent = hasSpans ? fmtMs(totalMs) : "—";
  $("kpiTtft").textContent = ttftMs != null ? fmtMs(ttftMs) : "—";
  $("kpiTokens").textContent = tokCount != null ? `${tokCount} / ${maxTok}` : "—";
  $("kpiTokensSub").textContent =
    queryTokCount != null
      ? `Query ${queryTokCount} 词 · ${tokFamily || "Qwen3"}`
      : tokCount != null
      ? `${tokFamily || "Qwen3"} tok`
      : "Qwen3-4B";

  if (tokSpeed != null) {
    $("kpiTps").textContent = encodeCacheHit ? "Cache" : `${tokSpeed}`;
    $("kpiTpsSub").textContent = encodeCacheHit
      ? "提示词缓存命中"
      : tokFamily
      ? `tok/s · ${tokFamily}`
      : "tok/s";
  } else {
    $("kpiTps").textContent = "—";
    $("kpiTpsSub").textContent = "tok/s";
  }

  $("kpiAvgStep").textContent = avgStepMs != null ? fmtMs(avgStepMs) : "—";
  $("kpiPeakMem").textContent = peakMem > 0 ? `${peakMem.toFixed(2)} GB` : "—";
  $("kpiActiveMem").textContent = activeMem > 0 ? `活跃 ${activeMem.toFixed(2)} GB` : "活跃 —";

  // Cache Telemetry Bar (本轮缓存命中状态 + 历史累计缓存命中率)
  const cacheBar = $("cacheTelemetryBar");
  if (cacheBar) {
    if (hasSpans || cacheStats.model_total > 0) {
      cacheBar.hidden = false;
      cacheBar.title = formatCacheTooltipText();
      const badgeEl = $("cacheStatusBadge");
      const rateEl = $("cacheRateLabel");
      if (modelCacheHit === true) {
        badgeEl.className = "cache-status-badge is-hit";
        badgeEl.textContent = `⚡ 热缓存命中${modelLoadMs != null ? ` · ${fmtMs(modelLoadMs)}` : ""}`;
      } else if (modelCacheHit === false) {
        badgeEl.className = "cache-status-badge is-cold";
        badgeEl.textContent = `◎ 冷加载${modelLoadMs != null ? ` · ${fmtMs(modelLoadMs)}` : ""}`;
      } else {
        badgeEl.className = "cache-status-badge is-cold";
        badgeEl.textContent = hasSpans ? "◎ 模型加载中..." : "◎ 待推理";
      }
      rateEl.innerHTML = formatModelCacheRateText();
    } else {
      cacheBar.hidden = true;
    }
  }

  // Bottleneck callout banner
  const bn = hasSpans ? computeLiveBottleneck(totalMs) : null;
  const bnBar = $("bottleneckBanner");
  if (bn) {
    bnBar.hidden = false;
    bnBar.dataset.targetSpan = bn.span_id;
    const hintPart = bn.hint ? `，${bn.hint}` : "";
    $("bottleneckText").textContent = `最耗时：${bn.label} · ${fmtMs(bn.duration_ms)} (${bn.percent}%${hintPart})`;
  } else {
    bnBar.hidden = true;
  }

  // Segmented phase bar & Qwen3 / Qwen3-VL token ID breakdown
  renderSegmentsAndTokens(tokCount, maxTok, tokSpeed, tokData);

  // Waterfall Span Tree
  $("wfRangeLabel").textContent = hasSpans ? `0ms — ${fmtMs(totalMs)}` : "0ms — 0ms";
  renderWaterfallRows(totalMs, bn?.span_id || null);

  // Bottom Span Inspector
  renderSpanInspector(activeTrace.selectedSpanId);
}

function renderSegmentsAndTokens(tokCount, maxTok, tokSpeed, tokData) {
  const segBar = $("segmentBar");
  const tokRow = $("tokenSummaryRow");
  const detailPanel = $("tokenDetailPanel");
  if (!activeTrace.spans.size) {
    segBar.innerHTML = "";
    tokRow.innerHTML = "";
    if (detailPanel) {
      detailPanel.hidden = true;
      detailPanel.innerHTML = "";
    }
    return;
  }

  const buckets = [
    { key: "model", color: "var(--span-model)", ms: 0, label: "Model" },
    { key: "text", color: "var(--span-qwen)", ms: 0, label: "Qwen" },
    { key: "dit", color: "var(--span-dit)", ms: 0, label: "DiT" },
    { key: "euler", color: "var(--span-euler)", ms: 0, label: "Euler" },
    { key: "vae", color: "var(--span-vae)", ms: 0, label: "VAE" },
  ];
  const bm = Object.fromEntries(buckets.map((b) => [b.key, b]));

  for (const sp of activeTrace.spans.values()) {
    const dur =
      sp.duration_ms != null
        ? sp.duration_ms
        : sp.status === "running"
        ? Math.max(0, activeTrace.liveNowMs - sp.start_ms)
        : 0;
    if (sp.kind === "model") bm.model.ms += dur;
    else if (sp.kind === "context" || sp.kind === "title" || sp.kind === "tokenize" || sp.kind === "encoder") bm.text.ms += dur;
    else if (sp.kind === "transformer") bm.dit.ms += dur;
    else if (sp.kind === "scheduler" || sp.kind === "preview") bm.euler.ms += dur;
    else if (sp.kind === "vae" || sp.kind === "io") bm.vae.ms += dur;
  }

  const sumMs = buckets.reduce((a, b) => a + b.ms, 0) || 1;
  segBar.innerHTML = buckets
    .filter((b) => b.ms > 0.5)
    .map(
      (b) =>
        `<div class="seg-chunk" style="width:${((b.ms / sumMs) * 100).toFixed(2)}%;background:${b.color};" title="${b.label}: ${fmtMs(b.ms)}"></div>`
    )
    .join("");

  if (tokData && tokData.items.length > 0) {
    const items = tokData.items;
    const previewItems = items.slice(0, 6);
    const remainCount = Math.max(0, tokData.queryTokenCount - previewItems.length);
    const expandLabel = tokenDetailExpanded
      ? "收起分词 ▴"
      : `展开分词 (${tokData.queryTokenCount}) ▾`;

    const buildTokenChipHtml = (tk) => {
      const disp = formatVisibleTokenPiece(tk.text);
      const copyStr = `${tk.text || disp} (#${tk.id})`;
      const partHtml = tk.part ? `<span class="tok-part">${escapeHtml(tk.part)}</span>` : "";
      const rangeAttr =
        tk.start != null && tk.end != null ? `char [${tk.start}..${tk.end}] → #${tk.id}` : `#${tk.id}`;
      return `<button type="button" class="tok-chip-id" data-tok-idx="${tk.idx}" data-tok-readout="${escapeHtml(
        rangeAttr
      )}" data-copy-tok="${escapeHtml(copyStr)}" title="点击复制: ${escapeHtml(copyStr)}"><span class="tok-t">${escapeHtml(
        disp
      )}</span>${partHtml}<span class="tok-id">#${tk.id}</span></button>`;
    };

    tokRow.innerHTML = `
      <div class="tok-summary-head">
        <span class="tok-summary-title">${escapeHtml(tokData.family)} 分词 (${tokData.queryTokenCount} 词片${
      tokCount != null ? ` · 总 ${tokCount}/${maxTok}` : ""
    })</span>
        <button type="button" class="tok-expand-btn" data-toggle-tok-detail="1">${escapeHtml(
          expandLabel
        )}</button>
      </div>
      ${
        !tokenDetailExpanded
          ? `<div class="tok-chips-wrap">
               ${previewItems.map(buildTokenChipHtml).join("")}
               ${
                 remainCount > 0
                   ? `<button type="button" class="tok-more-btn" data-toggle-tok-detail="1" title="展开查看全部 Query 断词与 ID">+${remainCount}…</button>`
                   : ""
               }
             </div>`
          : ""
      }
    `;

    if (detailPanel) {
      if (tokenDetailExpanded) {
        detailPanel.hidden = false;
        // 构建 ① Query 原文实际断词边界（合并共享同一 UTF-8 字符区间 [start, end] 的多字节 BPE 子分片）
        const groups = [];
        for (const tk of items) {
          const last = groups[groups.length - 1];
          if (
            last &&
            tk.start != null &&
            tk.end != null &&
            last.start === tk.start &&
            last.end === tk.end &&
            tk.end > tk.start
          ) {
            last.indices.push(tk.idx);
            last.ids.push(tk.id);
          } else {
            groups.push({
              text: tk.text,
              start: tk.start,
              end: tk.end,
              indices: [tk.idx],
              ids: [tk.id],
            });
          }
        }

        const segHtml = groups
          .map((g, gi) => {
            const disp = formatVisibleTokenPiece(g.text);
            const idDesc = g.ids.map((id) => `#${id}`).join(" + ");
            const rangeStr =
              g.start != null && g.end != null
                ? `char [${g.start}..${g.end}] → ${idDesc}`
                : idDesc;
            return `<span class="q-seg ${gi % 2 === 1 ? "alt" : ""}" data-qseg-indices="${g.indices.join(
              ","
            )}" data-tok-readout="${escapeHtml(rangeStr)}" title="${escapeHtml(
              `${g.text} (${rangeStr})`
            )}">${escapeHtml(disp)}</span>`;
          })
          .join("");

        detailPanel.innerHTML = `
          <div class="td-sec-head">
            <span>① Query 原文实际断词边界</span>
            <span id="tokHoverReadout" class="td-hover-readout">${
              tokData.truncated ? `前 ${items.length}/${tokData.queryTokenCount} 词` : `共 ${items.length} 词片`
            }</span>
          </div>
          <div class="query-seg-box">${segHtml}</div>
          <div class="td-sec-head">
            <span>② 逐 Token 词表 ID 编号明细（点击复制）</span>
            <span>${
              tokData.templateTokens != null && tokData.templateTokens > 0
                ? `+${tokData.templateTokens} ChatML 模板 tok`
                : escapeHtml(tokData.tokenizerClass)
            }</span>
          </div>
          <div class="tok-chips-wrap">${items.map(buildTokenChipHtml).join("")}</div>
        `;
      } else {
        detailPanel.hidden = true;
        detailPanel.innerHTML = "";
      }
    }
  } else {
    tokRow.innerHTML = tokCount != null ? `<span>Qwen3 (${tokCount}/${maxTok} tok)</span>` : "";
    if (detailPanel) {
      detailPanel.hidden = true;
      detailPanel.innerHTML = "";
    }
  }
}

function renderWaterfallRows(totalMs, slowestSpanId) {
  const body = $("waterfallBody");
  if (!activeTrace.order.length) {
    body.innerHTML = `<div class="wf-empty">发送提示词生成图片，或点击聊天记录中的「查看 Tracing」加载完整调用树与耗时占比。</div>`;
    return;
  }

  const childrenMap = new Map();
  for (const sid of activeTrace.order) {
    const sp = activeTrace.spans.get(sid);
    if (!sp) continue;
    // 若 parent_id 不在当前 spans 集合中（如中断/局部 Trace），自动挂载到顶层防止瀑布树空白
    const pid = sp.parent_id && activeTrace.spans.has(sp.parent_id) ? sp.parent_id : "__root__";
    if (!childrenMap.has(pid)) childrenMap.set(pid, []);
    childrenMap.get(pid).push(sp);
  }

  const rows = [];
  function walk(parentKey, depth) {
    const list = childrenMap.get(parentKey) || [];
    for (const sp of list) {
      // 跳过 root / denoise_loop 包装行以保持瀑布图高密度紧凑（保留其直接子节点）
      if (sp.span_id === "root" || sp.span_id === "denoise_loop") {
        walk(sp.span_id, depth);
        continue;
      }

      const kids = childrenMap.get(sp.span_id) || [];
      const hasKids = kids.length > 0;
      const isCollapsed = activeTrace.collapsed.has(sp.span_id);
      const dur =
        sp.duration_ms != null
          ? sp.duration_ms
          : sp.status === "running"
          ? Math.max(15, activeTrace.liveNowMs - sp.start_ms)
          : 0;
      const sharePct = ((dur / Math.max(totalMs, 1)) * 100).toFixed(1);
      const leftPct = Math.min(98, Math.max(0, (sp.start_ms / Math.max(totalMs, 1)) * 100));
      const widthPct = Math.min(100 - leftPct, Math.max(2, (dur / Math.max(totalMs, 1)) * 100));

      const isSelected = activeTrace.selectedSpanId === sp.span_id;
      const isSlowest = slowestSpanId && sp.span_id === slowestSpanId;
      const color = KIND_COLOR[sp.kind] || "#64748B";
      const padLeft = depth * 12;
      const toggleIcon = hasKids ? (isCollapsed ? "▶" : "▼") : depth > 0 ? "└" : "";
      const cacheInlineTag =
        sp.kind === "model" && sp.attributes?.cache_hit != null
          ? sp.attributes.cache_hit
            ? `<span class="cache-inline-tag is-hit">命中</span>`
            : `<span class="cache-inline-tag is-cold">冷加载</span>`
          : "";

      rows.push(`
        <div class="wf-row ${isSelected ? "selected" : ""} ${isSlowest ? "is-slowest" : ""} ${
          depth > 0 ? "muted-name" : ""
        }" data-span-id="${escapeHtml(sp.span_id)}">
          <div class="wf-label-cell" style="padding-left:${padLeft}px">
            <span class="wf-toggle" data-toggle-id="${hasKids ? escapeHtml(sp.span_id) : ""}">${toggleIcon}</span>
            <span class="wf-name" title="${escapeHtml(sp.label || sp.name)}">${escapeHtml(sp.label || sp.name)}</span>
            ${cacheInlineTag}
            ${isSlowest ? `<span class="slowest-tag">最慢</span>` : ""}
          </div>
          <div class="wf-track">
            <div class="wf-bar ${sp.status === "running" ? "running" : ""}" style="left:${leftPct.toFixed(
              2
            )}%;width:${widthPct.toFixed(2)}%;background:${color};"></div>
          </div>
          <div class="wf-metrics">${fmtMs(dur)} · ${sharePct}%</div>
        </div>
      `);

      if (hasKids && !isCollapsed) {
        walk(sp.span_id, depth + 1);
      }
    }
  }

  walk("__root__", 0);
  body.innerHTML = rows.join("");
}

function renderSpanInspector(spanId) {
  const box = $("inspectorBody");
  const sp = spanId ? activeTrace.spans.get(spanId) : null;
  if (!sp) {
    box.innerHTML = `<div class="inspector-empty">点击上方任意 Span 行检视该步潜空间预览、张量统计与显存读数。</div>`;
    return;
  }

  const attrs = sp.attributes || {};
  const thumbHtml = sp.preview_b64
    ? `<img class="insp-thumb" id="inspPreviewImg" src="${sp.preview_b64}" alt="预览" title="点击放大查看" />`
    : "";

  const pairs = [];
  if (sp.kind === "model" && attrs.cache_hit != null) {
    pairs.push([
      "缓存状态",
      attrs.cache_hit ? "⚡ 热缓存命中 (免 I/O)" : "◎ 冷加载 (SSD → 内存)",
      false,
    ]);
    if (cacheStats.model_total > 0) {
      const pct = ((cacheStats.model_hits / cacheStats.model_total) * 100).toFixed(1);
      pairs.push([
        "历史累计命中率",
        `${pct}% (${cacheStats.model_hits} / ${cacheStats.model_total})`,
        false,
      ]);
    }
  }
  if (sp.kind === "tokenize") {
    const td = extractQueryTokenizerData(sp);
    if (td) {
      pairs.push(["分词器类型", `${td.family} · ${td.tokenizerClass}`, false]);
      pairs.push([
        "Query / 总 Token",
        `${td.queryTokenCount} 词片 / ${td.totalTokens ?? td.queryTokenCount} (${td.maxTokens})`,
        false,
      ]);
      if (attrs.prompt_chars != null) {
        pairs.push(["原文字符数", `${attrs.prompt_chars} chars`, false]);
      }
      if (td.templateTokens != null) {
        pairs.push(["模板开销", `+${td.templateTokens} ChatML tok`, false]);
      }
    }
  }
  if (attrs.context_mode) {
    const modeText =
      attrs.context_mode === "carryover"
        ? "无损沿用上文"
        : attrs.context_mode === "rewrite"
        ? "Qwen3 融合改写"
        : "首轮直出";
    pairs.push(["上下文模式", modeText, false]);
  }
  if (attrs.effective_prompt) pairs.push(["最终提示词", String(attrs.effective_prompt), false]);
  if (attrs.context_speed_tps != null)
    pairs.push(["融合速度", `${attrs.context_speed_tps} tok/s`, false]);
  if (attrs.title) pairs.push(["浓缩标题", String(attrs.title), false]);
  if (attrs.title_speed_tps != null)
    pairs.push(["标题生成", `${attrs.title_speed_tps} tok/s`, false]);
  if (attrs.delta_rms != null) pairs.push(["delta_rms", String(attrs.delta_rms), false]);
  if (attrs.sigma_t != null) pairs.push(["sigma_t", String(attrs.sigma_t), false]);
  if (attrs.latent_std != null) pairs.push(["latent_std", String(attrs.latent_std), false]);
  if (attrs.dit_token_speed_tps != null)
    pairs.push(["DiT 吞吐", `${attrs.dit_token_speed_tps} tok/s`, false]);
  if (attrs.token_count != null)
    pairs.push(["Tokens", `${attrs.token_count} / ${attrs.max_tokens || 512}`, false]);
  if (attrs.token_speed_tps != null)
    pairs.push(["编码速度", `${attrs.token_speed_tps} tok/s`, false]);
  if (attrs.embedding_shape) pairs.push(["Embedding", attrs.embedding_shape, false]);
  if (attrs.latent_shape) pairs.push(["Latent", attrs.latent_shape, false]);
  if (attrs.output_rgb_shape) pairs.push(["RGB 输出", attrs.output_rgb_shape, false]);
  if (attrs.noise_rms != null && pairs.length < 4) pairs.push(["noise_rms", String(attrs.noise_rms), false]);

  pairs.push(["耗时", fmtMs(sp.duration_ms), false]);
  pairs.push([
    "Active / Peak",
    `${sp.mem_active_gb ?? "—"} / ${sp.mem_peak_gb ?? "—"} GB`,
    true,
  ]);

  const topPairs = pairs.slice(0, 4);
  box.innerHTML = `
    ${thumbHtml}
    <div class="insp-grid">
      ${topPairs
        .map(
          ([k, v, isRed]) => `
        <div class="insp-kv" title="${escapeHtml(k)}: ${escapeHtml(v)}">
          <span class="insp-k">${escapeHtml(k)}</span>
          <span class="insp-v ${isRed ? "red" : ""}">${escapeHtml(v)}</span>
        </div>
      `
        )
        .join("")}
    </div>
  `;

  const imgEl = $("inspPreviewImg");
  if (imgEl && sp.preview_b64) {
    imgEl.addEventListener("click", () => {
      const frames = (activeTrace?.stepFrames || []).filter((f) => f && f.src);
      if (frames.length > 1) {
        const gallery = frames.map((f) => ({
          src: f.src,
          meta: `${f.label || "Step"} · ${f.duration_ms != null ? fmtMs(f.duration_ms) : ""}`.replace(/ · $/, ""),
          path: null,
          modelId: activeTrace?.meta?.model_id || null,
          shortLabel: f.label || "",
        }));
        const hitIdx = Math.max(
          0,
          frames.findIndex((f) => f.span_id === sp.span_id || f.src === sp.preview_b64)
        );
        openLightbox(sp.preview_b64, `${sp.label} · ${fmtMs(sp.duration_ms)}`, null, {
          gallery,
          index: hitIdx,
        });
      } else {
        openLightbox(sp.preview_b64, `${sp.label} · ${fmtMs(sp.duration_ms)}`, null, {
          modelId: activeTrace?.meta?.model_id || null,
        });
      }
    });
  }
}

// ==================== LOAD TRACE FOR A CHAT MESSAGE ====================
function extractStepFramesFromSpans(spans) {
  const frames = [];
  for (const sp of spans) {
    if (sp.kind === "latent" && sp.preview_b64) {
      frames.push({ label: "S0", title: "Step 0 · 初始潜空间噪声", preview_b64: sp.preview_b64, span_id: sp.span_id });
    } else if (sp.kind === "dit_step" && sp.preview_b64) {
      const st = sp.attributes?.step ?? "?";
      const sg = sp.attributes?.sigma_next != null ? ` σ=${Number(sp.attributes.sigma_next).toFixed(3)}` : "";
      frames.push({
        label: `S${st}`,
        title: `Step ${st}${sg} (${fmtMs(sp.duration_ms)})`,
        preview_b64: sp.preview_b64,
        span_id: sp.span_id,
      });
    } else if (sp.kind === "io" && sp.preview_b64) {
      frames.push({ label: "Final", title: "Final · 16通道 VAE 成片", preview_b64: sp.preview_b64, span_id: sp.span_id });
    }
  }
  return frames;
}

async function inspectMessageTrace(imagePath, openDrawer = true) {
  if (!imagePath) return;
  const seq = ++inspectSeq;
  inspectingLive = false;
  if (openDrawer && window.__ensureRightPaneOpen) window.__ensureRightPaneOpen();
  inspectedImagePath = imagePath;

  let loaded = traceCache.get(imagePath);
  if (!loaded) {
    try {
      const raw = await invoke("get_trace_for_image", { path: imagePath });
      if (seq !== inspectSeq) return;
      if (raw && Array.isArray(raw.spans) && raw.spans.length > 0) {
        loaded = {
          header: raw.header || {},
          spans: raw.spans,
          stepFrames: extractStepFramesFromSpans(raw.spans),
        };
        traceCache.set(imagePath, loaded);
      }
    } catch (err) {
      console.error("get_trace_for_image error:", err);
      if (seq !== inspectSeq) return;
    }
  }
  if (seq !== inspectSeq) return;

  activeTrace = createEmptyTrace();
  activeTrace.image_path = imagePath;

  if (loaded) {
    activeTrace.trace_id = loaded.header?.trace_id || "历史 Trace";
    activeTrace.started_at = loaded.header?.started_at || null;
    activeTrace.meta = loaded.header?.meta || {};
    activeTrace.summary = loaded.header?.summary || {};
    activeTrace.stepFrames = loaded.stepFrames;
    for (const sp of loaded.spans) {
      activeTrace.spans.set(sp.span_id, sp);
      activeTrace.order.push(sp.span_id);
      if (sp.kind === "dit_step") activeTrace.collapsed.add(sp.span_id);
    }
    const bn = computeLiveBottleneck(getTraceTotalMs());
    activeTrace.selectedSpanId = bn?.span_id || activeTrace.order.find((id) => id.startsWith("step_")) || activeTrace.order[0];
  } else {
    $("traceIdLabel").textContent = "历史旧图（无 Trace 记录）";
  }

  renderTracingPanel();
  patchChatFeedTraceUI(imagePath);
}

// ==================== GENERATION & MULTI-TURN CONVERSATION ====================
function syncUnifiedSendBtn() {
  const mode = studioApi?.getCurrentMode() || "chat";
  const busy =
    mode === "arena"
      ? Boolean(studioApi?.isArenaRunning())
      : mode === "video"
      ? Boolean(studioApi?.isVideoRunning())
      : isGenerating;

  const btn = $("sendBtn");
  const sendIcon = $("sendIcon");
  const stopIcon = $("stopIcon");
  if (!btn) return;

  btn.classList.toggle("stopping", busy);
  if (!busy) btn.classList.remove("is-cancelling");

  const idleTitle =
    mode === "arena"
      ? "开始多模型 PK (⌘ + Enter)"
      : mode === "video"
      ? "开始生成 LTX-2.3 音画视频 (⌘ + Enter)"
      : "发送生成 (⌘ + Enter)";
  const busyTitle =
    mode === "arena"
      ? "停止当前模型 PK"
      : mode === "video"
      ? "停止当前视频渲染"
      : "停止当前生成（不卸载模型）";

  btn.setAttribute("aria-label", busy ? busyTitle : idleTitle);
  btn.title = busy ? busyTitle : idleTitle;

  if (sendIcon) {
    sendIcon.style.display = busy ? "none" : "block";
    sendIcon.setAttribute("aria-hidden", String(busy));
  }
  if (stopIcon) {
    stopIcon.style.display = busy ? "block" : "none";
    stopIcon.setAttribute("aria-hidden", String(!busy));
  }
}

function setSendingState(busy) {
  isGenerating = busy;
  if (!busy) isCancelling = false;
  syncUnifiedSendBtn();
  updateEngineStatus(
    busy ? "status-dot busy" : "status-dot ready",
    busy ? "MLX 推理中..." : "MLX 常驻内存就绪"
  );
}

async function handleSendOrStop() {
  if (isGenerating) {
    if (isCancelling) {
      showToast("正在等待当前采样步结束并停止...");
      return;
    }
    isCancelling = true;
    const btn = $("sendBtn");
    if (btn) {
      btn.classList.add("is-cancelling");
      btn.title = "正在停止当前生成...";
    }
    updateEngineStatus("status-dot busy", "正在停止推理...");
    const st = $("liveStatusText");
    if (st) st.textContent = "正在优雅中断当前采样步骤（当前步结束后立即停止）...";
    await invoke("cancel_generation");
    showToast("正在优雅中断当前采样步骤...");
    return;
  }
  if (studioApi && studioApi.isArenaRunning()) {
    showToast("「模型 PK」正在运行中，请先等待完成或停止", true);
    return;
  }
  if (studioApi && studioApi.isVideoRunning()) {
    showToast("视频渲染正在运行中，请先等待完成或停止", true);
    return;
  }

  const prompt = $("promptInput").value.trim();
  if (!prompt) {
    showToast("请先输入中文画面描述或修改指令", true);
    return;
  }

  closeAllPopovers();
  stopStepReplay();

  // Ensure active session exists & detect first turn for async background 4-bit title summarization
  let sess = getActiveSession();
  const canReuseActive = Boolean(
    sess && (sess.messages.length === 0 || (!isArenaSession(sess) && !isVideoSession(sess)))
  );
  const instantTitle = summarizeTitle(prompt);
  let isFirstTurn = false;
  if (!canReuseActive) {
    const now = Date.now();
    isFirstTurn = true;
    sess = {
      id: `sess_${now}`,
      title: instantTitle,
      created_at_ms: now,
      updated_at_ms: now,
      messages: [],
      session_kind: null,
      archived: false,
      archived_at_ms: null,
    };
    sessions.unshift(sess);
    activeSessionId = sess.id;
    sidebarView = "active";
  } else {
    isFirstTurn =
      sess.messages.length === 0 ||
      sess.title === "新对话" ||
      sess.title === "新模型 PK" ||
      sess.title === "新视频创作";
    sess.session_kind = null;
    if (sess.archived) {
      sess.archived = false;
      sess.archived_at_ms = null;
      sidebarView = "active";
    }
    if (isFirstTurn) {
      sess.title = instantTitle;
    }
  }

  // 收集当前会话最近多轮上下文历史（在压入本轮新消息之前抓取），避免回复「继续」或追问修改时丢失前文场景
  const priorHistory = sess.messages
    .slice(-8)
    .filter((m) => (m.prompt || m.effective_prompt) && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({
      role: m.role,
      prompt: m.prompt || "",
      effective_prompt: m.effective_prompt || null,
      status: m.status || null,
      has_image: Boolean(m.image_path),
    }));

  // 若用户在中断/停止轮次后直接回复纯续写指令且当前未另选底图，顺带沿用上一轮参考底图
  const pureContClean = prompt.replace(/[\s.。!！?？,，、~～…"'“”‘’]/g, "").toLowerCase();
  const isPureCont = /^(继续|继续吧|继续生成|继续生成吧|继续画|接着|接着画|接着生成|重新生成|重试|再试一次|再来一张|再画一张|再生成一张|再来|重画|再出图|continue|resume|retry|again)$/.test(
    pureContClean
  );
  if (isPureCont && !cfg.ref_image && sess.messages.length > 0) {
    const prevAssist = [...sess.messages].reverse().find((m) => m.role === "assistant");
    if (prevAssist && !prevAssist.image_path && prevAssist.ref_image) {
      setRefImage(prevAssist.ref_image, prevAssist.ref_strength ?? cfg.ref_strength);
    }
  }

  // 完全异步后台触发 4-bit Qwen3-4B 标题浓缩：不 await、不阻塞生图或任何其他 query，完成后就地替换标题
  if (isFirstTurn) {
    void invoke("summarize_session_title", {
      sessionId: sess.id,
      prompt,
    }).catch(() => {});
  }

  const now = Date.now();
  const userMsg = {
    id: `msg_u_${now}`,
    role: "user",
    prompt,
    created_at_ms: now,
    ref_image: cfg.ref_image,
    ref_strength: cfg.ref_image ? cfg.ref_strength : null,
    image_path: null,
    filename: null,
    width: null,
    height: null,
    steps: null,
    seed: null,
    quantize: null,
    elapsed_sec: null,
    ttft_ms: null,
    token_count: null,
    max_tokens: null,
    token_speed_tps: null,
    active_mem_gb: null,
    peak_mem_gb: null,
    file_size_mb: null,
    has_trace: false,
    status: null,
    stopped_step: null,
    stopped_percent: null,
    badge_text: null,
    partial_preview_b64: null,
    partial_trace_path: null,
    effective_prompt: null,
    context_mode: null,
  };
  const liveMsgId = `msg_a_${now}`;
  const currentModelName = getModelDisplayName(cfg.model_id);
  const inProgressAssistMsg = {
    id: liveMsgId,
    role: "assistant",
    model_id: cfg.model_id,
    model_name: currentModelName,
    prompt,
    created_at_ms: now + 1,
    ref_image: cfg.ref_image,
    ref_strength: cfg.ref_image ? cfg.ref_strength : null,
    image_path: null,
    filename: null,
    width: cfg.width,
    height: cfg.height,
    steps: cfg.steps,
    seed: cfg.seed >= 0 ? cfg.seed : null,
    quantize: cfg.quantize,
    elapsed_sec: 0,
    ttft_ms: null,
    token_count: null,
    max_tokens: 512,
    token_speed_tps: null,
    active_mem_gb: null,
    peak_mem_gb: null,
    file_size_mb: null,
    has_trace: false,
    status: "generating",
    stopped_step: 0,
    stopped_percent: 3,
    badge_text: "准备中",
    partial_preview_b64: null,
    partial_trace_path: null,
    effective_prompt: null,
    context_mode: null,
  };
  sess.messages.push(userMsg, inProgressAssistMsg);
  sess.updated_at_ms = now;
  // Move active session to top
  sessions = [sess, ...sessions.filter((s) => s.id !== sess.id)];
  await persistSessions();
  studioApi?.syncModeLockUI?.();

  $("promptInput").value = "";
  saveUiSnapshot();
  const reqId = `req_${reqCounter++}`;

  pendingGen = {
    reqId,
    sessionId: sess.id,
    msgId: liveMsgId,
    model_id: cfg.model_id,
    model_name: currentModelName,
    prompt,
    ref_image: cfg.ref_image,
    ref_strength: cfg.ref_image ? cfg.ref_strength : null,
    width: cfg.width,
    height: cfg.height,
    steps: cfg.steps,
    totalSteps: cfg.steps,
    stepDone: 0,
    quantize: cfg.quantize,
    startMs: Date.now(),
    percent: 3,
    statusText: "正在发送指令至 Apple MLX 引擎...",
    badgeText: "准备中",
    currentPreview: null,
    partialTracePath: null,
    stepFrames: [],
    timerId: null,
  };

  liveTrace = createEmptyTrace();
  activeTrace = liveTrace;
  inspectingLive = true;
  inspectedImagePath = "__live__";

  setSendingState(true);
  updateEngineStatus("status-dot busy", "MLX 推理中...");

  // Live timer ticks elapsed + growing Waterfall bars (only redraw right panel if viewing live!)
  pendingGen.timerId = setInterval(() => {
    if (!pendingGen) return;
    const elapsedMs = Date.now() - pendingGen.startMs;
    if (liveTrace) liveTrace.liveNowMs = elapsedMs;
    const lbl = $("liveElapsedLabel");
    if (lbl) lbl.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    const subEl = $("liveSubHint");
    if (subEl && activeSessionId === pendingGen.sessionId) {
      subEl.textContent = getLivePlaceholderCopy(pendingGen).subHint;
    }
    if (inspectingLive && activeTrace === liveTrace) {
      renderTracingPanel();
    }
  }, 250);

  renderSessionList();
  renderChatFeed(true);
  renderTracingPanel();

  try {
    await invoke("generate_image", {
      params: {
        req_id: reqId,
        session_id: sess.id,
        model_id: cfg.model_id,
        prompt,
        width: cfg.width,
        height: cfg.height,
        steps: cfg.steps,
        seed: cfg.seed,
        quantize: cfg.quantize,
        use_fp16: cfg.use_fp16,
        ref_image: cfg.ref_image,
        ref_strength: cfg.ref_strength,
        preview_mode: cfg.preview_mode,
        needs_title: false,
        history: priorHistory,
      },
    });
  } catch (err) {
    liveTrace = null;
    inspectingLive = false;
    cleanupPending();
    setSendingState(false);
    inProgressAssistMsg.status = "error";
    inProgressAssistMsg.badge_text = "启动失败";
    await persistSessions();
    updateEngineStatus("status-dot error", "MLX 启动失败");
    showToast(String(err), true);
    renderSessionList();
    renderChatFeed(false);
  }
}

function cleanupPending() {
  if (pendingGen?.timerId) clearInterval(pendingGen.timerId);
  pendingGen = null;
}

function cleanupPendingArena() {
  if (pendingArena?.timerId) clearInterval(pendingArena.timerId);
  pendingArena = null;
}

function cleanupPendingVideo() {
  if (pendingVideo?.timerId) clearInterval(pendingVideo.timerId);
  pendingVideo = null;
}

// ==================== VIDEO CONVERSATION LIFECYCLE (UNIFIED WITH LEFT SIDEBAR) ====================
async function createVideoConversationRound({
  reqId,
  prompt,
  width,
  height,
  frames,
  fps,
  seed,
  refImage,
  refStrength,
}) {
  closeAllPopovers();
  stopStepReplay();

  let sess = getActiveSession();
  const canReuseActive = Boolean(sess && (sess.messages.length === 0 || isVideoSession(sess)));
  const instantTitle = summarizeTitle(prompt);
  let isFirstTurn = false;

  if (!canReuseActive) {
    const now = Date.now();
    isFirstTurn = true;
    sess = {
      id: `sess_vid_${now}`,
      title: instantTitle,
      created_at_ms: now,
      updated_at_ms: now,
      messages: [],
      session_kind: "video",
      archived: false,
      archived_at_ms: null,
    };
    sessions.unshift(sess);
    activeSessionId = sess.id;
    sidebarView = "active";
  } else {
    isFirstTurn =
      sess.messages.length === 0 ||
      sess.title === "新对话" ||
      sess.title === "新视频创作" ||
      sess.title === "新模型 PK";
    sess.session_kind = "video";
    if (sess.archived) {
      sess.archived = false;
      sess.archived_at_ms = null;
      sidebarView = "active";
    }
    if (isFirstTurn) sess.title = instantTitle;
  }

  if (isFirstTurn) {
    void invoke("summarize_session_title", {
      sessionId: sess.id,
      prompt,
    }).catch(() => {});
  }

  const now = Date.now();
  const videoMode = refImage ? "i2v" : "t2v";
  const userMsg = {
    id: `msg_vu_${now}`,
    role: "user",
    kind: "video",
    arena_models: null,
    arena_results: null,
    prompt,
    created_at_ms: now,
    ref_image: refImage || null,
    ref_strength: refImage ? refStrength : null,
    image_path: null,
    video_path: null,
    frames,
    fps,
    duration_sec: null,
    video_mode: videoMode,
    video_phase: null,
    filename: null,
    width,
    height,
    steps: null,
    seed: seed >= 0 ? seed : null,
    model_id: "ltx-2.3-video",
    model_name: "LTX-2.3 Distilled",
    quantize: 4,
    elapsed_sec: null,
    ttft_ms: null,
    token_count: null,
    max_tokens: null,
    token_speed_tps: null,
    active_mem_gb: null,
    peak_mem_gb: null,
    file_size_mb: null,
    has_trace: false,
    status: null,
    stopped_step: null,
    stopped_percent: null,
    badge_text: null,
    partial_preview_b64: null,
    partial_trace_path: null,
    effective_prompt: null,
    context_mode: null,
  };

  const assistMsgId = `msg_va_${now}`;
  const assistMsg = {
    id: assistMsgId,
    role: "assistant",
    kind: "video",
    arena_models: null,
    arena_results: null,
    prompt,
    created_at_ms: now + 1,
    ref_image: refImage || null,
    ref_strength: refImage ? refStrength : null,
    image_path: null,
    video_path: null,
    frames,
    fps,
    duration_sec: Math.round((frames / fps) * 100) / 100,
    video_mode: videoMode,
    video_phase: "gemma_encode",
    filename: null,
    width,
    height,
    steps: null,
    seed: seed >= 0 ? seed : null,
    model_id: "ltx-2.3-video",
    model_name: "LTX-2.3 Distilled",
    quantize: 4,
    elapsed_sec: 0,
    ttft_ms: null,
    token_count: null,
    max_tokens: null,
    token_speed_tps: null,
    active_mem_gb: null,
    peak_mem_gb: null,
    file_size_mb: null,
    has_trace: false,
    status: "generating",
    stopped_step: null,
    stopped_percent: 4,
    badge_text: null,
    partial_preview_b64: null,
    partial_trace_path: null,
    effective_prompt: null,
    context_mode: null,
  };

  sess.messages.push(userMsg, assistMsg);
  sess.updated_at_ms = now;
  sessions = [sess, ...sessions.filter((s) => s.id !== sess.id)];
  await persistSessions();
  studioApi?.syncModeLockUI?.();

  $("promptInput").value = "";
  saveUiSnapshot();

  cleanupPendingVideo();
  pendingVideo = {
    reqId,
    sessionId: sess.id,
    msgId: assistMsgId,
    startMs: Date.now(),
    phase: "gemma_encode",
    percent: 4,
    log: "正在自动卸载生图显存并启动 LTX-2.3 MLX 视频进程...",
    previewB64: null,
    timerId: setInterval(() => {
      if (!pendingVideo) return;
      const lbl = $("liveVideoElapsed");
      if (lbl) lbl.textContent = `${((Date.now() - pendingVideo.startMs) / 1000).toFixed(1)}s`;
    }, 300),
  };

  renderSessionList();
  if ($("stageVideo")) $("stageVideo").hidden = true;
  if ($("stageChat")) $("stageChat").hidden = false;
  renderChatFeed(true);
  return { sessionId: sess.id, msgId: assistMsgId };
}

function getPendingVideoMsg() {
  if (!pendingVideo) return null;
  const sess = sessions.find((s) => s.id === pendingVideo.sessionId);
  const msg = sess?.messages.find((m) => m.id === pendingVideo.msgId);
  return sess && msg ? { sess, msg } : null;
}

function handleVideoStart(ev) {
  const ctx = getPendingVideoMsg();
  if (!ctx || !pendingVideo) return;
  pendingVideo.phase = "gemma_encode";
  pendingVideo.percent = 6;
  pendingVideo.log = `开始渲染 ${ev.width}×${ev.height} · ${ev.frames} 帧 (${ev.fps} fps)...`;
  ctx.msg.width = ev.width ?? ctx.msg.width;
  ctx.msg.height = ev.height ?? ctx.msg.height;
  ctx.msg.frames = ev.frames ?? ctx.msg.frames;
  ctx.msg.fps = ev.fps ?? ctx.msg.fps;
  ctx.msg.video_phase = "gemma_encode";
  patchLiveVideoCard(ctx.sess.id, ctx.msg.id);
}

function handleVideoProgress(ev) {
  const ctx = getPendingVideoMsg();
  if (!ctx || !pendingVideo) return;
  const prevPct = pendingVideo.percent;
  if (ev.phase) {
    pendingVideo.phase = ev.phase;
    ctx.msg.video_phase = ev.phase;
  }
  const pct = Math.max(4, Math.min(99, Number(ev.percent) || prevPct || 4));
  pendingVideo.percent = pct;
  ctx.msg.stopped_percent = pct;
  if (ev.log) pendingVideo.log = ev.log;
  patchLiveVideoCard(ctx.sess.id, ctx.msg.id);
  if (pct !== prevPct) {
    renderSessionList();
  }
}

function handleVideoPreview(ev) {
  const ctx = getPendingVideoMsg();
  if (!ctx || !pendingVideo || !ev.preview_b64) return;
  pendingVideo.previewB64 = ev.preview_b64;
  ctx.msg.partial_preview_b64 = ev.preview_b64;
  patchLiveVideoCard(ctx.sess.id, ctx.msg.id);
  renderSessionList();
}

async function handleVideoDone(ev) {
  const ctx = getPendingVideoMsg();
  const totalSec = pendingVideo
    ? Number(((Date.now() - pendingVideo.startMs) / 1000).toFixed(1))
    : ev.elapsed_sec ?? null;
  cleanupPendingVideo();
  if (!ctx) return;

  Object.assign(ctx.msg, {
    status: "done",
    video_path: ev.video_path || null,
    filename: ev.filename || null,
    width: ev.width ?? ctx.msg.width,
    height: ev.height ?? ctx.msg.height,
    frames: ev.frames ?? ctx.msg.frames,
    fps: ev.fps ?? ctx.msg.fps,
    duration_sec: ev.duration_sec ?? ctx.msg.duration_sec,
    seed: ev.seed ?? ctx.msg.seed,
    elapsed_sec: ev.elapsed_sec ?? totalSec,
    file_size_mb: ev.file_size_mb ?? null,
    video_phase: "ffmpeg_mux",
    stopped_percent: 100,
    badge_text: null,
  });
  ctx.sess.updated_at_ms = Date.now();
  await persistSessions();
  renderSessionList();
  if (activeSessionId === ctx.sess.id) {
    renderChatFeed(true);
  }
}

async function handleVideoCancelled(ev) {
  const ctx = getPendingVideoMsg();
  cleanupPendingVideo();
  if (!ctx) return;
  ctx.msg.status = "cancelled";
  ctx.msg.badge_text = ev?.message || "已手动停止本次视频生成";
  ctx.sess.updated_at_ms = Date.now();
  await persistSessions();
  renderSessionList();
  if (activeSessionId === ctx.sess.id) {
    renderChatFeed(false);
  }
}

async function handleVideoError(ev) {
  const ctx = getPendingVideoMsg();
  cleanupPendingVideo();
  if (!ctx) return;
  ctx.msg.status = "error";
  ctx.msg.badge_text = ev?.message || "视频生成出错";
  ctx.sess.updated_at_ms = Date.now();
  await persistSessions();
  renderSessionList();
  if (activeSessionId === ctx.sess.id) {
    renderChatFeed(false);
  }
}

// ==================== MULTI-MODEL PK CONVERSATION LIFECYCLE ====================
async function createArenaConversationRound({ reqId, models, prompt, width, height, seed }) {
  closeAllPopovers();
  stopStepReplay();

  let sess = getActiveSession();
  const canReuseActive = Boolean(sess && (sess.messages.length === 0 || isArenaSession(sess)));
  const instantTitle = summarizeTitle(prompt);
  let isFirstTurn = false;

  if (!canReuseActive) {
    const now = Date.now();
    isFirstTurn = true;
    sess = {
      id: `sess_pk_${now}`,
      title: instantTitle,
      created_at_ms: now,
      updated_at_ms: now,
      messages: [],
      session_kind: "arena",
      archived: false,
      archived_at_ms: null,
    };
    sessions.unshift(sess);
    activeSessionId = sess.id;
    sidebarView = "active";
  } else {
    isFirstTurn = sess.messages.length === 0 || sess.title === "新对话" || sess.title === "新模型 PK";
    sess.session_kind = "arena";
    if (sess.archived) {
      sess.archived = false;
      sess.archived_at_ms = null;
      sidebarView = "active";
    }
    if (isFirstTurn) sess.title = instantTitle;
  }

  if (isFirstTurn) {
    void invoke("summarize_session_title", {
      sessionId: sess.id,
      prompt,
    }).catch(() => {});
  }

  const now = Date.now();
  const userMsg = {
    id: `msg_u_${now}`,
    role: "user",
    kind: "arena",
    arena_models: [...models],
    arena_results: null,
    prompt,
    created_at_ms: now,
    ref_image: null,
    ref_strength: null,
    image_path: null,
    filename: null,
    width: null,
    height: null,
    steps: null,
    seed: null,
    model_id: null,
    model_name: null,
    quantize: null,
    elapsed_sec: null,
    ttft_ms: null,
    token_count: null,
    max_tokens: null,
    token_speed_tps: null,
    active_mem_gb: null,
    peak_mem_gb: null,
    file_size_mb: null,
    has_trace: false,
    status: null,
    stopped_step: null,
    stopped_percent: null,
    badge_text: null,
    partial_preview_b64: null,
    partial_trace_path: null,
    effective_prompt: null,
    context_mode: null,
  };

  const assistMsgId = `msg_pk_${now}`;
  const initialResults = models.map((mid) => {
    const meta = modelCatalog.find((m) => m.id === mid);
    return {
      model_id: mid,
      model_name: meta?.name || getModelDisplayName(mid),
      status: "queued",
      image_path: null,
      filename: null,
      width,
      height,
      steps: meta?.default_steps || null,
      seed: seed >= 0 ? seed : null,
      elapsed_sec: null,
      ttft_ms: null,
      peak_mem_gb: null,
      active_mem_gb: null,
      file_size_mb: null,
      has_trace: false,
      stopped_percent: 0,
      badge_text: "等待串行调度",
      partial_preview_b64: null,
    };
  });

  const assistMsg = {
    id: assistMsgId,
    role: "assistant",
    kind: "arena",
    arena_models: [...models],
    arena_results: initialResults,
    prompt,
    created_at_ms: now + 1,
    ref_image: null,
    ref_strength: null,
    image_path: null,
    filename: null,
    width,
    height,
    steps: null,
    seed: seed >= 0 ? seed : null,
    model_id: null,
    model_name: null,
    quantize: null,
    elapsed_sec: 0,
    ttft_ms: null,
    token_count: null,
    max_tokens: null,
    token_speed_tps: null,
    active_mem_gb: null,
    peak_mem_gb: null,
    file_size_mb: null,
    has_trace: false,
    status: "generating",
    stopped_step: null,
    stopped_percent: 0,
    badge_text: null,
    partial_preview_b64: null,
    partial_trace_path: null,
    effective_prompt: null,
    context_mode: null,
  };

  sess.messages.push(userMsg, assistMsg);
  sess.updated_at_ms = now;
  sessions = [sess, ...sessions.filter((s) => s.id !== sess.id)];
  await persistSessions();
  studioApi?.syncModeLockUI?.();

  $("promptInput").value = "";
  saveUiSnapshot();

  cleanupPendingArena();
  pendingArena = {
    reqId,
    sessionId: sess.id,
    msgId: assistMsgId,
    startMs: Date.now(),
    timerId: setInterval(() => {
      if (!pendingArena) return;
      const lbl = $("liveArenaElapsed");
      if (lbl) lbl.textContent = `${((Date.now() - pendingArena.startMs) / 1000).toFixed(1)}s`;
    }, 250),
  };

  renderSessionList();
  // 立即展示统一的对话流视图（带本次 PK 用户气泡 + 实时多模型对比卡）
  if ($("stageArena")) $("stageArena").hidden = true;
  if ($("stageChat")) $("stageChat").hidden = false;
  renderChatFeed(true);
  return { sessionId: sess.id, msgId: assistMsgId };
}

function getPendingArenaMsg() {
  if (!pendingArena) return null;
  const sess = sessions.find((s) => s.id === pendingArena.sessionId);
  const msg = sess?.messages.find((m) => m.id === pendingArena.msgId);
  return sess && msg ? { sess, msg } : null;
}

function handleArenaSeedResolved(seed) {
  const ctx = getPendingArenaMsg();
  if (!ctx) return;
  ctx.msg.seed = seed;
  for (const r of ctx.msg.arena_results || []) r.seed = seed;
  patchArenaMessageHead(ctx.sess.id, ctx.msg.id);
  persistSessions();
}

function handleArenaModelStart(modelId, modelName) {
  const ctx = getPendingArenaMsg();
  if (!ctx) return;
  const item = (ctx.msg.arena_results || []).find((r) => r.model_id === modelId);
  if (!item) return;
  item.status = "running";
  if (modelName) item.model_name = modelName;
  item.stopped_percent = 5;
  item._percent = 5;
  item.badge_text = `正在加载 ${modelName || modelId}...`;
  patchArenaMessageCell(ctx.sess.id, ctx.msg.id, modelId, false);
  renderSessionList();
}

function handleArenaModelProgress(ev) {
  const ctx = getPendingArenaMsg();
  if (!ctx || !ev.model_id) return;
  const item = (ctx.msg.arena_results || []).find((r) => r.model_id === ev.model_id);
  if (!item) return;
  item.status = "running";
  item._step = ev.step ?? item._step;
  item._total_steps = ev.total_steps ?? item._total_steps;
  item._percent = ev.percent ?? item._percent;
  item.stopped_percent = ev.percent ?? item.stopped_percent;
  item._elapsed = ev.elapsed ?? item._elapsed;
  item.peak_mem_gb = ev.peak_mem_gb ?? item.peak_mem_gb;
  item.badge_text = ev.message || item.badge_text;
  if (ev.preview_b64) item.partial_preview_b64 = ev.preview_b64;
  patchArenaMessageCell(ctx.sess.id, ctx.msg.id, ev.model_id, false);
}

async function handleArenaModelDone(result) {
  const ctx = getPendingArenaMsg();
  if (!ctx || !result?.model_id) return;
  const item = (ctx.msg.arena_results || []).find((r) => r.model_id === result.model_id);
  if (!item) return;
  Object.assign(item, {
    model_name: result.model_name || item.model_name,
    status: "done",
    image_path: result.image_path || null,
    filename: result.filename || null,
    width: result.width ?? item.width,
    height: result.height ?? item.height,
    steps: result.steps ?? item.steps,
    seed: result.seed ?? item.seed,
    elapsed_sec: result.elapsed_sec ?? null,
    ttft_ms: result.ttft_ms ?? null,
    peak_mem_gb: result.peak_mem_gb ?? null,
    active_mem_gb: result.active_mem_gb ?? null,
    file_size_mb: result.file_size_mb ?? null,
    has_trace: true,
    stopped_percent: 100,
    badge_text: null,
    partial_preview_b64: null,
  });
  ctx.sess.updated_at_ms = Date.now();
  await persistSessions();
  patchArenaMessageCell(ctx.sess.id, ctx.msg.id, result.model_id, true);
  renderSessionList();
  if (activeSessionId === ctx.sess.id && result.image_path) {
    await inspectMessageTrace(result.image_path, false);
  }
}

async function handleArenaModelFailed(modelId, errorMsg) {
  const ctx = getPendingArenaMsg();
  if (!ctx || !modelId) return;
  const item = (ctx.msg.arena_results || []).find((r) => r.model_id === modelId);
  if (!item) return;
  item.status = "failed";
  item.badge_text = errorMsg ? `推理失败: ${errorMsg}` : "已中断或失败";
  await persistSessions();
  patchArenaMessageCell(ctx.sess.id, ctx.msg.id, modelId, false);
  renderSessionList();
}

async function handleArenaComplete(seed, count) {
  const ctx = getPendingArenaMsg();
  const totalSec = pendingArena ? Number(((Date.now() - pendingArena.startMs) / 1000).toFixed(1)) : null;
  cleanupPendingArena();
  if (!ctx) return;

  if (seed != null) ctx.msg.seed = seed;
  ctx.msg.elapsed_sec = totalSec;
  let anyIncomplete = false;
  for (const r of ctx.msg.arena_results || []) {
    if (r.status === "queued" || r.status === "running") {
      r.status = "cancelled";
      anyIncomplete = true;
    } else if (r.status === "failed") {
      anyIncomplete = true;
    }
  }
  ctx.msg.status = count > 0 && !anyIncomplete ? "done" : count > 0 ? "done" : "cancelled";
  ctx.sess.updated_at_ms = Date.now();
  await persistSessions();
  renderSessionList();
  if (activeSessionId === ctx.sess.id) {
    renderChatFeed(false);
  }
}

// ==================== LIGHTBOX（多图画廊 + 始终居中缩放 + 小手平移 + 剪贴板/另存为） ====================
const lbState = {
  items: [],
  index: 0,
  zoom: 1,
  panX: 0,
  panY: 0,
  isDragging: false,
  dragMoved: false,
  dragStartX: 0,
  dragStartY: 0,
  panStartX: 0,
  panStartY: 0,
  wheelTid: null,
  copiedTid: null,
};

function currentLightboxItem() {
  return lbState.items[lbState.index] || null;
}

function getLightboxNativeScale() {
  const img = $("lightboxImg");
  if (!img || !img.naturalWidth || !img.clientWidth) return 1.85;
  const ratio = img.naturalWidth / img.clientWidth;
  return Math.max(1.85, Math.min(4.5, ratio));
}

function clampLightboxPan() {
  const img = $("lightboxImg");
  const vp = $("lightboxViewport");
  if (!img || !vp || lbState.zoom <= 1.01) {
    lbState.panX = 0;
    lbState.panY = 0;
    return;
  }
  const scaledW = img.clientWidth * lbState.zoom;
  const scaledH = img.clientHeight * lbState.zoom;
  const vpRect = vp.getBoundingClientRect();
  const maxX = Math.max(48, (scaledW - vpRect.width) / 2 + 56);
  const maxY = Math.max(48, (scaledH - vpRect.height) / 2 + 56);
  lbState.panX = Math.max(-maxX, Math.min(maxX, lbState.panX));
  lbState.panY = Math.max(-maxY, Math.min(maxY, lbState.panY));
}

function applyLightboxTransform() {
  const img = $("lightboxImg");
  const stage = $("lightboxStage");
  const zoomBtn = $("lightboxZoomBtn");
  const zoomPill = $("lightboxZoomPill");
  if (!img || !stage) return;

  clampLightboxPan();
  const isZoomed = lbState.zoom > 1.015;
  img.style.transform = isZoomed
    ? `translate3d(${lbState.panX}px, ${lbState.panY}px, 0) scale(${lbState.zoom})`
    : "";
  stage.classList.toggle("is-zoomed", isZoomed);

  if (zoomBtn) {
    zoomBtn.classList.toggle("is-active", isZoomed);
    zoomBtn.dataset.tip = isZoomed ? "适应窗口 (0)" : "1:1 原始像素 (0 复原)";
    const expandSvg = zoomBtn.querySelector(".lb-icon-expand");
    const fitSvg = zoomBtn.querySelector(".lb-icon-fit");
    if (expandSvg) expandSvg.hidden = isZoomed;
    if (fitSvg) fitSvg.hidden = !isZoomed;
  }
  if (zoomPill) {
    zoomPill.hidden = !isZoomed;
    if (isZoomed) {
      zoomPill.textContent = `${Math.round(lbState.zoom * 100)}%`;
    }
  }
  if ($("lightboxZoomOutBtn")) {
    $("lightboxZoomOutBtn").disabled = lbState.zoom <= 1.01;
  }
  if ($("lightboxZoomInBtn")) {
    $("lightboxZoomInBtn").disabled = lbState.zoom >= 4.95;
  }
}

function setLightboxZoom(nextZoom, { keepCenter = true } = {}) {
  const clamped = Math.max(1, Math.min(5, nextZoom));
  if (clamped <= 1.02) {
    lbState.zoom = 1;
    lbState.panX = 0;
    lbState.panY = 0;
  } else {
    const prevZoom = lbState.zoom || 1;
    if (keepCenter || prevZoom <= 1.02) {
      lbState.panX = 0;
      lbState.panY = 0;
    } else {
      const ratio = clamped / prevZoom;
      lbState.panX *= ratio;
      lbState.panY *= ratio;
    }
    lbState.zoom = clamped;
  }
  applyLightboxTransform();
}

function resetLightboxCopyIcon() {
  const btn = $("lightboxCopyBtn");
  if (!btn) return;
  btn.classList.remove("is-copied");
  const icCopy = btn.querySelector(".lb-icon-copy");
  const icDone = btn.querySelector(".lb-icon-copied");
  if (icCopy) icCopy.hidden = false;
  if (icDone) icDone.hidden = true;
}

function renderLightboxFilmstrip() {
  const strip = $("lightboxFilmstrip");
  const stage = $("lightboxStage");
  if (!strip || !stage) return;
  const multi = lbState.items.length > 1;
  strip.hidden = !multi;
  stage.classList.toggle("has-filmstrip", multi);
  if (!multi) {
    strip.innerHTML = "";
    return;
  }
  strip.innerHTML = lbState.items
    .map((it, idx) => {
      const tag = it.shortLabel || (it.modelId ? getModelVisual(it.modelId).shortTitle : `#${idx + 1}`);
      return `
        <button type="button" class="lb-thumb-btn ${idx === lbState.index ? "active" : ""}" data-lb-idx="${idx}" title="${escapeHtml(it.meta || tag)}">
          <img src="${escapeHtml(it.src)}" alt="" decoding="async" />
          <span class="lb-thumb-tag">${escapeHtml(tag)}</span>
        </button>
      `;
    })
    .join("");
}

function syncLightboxFilmstripActive() {
  const strip = $("lightboxFilmstrip");
  if (!strip || strip.hidden) return;
  strip.querySelectorAll(".lb-thumb-btn").forEach((el, idx) => {
    const active = idx === lbState.index;
    el.classList.toggle("active", active);
    if (active) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  });
}

function showLightboxIndex(idx) {
  if (!lbState.items.length) return;
  const nextIdx = Math.max(0, Math.min(lbState.items.length - 1, idx));
  lbState.index = nextIdx;
  const item = lbState.items[nextIdx];
  const img = $("lightboxImg");
  if (img) {
    img.src = item.src || "";
  }

  // 重置居中视角
  lbState.zoom = 1;
  lbState.panX = 0;
  lbState.panY = 0;
  lbState.isDragging = false;
  lbState.dragMoved = false;
  $("lightboxStage")?.classList.remove("is-dragging", "is-wheel-zooming");
  applyLightboxTransform();
  resetLightboxCopyIcon();

  const badgeEl = $("lightboxModelBadge");
  if (badgeEl) {
    if (item.modelId) {
      badgeEl.innerHTML = renderModelBadgeHtml(item.modelId, "xs");
      badgeEl.hidden = false;
    } else {
      badgeEl.innerHTML = "";
      badgeEl.hidden = true;
    }
  }
  if ($("lightboxMeta")) $("lightboxMeta").textContent = item.meta || "";

  const multi = lbState.items.length > 1;
  if ($("lightboxCounter")) {
    $("lightboxCounter").hidden = !multi;
    $("lightboxCounter").textContent = `${nextIdx + 1} / ${lbState.items.length}`;
  }
  if ($("lightboxPrevBtn")) {
    $("lightboxPrevBtn").hidden = !multi;
    $("lightboxPrevBtn").disabled = nextIdx <= 0;
  }
  if ($("lightboxNextBtn")) {
    $("lightboxNextBtn").hidden = !multi;
    $("lightboxNextBtn").disabled = nextIdx >= lbState.items.length - 1;
  }

  const hasFile = Boolean(item.path);
  if ($("lightboxEditBtn")) $("lightboxEditBtn").hidden = !hasFile;
  if ($("lightboxVideoBtn")) $("lightboxVideoBtn").hidden = !hasFile;
  if ($("lightboxPreviewBtn")) $("lightboxPreviewBtn").hidden = !hasFile;
  if ($("lightboxFinderBtn")) $("lightboxFinderBtn").hidden = !hasFile;
  if ($("lightboxCopyBtn")) $("lightboxCopyBtn").hidden = !hasFile && !item.src?.startsWith("data:");
  if ($("lightboxSaveBtn")) $("lightboxSaveBtn").hidden = !hasFile && !item.src?.startsWith("data:");

  syncLightboxFilmstripActive();
}

function openLightbox(src, metaText, absPath, extra = {}) {
  const gallery =
    Array.isArray(extra?.gallery) && extra.gallery.length
      ? extra.gallery
      : [
          {
            src,
            meta: metaText || "",
            path: absPath || null,
            modelId: extra?.modelId || null,
            shortLabel: extra?.shortLabel || "",
          },
        ];
  lbState.items = gallery;
  lbState.index = Math.max(0, Math.min(gallery.length - 1, Number(extra?.index) || 0));

  renderLightboxFilmstrip();
  showLightboxIndex(lbState.index);

  const lb = $("lightbox");
  lb.classList.add("is-open");
  lb.setAttribute("aria-hidden", "false");
}

function closeLightbox() {
  const lb = $("lightbox");
  if (!lb) return;
  lb.classList.remove("is-open");
  lb.setAttribute("aria-hidden", "true");
  lbState.isDragging = false;
  $("lightboxStage")?.classList.remove("is-dragging", "is-wheel-zooming");
}

function isLightboxOpen() {
  return Boolean($("lightbox")?.classList.contains("is-open"));
}

async function copyCurrentLightboxImage() {
  const item = currentLightboxItem();
  if (!item) return;
  try {
    await invoke("copy_image_to_clipboard", {
      path: item.path || null,
      dataUrl: !item.path && item.src?.startsWith("data:") ? item.src : null,
    });
    const btn = $("lightboxCopyBtn");
    if (btn) {
      btn.classList.add("is-copied");
      const icCopy = btn.querySelector(".lb-icon-copy");
      const icDone = btn.querySelector(".lb-icon-copied");
      if (icCopy) icCopy.hidden = true;
      if (icDone) icDone.hidden = false;
      clearTimeout(lbState.copiedTid);
      lbState.copiedTid = setTimeout(resetLightboxCopyIcon, 1500);
    }
    showToast("已复制原图到剪贴板，可直接 ⌘V 粘贴");
  } catch (err) {
    showToast(`复制图片失败: ${err}`, true);
  }
}

async function saveCurrentLightboxImage() {
  const item = currentLightboxItem();
  if (!item) return;
  try {
    const suggested = item.path
      ? item.path.split("/").pop()
      : `${(item.shortLabel || "corse_preview").replace(/[^a-zA-Z0-9_\-]/g, "_")}.png`;
    const saved = await invoke("save_image_as", {
      path: item.path || null,
      dataUrl: !item.path && item.src?.startsWith("data:") ? item.src : null,
      suggestedName: suggested,
    });
    if (saved) {
      const name = String(saved).split("/").pop() || saved;
      showToast(`已另存为 ${name}`);
    }
  } catch (err) {
    showToast(`另存为失败: ${err}`, true);
  }
}

function buildSessionImageGallery(sess) {
  const gallery = [];
  if (!sess?.messages?.length) return gallery;
  for (const m of sess.messages) {
    if (m.role !== "assistant") continue;
    if (m.kind === "arena" && Array.isArray(m.arena_results)) {
      for (const r of m.arena_results) {
        const src = r.image_path ? assetUrl(r.image_path) : r.partial_preview_b64 || "";
        if (!src) continue;
        const vis = getModelVisual(r.model_id);
        gallery.push({
          msgId: m.id,
          modelId: r.model_id,
          shortLabel: vis.shortTitle,
          src,
          path: r.image_path || null,
          meta: `${r.model_name || vis.title} · ${r.width || "?"}×${r.height || "?"} · ${
            r.elapsed_sec ?? "—"
          }s · Seed ${r.seed ?? m.seed ?? "—"}`,
        });
      }
    } else {
      const src = m.image_path ? assetUrl(m.image_path) : m.partial_preview_b64 || "";
      if (!src) continue;
      const mid = m.model_id || (m.quantize === 8 ? "z-image-turbo-q8" : "z-image-turbo");
      const vis = getModelVisual(mid);
      gallery.push({
        msgId: m.id,
        modelId: mid,
        shortLabel: vis.shortTitle,
        src,
        path: m.image_path || null,
        meta: `${vis.title} · ${m.width || "?"}×${m.height || "?"} · ${
          m.file_size_mb ? `${m.file_size_mb} MB · ` : ""
        }Seed ${m.seed ?? "—"}`,
      });
    }
  }
  return gallery;
}

// ==================== BIND ALL UI INTERACTIONS ====================
function bindUIEvents() {
  initSplitters();
  initScrollEdges();

  $("newSessionBtn").addEventListener("click", createNewSession);
  $("archiveFooterBtn").addEventListener("click", () => {
    setSidebarView(sidebarView === "archived" ? "active" : "archived");
  });
  $("exitArchiveBtn").addEventListener("click", () => setSidebarView("active"));
  $("openFolderBtn").addEventListener("click", () => invoke("open_outputs_folder"));
  $("restartBtn").addEventListener("click", restartEngineCleanly);
  $("efbRestartBtn")?.addEventListener("click", restartEngineCleanly);
  $("efbEnvRepairBtn")?.addEventListener("click", () => {
    hideEngineFaultBanner();
    onboardingApi?.openOnboarding(1, { compactWindow: false });
  });
  $("efbDismissBtn")?.addEventListener("click", hideEngineFaultBanner);

  // 捕获阶段监听 <img> 加载失败：自动清理失效参考底图，或为磁盘上被误删的成图/缩略图原地渲染优雅降级占位
  $("sessionList")?.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const row = img.closest(".session-item");
      const fallback = document.createElement("div");
      fallback.className = "session-thumb";
      fallback.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
      if (img.classList.contains("session-thumb")) {
        img.replaceWith(fallback);
        if (row) row._thumbEl = fallback;
      } else {
        const wrap = img.closest(".session-thumb");
        if (wrap) {
          wrap.replaceWith(fallback);
          if (row) row._thumbEl = fallback;
        }
      }
    },
    true
  );

  $("composerTop")?.addEventListener(
    "error",
    (e) => {
      const el = e.target;
      if (el?.id === "refChipThumb" && cfg.ref_image) {
        setRefImage(null);
        showToast("引用的参考图片已被移动或删除，已自动清除失效引用");
      } else if (el?.id === "videoRefThumb") {
        studioApi?.setVideoRefImage(null);
        showToast("引用的首帧图片已被移动或删除，已自动清除失效引用");
      }
    },
    true
  );

  $("chatFeed")?.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (img.classList.contains("msg-image")) {
        const mid = img.dataset.fallbackMsg || img.closest("[data-msg-id]")?.dataset.msgId || "";
        const box = document.createElement("div");
        box.className = "inline-recovery-box";
        box.innerHTML = `
          <div class="irb-title">本地原图文件已被移动或删除</div>
          <div class="irb-hint">磁盘上的输出图片无法读取，可按原参数重新生成或移除此条记录。</div>
          <div class="irb-actions">
            <button type="button" class="rec-action-btn rec-btn-primary" data-retry-msg="${escapeHtml(mid)}">↻ 按原参数重新生成</button>
            <button type="button" class="rec-action-btn" data-discard-turn="${escapeHtml(mid)}">⌫ 移除此轮</button>
          </div>
        `;
        img.replaceWith(box);
      } else if (img.classList.contains("arena-cell-img")) {
        const cellKey = img.dataset.arenaCellZoom || "";
        const box = document.createElement("div");
        box.className = "arena-cell-empty";
        box.innerHTML = `<span>本地原图文件已被移动或删除</span>${
          cellKey
            ? `<button type="button" class="rec-action-btn rec-btn-xs" data-retry-arena-cell="${escapeHtml(cellKey)}">↻ 单独补跑</button>`
            : ""
        }`;
        img.replaceWith(box);
      }
    },
    true
  );

  // Left sidebar session selection, archive, restore & delete
  $("sessionList").addEventListener("click", async (e) => {
    const archiveBtn = e.target.closest("[data-archive-session]");
    if (archiveBtn) {
      e.stopPropagation();
      hideSessionHoverCard();
      await archiveSession(archiveBtn.dataset.archiveSession);
      return;
    }

    const restoreBtn = e.target.closest("[data-restore-session]");
    if (restoreBtn) {
      e.stopPropagation();
      hideSessionHoverCard();
      await restoreSession(restoreBtn.dataset.restoreSession, false);
      return;
    }

    const delBtn = e.target.closest("[data-del-session]");
    if (delBtn) {
      e.stopPropagation();
      hideSessionHoverCard();
      const sid = delBtn.dataset.delSession;
      if (
        (isGenerating && pendingGen?.sessionId === sid) ||
        (pendingArena && pendingArena.sessionId === sid) ||
        (pendingVideo && pendingVideo.sessionId === sid)
      ) {
        showToast("正在推理中的会话暂不可删除", true);
        return;
      }
      sessions = sessions.filter((s) => s.id !== sid);
      await persistSessions();
      renderSessionList();
      if (activeSessionId === sid) {
        const inArch = sidebarView === "archived";
        const nextItem = sessions.find((s) => Boolean(s.archived) === inArch) || sessions.find((s) => !s.archived) || null;
        activeSessionId = null;
        if (nextItem) {
          selectSession(nextItem.id, false, true);
        } else {
          setRefImage(null);
          inspectedImagePath = null;
          resetActiveTrace();
          renderChatFeed();
          studioApi?.switchMode("chat", { fromSessionSync: true });
          studioApi?.syncModeLockUI?.();
        }
      }
      showToast("已移除该对话记录");
      return;
    }

    const row = e.target.closest("[data-session-id]");
    if (row) {
      hideSessionHoverCard();
      selectSession(row.dataset.sessionId, false);
    }
  });

  // Left sidebar full-text hover tooltip (展示完整标题与全部提示词，绝不截断)
  let hoverCardTimer = null;
  let hoveredSessionId = null;

  function hideSessionHoverCard() {
    clearTimeout(hoverCardTimer);
    hoverCardTimer = null;
    hoveredSessionId = null;
    const card = $("sessionHoverCard");
    if (card) card.hidden = true;
  }

  function showSessionHoverCard(rowEl, sid) {
    const sess = sessions.find((s) => s.id === sid);
    const card = $("sessionHoverCard");
    if (!sess || !card || !rowEl.isConnected) return;

    const firstPrompt =
      sess.messages.find((m) => m.role === "user" && m.prompt?.trim())?.prompt?.trim() ||
      sess.messages.find((m) => m.prompt?.trim())?.prompt?.trim() ||
      "";
    const cleanTitle = (sess.title || "").trim();
    const titleIsTruncatedPrefix =
      cleanTitle.endsWith("…") && firstPrompt.startsWith(cleanTitle.slice(0, -1));
    const arenaMetaLine = isArenaSession(sess)
      ? (() => {
          const info = getSessionArenaInfo(sess);
          const names = info.modelIds.map((id) => getModelVisual(id).shortTitle || id);
          return names.length
            ? `<div class="shc-pk-line">模型 PK · ${escapeHtml(names.join(" + "))}</div>`
            : `<div class="shc-pk-line">多模型 PK 会话</div>`;
        })()
      : isVideoSession(sess)
      ? (() => {
          const info = getSessionVideoInfo(sess);
          const parts = [
            "LTX-2.3 音画视频",
            info.isI2V ? "I2V" : "T2V",
            info.durationSec != null ? `${Number(info.durationSec).toFixed(1)}s` : null,
          ].filter(Boolean);
          return `<div class="shc-video-line">${escapeHtml(parts.join(" · "))}</div>`;
        })()
      : "";

    if (firstPrompt && !titleIsTruncatedPrefix && cleanTitle !== firstPrompt) {
      card.innerHTML = `<div class="shc-title">${escapeHtml(cleanTitle)}</div>${arenaMetaLine}<div class="shc-body">${escapeHtml(
        firstPrompt
      )}</div>`;
    } else {
      const fullText = firstPrompt || cleanTitle;
      if (!fullText) return;
      card.innerHTML = `${arenaMetaLine}<div class="shc-body" style="color:var(--ink);">${escapeHtml(fullText)}</div>`;
    }

    card.style.visibility = "hidden";
    card.hidden = false;
    const rowRect = rowEl.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const left = Math.min(window.innerWidth - cardRect.width - 14, rowRect.right + 10);
    const maxTop = Math.max(52, window.innerHeight - cardRect.height - 14);
    const top = Math.max(52, Math.min(rowRect.top, maxTop));
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
    card.style.visibility = "visible";
  }

  $("sessionList").addEventListener("mouseover", (e) => {
    if (e.target.closest(".session-row-actions")) {
      hideSessionHoverCard();
      return;
    }
    const row = e.target.closest(".session-item[data-session-id]");
    if (!row) {
      hideSessionHoverCard();
      return;
    }
    const sid = row.dataset.sessionId;
    if (sid === hoveredSessionId) return;
    clearTimeout(hoverCardTimer);
    hoveredSessionId = sid;
    hoverCardTimer = setTimeout(() => showSessionHoverCard(row, sid), 180);
  });
  $("sessionList").addEventListener("mouseleave", hideSessionHoverCard);
  $("sessionList").addEventListener("scroll", hideSessionHoverCard, { passive: true });

  // Center chat feed delegated clicks
  $("chatFeed").addEventListener("click", async (e) => {
    const restoreBannerBtn = e.target.closest("[data-restore-banner]");
    if (restoreBannerBtn) {
      await restoreSession(restoreBannerBtn.dataset.restoreBanner, true);
      return;
    }

    const sess = getActiveSession();
    if (!sess) return;

    // 多模型 PK 卡片内按钮事件委托
    const parseArenaCellKey = (raw) => {
      if (!raw) return null;
      const [mid, modelId] = raw.split("|");
      const msg = sess.messages.find((m) => m.id === mid);
      const item = msg?.arena_results?.find((r) => r.model_id === modelId);
      return msg && item ? { msg, item } : null;
    };

    const arenaZoomBtn = e.target.closest("[data-arena-cell-zoom]");
    if (arenaZoomBtn) {
      const hit = parseArenaCellKey(arenaZoomBtn.dataset.arenaCellZoom);
      if (hit) {
        const gallery = (hit.msg.arena_results || [])
          .map((r) => {
            const rSrc = r.image_path ? assetUrl(r.image_path) : r.partial_preview_b64 || "";
            if (!rSrc) return null;
            const vis = getModelVisual(r.model_id);
            return {
              src: rSrc,
              path: r.image_path || null,
              modelId: r.model_id,
              shortLabel: vis.shortTitle,
              meta: `${r.model_name || vis.title} · ${r.width || "?"}×${r.height || "?"} · ${
                r.elapsed_sec ?? "—"
              }s · Seed ${r.seed ?? hit.msg.seed ?? "—"}`,
            };
          })
          .filter(Boolean);
        const startIdx = Math.max(
          0,
          gallery.findIndex((g) => g.modelId === hit.item.model_id)
        );
        if (gallery.length) {
          openLightbox(gallery[startIdx].src, gallery[startIdx].meta, gallery[startIdx].path, {
            gallery,
            index: startIdx,
          });
        }
      }
      return;
    }

    const arenaTraceBtn = e.target.closest("[data-arena-cell-trace]");
    if (arenaTraceBtn) {
      const hit = parseArenaCellKey(arenaTraceBtn.dataset.arenaCellTrace);
      if (hit?.item.image_path) {
        await inspectMessageTrace(hit.item.image_path, true);
      }
      return;
    }

    const welcomePickBtn = e.target.closest("[data-welcome-pick-model]");
    if (welcomePickBtn) {
      e.stopPropagation();
      togglePopover("quantBtn", "quantPopover");
      return;
    }

    const arenaEditBtn = e.target.closest("[data-arena-cell-edit]");
    if (arenaEditBtn) {
      const hit = parseArenaCellKey(arenaEditBtn.dataset.arenaCellEdit);
      if (hit?.item.image_path) {
        prepareCrossModeSession("chat");
        setRefImage(hit.item.image_path, cfg.ref_strength);
        studioApi?.switchMode("chat");
        $("promptInput").focus();
        showToast(`已新建生图对话并引用 ${getModelVisual(hit.item.model_id).shortTitle} 成图作为底图`);
      }
      return;
    }

    const arenaVidBtn = e.target.closest("[data-arena-cell-video]");
    if (arenaVidBtn) {
      const hit = parseArenaCellKey(arenaVidBtn.dataset.arenaCellVideo);
      if (hit?.item.image_path && studioApi) {
        studioApi.sendImageToVideo(hit.item.image_path);
      }
      return;
    }

    const arenaFinderBtn = e.target.closest("[data-arena-cell-finder]");
    if (arenaFinderBtn) {
      const hit = parseArenaCellKey(arenaFinderBtn.dataset.arenaCellFinder);
      if (hit?.item.image_path) invoke("reveal_in_finder", { path: hit.item.image_path });
      return;
    }

    const discardTurnBtn = e.target.closest("[data-discard-turn]");
    if (discardTurnBtn) {
      await discardTurnAndRestorePrompt(sess, discardTurnBtn.dataset.discardTurn);
      return;
    }

    if (e.target.closest("[data-recover-restart-engine]")) {
      await restartEngineCleanly();
      return;
    }

    if (e.target.closest("[data-recover-open-models]")) {
      studioApi?.openModelDrawer();
      return;
    }

    if (e.target.closest("[data-recover-clear-ref]")) {
      setRefImage(null);
      studioApi?.setVideoRefImage(null);
      showToast("已清除失效参考图片，可直接点击重试");
      return;
    }

    if (e.target.closest("[data-recover-repair-env]")) {
      onboardingApi?.openOnboarding(1, { compactWindow: false });
      return;
    }

    const retryArenaCellBtn = e.target.closest("[data-retry-arena-cell]");
    if (retryArenaCellBtn) {
      const hit = parseArenaCellKey(retryArenaCellBtn.dataset.retryArenaCell);
      if (hit) {
        await retryArenaSubsetInPlace(sess, hit.msg, [hit.item.model_id]);
      }
      return;
    }

    const retryArenaFailedBtn = e.target.closest("[data-retry-arena-failed]");
    if (retryArenaFailedBtn) {
      const msg = sess.messages.find((m) => m.id === retryArenaFailedBtn.dataset.retryArenaFailed);
      if (msg && Array.isArray(msg.arena_results)) {
        const failedIds = msg.arena_results.filter((r) => r.status !== "done").map((r) => r.model_id);
        if (failedIds.length) {
          await retryArenaSubsetInPlace(sess, msg, failedIds);
        }
      }
      return;
    }

    const retryArenaInplaceBtn = e.target.closest("[data-retry-arena-inplace]");
    if (retryArenaInplaceBtn) {
      const msg = sess.messages.find((m) => m.id === retryArenaInplaceBtn.dataset.retryArenaInplace);
      if (msg) {
        await retryArenaSubsetInPlace(sess, msg, null);
      }
      return;
    }

    const retryArenaBtn = e.target.closest("[data-retry-arena-msg]");
    if (retryArenaBtn) {
      if (isGenerating || pendingArena || pendingVideo) {
        showToast("当前已有推理任务正在运行，请先等待或停止", true);
        return;
      }
      const msg = sess.messages.find((m) => m.id === retryArenaBtn.dataset.retryArenaMsg);
      if (msg) {
        const hasIncomplete = (msg.arena_results || []).some((r) => r.status !== "done");
        if (hasIncomplete) {
          await retryArenaSubsetInPlace(sess, msg, null);
        } else if (msg.prompt) {
          $("promptInput").value = msg.prompt;
          studioApi?.switchMode("arena", { showConversation: true });
          studioApi?.handleArenaRunOrStop();
        }
      }
      return;
    }

    const vidOpenSysBtn = e.target.closest("[data-video-open-sys]");
    if (vidOpenSysBtn) {
      const msg = sess.messages.find((m) => m.id === vidOpenSysBtn.dataset.videoOpenSys);
      if (msg?.video_path) invoke("open_in_preview", { path: msg.video_path });
      return;
    }

    const vidFinderBtn = e.target.closest("[data-video-finder]");
    if (vidFinderBtn) {
      const msg = sess.messages.find((m) => m.id === vidFinderBtn.dataset.videoFinder);
      if (msg?.video_path) invoke("reveal_in_finder", { path: msg.video_path });
      return;
    }

    const vidSeedBtn = e.target.closest("[data-video-seed]");
    if (vidSeedBtn) {
      const msg = sess.messages.find((m) => m.id === vidSeedBtn.dataset.videoSeed);
      if (msg?.seed != null) {
        studioApi?.setVideoSeed(msg.seed);
        showToast(`已锁定视频种子: ${msg.seed}`);
      }
      return;
    }

    const retryVidBtn = e.target.closest("[data-retry-video-msg]");
    if (retryVidBtn) {
      if (isGenerating || pendingArena || pendingVideo) {
        showToast("当前已有推理任务正在运行，请先等待或停止", true);
        return;
      }
      const idx = sess.messages.findIndex((m) => m.id === retryVidBtn.dataset.retryVideoMsg);
      const msg = idx >= 0 ? sess.messages[idx] : null;
      if (msg?.prompt) {
        const isInc = msg.status !== "done" || !msg.video_path;
        if (isInc) {
          if (idx > 0 && sess.messages[idx - 1]?.role === "user") {
            sess.messages.splice(idx - 1, 2);
          } else {
            sess.messages.splice(idx, 1);
          }
          await persistSessions();
        }
        $("promptInput").value = msg.prompt;
        if (msg.width && msg.height) studioApi?.setVideoResolution(msg.width, msg.height);
        if (msg.frames && $("videoFramesSelect")) $("videoFramesSelect").value = String(msg.frames);
        if (msg.fps && $("videoFpsSelect")) $("videoFpsSelect").value = String(msg.fps);
        studioApi?.syncVideoTuneSummary?.();
        studioApi?.setVideoRefImage(msg.ref_image || null, msg.ref_strength ?? null);
        studioApi?.switchMode("video", { showConversation: sess.messages.length > 0, fromSessionSync: true });
        studioApi?.handleVideoRunOrStop();
      }
      return;
    }

    const editBtn = e.target.closest("[data-edit-msg]");
    if (editBtn) {
      const msg = sess.messages.find((m) => m.id === editBtn.dataset.editMsg);
      if (msg?.image_path) {
        setRefImage(msg.image_path, cfg.ref_strength);
        $("promptInput").focus();
        showToast("已引用该图片作为底图，输入修改指令即可二次创作");
      }
      return;
    }

    const videoBtn = e.target.closest("[data-video-msg]");
    if (videoBtn) {
      const msg = sess.messages.find((m) => m.id === videoBtn.dataset.videoMsg);
      if (msg?.image_path && studioApi) {
        studioApi.sendImageToVideo(msg.image_path);
      }
      return;
    }

    const retryBtn = e.target.closest("[data-retry-msg]");
    if (retryBtn) {
      if (isGenerating || pendingArena || pendingVideo) {
        showToast("当前已有生图任务在运行，请先等待或停止", true);
        return;
      }
      const idx = sess.messages.findIndex((m) => m.id === retryBtn.dataset.retryMsg);
      const msg = idx >= 0 ? sess.messages[idx] : null;
      if (msg?.effective_prompt || msg?.prompt) {
        const isInc = !msg.image_path || msg.status !== "done";
        if (isInc) {
          if (idx > 0 && sess.messages[idx - 1]?.role === "user") {
            sess.messages.splice(idx - 1, 2);
          } else {
            sess.messages.splice(idx, 1);
          }
          await persistSessions();
        }
        $("promptInput").value = msg.effective_prompt || msg.prompt;
        if (msg.model_id) cfg.model_id = msg.model_id;
        if (msg.width && msg.height) {
          cfg.width = msg.width;
          cfg.height = msg.height;
        }
        if (msg.steps) cfg.steps = msg.steps;
        if (msg.quantize) cfg.quantize = msg.quantize;
        setRefImage(msg.ref_image || null, msg.ref_strength ?? cfg.ref_strength);
        syncComposerDisplay();
        renderModelPopover(modelCatalog);
        handleSendOrStop();
      }
      return;
    }

    const zoomBtn = e.target.closest("[data-zoom-msg]");
    if (zoomBtn) {
      const msg = sess.messages.find((m) => m.id === zoomBtn.dataset.zoomMsg);
      const imgSrc = msg?.image_path ? assetUrl(msg.image_path) : msg?.partial_preview_b64 || "";
      if (imgSrc) {
        const gallery = buildSessionImageGallery(sess);
        const startIdx = Math.max(
          0,
          gallery.findIndex((g) => g.msgId === msg.id)
        );
        if (gallery.length) {
          openLightbox(gallery[startIdx].src, gallery[startIdx].meta, gallery[startIdx].path, {
            gallery,
            index: startIdx,
          });
        } else {
          const mid = msg.model_id || (msg.quantize === 8 ? "z-image-turbo-q8" : "z-image-turbo");
          const meta = `${getModelVisual(mid).title} · ${msg.width || "?"}×${msg.height || "?"} · ${
            msg.file_size_mb ? `${msg.file_size_mb} MB · ` : ""
          }Seed ${msg.seed ?? "—"}`;
          openLightbox(imgSrc, meta, msg.image_path || null, { modelId: mid });
        }
      }
      return;
    }

    const finderBtn = e.target.closest("[data-finder-msg]");
    if (finderBtn) {
      const msg = sess.messages.find((m) => m.id === finderBtn.dataset.finderMsg);
      if (msg?.image_path) invoke("reveal_in_finder", { path: msg.image_path });
      return;
    }

    const seedBtn = e.target.closest("[data-seed-msg]");
    if (seedBtn) {
      const msg = sess.messages.find((m) => m.id === seedBtn.dataset.seedMsg);
      if (msg?.seed != null) {
        cfg.seed = msg.seed;
        $("seedInput").value = String(msg.seed);
        showToast(`已锁定种子: ${msg.seed}`);
      }
      return;
    }

    const inspectBtn = e.target.closest("[data-inspect-path]");
    if (inspectBtn && inspectBtn.dataset.inspectPath) {
      await inspectMessageTrace(inspectBtn.dataset.inspectPath, true);
      return;
    }

    const stepBtn = e.target.closest("[data-step-msg]");
    if (stepBtn) {
      stopStepReplay();
      const msg = sess.messages.find((m) => m.id === stepBtn.dataset.stepMsg);
      const idx = Number(stepBtn.dataset.stepIdx);
      const tKey = traceKeyForMsg(msg);
      const cached = tKey ? traceCache.get(tKey) : null;
      const frame = cached?.stepFrames?.[idx];
      if (msg && frame) {
        if (idx === cached.stepFrames.length - 1 && (frame.label === "Final" || !msg.image_path)) {
          msg._previewFrameSrc = null;
          msg._previewFrameLabel = null;
        } else {
          msg._previewFrameSrc = frame.preview_b64;
          msg._previewFrameLabel = frame.label;
        }
        patchMessageStepPreview(msg);
        if (inspectedImagePath === tKey && frame.span_id) {
          activeTrace.selectedSpanId = frame.span_id;
          syncSelectedSpanRow();
        }
      }
      return;
    }

    const resetPrev = e.target.closest("[data-reset-preview]");
    if (resetPrev) {
      stopStepReplay();
      const msg = sess.messages.find((m) => m.id === resetPrev.dataset.resetPreview);
      if (msg) {
        msg._previewFrameSrc = null;
        msg._previewFrameLabel = null;
        patchMessageStepPreview(msg);
      }
      return;
    }

    const replayBtn = e.target.closest("[data-replay-msg]");
    if (replayBtn) {
      const msgId = replayBtn.dataset.replayMsg;
      if (replayState.msgId === msgId) {
        stopStepReplay();
        return;
      }
      stopStepReplay();
      const msg = sess.messages.find((m) => m.id === msgId);
      const tKey = traceKeyForMsg(msg);
      const cached = tKey ? traceCache.get(tKey) : null;
      const frames = cached?.stepFrames || [];
      if (!msg || !frames.length) return;
      let i = 0;
      const tick = () => {
        const f = frames[i];
        msg._previewFrameSrc = f.preview_b64;
        msg._previewFrameLabel = f.label;
        patchMessageStepPreview(msg);
        if (inspectedImagePath === tKey && f.span_id) {
          activeTrace.selectedSpanId = f.span_id;
          syncSelectedSpanRow();
        }
        i = (i + 1) % frames.length;
      };
      replayState.msgId = msgId;
      tick();
      replayState.timerId = setInterval(tick, 620);
    }
  });

  // Slash Command (/) 快捷指令与预设模板面板（替代拥挤的顶部胶囊排）
  slashApi = initSlashCommands({
    textarea: $("promptInput"),
    popoverEl: $("slashPopover"),
    triggerBtn: $("slashTriggerBtn"),
    getCurrentMode: () => studioApi?.getCurrentMode() || "chat",
    isModeLocked: () => Boolean(getSessionLockedMode(getActiveSession())),
    onAfterPromptFill: (cmd) => {
      if (cmd.mode && !getSessionLockedMode(getActiveSession()) && studioApi?.getCurrentMode() !== cmd.mode) {
        studioApi?.switchMode(cmd.mode);
      }
      saveUiSnapshot();
      showToast(`已填入模板「${cmd.title}」`);
    },
    onExecuteAction: (cmd) => {
      if (cmd.action === "ratio" && cmd.payload) {
        cfg.ratio = cmd.payload.ratio;
        cfg.width = cmd.payload.width;
        cfg.height = cmd.payload.height;
        $("aspectPopover")
          ?.querySelectorAll(".menu-opt")
          .forEach((el) => el.classList.toggle("selected", el.dataset.ratio === cfg.ratio));
        syncComposerDisplay();
        showToast(`已切换画幅 ${cfg.ratio} (${cfg.width}×${cfg.height})`);
      } else if (cmd.action === "reset_seed") {
        cfg.seed = -1;
        if ($("seedInput")) $("seedInput").value = "-1";
        if ($("arenaSeedInput")) $("arenaSeedInput").value = "-1";
        if ($("arenaTuneLabel")) $("arenaTuneLabel").textContent = "同 Seed";
        showToast("已重置为随机种子 (-1)");
      } else if (cmd.action === "open_models") {
        studioApi?.openModelDrawer();
      } else if (cmd.action === "clear") {
        if ($("promptInput")) $("promptInput").value = "";
        setRefImage(null);
        showToast("已清空输入框与参考图");
      }
    },
  });
  syncComposerTopVisibility();

  // Composer ref chip actions + 粘贴/拖拽图片直接落盘绑定为参考底图
  $("clearRefBtn").addEventListener("click", () => setRefImage(null));
  $("refChipThumb").addEventListener("click", () => {
    if (cfg.ref_image) {
      openLightbox(assetUrl(cfg.ref_image), `当前参考底图 · 重绘幅度 ${Number(cfg.ref_strength).toFixed(2)}`, cfg.ref_image);
    }
  });
  $("refChipStrengthBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover("tuneBtn", "tunePopover");
  });

  async function attachImageFileAsRef(file, sourceLabel = "粘贴") {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buf));
      const savedPath = await invoke("save_pasted_image", {
        bytes,
        mime: file.type || null,
      });
      setRefImage(savedPath, cfg.ref_strength);
      showToast(`已${sourceLabel}参考图（重绘幅度 ${Number(cfg.ref_strength).toFixed(2)}，发送将自动代入）`);
    } catch (err) {
      showToast(`${sourceLabel}图片失败: ${err}`, true);
    }
  }

  function extractImageFileFromDataTransfer(dt) {
    if (!dt) return null;
    if (dt.items) {
      for (const item of Array.from(dt.items)) {
        if (item.kind === "file" && item.type && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) return f;
        }
      }
    }
    if (dt.files) {
      for (const f of Array.from(dt.files)) {
        if ((f.type && f.type.startsWith("image/")) || /\.(png|jpe?g|webp|gif)$/i.test(f.name || "")) {
          return f;
        }
      }
    }
    return null;
  }

  // 支持在输入框或整个底部输入区直接 ⌘V 粘贴截图/网页图片/访达复制图片
  const composerEl = $("composer");
  composerEl.addEventListener("paste", async (e) => {
    const imgFile = extractImageFileFromDataTransfer(e.clipboardData);
    if (!imgFile) return;
    e.preventDefault();
    await attachImageFileAsRef(imgFile, "粘贴");
  });

  // 支持直接从访达或浏览器拖拽图片到输入框区域作为参考底图
  let dragDepth = 0;
  composerEl.addEventListener("dragenter", (e) => {
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files")) {
      e.preventDefault();
      dragDepth++;
      composerEl.classList.add("drag-over");
    }
  });
  composerEl.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  });
  composerEl.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) composerEl.classList.remove("drag-over");
  });
  composerEl.addEventListener("drop", async (e) => {
    dragDepth = 0;
    composerEl.classList.remove("drag-over");
    const imgFile = extractImageFileFromDataTransfer(e.dataTransfer);
    if (!imgFile) return;
    e.preventDefault();
    await attachImageFileAsRef(imgFile, "拖入");
  });

  $("pickRefBtn").addEventListener("click", async (e) => {
    const mode = studioApi?.getCurrentMode() || "chat";
    if (mode === "arena") {
      e.stopPropagation();
      togglePopover("arenaModelsBtn", "arenaModelsPopover");
      return;
    }
    if (mode === "video") {
      closeAllPopovers();
      await studioApi?.pickVideoFirstFrame();
      return;
    }
    closeAllPopovers();
    const selected = await open({
      multiple: false,
      title: "选择参考图片（图生图 / 二次修改）",
      filters: [{ name: "图片文件", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (typeof selected === "string" && selected) {
      setRefImage(selected, cfg.ref_strength);
    }
  });

  // Popover toggles
  $("aspectBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover("aspectBtn", "aspectPopover");
  });
  $("previewModeBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover("previewModeBtn", "previewPopover");
  });
  $("tuneBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover("tuneBtn", "tunePopover");
  });
  $("quantBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover("quantBtn", "quantPopover");
  });

  // Aspect menu selection
  $("aspectPopover").addEventListener("click", (e) => {
    e.stopPropagation();
    const opt = e.target.closest("[data-ratio]");
    if (!opt) return;
    cfg.ratio = opt.dataset.ratio;
    cfg.width = Number(opt.dataset.w);
    cfg.height = Number(opt.dataset.h);
    $("aspectPopover")
      .querySelectorAll(".menu-opt")
      .forEach((el) => el.classList.toggle("selected", el === opt));
    syncComposerDisplay();
    closeAllPopovers();
  });

  const onCustomDim = () => {
    cfg.width = Math.max(512, Math.min(2048, Number($("customWidthInput").value) || 1024));
    cfg.height = Math.max(512, Math.min(2048, Number($("customHeightInput").value) || 1024));
    cfg.ratio = `${cfg.width}×${cfg.height}`;
    $("aspectPopover")
      .querySelectorAll(".menu-opt")
      .forEach((el) => el.classList.remove("selected"));
    $("aspectBtnLabel").textContent = cfg.ratio;
  };
  $("customWidthInput").addEventListener("change", onCustomDim);
  $("customHeightInput").addEventListener("change", onCustomDim);

  // Preview mode selection
  $("previewPopover").addEventListener("click", (e) => {
    e.stopPropagation();
    const opt = e.target.closest("[data-preview]");
    if (!opt) return;
    cfg.preview_mode = opt.dataset.preview;
    $("previewPopover")
      .querySelectorAll(".menu-opt")
      .forEach((el) => el.classList.toggle("selected", el === opt));
    closeAllPopovers();
  });

  // Model selection (方案 M1：分组紧凑独立行列表 + 底部「+ 新增模型」与「模型库」双入口)
  $("quantPopover").addEventListener("click", (e) => {
    e.stopPropagation();
    const addModelBtn = e.target.closest("[data-add-model]");
    if (addModelBtn) {
      closeAllPopovers();
      onboardingApi?.openOnboarding(1, { compactWindow: false, mode: "add" });
      return;
    }
    const openModelsBtn = e.target.closest("[data-open-models]");
    if (openModelsBtn) {
      closeAllPopovers();
      studioApi?.openModelDrawer();
      return;
    }
    const opt = e.target.closest("[data-model-id]");
    if (!opt) return;
    const mid = opt.dataset.modelId || "z-image-turbo";
    const q = Number(opt.dataset.quant) || 4;
    closeAllPopovers();
    selectImageModel(mid, q);
  });

  // Tune sliders
  $("tunePopover").addEventListener("click", (e) => e.stopPropagation());
  $("stepsSlider").addEventListener("input", () => {
    cfg.steps = Number($("stepsSlider").value);
    syncComposerDisplay();
  });
  $("strengthSlider").addEventListener("input", () => {
    cfg.ref_strength = Number($("strengthSlider").value);
    syncComposerDisplay();
  });
  $("seedInput").addEventListener("change", () => {
    cfg.seed = Number($("seedInput").value || -1);
  });
  $("randomSeedBtn").addEventListener("click", () => {
    cfg.seed = -1;
    $("seedInput").value = "-1";
  });
  $("fp16Check").addEventListener("change", () => {
    cfg.use_fp16 = $("fp16Check").checked;
  });

  // Close popovers on outside click
  document.addEventListener("click", closeAllPopovers);

  // Unified Send button & Cmd+Enter across Chat / Arena PK / Video
  function dispatchModeSendOrStop() {
    const mode = studioApi?.getCurrentMode() || "chat";
    if (mode === "arena") {
      studioApi.handleArenaRunOrStop();
    } else if (mode === "video") {
      studioApi.handleVideoRunOrStop();
    } else {
      handleSendOrStop();
    }
  }

  $("sendBtn").addEventListener("click", dispatchModeSendOrStop);
  $("promptInput").addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      const mode = studioApi?.getCurrentMode() || "chat";
      if (mode === "chat" && isGenerating) {
        showToast("当前正在生成中，点击右下角停止图标可中断生成");
        return;
      }
      if (mode === "arena" && studioApi?.isArenaRunning()) {
        showToast("模型 PK 正在运行中，点击右下角停止图标可中断");
        return;
      }
      if (mode === "video" && studioApi?.isVideoRunning()) {
        showToast("视频正在渲染中，点击右下角停止图标可中断");
        return;
      }
      dispatchModeSendOrStop();
    }
  });

  // Right Tracing panel interactions
  $("bottleneckBanner").addEventListener("click", () => {
    const target = $("bottleneckBanner").dataset.targetSpan;
    if (target && activeTrace.spans.has(target)) {
      activeTrace.selectedSpanId = target;
      activeTrace.collapsed.delete(target);
      renderTracingPanel();
      const row = $("waterfallBody").querySelector(`[data-span-id="${target}"]`);
      row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  });

  $("waterfallBody").addEventListener("click", (e) => {
    const tog = e.target.closest("[data-toggle-id]");
    if (tog && tog.dataset.toggleId) {
      e.stopPropagation();
      const tid = tog.dataset.toggleId;
      if (activeTrace.collapsed.has(tid)) activeTrace.collapsed.delete(tid);
      else activeTrace.collapsed.add(tid);
      renderTracingPanel();
      return;
    }
    const row = e.target.closest("[data-span-id]");
    if (!row) return;
    activeTrace.selectedSpanId = row.dataset.spanId;
    syncSelectedSpanRow();
  });

  // 千问分词展开/收起、悬停双向联动高亮与一键复制 Token + #ID
  const handleTokenUiClick = async (e) => {
    const togBtn = e.target.closest("[data-toggle-tok-detail]");
    if (togBtn) {
      e.stopPropagation();
      tokenDetailExpanded = !tokenDetailExpanded;
      renderTracingPanel();
      return;
    }
    const copyChip = e.target.closest("[data-copy-tok]");
    if (copyChip && copyChip.dataset.copyTok) {
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(copyChip.dataset.copyTok);
        showToast(`已复制分词: ${copyChip.dataset.copyTok}`);
      } catch (_) {}
    }
  };
  $("tokenSummaryRow")?.addEventListener("click", handleTokenUiClick);
  $("tokenDetailPanel")?.addEventListener("click", handleTokenUiClick);

  const highlightTokenIndices = (indices, readoutText) => {
    const panel = $("tokenDetailPanel");
    if (!panel || panel.hidden) return;
    const idxSet = new Set(indices.map(String));
    panel.querySelectorAll(".tok-chip-id[data-tok-idx]").forEach((el) => {
      el.classList.toggle("is-focus", idxSet.has(el.dataset.tokIdx));
    });
    panel.querySelectorAll(".q-seg[data-qseg-indices]").forEach((el) => {
      const segList = (el.dataset.qsegIndices || "").split(",");
      el.classList.toggle(
        "is-focus",
        idxSet.size > 0 && segList.some((x) => idxSet.has(x))
      );
    });
    const readout = $("tokHoverReadout");
    if (readout && readoutText) {
      readout.textContent = readoutText;
    }
  };

  $("tokenDetailPanel")?.addEventListener("mouseover", (e) => {
    const seg = e.target.closest(".q-seg[data-qseg-indices]");
    if (seg) {
      const list = (seg.dataset.qsegIndices || "").split(",").filter(Boolean);
      highlightTokenIndices(list, seg.dataset.tokReadout || "");
      return;
    }
    const chip = e.target.closest(".tok-chip-id[data-tok-idx]");
    if (chip) {
      highlightTokenIndices([chip.dataset.tokIdx], chip.dataset.tokReadout || "");
    }
  });

  $("tokenDetailPanel")?.addEventListener("mouseleave", () => {
    highlightTokenIndices([], "");
  });

  $("revealTraceBtn").addEventListener("click", async () => {
    const p = activeTrace.image_path || inspectedImagePath;
    if (!p) {
      showToast("当前没有可导出的 Trace JSONL 文件", true);
      return;
    }
    try {
      await invoke("reveal_trace_file", { path: p });
    } catch (err) {
      showToast(String(err), true);
    }
  });

  // Lightbox controls（纯图标操作 + 多图左右切换 + 居中缩放 + 小手光标平移 + 剪贴板/另存为）
  $("lightboxCloseBtn")?.addEventListener("click", closeLightbox);
  $("lightboxViewport")?.addEventListener("click", (e) => {
    if (e.target === $("lightboxViewport")) {
      closeLightbox();
    }
  });
  $("lightboxStage")?.addEventListener("click", (e) => {
    if (e.target === $("lightboxStage")) {
      closeLightbox();
    }
  });
  $("lightbox")?.addEventListener("click", (e) => {
    if (e.target === $("lightbox")) {
      closeLightbox();
    }
  });

  $("lightboxPrevBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    showLightboxIndex(lbState.index - 1);
  });
  $("lightboxNextBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    showLightboxIndex(lbState.index + 1);
  });
  $("lightboxFilmstrip")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const btn = e.target.closest("[data-lb-idx]");
    if (btn) showLightboxIndex(Number(btn.dataset.lbIdx));
  });

  $("lightboxZoomOutBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    setLightboxZoom(lbState.zoom / 1.32, { keepCenter: lbState.zoom <= 1.35 });
  });
  $("lightboxZoomInBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = lbState.zoom <= 1.02 ? Math.max(1.5, getLightboxNativeScale() * 0.85) : lbState.zoom * 1.32;
    setLightboxZoom(next, { keepCenter: lbState.zoom <= 1.02 });
  });
  $("lightboxZoomBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (lbState.zoom > 1.02) {
      setLightboxZoom(1, { keepCenter: true });
    } else {
      setLightboxZoom(getLightboxNativeScale(), { keepCenter: true });
    }
  });

  const lbImg = $("lightboxImg");
  if (lbImg) {
    lbImg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || lbState.zoom <= 1.015) return;
      e.preventDefault();
      e.stopPropagation();
      lbState.isDragging = true;
      lbState.dragMoved = false;
      lbState.dragStartX = e.clientX;
      lbState.dragStartY = e.clientY;
      lbState.panStartX = lbState.panX;
      lbState.panStartY = lbState.panY;
      $("lightboxStage")?.classList.add("is-dragging");
      try {
        lbImg.setPointerCapture(e.pointerId);
      } catch (_) {}
    });
    lbImg.addEventListener("pointermove", (e) => {
      if (!lbState.isDragging) return;
      const dx = e.clientX - lbState.dragStartX;
      const dy = e.clientY - lbState.dragStartY;
      if (Math.hypot(dx, dy) >= 4) lbState.dragMoved = true;
      lbState.panX = lbState.panStartX + dx;
      lbState.panY = lbState.panStartY + dy;
      applyLightboxTransform();
    });
    const finishDrag = (e) => {
      if (!lbState.isDragging) return;
      lbState.isDragging = false;
      $("lightboxStage")?.classList.remove("is-dragging");
      try {
        if (lbImg.hasPointerCapture(e.pointerId)) lbImg.releasePointerCapture(e.pointerId);
      } catch (_) {}
    };
    lbImg.addEventListener("pointerup", finishDrag);
    lbImg.addEventListener("pointercancel", finishDrag);

    lbImg.addEventListener("click", (e) => {
      e.stopPropagation();
      if (lbState.dragMoved) {
        lbState.dragMoved = false;
        return;
      }
      // 点击图片始终居中放大/复原，绝不向左偏移
      if (lbState.zoom > 1.02) {
        setLightboxZoom(1, { keepCenter: true });
      } else {
        setLightboxZoom(getLightboxNativeScale(), { keepCenter: true });
      }
    });
  }

  $("lightboxStage")?.addEventListener(
    "wheel",
    (e) => {
      if (!isLightboxOpen()) return;
      e.preventDefault();
      const stage = $("lightboxStage");
      stage.classList.add("is-wheel-zooming");
      clearTimeout(lbState.wheelTid);
      lbState.wheelTid = setTimeout(() => {
        stage.classList.remove("is-wheel-zooming");
      }, 140);
      const factor = Math.exp(-e.deltaY * 0.0022);
      setLightboxZoom(lbState.zoom * factor, { keepCenter: lbState.zoom <= 1.02 });
    },
    { passive: false }
  );

  $("lightboxCopyBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    copyCurrentLightboxImage();
  });
  $("lightboxSaveBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    saveCurrentLightboxImage();
  });
  $("lightboxEditBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = currentLightboxItem();
    if (item?.path) {
      closeLightbox();
      const curSess = getActiveSession();
      const lockedMode = getSessionLockedMode(curSess);
      if (lockedMode && lockedMode !== "chat") {
        prepareCrossModeSession("chat");
      }
      setRefImage(item.path, cfg.ref_strength);
      studioApi?.switchMode("chat", { fromSessionSync: true });
      $("promptInput")?.focus();
      showToast("已引用该图片作为底图，输入修改指令即可继续精修");
    }
  });
  $("lightboxVideoBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = currentLightboxItem();
    if (item?.path && studioApi) {
      closeLightbox();
      studioApi.sendImageToVideo(item.path);
    }
  });
  $("lightboxPreviewBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = currentLightboxItem();
    if (item?.path) invoke("open_in_preview", { path: item.path });
  });
  $("lightboxFinderBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = currentLightboxItem();
    if (item?.path) invoke("reveal_in_finder", { path: item.path });
  });

  window.addEventListener("keydown", (e) => {
    if (isLightboxOpen()) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeLightbox();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (lbState.index > 0) showLightboxIndex(lbState.index - 1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (lbState.index < lbState.items.length - 1) showLightboxIndex(lbState.index + 1);
        return;
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        $("lightboxZoomInBtn")?.click();
        return;
      }
      if (e.key === "-") {
        e.preventDefault();
        $("lightboxZoomOutBtn")?.click();
        return;
      }
      if (e.key === "0") {
        e.preventDefault();
        setLightboxZoom(1, { keepCenter: true });
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        const sel = window.getSelection()?.toString();
        if (!sel) {
          e.preventDefault();
          copyCurrentLightboxImage();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveCurrentLightboxImage();
        return;
      }
      return;
    }

    if (e.key === "Escape") {
      if (slashApi?.isOpen()) {
        slashApi.close();
      } else if (hasOpenPopover()) {
        closeAllPopovers();
      } else if (studioApi?.isModelDrawerOpen()) {
        studioApi.closeModelDrawer();
      }
    }
  });
}

// ==================== MLX BACKEND EVENT LISTENERS ====================
async function bootstrap() {
  bindUIEvents();
  syncComposerDisplay();
  renderModelPopover(modelCatalog);

  await listen("mlx-event", async (event) => {
    const ev = event.payload;
    if (!ev || !ev.type) return;

    if (ev.type === "ready" || ev.type === "pong") {
      hideEngineFaultBanner();
      if (ev.type === "ready") {
        engineIdleUnloaded = false;
      } else if (ev.resident_model_id) {
        engineIdleUnloaded = false;
      }
      if (!isGenerating && !pendingArena && !pendingVideo) {
        updateEngineStatus(
          "status-dot ready",
          engineIdleUnloaded ? "MLX 空闲待命 · 已释放显存" : "MLX 常驻内存就绪"
        );
      }
      return;
    }

    if (ev.type === "auto_unloaded" || ev.type === "unloaded") {
      engineIdleUnloaded = true;
      if (!isGenerating && !pendingArena && !pendingVideo) {
        updateEngineStatus("status-dot ready", "MLX 空闲待命 · 已释放显存");
      }
      return;
    }

    if (ev.type === "arena_model_done") {
      engineIdleUnloaded = false;
      if (ev.cache_stats) {
        syncCacheStats(ev.cache_stats);
        renderTracingPanel();
      }
      return;
    }

    if (ev.type === "engine_crashed") {
      updateEngineStatus("status-dot error", "MLX 引擎已断开");
      const isEnvMissing = ev.reason === "env_missing";
      showEngineFaultBanner({
        title: isEnvMissing ? "未检测到本地 Python / MLX 运行环境" : ev.message || "MLX 推理引擎意外断开",
        desc: isEnvMissing
          ? "首次运行或虚拟环境缺失时，点击「修复运行环境」即可自动配置 Python 与 MLX 依赖。"
          : "已自动解除挂起锁并保留当前会话进度。点击「一键重启引擎」即可立即恢复常驻推理进程。",
        showEnvRepair: true,
      });
      const tail = ev.stderr_tail ? ` (${ev.stderr_tail})` : "";
      const crashMsg = `${ev.message || "MLX 推理引擎意外退出"}${tail}`;
      await abortHungTasksOnEngineFault(crashMsg);
      return;
    }

    if (ev.type === "session_title" && ev.session_id && ev.title) {
      const targetSess = sessions.find((s) => s.id === ev.session_id);
      if (targetSess) {
        targetSess.title = ev.title;
        await persistSessions();
        patchSessionTitle(ev.session_id, ev.title);
      }
      return;
    }

    if (ev.type === "trace_start") {
      if (!pendingGen && studioApi?.isArenaRunning()) return;
      liveTrace = createEmptyTrace();
      liveTrace.trace_id = ev.trace_id;
      liveTrace.started_at = ev.started_at;
      liveTrace.meta = ev.meta || {};
      const pTracePath = ev.meta?.partial_trace_path || null;
      if (pendingGen) {
        pendingGen.partialTracePath = pTracePath;
        const sess = sessions.find((s) => s.id === pendingGen.sessionId);
        const msg = sess?.messages.find((m) => m.id === pendingGen.msgId);
        if (msg) {
          msg.partial_trace_path = pTracePath;
          msg.has_trace = Boolean(pTracePath);
          if (ev.meta?.seed != null) msg.seed = ev.meta.seed;
          persistSessions();
        }
      }
      if (pendingGen && activeSessionId === pendingGen.sessionId) {
        activeTrace = liveTrace;
        inspectingLive = true;
        inspectedImagePath = pTracePath || "__live__";
        renderTracingPanel();
      }
      return;
    }

    if (ev.type === "trace_span_start" && ev.span) {
      if (!pendingGen && studioApi?.isArenaRunning()) return;
      const sp = ev.span;
      if (!liveTrace) liveTrace = createEmptyTrace();
      liveTrace.spans.set(sp.span_id, sp);
      if (!liveTrace.order.includes(sp.span_id)) liveTrace.order.push(sp.span_id);
      if (sp.kind === "dit_step") {
        for (const id of liveTrace.order) {
          const prev = liveTrace.spans.get(id);
          if (prev && prev.kind === "dit_step" && prev.span_id !== sp.span_id) {
            liveTrace.collapsed.add(prev.span_id);
          }
        }
      }
      liveTrace.selectedSpanId = sp.span_id;
      if (inspectingLive && activeTrace === liveTrace) {
        renderTracingPanel();
      }
      return;
    }

    if (ev.type === "trace_span_end" && ev.span) {
      if (!pendingGen && studioApi?.isArenaRunning()) return;
      const sp = ev.span;
      if (!liveTrace) liveTrace = createEmptyTrace();
      liveTrace.spans.set(sp.span_id, sp);
      if (!liveTrace.order.includes(sp.span_id)) liveTrace.order.push(sp.span_id);
      if (sp.end_ms != null && sp.end_ms > liveTrace.liveNowMs) {
        liveTrace.liveNowMs = sp.end_ms;
      }
      if (sp.span_id === "step_1" && sp.attributes?.ttft_ms != null) {
        liveTrace.ttft_ms = sp.attributes.ttft_ms;
      }
      if (pendingGen) {
        if (sp.kind === "latent" && sp.preview_b64) {
          pendingGen.stepFrames.push({ label: "S0", title: "Step 0", preview_b64: sp.preview_b64, span_id: sp.span_id });
          patchLiveGenCard();
        } else if (sp.kind === "dit_step" && sp.preview_b64) {
          const st = sp.attributes?.step ?? "?";
          pendingGen.stepFrames.push({ label: `S${st}`, title: `Step ${st}`, preview_b64: sp.preview_b64, span_id: sp.span_id });
          patchLiveGenCard();
        }
      }
      if (inspectingLive && activeTrace === liveTrace) {
        renderTracingPanel();
      }
      return;
    }

    if (ev.type === "context_resolved" && pendingGen) {
      pendingGen.effectivePrompt = ev.effective_prompt || pendingGen.prompt;
      pendingGen.contextMode = ev.context_mode || "direct";
      const sess = sessions.find((s) => s.id === pendingGen.sessionId);
      const msg = sess?.messages.find((m) => m.id === pendingGen.msgId);
      if (msg) {
        msg.effective_prompt = pendingGen.effectivePrompt;
        msg.context_mode = pendingGen.contextMode;
        persistSessions();
      }
      if (ev.context_mode === "carryover") {
        pendingGen.statusText = "已自动沿用上一轮完整提示词，准备渲染...";
        patchLiveGenCard();
      } else if (ev.context_mode === "rewrite") {
        pendingGen.statusText = "已结合上下文融合新提示词，准备分词编码...";
        patchLiveGenCard();
      }
      return;
    }

    if (ev.type === "status") {
      if (pendingGen && ev.message) {
        pendingGen.statusText = ev.message;
        patchLiveGenCard();
      } else if (!isGenerating && ev.phase === "booting") {
        updateEngineStatus("status-dot", ev.message || "初始化引擎中...");
      }
      return;
    }

    if (ev.type === "progress" && pendingGen) {
      pendingGen.percent = ev.percent || pendingGen.percent;
      if (ev.step != null) pendingGen.stepDone = ev.step;
      if (ev.total_steps) pendingGen.totalSteps = ev.total_steps;
      pendingGen.statusText = ev.message || pendingGen.statusText;
      if (ev.partial_trace_path) pendingGen.partialTracePath = ev.partial_trace_path;
      if (ev.ttft_ms != null && liveTrace) liveTrace.ttft_ms = ev.ttft_ms;
      if (ev.preview_b64) {
        pendingGen.currentPreview = ev.preview_b64;
        const sig = ev.sigma != null ? ` · σ=${Number(ev.sigma).toFixed(3)}` : "";
        pendingGen.badgeText = `Step ${ev.step}/${ev.total_steps}${sig}`;
      }

      // 每一步落盘快照到 sessions.json：即使中途退出或强杀，重启也能保留退出前那一刻的完整 UI 状态
      const sess = sessions.find((s) => s.id === pendingGen.sessionId);
      const msg = sess?.messages.find((m) => m.id === pendingGen.msgId);
      if (msg) {
        msg.stopped_step = ev.step ?? msg.stopped_step;
        msg.stopped_percent = pendingGen.percent;
        msg.elapsed_sec = ev.elapsed ?? msg.elapsed_sec;
        if (ev.ttft_ms != null) msg.ttft_ms = ev.ttft_ms;
        if (ev.token_count != null) msg.token_count = ev.token_count;
        if (ev.max_tokens != null) msg.max_tokens = ev.max_tokens;
        if (ev.token_speed_tps != null) msg.token_speed_tps = ev.token_speed_tps;
        if (ev.active_mem_gb != null) msg.active_mem_gb = ev.active_mem_gb;
        if (ev.peak_mem_gb != null) msg.peak_mem_gb = ev.peak_mem_gb;
        if (ev.partial_trace_path) {
          msg.partial_trace_path = ev.partial_trace_path;
          msg.has_trace = true;
        }
        if (ev.preview_b64) msg.partial_preview_b64 = ev.preview_b64;
        msg.badge_text = pendingGen.badgeText;
        persistSessions();
      }

      updateEngineStatus("status-dot busy", `推理中 ${ev.step}/${ev.total_steps}`);
      if (activeSessionId === pendingGen.sessionId) {
        patchLiveGenCard();
      }
      return;
    }

    if (ev.type === "done") {
      engineIdleUnloaded = false;
      if (ev.cache_stats) {
        syncCacheStats(ev.cache_stats);
      }
      if (!pendingGen && studioApi?.isArenaRunning()) return;
      const p = pendingGen;
      const finishedLiveTrace = liveTrace;
      liveTrace = null;
      cleanupPending();
      setSendingState(false);

      const sess = sessions.find((s) => s.id === (ev.session_id || p?.sessionId)) || getActiveSession();
      const now = Date.now();
      let targetMsg = sess && p?.msgId ? sess.messages.find((m) => m.id === p.msgId) : null;
      const doneFields = {
        role: "assistant",
        model_id: ev.model_id || p?.model_id || "z-image-turbo",
        model_name: ev.model_name || p?.model_name || getModelDisplayName(ev.model_id || p?.model_id),
        prompt: ev.prompt || p?.prompt || "",
        effective_prompt: ev.effective_prompt || p?.effectivePrompt || null,
        context_mode: ev.context_mode || p?.contextMode || null,
        created_at_ms: now,
        ref_image: ev.ref_image || null,
        ref_strength: ev.ref_strength ?? null,
        image_path: ev.image_path,
        filename: ev.filename,
        width: ev.width,
        height: ev.height,
        steps: ev.steps,
        seed: ev.seed,
        quantize: ev.quantize,
        elapsed_sec: ev.elapsed_sec,
        ttft_ms: ev.ttft_ms,
        token_count: ev.token_count,
        max_tokens: ev.max_tokens,
        token_speed_tps: ev.token_speed_tps,
        active_mem_gb: ev.active_mem_gb,
        peak_mem_gb: ev.peak_mem_gb,
        file_size_mb: ev.file_size_mb,
        has_trace: true,
        status: "done",
        stopped_step: null,
        stopped_percent: null,
        badge_text: null,
        partial_preview_b64: null,
        partial_trace_path: null,
      };

      if (targetMsg) {
        Object.assign(targetMsg, doneFields);
        lastCompletedMsgId = targetMsg.id;
      } else if (sess) {
        const newId = `msg_a_${now}`;
        sess.messages.push({ id: newId, ...doneFields });
        lastCompletedMsgId = newId;
      }

      if (sess) {
        sess.updated_at_ms = now;
        await persistSessions();
      }

      // 将完整未污染的 liveTrace 缓存到 traceCache
      const traceSummary = {
        elapsed_sec: ev.elapsed_sec,
        total_ms: ev.total_ms,
        load_sec: ev.load_sec,
        model_cache_hit: ev.model_cache_hit,
        ttft_ms: ev.ttft_ms,
        tokenizer_family: ev.tokenizer_family,
        token_count: ev.token_count,
        query_token_count: ev.query_token_count,
        max_tokens: ev.max_tokens,
        token_speed_tps: ev.token_speed_tps,
        encode_cache_hit: ev.encode_cache_hit,
        avg_step_ms: ev.avg_step_ms,
        active_mem_gb: ev.active_mem_gb,
        peak_mem_gb: ev.peak_mem_gb,
        bottleneck: ev.bottleneck,
      };
      if (finishedLiveTrace && finishedLiveTrace.order.length > 0) {
        finishedLiveTrace.image_path = ev.image_path;
        finishedLiveTrace.summary = traceSummary;
        const spansArr = finishedLiveTrace.order.map((id) => finishedLiveTrace.spans.get(id)).filter(Boolean);
        const stepFrames = extractStepFramesFromSpans(spansArr);
        finishedLiveTrace.stepFrames = stepFrames;
        traceCache.set(ev.image_path, {
          header: {
            trace_id: finishedLiveTrace.trace_id,
            started_at: finishedLiveTrace.started_at,
            meta: finishedLiveTrace.meta,
            summary: traceSummary,
          },
          spans: spansArr,
          stepFrames,
        });
      }

      renderSessionList();

      const isViewingFinishedSess = Boolean(sess && activeSessionId === sess.id);
      if (isViewingFinishedSess || inspectingLive) {
        inspectingLive = false;
        inspectedImagePath = ev.image_path;
        if (finishedLiveTrace && finishedLiveTrace.order.length > 0) {
          activeTrace = finishedLiveTrace;
          const bn = computeLiveBottleneck(getTraceTotalMs());
          activeTrace.selectedSpanId = bn?.span_id || activeTrace.selectedSpanId;
          renderTracingPanel();
        } else {
          await inspectMessageTrace(ev.image_path, false);
        }
        if (isViewingFinishedSess) {
          setRefImage(ev.image_path, cfg.ref_strength);
          saveUiSnapshot();
          renderChatFeed(true);
        }
      }
      showToast(`生成完成 · ${ev.elapsed_sec}s · TTFT ${fmtMs(ev.ttft_ms)}`);
      return;
    }

    if (ev.type === "cancelled" || ev.type === "error") {
      if (!pendingGen && studioApi?.isArenaRunning()) {
        showToast(ev.message || (ev.type === "cancelled" ? "已停止当前 PK" : "PK 推理出现异常"), ev.type === "error");
        return;
      }
      const p = pendingGen;
      const stoppedLiveTrace = liveTrace;
      liveTrace = null;
      cleanupPending();
      setSendingState(false);
      if (ev.type === "error") updateEngineStatus("status-dot error", "MLX 推理异常");

      const sess = sessions.find((s) => s.id === p?.sessionId);
      const msg = sess && p?.msgId ? sess.messages.find((m) => m.id === p.msgId) : null;
      const pTracePath = ev.partial_trace_path || p?.partialTracePath || msg?.partial_trace_path || null;

      if (msg) {
        msg.status = ev.type === "cancelled" ? "cancelled" : "error";
        if (ev.type === "error" && ev.message) {
          msg.error_reason = ev.message;
          if (!msg.badge_text || msg.badge_text === "准备中") {
            msg.badge_text = ev.message;
          }
        }
        if (pTracePath) {
          msg.partial_trace_path = pTracePath;
          msg.has_trace = true;
        }
        await persistSessions();
      }

      if (pTracePath && stoppedLiveTrace && stoppedLiveTrace.order.length > 0) {
        stoppedLiveTrace.image_path = pTracePath;
        const spansArr = stoppedLiveTrace.order.map((id) => stoppedLiveTrace.spans.get(id)).filter(Boolean);
        const stepFrames = extractStepFramesFromSpans(spansArr);
        stoppedLiveTrace.stepFrames = stepFrames;
        traceCache.set(pTracePath, {
          header: {
            trace_id: stoppedLiveTrace.trace_id,
            started_at: stoppedLiveTrace.started_at,
            meta: stoppedLiveTrace.meta,
            summary: stoppedLiveTrace.summary || {},
          },
          spans: spansArr,
          stepFrames,
        });
      }

      renderSessionList();
      if (sess && activeSessionId === sess.id) {
        inspectingLive = false;
        if (pTracePath && stoppedLiveTrace) {
          inspectedImagePath = pTracePath;
          activeTrace = stoppedLiveTrace;
          renderTracingPanel();
        }
        renderChatFeed(false);
      }
      showToast(ev.message || (ev.type === "cancelled" ? "已停止当前生成" : "生图出现异常"), ev.type === "error");
    }
  });

  $("promptInput").addEventListener("input", saveUiSnapshot);
  window.addEventListener("beforeunload", saveUiSnapshot);

  studioApi = initStudioModules({
    invoke,
    convertFileSrc,
    listen,
    open,
    showToast,
    onSelectModel: (mid) => {
      selectImageModel(mid);
    },
    onInspectArenaTrace: (imagePath) => {
      inspectMessageTrace(imagePath, true);
    },
    onOpenLightbox: (src, meta, absPath) => {
      openLightbox(src, meta, absPath);
    },
    onSwitchMode: (mode, opts) => {
      const curSess = getActiveSession();
      if (!opts?.fromSessionSync && curSess && curSess.messages.length === 0) {
        curSess.session_kind = getSessionKindForMode(mode);
        if (DRAFT_SESSION_TITLES.has(curSess.title)) {
          curSess.title = getDraftTitleForMode(mode);
        }
        if (mode !== "chat" && cfg.ref_image) {
          setRefImage(null);
        }
        renderSessionList();
        if (mode === "chat") {
          renderChatFeed(false);
        }
      }
      syncComposerTopVisibility();
      slashApi?.refresh();
      updateScrollBottomBtn();
    },
    onSyncComposerTop: syncComposerTopVisibility,
    onCatalogUpdated: (list) => {
      renderModelPopover(list);
      onboardingApi?.syncCatalog(list);
      const curMeta = list.find((m) => m.id === cfg.model_id);
      if (curMeta && !curMeta.installed) {
        const fallbackReady = list.find((m) => m.category === "image" && m.installed);
        cfg.model_id = fallbackReady ? fallbackReady.id : "z-image-turbo";
      }
      syncComposerDisplay();
    },
    onDownloadEvent: (ev) => {
      onboardingApi?.handleDownloadEvent(ev);
    },
    onReopenOnboarding: () => {
      onboardingApi?.openOnboarding(1, { compactWindow: false, mode: "add" });
    },
    onOpenAddModel: (focusModelId = null) => {
      onboardingApi?.openOnboarding(1, { compactWindow: false, mode: "add", focusModelId });
    },
    onMirrorChange: (mode) => {
      onboardingApi?.setMirrorMode(mode, true);
    },
    onSyncSendBtn: syncUnifiedSendBtn,
    onTogglePopover: togglePopover,
    onClosePopovers: closeAllPopovers,
    getSharedDimensions: () => ({ width: cfg.width, height: cfg.height }),
    getSessionLockState: () => {
      const s = getActiveSession();
      const lockedMode = getSessionLockedMode(s);
      return {
        locked: Boolean(lockedMode),
        lockedMode,
      };
    },
    onPrepareCrossModeSession: prepareCrossModeSession,
    hasActiveArenaConversation: () => {
      const s = getActiveSession();
      return Boolean(s && isArenaSession(s) && s.messages.length > 0);
    },
    hasActiveVideoConversation: () => {
      const s = getActiveSession();
      return Boolean(s && isVideoSession(s) && s.messages.length > 0);
    },
    onCreateArenaRound: createArenaConversationRound,
    onArenaSeedResolved: handleArenaSeedResolved,
    onArenaModelStart: handleArenaModelStart,
    onArenaModelProgress: handleArenaModelProgress,
    onArenaModelDone: handleArenaModelDone,
    onArenaModelFailed: handleArenaModelFailed,
    onArenaComplete: handleArenaComplete,
    onCreateVideoRound: createVideoConversationRound,
    onVideoStart: handleVideoStart,
    onVideoProgress: handleVideoProgress,
    onVideoPreview: handleVideoPreview,
    onVideoDone: handleVideoDone,
    onVideoCancelled: handleVideoCancelled,
    onVideoError: handleVideoError,
    isChatGenerating: () => isGenerating,
    getActiveImageModelId: () => cfg.model_id,
  });

  onboardingApi = initOnboarding({
    invoke,
    listen,
    showToast,
    onEnterWorkspace: ({ backgroundRelay } = {}) => {
      studioApi?.syncS1Thumb(false);
      if (backgroundRelay) {
        studioApi?.pulseMlxRelay();
        showToast("已转入后台高速拉取，点击右上角状态胶囊可随时查看进度");
      }
    },
    onSelectInstalledModel: (mid) => {
      const meta = modelCatalog.find((m) => m.id === mid);
      if (meta?.category === "video") {
        prepareCrossModeSession("video");
        studioApi?.switchMode("video");
      } else {
        prepareCrossModeSession("chat");
        selectImageModel(mid);
        studioApi?.switchMode("chat");
      }
    },
    onStartDownload: async (modelId, mirrorMode) => {
      await studioApi.startModelDownload(modelId, mirrorMode);
    },
    onCancelDownload: () => {
      studioApi?.cancelModelDownload();
    },
    onMirrorChange: (mode) => {
      studioApi?.setMirrorMode(mode, true);
      studioApi?.renderModelsView();
    },
  });

  // Install trilingual live i18n (zh-CN / en / ja), topbar language switcher & Tauri v2 auto-updater
  installLiveI18n();
  langApi = initLanguageSwitcher({
    invoke,
    showToast,
    onOpenPopover: () => {
      closeAllPopovers();
    },
  });
  updaterApi = initAutoUpdater({
    invoke,
    listen,
    showToast,
    isBusy: () =>
      isGenerating ||
      Boolean(studioApi?.isArenaRunning?.()) ||
      Boolean(studioApi?.isVideoRunning?.()),
    onOpenPopover: () => {
      closeAllPopovers();
    },
  });
  onLocaleChange(() => {
    // Recalculate S1 sliding pill width when localized tab labels change width
    requestAnimationFrame(() => {
      studioApi?.syncModeLockUI?.();
      studioApi?.syncS1Thumb(false);
    });
    slashApi?.refresh();
  });

  try {
    const info = await invoke("get_app_info");
    if (info.cache_stats) {
      syncCacheStats(info.cache_stats);
    }
    if (info.chip_name && $("brandSubText")) {
      $("brandSubText").textContent = `${info.chip_name} · MLX`;
    }
    if (info.disk_free_gb != null) {
      studioApi.setDiskFreeGb(info.disk_free_gb);
    }
    studioApi.setHardwareInfo(info);
    onboardingApi.syncAppInfo(info);

    if (info.engine_ready) {
      updateEngineStatus("status-dot ready", "MLX 常驻内存就绪");
    }
    if (Array.isArray(info.catalog)) {
      studioApi.syncCatalog(info.catalog);
    }
    if (Array.isArray(info.videos)) {
      studioApi.setInitialVideos(info.videos);
    }
    sessions = Array.isArray(info.sessions) ? info.sessions : [];

    // 恢复上次退出前正在渲染中的快照：将残留的 generating 标记转为 interrupted 并保留全部进度与 Tracing
    let normalizedInterrupted = false;
    for (const s of sessions) {
      for (const m of s.messages || []) {
        if (m.role === "assistant" && m.status === "generating") {
          m.status = "interrupted";
          if (m.kind === "arena" && Array.isArray(m.arena_results)) {
            for (const r of m.arena_results) {
              if (r.status === "queued" || r.status === "running") {
                r.status = "interrupted";
              }
            }
          }
          normalizedInterrupted = true;
        }
      }
    }
    if (normalizedInterrupted) {
      await persistSessions();
    }

    const savedSessionId = restoreUiSnapshot();
    renderSessionList();
    const activeSessions = sessions.filter((s) => !s.archived);
    if (activeSessions.length > 0) {
      const targetId =
        savedSessionId && activeSessions.some((s) => s.id === savedSessionId)
          ? savedSessionId
          : activeSessions[0].id;
      selectSession(targetId, !cfg.ref_image, true);
    } else {
      createNewSession();
    }

    // 首次启动 0 模型时以紧凑 780×580 Welcome 窗口引导；已有模型直接展开 1460×920 完整工作台
    const installedCount = (info.catalog || []).filter((m) => m.installed).length;
    if (installedCount === 0) {
      onboardingApi.openOnboarding(1, { compactWindow: true });
    } else {
      studioApi.syncS1Thumb(false);
      if (info.mlx_env_ready === false) {
        updateEngineStatus("status-dot error", "MLX 环境未就绪");
        showEngineFaultBanner({
          title: "未检测到本地 Python / MLX 运行环境",
          desc: "检测到已安装本地模型权重，但 .venv 运行环境缺失或损坏，点击「修复运行环境」即可一键恢复。",
          showEnvRepair: true,
        });
      }
    }
  } catch (err) {
    showToast("初始化应用失败: " + err, true);
  }
}

bootstrap();
