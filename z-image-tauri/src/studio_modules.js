// Corse Studio Modules: Unified S1 Mode Switcher (Chat / Arena PK / Video) & S4 Sliding Model Hub Drawer
// Strictly adheres to Corse Keyed DOM reconciliation (zero innerHTML rebuilds on image/media lists)
import {
  MODEL_GROUPS,
  evaluateModelHardwareFit,
  getModelVisual,
  renderModelBadgeHtml,
  renderModelScopeIconHtml,
} from "./model_icons.js";
import { renderModelPickerPopover } from "./model_picker.js";
import { getLocale } from "./i18n.js";

const VIDEO_PHASES = [
  { id: "gemma_encode", label: "1. Gemma" },
  { id: "stage1_denoise", label: "2. Stage 1" },
  { id: "spatial_upscale", label: "3. 2× 超分" },
  { id: "stage2_refine", label: "4. Stage 2" },
  { id: "vae_audio_decode", label: "5. VAE 音频" },
  { id: "ffmpeg_mux", label: "6. MP4" },
];

const SHORT_MODEL_LABELS = {
  "z-image-turbo": "Z-Image 4-bit",
  "z-image-turbo-q8": "Z-Image 8-bit",
  "flux3-image-klein": "FLUX.3",
  "qwen-image-2.1-turbo": "Qwen-2.1",
  "flux2-klein-4b": "FLUX.2 4B",
  "flux2-klein-9b": "FLUX.2 9B",
  "krea-2": "Krea 2",
  "iris-3b-turbo": "Iris-3B",
  "ideogram-4.6-dev": "Ideogram 4.6",
  "ming-image-design": "Ming-Image",
  "ernie-image-turbo": "ERNIE",
  "moss-image-sft": "MOSS",
  "anima-turbo": "Anima",
  "anima-aesthetic": "Anima Aes",
  "flux1-kontext-dev": "Kontext",
  "fibo-2.0-edit-turbo": "FIBO Edit",
  "ltx-2.3-video": "LTX-2.3",
};

const ARENA_PREVIEW_GRADIENTS = {
  "z-image-turbo": "linear-gradient(135deg, #271016, #641118, #121826)",
  "z-image-turbo-q8": "linear-gradient(135deg, #2B1328, #6C1B36, #141728)",
  "flux3-image-klein": "linear-gradient(135deg, #161C2B, #392431, #13141A)",
  "flux2-klein-4b": "linear-gradient(135deg, #161B24, #283447, #111318)",
  "flux2-klein-9b": "linear-gradient(135deg, #151B28, #2E3D59, #111318)",
  "qwen-image-2.1-turbo": "linear-gradient(135deg, #1B1830, #3A2E66, #13141C)",
  "krea-2": "linear-gradient(135deg, #281622, #572540, #16141A)",
  "iris-3b-turbo": "linear-gradient(135deg, #13222A, #254B58, #12151C)",
  "ideogram-4.6-dev": "linear-gradient(135deg, #2A1624, #592646, #15141C)",
  "ming-image-design": "linear-gradient(135deg, #132030, #23466E, #12151E)",
  "ernie-image-turbo": "linear-gradient(135deg, #141B30, #283B74, #12141E)",
  "moss-image-sft": "linear-gradient(135deg, #15251E, #234A39, #121716)",
  "anima-turbo": "linear-gradient(135deg, #2B1A14, #63341E, #171418)",
  "anima-aesthetic": "linear-gradient(135deg, #291826, #5C2B54, #16141B)",
  "flux1-kontext-dev": "linear-gradient(135deg, #172126, #2A4552, #12151A)",
  "fibo-2.0-edit-turbo": "linear-gradient(135deg, #142620, #205240, #121716)",
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function shortModelLabel(modelId, quantize) {
  if (modelId === "z-image-turbo-q8") {
    return "Z-Image · 8-bit";
  }
  if (modelId === "z-image-turbo") {
    return `Z-Image · ${quantize === 8 ? 8 : 4}-bit`;
  }
  const vis = getModelVisual(modelId);
  const base = vis?.shortTitle || SHORT_MODEL_LABELS[modelId] || modelId;
  const q = quantize || (modelId === "flux3-image-klein" ? 6 : ["iris-3b-turbo", "anima-turbo", "anima-aesthetic"].includes(modelId) ? 8 : 4);
  return `${base} · ${q}-bit`;
}

export function initStudioModules(ctx) {
  const {
    invoke,
    convertFileSrc,
    listen,
    open,
    showToast,
    onSelectModel,
    onInspectArenaTrace,
    onOpenLightbox,
    onSwitchMode,
    onSyncComposerTop,
    onCatalogUpdated,
    onDownloadEvent,
    onReopenOnboarding,
    onOpenAddModel,
    onMirrorChange,
    onSyncSendBtn,
    onTogglePopover,
    onClosePopovers,
    getSharedDimensions,
    getSessionLockState,
    onPrepareCrossModeSession,
    hasActiveArenaConversation,
    hasActiveVideoConversation,
    onCreateArenaRound,
    onArenaSeedResolved,
    onArenaModelStart,
    onArenaModelProgress,
    onArenaModelDone,
    onArenaModelFailed,
    onArenaComplete,
    onCreateVideoRound,
    onVideoStart,
    onVideoProgress,
    onVideoPreview,
    onVideoDone,
    onVideoCancelled,
    onVideoError,
    isChatGenerating,
    getActiveImageModelId,
  } = ctx;

  let currentMode = "chat"; // "chat" | "arena" | "video"
  let drawerOpen = false;
  let drawerCategory = "all"; // "all" | "installed" | "photoreal" | "design" | "anime" | "editing" | "video"
  let catalog = [];
  let hardwareInfo = null;
  let diskFreeGb = null;
  let mirrorMode = localStorage.getItem("corse_mirror_mode") === "mirror" ? "mirror" : "official";

  // Topbar engine status snapshot
  let engineStatus = { dotClass: "status-dot", text: "正在连接 MLX 引擎..." };

  // Arena state
  let arenaRunning = false;
  let arenaReqId = null;
  let arenaSelectedModels = new Set();
  let arenaSelectedInitialized = false;
  let arenaStartMs = 0;

  // Video state
  let videoRunning = false;
  let videoRefImage = null;
  let videoResolution = "704x480";

  // Download state
  let activeDownload = null;
  const modelCardCache = new Map(); // model_id -> HTMLElement (Keyed DOM cache)
  const drawerGroupHeaderCache = new Map(); // group_id -> HTMLElement

  let reqSeq = 1;

  function assetUrl(absPath) {
    if (!absPath) return "";
    if (
      absPath.startsWith("data:") ||
      absPath.startsWith("http://") ||
      absPath.startsWith("https://")
    ) {
      return absPath;
    }
    return convertFileSrc(absPath);
  }

  function findModel(id) {
    return catalog.find((m) => m.id === id) || null;
  }

  // ==================== TOPBAR MLX PILL & BACKGROUND RELAY ====================
  function syncMlxStatusPill() {
    const dot = $("statusDot");
    const txt = $("engineStatusText");
    const mini = $("mlxMiniProgress");
    const pill = $("mlxStatusPill");
    if (!dot || !txt) return;

    const chatBusy = Boolean(isChatGenerating && isChatGenerating());

    if (activeDownload) {
      const pct = Math.max(2, Math.min(100, Number(activeDownload.percent) || 0));
      if (mini) {
        mini.style.width = `${pct}%`;
        mini.classList.add("is-active");
      }
      if (pill) pill.classList.add("is-downloading");
      if (!chatBusy && !arenaRunning && !videoRunning) {
        const shortName = SHORT_MODEL_LABELS[activeDownload.model_id] || activeDownload.name || "模型";
        dot.className = "status-dot busy";
        txt.textContent = `下载 ${shortName} ${pct}%`;
      } else {
        dot.className = engineStatus.dotClass;
        txt.textContent = engineStatus.text;
      }
    } else {
      if (mini) {
        mini.style.width = "0%";
        mini.classList.remove("is-active");
      }
      if (pill) pill.classList.remove("is-downloading");
      dot.className = engineStatus.dotClass;
      txt.textContent = engineStatus.text;
    }
  }

  function setEngineStatus(dotClass, text) {
    if (dotClass != null) engineStatus.dotClass = dotClass;
    if (text != null) engineStatus.text = text;
    syncMlxStatusPill();
  }

  function pulseMlxRelay() {
    const pill = $("mlxStatusPill");
    if (!pill) return;
    pill.classList.remove("mlx-relay-pulse");
    void pill.offsetWidth;
    pill.classList.add("mlx-relay-pulse");
    clearTimeout(pill._pulseTid);
    pill._pulseTid = setTimeout(() => {
      pill.classList.remove("mlx-relay-pulse");
    }, 1250);
  }

  // ==================== S1 UNIFIED MODE SWITCHING (IN-PLACE CENTER STAGE + UNIFIED COMPOSER) ====================
  function syncS1Thumb(animate = true) {
    const track = $("s1FloatingTrack");
    const thumb = $("s1Thumb");
    if (!track || !thumb) return;
    const activeBtn = track.querySelector(`.s1-tab[data-mode="${currentMode}"]`);
    if (!activeBtn) return;

    const apply = () => {
      const left = activeBtn.offsetLeft;
      const width = activeBtn.offsetWidth;
      if (width <= 0) return;
      if (!animate) thumb.style.transition = "none";
      thumb.style.width = `${width}px`;
      thumb.style.transform = `translate3d(${left}px, 0, 0)`;
      if (!animate) {
        void thumb.offsetWidth;
        thumb.style.transition = "";
      }
    };

    requestAnimationFrame(apply);
  }

  function syncComposerForMode(mode) {
    const isChat = mode === "chat";
    const isArena = mode === "arena";
    const isVideo = mode === "video";

    if ($("chatComposerTop")) $("chatComposerTop").hidden = !isChat;
    if ($("arenaComposerTop")) $("arenaComposerTop").hidden = !isArena;
    if ($("videoComposerTop")) $("videoComposerTop").hidden = !isVideo;

    if ($("aspectAnchor")) $("aspectAnchor").hidden = isVideo;
    if ($("videoResAnchor")) $("videoResAnchor").hidden = !isVideo;
    if ($("previewAnchor")) $("previewAnchor").hidden = !isChat;
    if ($("tuneAnchor")) $("tuneAnchor").hidden = !isChat;
    if ($("arenaTuneAnchor")) $("arenaTuneAnchor").hidden = !isArena;
    if ($("videoTuneAnchor")) $("videoTuneAnchor").hidden = !isVideo;

    if ($("quantAnchor")) $("quantAnchor").hidden = !isChat;
    if ($("arenaModelsAnchor")) $("arenaModelsAnchor").hidden = !isArena;
    if ($("videoModelPill")) $("videoModelPill").hidden = !isVideo;

    const pickBtn = $("pickRefBtn");
    if (pickBtn) {
      pickBtn.title = isVideo
        ? "从本机选择首帧参考图（图生视频 I2V）"
        : isArena
        ? "勾选参与模型 PK 的模型"
        : "从本机选择参考图片";
    }

    const hint = $("composerShortcutHint");
    if (hint) {
      hint.textContent = isArena
        ? "输入 / 唤起模板 · ⌘ + Enter 模型 PK"
        : isVideo
        ? "输入 / 唤起模板 · ⌘ + Enter 生成视频"
        : "输入 / 唤起模板 · ⌘ + Enter 发送";
    }

    const promptEl = $("promptInput");
    if (promptEl) {
      promptEl.placeholder = isArena
        ? "输入同一条提示词，或输入 / 选择经典横评模板，⌘ + Enter 发起模型 PK..."
        : isVideo
        ? "描述镜头动态与环境音效，或输入 / 选择视频镜头模板，⌘ + Enter 生成视频..."
        : "描述你想生成的画面，输入 / 唤起预设模板，⌘V 粘贴参考图，⌘ + Enter 发送...";
    }

    if (onSyncComposerTop) onSyncComposerTop();
    if (onSyncSendBtn) onSyncSendBtn();
  }

  const MODE_DISPLAY_NAMES = {
    chat: "生图",
    arena: "模型 PK",
    video: "视频",
  };

  function syncModeLockUI() {
    const track = $("s1FloatingTrack");
    if (!track) return;
    const state = getSessionLockState ? getSessionLockState() : { locked: false, lockedMode: null };
    const locked = Boolean(state?.locked && state?.lockedMode);
    const lockedMode = state?.lockedMode || null;
    track.classList.toggle("is-mode-locked", locked);

    const modeName = MODE_DISPLAY_NAMES[lockedMode] || "当前模式";
    track.querySelectorAll(".s1-tab[data-mode]").forEach((btn) => {
      const isOther = Boolean(locked && btn.dataset.mode !== lockedMode);
      btn.classList.toggle("is-locked-disabled", isOther);
      btn.setAttribute("aria-disabled", isOther ? "true" : "false");
      if (isOther) {
        btn.dataset.tip = `当前对话已固定为「${modeName}」，点击左上角「+ 新对话」可切换模式`;
      } else {
        delete btn.dataset.tip;
      }
    });

    syncS1Thumb(false);
  }

  function switchMode(mode, opts = {}) {
    if (mode === "models") {
      openModelDrawer();
      return;
    }
    if (!["chat", "arena", "video"].includes(mode)) return;

    // 已有消息的对话严格锁定单一模式，禁止跨模式混切（除非由会话选择同步触发）
    if (!opts.fromSessionSync && getSessionLockState) {
      const lockState = getSessionLockState();
      if (lockState?.locked && lockState.lockedMode && lockState.lockedMode !== mode) {
        const modeName = MODE_DISPLAY_NAMES[lockState.lockedMode] || "当前模式";
        showToast(`当前对话已固定为「${modeName}」，请点击左上角「+ 新对话」切换其他模式`);
        syncModeLockUI();
        return;
      }
    }

    const changed = currentMode !== mode;
    currentMode = mode;

    if (onClosePopovers) onClosePopovers();

    const showArenaConversation =
      mode === "arena" &&
      Boolean(opts.showConversation || (hasActiveArenaConversation && hasActiveArenaConversation()));

    const showVideoConversation =
      mode === "video" &&
      Boolean(opts.showConversation || (hasActiveVideoConversation && hasActiveVideoConversation()));

    const activePanelKey =
      mode === "video" && !showVideoConversation
        ? "video"
        : mode === "arena" && !showArenaConversation
        ? "arena"
        : "chat";

    const panels = {
      chat: $("stageChat"),
      arena: $("stageArena"),
      video: $("stageVideo"),
    };

    Object.entries(panels).forEach(([key, el]) => {
      if (!el) return;
      if (key === activePanelKey) {
        const wasHidden = el.hidden;
        el.hidden = false;
        if (changed || wasHidden) {
          el.classList.add("entering");
          requestAnimationFrame(() =>
            requestAnimationFrame(() => el.classList.remove("entering"))
          );
        }
      } else {
        el.hidden = true;
        el.classList.remove("entering");
      }
    });

    document.querySelectorAll(".s1-tab[data-mode]").forEach((btn) => {
      const isAct = btn.dataset.mode === mode;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-pressed", isAct ? "true" : "false");
    });

    syncModeLockUI();
    syncS1Thumb(changed);
    syncComposerForMode(mode);

    const feed = $("chatFeed");
    if (feed && changed) {
      feed.scrollTop = activePanelKey === "chat" ? feed.scrollHeight : 0;
    }

    if (mode === "arena") {
      renderArenaModelChecks();
      renderArenaEmptyPreview();
    } else if (mode === "video") {
      syncVideoReadinessBanner();
    }

    if (onSwitchMode) onSwitchMode(mode, opts);
  }

  // ==================== S4 SLIDING MODEL HUB DRAWER ====================
  function openModelDrawer() {
    const drawer = $("s4ModelDrawer");
    const scrim = $("s4DrawerScrim");
    const pill = $("mlxStatusPill");
    if (!drawer) return;
    drawerOpen = true;
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    if (scrim) {
      scrim.classList.add("is-open");
      scrim.setAttribute("aria-hidden", "false");
    }
    if (pill) pill.classList.add("is-drawer-open");
    syncDrawerMirrorUI();
    renderModelsView();
    void refreshCatalog();
  }

  function closeModelDrawer() {
    const drawer = $("s4ModelDrawer");
    const scrim = $("s4DrawerScrim");
    const pill = $("mlxStatusPill");
    if (!drawer) return;
    drawerOpen = false;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    if (scrim) {
      scrim.classList.remove("is-open");
      scrim.setAttribute("aria-hidden", "true");
    }
    if (pill) pill.classList.remove("is-drawer-open");
  }

  function toggleModelDrawer() {
    if (drawerOpen) closeModelDrawer();
    else openModelDrawer();
  }

  function syncDrawerMirrorUI() {
    const iconEl = $("drawerMirrorIcon");
    const lblEl = $("drawerMirrorLabel");
    if (iconEl && !iconEl.innerHTML) {
      iconEl.innerHTML = renderModelScopeIconHtml();
    }
    if (lblEl) {
      lblEl.textContent = mirrorMode === "official" ? "HF 官方源" : "国内高速源";
    }
  }

  function setMirrorMode(nextMode, silent = false) {
    mirrorMode = nextMode === "official" ? "official" : "mirror";
    localStorage.setItem("corse_mirror_mode", mirrorMode);
    syncDrawerMirrorUI();
    if (!silent && onMirrorChange) onMirrorChange(mirrorMode);
  }

  function setDiskFreeGb(gb) {
    if (gb != null && !Number.isNaN(Number(gb))) {
      diskFreeGb = Number(gb);
      renderModelsView();
    }
  }

  function setHardwareInfo(info) {
    if (!info) return;
    hardwareInfo = info;
    if (info.disk_free_gb != null) diskFreeGb = Number(info.disk_free_gb);
    renderModelsView();
  }

  // ==================== CATALOG SYNC & BADGE ====================
  function updateModelsBadge() {
    const installedCount = catalog.filter((m) => m.installed).length;
    const totalCount = catalog.length || 6;
    const badge = $("modelsReadyBadge");
    if (badge) badge.textContent = `${installedCount}/${totalCount}`;
    const drawerBadge = $("drawerCountBadge");
    if (drawerBadge) drawerBadge.textContent = `${installedCount}/${totalCount} 已安装`;
  }

  function syncCatalog(list) {
    if (!Array.isArray(list)) return;
    catalog = list;

    if (!arenaSelectedInitialized) {
      const installedImgs = catalog.filter((m) => m.category === "image" && m.installed);
      installedImgs.forEach((m) => arenaSelectedModels.add(m.id));
      arenaSelectedInitialized = true;
    } else {
      for (const id of Array.from(arenaSelectedModels)) {
        const m = findModel(id);
        if (!m || !m.installed) arenaSelectedModels.delete(id);
      }
      if (arenaSelectedModels.size === 0) {
        const first = catalog.find((m) => m.category === "image" && m.installed);
        if (first) arenaSelectedModels.add(first.id);
      }
    }

    updateModelsBadge();
    renderArenaModelChecks();
    renderArenaEmptyPreview();
    syncVideoReadinessBanner();
    renderModelsView();

    if (onCatalogUpdated) onCatalogUpdated(catalog);
  }

  async function refreshCatalog() {
    try {
      const list = await invoke("get_model_catalog");
      if (Array.isArray(list)) syncCatalog(list);
    } catch (err) {
      console.error("get_model_catalog failed:", err);
    }
  }

  // ==================== DOWNLOAD CONTROLLER ====================
  async function startModelDownload(modelId, mirrorModeOverride = null) {
    const meta = findModel(modelId);
    const vis = getModelVisual(modelId);
    if (meta?.installed) {
      showToast(`「${meta.name || vis.title}」已在本机安装，无需重复下载`);
      return;
    }
    const mode = mirrorModeOverride || (getLocale() === "zh-CN" ? mirrorMode : "official");

    activeDownload = {
      model_id: modelId,
      name: meta?.name || vis.title || modelId,
      percent: 0,
      downloaded_gb: 0,
      total_gb: meta?.size_gb || 0,
      speed_mbps: 0,
      message: `正在连接${mode === "official" ? "官方源" : "国内高速源"}准备下载 ${vis.shortTitle}...`,
    };
    renderModelsView();
    syncMlxStatusPill();

    try {
      await invoke("start_model_download", { modelId, mirrorMode: mode });
    } catch (err) {
      activeDownload = null;
      renderModelsView();
      syncMlxStatusPill();
      throw err;
    }
  }

  function cancelModelDownload() {
    invoke("cancel_model_download");
    showToast("正在暂停下载（已下载分片自动保留）...");
  }

  // ==================== ARENA PK MODULE (UNIFIED INLINE STAGE) ====================
  function syncArenaSelectionSummary() {
    const chosen = Array.from(arenaSelectedModels).filter((id) => {
      const m = findModel(id);
      return m && m.installed;
    });

    const chipSummary = $("arenaChipSummary");
    if (chipSummary) {
      if (chosen.length === 0) {
        chipSummary.textContent = "尚未选择对比模型 · 点此勾选";
      } else {
        const names = chosen.map((id) => SHORT_MODEL_LABELS[id] || id);
        const joined = names.length <= 3 ? names.join(" + ") : `${names.slice(0, 2).join(" + ")} 等`;
        chipSummary.textContent = `已选 ${chosen.length} 款对比 · ${joined}`;
      }
    }

    const btnLbl = $("arenaModelsBtnLabel");
    if (btnLbl) btnLbl.textContent = `对比 ${chosen.length} 款`;

    const btnIcons = $("arenaModelsBtnIcons");
    if (btnIcons) {
      const previewIds = chosen.length ? chosen.slice(0, 3) : ["z-image-turbo"];
      btnIcons.innerHTML = previewIds
        .map((id) => renderModelBadgeHtml(id, "xs"))
        .join("");
    }
  }

  function renderArenaEmptyPreview() {
    const emptyEl = $("arenaEmptyState");
    if (!emptyEl) return;

    const chosen = Array.from(arenaSelectedModels)
      .map((id) => findModel(id))
      .filter((m) => m && m.installed);

    if (!chosen.length) {
      emptyEl.innerHTML = `
        <div class="arena-empty-notice">
          <div class="arena-empty-notice-title">暂无已选的对比模型</div>
          <div class="arena-empty-notice-sub">点击底部「已选对比模型」勾选至少 1 款本机模型，或打开右上角模型库一键部署更多模型。</div>
        </div>
      `;
      return;
    }

    emptyEl.innerHTML = chosen
      .map((m) => {
        const vis = getModelVisual(m.id);
        const grad = ARENA_PREVIEW_GRADIENTS[m.id] || ARENA_PREVIEW_GRADIENTS["z-image-turbo"];
        const stepBadge = `${m.quant_label} · ${m.default_steps} 步`;
        const centerDesc = `${vis.tagline} · ${m.disk_gb || m.size_gb} GB`;
        return `
          <div class="arena-preview-card">
            <div class="arena-preview-head">
              <span class="arena-preview-brand">
                ${renderModelBadgeHtml(m.id, "sm")}
                <span class="arena-preview-name">${escapeHtml(vis.title)}</span>
              </span>
              <span class="arena-preview-meta mono-val">${escapeHtml(stepBadge)}</span>
            </div>
            <div class="arena-preview-canvas" style="background: ${grad};">
              <span class="arena-preview-caption">${escapeHtml(centerDesc)}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderArenaModelChecks() {
    renderModelPickerPopover($("arenaModelsPopover"), {
      mode: "multi",
      catalog,
      selectedIds: arenaSelectedModels,
      disabled: arenaRunning,
    });
    syncArenaSelectionSummary();
  }

  function setArenaBusy(busy) {
    arenaRunning = busy;
    renderArenaModelChecks();
    setEngineStatus(
      busy ? "status-dot busy" : "status-dot ready",
      busy ? "模型 PK 串行推理中..." : "MLX 常驻内存就绪"
    );
    if (onSyncSendBtn) onSyncSendBtn();
  }

  async function handleArenaRunOrStop() {
    if (arenaRunning) {
      await invoke("cancel_generation");
      showToast("正在优雅中断当前模型 PK 任务...");
      return;
    }
    if (isChatGenerating && isChatGenerating()) {
      showToast("对话生图正在运行中，请先等待完成或停止", true);
      return;
    }
    if (videoRunning) {
      showToast("视频渲染正在运行中，请先等待完成或停止", true);
      return;
    }

    const prompt = ($("promptInput")?.value || "").trim();
    if (!prompt) {
      showToast("请先在底部输入框输入模型 PK 提示词", true);
      $("promptInput")?.focus();
      return;
    }
    const chosen = Array.from(arenaSelectedModels).filter((id) => {
      const m = findModel(id);
      return m && m.installed;
    });
    if (!chosen.length) {
      showToast("请至少勾选 1 个已下载的生图模型", true);
      openModelDrawer();
      return;
    }

    if (onClosePopovers) onClosePopovers();

    const dims = getSharedDimensions ? getSharedDimensions() : { width: 1024, height: 1024 };
    const seed = Number($("arenaSeedInput")?.value || -1);
    const useDefaultSteps = $("arenaDefaultStepsCheck")?.checked ?? true;

    arenaReqId = `arena_${Date.now()}_${reqSeq++}`;
    arenaStartMs = Date.now();

    // 将本次 PK 正式落盘为一个多模型对话轮次（出现在左侧历史栏 + 中栏统一对话流）
    if (onCreateArenaRound) {
      await onCreateArenaRound({
        reqId: arenaReqId,
        models: chosen,
        prompt,
        width: dims.width,
        height: dims.height,
        seed,
      });
    }

    setArenaBusy(true);

    try {
      await invoke("arena_generate", {
        params: {
          req_id: arenaReqId,
          models: chosen,
          prompt,
          width: dims.width,
          height: dims.height,
          seed,
          use_fp16: true,
          preview_mode: "fast",
          use_default_steps: useDefaultSteps,
          steps: 9,
        },
      });
    } catch (err) {
      setArenaBusy(false);
      if (onArenaComplete) await onArenaComplete(null, 0);
      showToast(String(err), true);
    }
  }

  async function runArenaSubset({ reqId, models, prompt, width, height, seed }) {
    if (arenaRunning || (isChatGenerating && isChatGenerating()) || videoRunning) {
      showToast("当前已有推理任务正在运行，请先等待或停止", true);
      return false;
    }
    const validModels = (models || []).filter((id) => {
      const m = findModel(id);
      return m && m.installed;
    });
    if (!validModels.length) {
      showToast("待补跑的模型尚未下载，请先在模型库部署", true);
      openModelDrawer();
      return false;
    }
    const useDefaultSteps = $("arenaDefaultStepsCheck")?.checked ?? true;
    arenaReqId = reqId || `arena_${Date.now()}_${reqSeq++}`;
    arenaStartMs = Date.now();
    setArenaBusy(true);
    try {
      await invoke("arena_generate", {
        params: {
          req_id: arenaReqId,
          models: validModels,
          prompt,
          width: width || 1024,
          height: height || 1024,
          seed: seed != null ? seed : -1,
          use_fp16: true,
          preview_mode: "fast",
          use_default_steps: useDefaultSteps,
          steps: 9,
        },
      });
      return true;
    } catch (err) {
      setArenaBusy(false);
      if (onArenaComplete) await onArenaComplete(null, 0);
      showToast(String(err), true);
      return false;
    }
  }

  function forceResetBusyStates() {
    if (arenaRunning) {
      arenaRunning = false;
      renderArenaModelChecks();
    }
    if (videoRunning) {
      videoRunning = false;
      syncVideoReadinessBanner();
    }
    if (onSyncSendBtn) onSyncSendBtn();
  }

  // ==================== VIDEO STUDIO (UNIFIED CONVERSATION STREAM) ====================
  function syncVideoReadinessBanner() {
    const ltx = findModel("ltx-2.3-video");
    const dlBtn = $("videoGoDownloadBtn");
    const readyBadge = $("videoEngineBadge");
    const installed = Boolean(ltx?.installed);

    if (dlBtn) dlBtn.hidden = installed;
    if (readyBadge) {
      readyBadge.hidden = !installed;
      readyBadge.textContent = installed
        ? `已就绪 · ${ltx.disk_gb || ltx.size_gb} GB`
        : "尚未下载";
      readyBadge.classList.toggle("ready", installed);
    }
  }

  function syncVideoTuneSummary() {
    const frames = Number($("videoFramesSelect")?.value || 73);
    const fps = Number($("videoFpsSelect")?.value || 24);
    const sec = Math.max(1, Math.round((frames - 1) / fps));
    const lbl = $("videoTuneLabel");
    if (lbl) lbl.textContent = `${frames}帧·${sec}s`;
    const strVal = Number($("videoStrengthSlider")?.value || 0.95).toFixed(2);
    if ($("videoStrengthVal")) $("videoStrengthVal").textContent = strVal;
    if ($("videoStrengthPopVal")) $("videoStrengthPopVal").textContent = strVal;
  }

  function setVideoRefImage(absPath, strength = null) {
    videoRefImage = absPath || null;
    if (strength != null && $("videoStrengthSlider")) {
      $("videoStrengthSlider").value = String(strength);
      syncVideoTuneSummary();
    }
    const chip = $("videoRefChip");
    const thumb = $("videoRefThumb");
    const modeTag = $("videoModeTag");
    if (videoRefImage) {
      if (thumb) thumb.src = assetUrl(videoRefImage);
      if (chip) chip.hidden = false;
      if (modeTag) modeTag.textContent = "图生视频 (I2V)";
    } else {
      if (chip) chip.hidden = true;
      if (modeTag) modeTag.textContent = "文生视频 (T2V)";
    }
    if (onSyncComposerTop) onSyncComposerTop();
  }

  function setVideoSeed(seed) {
    const input = $("videoSeedInput");
    if (!input) return;
    input.value = seed != null ? String(seed) : "-1";
  }

  function setVideoResolution(width, height) {
    if (!width || !height) return;
    const key = `${width}x${height}`;
    videoResolution = key;
    if ($("videoResBtnLabel")) $("videoResBtnLabel").textContent = `${width}×${height}`;
    const pop = $("videoResPopover");
    if (pop) {
      pop.querySelectorAll(".menu-opt").forEach((el) => {
        el.classList.toggle("selected", el.dataset.vres === key);
      });
    }
  }

  async function pickVideoFirstFrame() {
    const selected = await open({
      multiple: false,
      title: "选择首帧参考图（图生视频 I2V）",
      filters: [{ name: "图片文件", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (typeof selected === "string" && selected) {
      setVideoRefImage(selected);
      showToast("已挂载首帧参考图（图生视频 I2V）");
    }
  }

  function setVideoBusy(busy) {
    videoRunning = busy;
    syncVideoReadinessBanner();
    setEngineStatus(
      busy ? "status-dot busy" : "status-dot ready",
      busy ? "LTX-2.3 视频渲染中..." : "MLX 常驻内存就绪"
    );
    if (onSyncSendBtn) onSyncSendBtn();
  }

  async function handleVideoRunOrStop() {
    if (videoRunning) {
      await invoke("cancel_video");
      showToast("正在停止视频渲染进程...");
      return;
    }

    if (isChatGenerating && isChatGenerating()) {
      showToast("对话生图正在运行中，请先等待完成或停止", true);
      return;
    }
    if (arenaRunning) {
      showToast("「模型 PK」正在运行中，请先等待完成或停止", true);
      return;
    }

    const ltx = findModel("ltx-2.3-video");
    if (!ltx?.installed) {
      showToast("尚未安装 LTX-2.3，已为你打开模型库抽屉", true);
      openModelDrawer();
      return;
    }

    const prompt = ($("promptInput")?.value || "").trim();
    if (!prompt) {
      showToast("请先在底部输入框输入视频画面与声音描述", true);
      $("promptInput")?.focus();
      return;
    }

    if (onClosePopovers) onClosePopovers();

    const [wStr, hStr] = videoResolution.split("x");
    const width = Number(wStr) || 704;
    const height = Number(hStr) || 480;
    const frames = Number($("videoFramesSelect")?.value || 73);
    const fps = Number($("videoFpsSelect")?.value || 24);
    const seed = Number($("videoSeedInput")?.value || -1);
    const lowRam = $("videoLowRamCheck")?.checked ?? true;
    const refStrength = Number($("videoStrengthSlider")?.value || 0.95);
    const reqId = `vid_${Date.now()}_${reqSeq++}`;
    const refImgSnap = videoRefImage;

    if (onCreateVideoRound) {
      await onCreateVideoRound({
        reqId,
        prompt,
        width,
        height,
        frames,
        fps,
        seed,
        refImage: refImgSnap,
        refStrength,
      });
    }

    setVideoBusy(true);

    try {
      await invoke("generate_video", {
        params: {
          req_id: reqId,
          prompt,
          width,
          height,
          frames,
          fps,
          seed,
          low_ram: lowRam,
          ref_image: refImgSnap,
          ref_strength: refStrength,
        },
      });
    } catch (err) {
      setVideoBusy(false);
      if (onVideoError) {
        await onVideoError({ req_id: reqId, message: String(err) });
      }
      showToast(String(err), true);
    }
  }

  // ==================== S4 DRAWER MODEL CARDS (Keyed DOM Cache) ====================
  function createModelCardEl(modelId) {
    const card = document.createElement("article");
    card.className = "s4-model-card";
    card.dataset.modelId = modelId;
    card.innerHTML = `
      <div class="s4-mc-top">
        <div class="s4-mc-brand">
          ${renderModelBadgeHtml(modelId, "md")}
          <div class="s4-mc-titles">
            <div class="s4-mc-name"></div>
            <div class="s4-mc-spec mono-val"></div>
          </div>
        </div>
        <span class="s4-mc-status"></span>
      </div>
      <div class="s4-mc-desc"></div>
      <div class="s4-mc-tags">
        <span class="s4-fit-pill"></span>
        <span class="s4-cat-pill"></span>
      </div>
      <div class="s4-mc-dl" hidden>
        <div class="s4-mc-dl-track"><div class="s4-mc-dl-fill active-sheen" style="width:0%"></div></div>
        <div class="s4-mc-dl-meta mono-val"></div>
      </div>
      <div class="s4-mc-foot">
        <span class="s4-mc-source mono-val"></span>
        <div class="s4-mc-actions"></div>
      </div>
    `;
    card._nameEl = card.querySelector(".s4-mc-name");
    card._specEl = card.querySelector(".s4-mc-spec");
    card._statusEl = card.querySelector(".s4-mc-status");
    card._descEl = card.querySelector(".s4-mc-desc");
    card._fitEl = card.querySelector(".s4-fit-pill");
    card._catEl = card.querySelector(".s4-cat-pill");
    card._dlWrap = card.querySelector(".s4-mc-dl");
    card._dlFill = card.querySelector(".s4-mc-dl-fill");
    card._dlMeta = card.querySelector(".s4-mc-dl-meta");
    card._sourceEl = card.querySelector(".s4-mc-source");
    card._actionsEl = card.querySelector(".s4-mc-actions");
    card.dataset.actSig = "";
    return card;
  }

  function patchModelCardEl(card, m) {
    const vis = getModelVisual(m.id);
    const activeImgId = getActiveImageModelId ? getActiveImageModelId() : "z-image-turbo";
    const isActiveModel = Boolean(m.installed && m.category === "image" && activeImgId === m.id);
    const isDownloadingThis = Boolean(activeDownload && activeDownload.model_id === m.id);
    const hasPartial = !m.installed && (m.disk_gb || 0) > 0.05;

    card.classList.toggle("is-installed", Boolean(m.installed));
    card.classList.toggle("is-active-model", isActiveModel);
    card.classList.toggle("is-downloading", isDownloadingThis);

    const title = vis.title || m.name;
    if (card._nameEl.textContent !== title) card._nameEl.textContent = title;

    const sizeDisplay = m.installed && m.disk_gb ? m.disk_gb : m.size_gb;
    const specText =
      m.category === "video"
        ? `${sizeDisplay} GB · ${m.quant_label} · 48kHz 音画`
        : `${sizeDisplay} GB · ${m.quant_label} · ${m.default_steps} 步`;
    if (card._specEl.textContent !== specText) card._specEl.textContent = specText;

    const descText = vis.tagline || m.description;
    if (card._descEl.textContent !== descText) card._descEl.textContent = descText;

    const fit = evaluateModelHardwareFit(m, hardwareInfo);
    if (card._fitEl) {
      const fitCls = `s4-fit-pill is-fit-${fit.level}`;
      if (card._fitEl.textContent !== fit.label) card._fitEl.textContent = fit.label;
      if (card._fitEl.className !== fitCls) card._fitEl.className = fitCls;
    }
    if (card._catEl) {
      const grpTxt = m.group_label || vis.groupLabel || "";
      if (card._catEl.textContent !== grpTxt) card._catEl.textContent = grpTxt;
    }

    let statusText = "未安装";
    let statusClass = "s4-mc-status uninstalled";
    if (isDownloadingThis) {
      statusText = `安装中 ${activeDownload.percent || 0}%`;
      statusClass = "s4-mc-status downloading";
    } else if (isActiveModel) {
      statusText = "● 当前常驻";
      statusClass = "s4-mc-status active-resident";
    } else if (m.installed) {
      statusText = "✓ 已安装";
      statusClass = "s4-mc-status installed";
    } else if (hasPartial) {
      statusText = `续传 · ${m.disk_gb} GB`;
      statusClass = "s4-mc-status partial";
    }
    if (card._statusEl.textContent !== statusText) card._statusEl.textContent = statusText;
    if (card._statusEl.className !== statusClass) card._statusEl.className = statusClass;

    const srcText = m.installed
      ? "本机已安装 · 无需重装"
      : mirrorMode === "official"
      ? "HuggingFace 官方源"
      : vis.mirrorShort || m.source_label;
    if (card._sourceEl.textContent !== srcText) card._sourceEl.textContent = srcText;

    card._dlWrap.hidden = !isDownloadingThis;
    if (isDownloadingThis) {
      card._dlFill.style.width = `${Math.max(2, Math.min(100, activeDownload.percent || 0))}%`;
      const sp = Number(activeDownload.speed_mbps ?? 0);
      card._dlMeta.textContent = `${Number(activeDownload.downloaded_gb ?? 0).toFixed(2)} / ${Number(
        activeDownload.total_gb ?? m.size_gb
      ).toFixed(2)} GB · ${sp > 0 ? `${sp.toFixed(1)} MB/s` : "高速拉取中"}`;
    }

    const anyDownloading = Boolean(activeDownload);
    const actSig = `${m.installed}|${isActiveModel}|${isDownloadingThis}|${anyDownloading}|${hasPartial}|${m.category}`;
    if (card.dataset.actSig !== actSig) {
      card.dataset.actSig = actSig;
      if (isDownloadingThis) {
        card._actionsEl.innerHTML = `
          <button type="button" class="btn-xs btn-danger-outline" data-dl-cancel="1">暂停</button>
        `;
      } else if (m.installed) {
        const useBtn = isActiveModel
          ? ""
          : `<button type="button" class="btn-xs btn-xs-accent" data-model-use="${escapeHtml(m.id)}">${
              m.category === "video" ? "视频台" : "切换"
            }</button>`;
        const pkBtn =
          m.category === "image"
            ? `<button type="button" class="btn-xs" data-model-pk="${escapeHtml(m.id)}">PK</button>`
            : "";
        const delBtn =
          m.id !== "z-image-turbo"
            ? `<button type="button" class="btn-xs btn-danger-outline" data-model-del="${escapeHtml(m.id)}" title="释放本机磁盘空间">释放</button>`
            : "";
        card._actionsEl.innerHTML = `${useBtn}${pkBtn}${delBtn}`;
      } else {
        const dlLabel = hasPartial ? "继续续传" : "↓ 一键部署";
        const cleanBtn = hasPartial
          ? `<button type="button" class="btn-xs btn-danger-outline" data-model-del="${escapeHtml(m.id)}" ${
              anyDownloading ? "disabled" : ""
            }>清理</button>`
          : "";
        card._actionsEl.innerHTML = `
          <button type="button" class="btn-xs btn-xs-deploy" data-model-dl="${escapeHtml(m.id)}" ${
            anyDownloading ? "disabled" : ""
          }>${dlLabel}</button>
          ${cleanBtn}
        `;
      }
    }
  }

  function renderActiveDownloadBar() {
    const bar = $("activeDownloadBar");
    if (!bar) return;
    if (!activeDownload) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    $("activeDlTitle").textContent = activeDownload.message || `正在下载 ${activeDownload.name}...`;
    $("activeDlStats").textContent = `${Number(activeDownload.downloaded_gb ?? 0).toFixed(2)} / ${Number(
      activeDownload.total_gb ?? 0
    ).toFixed(2)} GB · ${Number(activeDownload.speed_mbps ?? 0).toFixed(1)} MB/s · ${
      activeDownload.percent ?? 0
    }%`;
    $("activeDlFill").style.width = `${Math.max(2, Math.min(100, activeDownload.percent || 0))}%`;
  }

  function renderDrawerCategoryTabs() {
    const bar = $("drawerCategoryTabs");
    if (!bar) return;
    const installedCnt = catalog.filter((m) => m.installed).length;
    const uninstalledCnt = catalog.length - installedCnt;
    const groupCounts = { all: catalog.length, installed: installedCnt, uninstalled: uninstalledCnt };
    for (const m of catalog) {
      const grp = m.group || getModelVisual(m.id).group || "photoreal";
      groupCounts[grp] = (groupCounts[grp] || 0) + 1;
    }
    const tabs = [
      { id: "all", label: "全部" },
      { id: "installed", label: "已安装" },
      { id: "uninstalled", label: "未安装" },
      ...MODEL_GROUPS.filter((g) => g.id !== "all"),
    ];
    bar.innerHTML = tabs
      .map((t) => {
        const isAct = drawerCategory === t.id;
        return `<button type="button" class="s4-cat-tab ${isAct ? "is-active" : ""}" data-drawer-cat="${escapeHtml(
          t.id
        )}" aria-pressed="${isAct ? "true" : "false"}">${escapeHtml(t.label)} <span class="mono-val">${
          groupCounts[t.id] || 0
        }</span></button>`;
      })
      .join("");
  }

  function getOrCreateDrawerGroupHeader(groupId, titleText) {
    let el = drawerGroupHeaderCache.get(groupId);
    if (!el) {
      el = document.createElement("div");
      el.className = "s4-group-title";
      drawerGroupHeaderCache.set(groupId, el);
    }
    if (el.textContent !== titleText) el.textContent = titleText;
    return el;
  }

  function renderModelsView() {
    renderActiveDownloadBar();
    syncMlxStatusPill();
    updateModelsBadge();
    renderDrawerCategoryTabs();

    const listEl = $("s4CategorizedList");
    if (!listEl) return;

    const totalUsedGb = catalog.reduce((acc, m) => acc + (Number(m.disk_gb) || 0), 0);
    const ssdLabel = $("drawerSsdLabel");
    const ssdFill = $("drawerSsdFill");
    const hwRow = $("drawerHwRow");
    if (ssdLabel) {
      if (diskFreeGb != null) {
        ssdLabel.textContent = `SSD 已用 ${totalUsedGb.toFixed(1)} GB · 剩余 ${diskFreeGb} GB`;
      } else {
        ssdLabel.textContent = `内置 SSD 已占用 ${totalUsedGb.toFixed(1)} GB`;
      }
    }
    if (hwRow && hardwareInfo) {
      const chip = hardwareInfo.chip_name || "Apple Silicon";
      const mem = hardwareInfo.memory_gb || 32;
      const vram = hardwareInfo.usable_vram_gb || Math.round(mem * 0.72 * 10) / 10;
      const gpuPart = hardwareInfo.gpu_cores ? ` · ${hardwareInfo.gpu_cores} 核 GPU` : "";
      hwRow.textContent = `${chip}${gpuPart} · ${mem} GB 内存（安全池 ~${vram} GB）`;
    }
    if (ssdFill) {
      const denom = diskFreeGb != null ? Math.max(1, totalUsedGb + diskFreeGb) : 120;
      const pct = Math.max(4, Math.min(100, Math.round((totalUsedGb / denom) * 100)));
      ssdFill.style.width = `${pct}%`;
    }

    // Build Keyed DOM list (strict zero innerHTML rebuild on model cards)
    const desired = [];
    const filterList = catalog.filter((m) => {
      if (drawerCategory === "all") return true;
      if (drawerCategory === "installed") return Boolean(m.installed);
      if (drawerCategory === "uninstalled") return !m.installed;
      const grp = m.group || getModelVisual(m.id).group || "photoreal";
      return grp === drawerCategory;
    });

    if (drawerCategory === "all") {
      for (const g of MODEL_GROUPS.filter((x) => x.id !== "all")) {
        const items = filterList.filter(
          (m) => (m.group || getModelVisual(m.id).group || "photoreal") === g.id
        );
        if (!items.length) continue;
        const readyInGrp = items.filter((m) => m.installed).length;
        desired.push(getOrCreateDrawerGroupHeader(g.id, `${g.label} · ${readyInGrp}/${items.length}`));
        for (const m of items) {
          let card = modelCardCache.get(m.id);
          if (!card) {
            card = createModelCardEl(m.id);
            modelCardCache.set(m.id, card);
          }
          patchModelCardEl(card, m);
          desired.push(card);
        }
      }
    } else {
      for (const m of filterList) {
        let card = modelCardCache.get(m.id);
        if (!card) {
          card = createModelCardEl(m.id);
          modelCardCache.set(m.id, card);
        }
        patchModelCardEl(card, m);
        desired.push(card);
      }
    }

    const desiredSet = new Set(desired);
    for (const ch of Array.from(listEl.children)) {
      if (!desiredSet.has(ch)) ch.remove();
    }
    for (let i = 0; i < desired.length; i++) {
      const target = desired[i];
      const cur = listEl.children[i];
      if (cur !== target) listEl.insertBefore(target, cur || null);
    }
  }

  // ==================== WIRE DOM EVENTS ====================
  function bindEvents() {
    // S1 Floating Mode Pill
    $("s1FloatingTrack")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".s1-tab[data-mode]");
      if (!btn) return;
      switchMode(btn.dataset.mode);
    });
    window.addEventListener("resize", () => syncS1Thumb(false));

    // Topbar MLX Status Pill -> Toggle S4 Model Drawer
    $("mlxStatusPill")?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleModelDrawer();
    });
    $("closeModelDrawerBtn")?.addEventListener("click", closeModelDrawer);
    $("s4DrawerScrim")?.addEventListener("click", closeModelDrawer);

    $("drawerMirrorBtn")?.addEventListener("click", () => {
      const next = mirrorMode === "mirror" ? "official" : "mirror";
      setMirrorMode(next);
      renderModelsView();
      showToast(
        next === "official"
          ? "已切换为 HuggingFace 官方源"
          : "已切换为国内高速源 (ModelScope / HF-Mirror)"
      );
    });

    $("openModelsDirBtn")?.addEventListener("click", () => {
      invoke("open_models_folder");
    });

    $("reopenOnboardingBtn")?.addEventListener("click", () => {
      closeModelDrawer();
      if (onOpenAddModel) onOpenAddModel();
      else if (onReopenOnboarding) onReopenOnboarding();
    });

    $("drawerCategoryTabs")?.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-drawer-cat]");
      if (!tab) return;
      drawerCategory = tab.dataset.drawerCat || "all";
      renderModelsView();
    });

    // Arena unified composer controls & popovers（预设词已收敛至 Slash Command 面板）
    $("arenaModelsChipBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onTogglePopover) onTogglePopover("arenaModelsBtn", "arenaModelsPopover");
    });

    $("arenaModelsBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onTogglePopover) onTogglePopover("arenaModelsBtn", "arenaModelsPopover");
    });

    $("arenaModelsPopover")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest("[data-add-model]")) {
        if (onClosePopovers) onClosePopovers();
        if (onOpenAddModel) onOpenAddModel();
        else if (onReopenOnboarding) onReopenOnboarding();
        return;
      }
      if (e.target.closest("[data-open-models]")) {
        if (onClosePopovers) onClosePopovers();
        openModelDrawer();
        return;
      }
      const row = e.target.closest(".m1-row[data-model-id]");
      if (!row) return;
      const mid = row.dataset.modelId;
      const installed = row.dataset.installed === "1";
      const meta = findModel(mid);
      if (!installed) {
        if (onClosePopovers) onClosePopovers();
        if (onOpenAddModel) onOpenAddModel(mid);
        else openModelDrawer();
        showToast(`「${meta?.name || mid}」尚未下载，请在此点击一键安装`);
        return;
      }
      if (arenaRunning) return;
      if (arenaSelectedModels.has(mid)) arenaSelectedModels.delete(mid);
      else arenaSelectedModels.add(mid);
      renderArenaModelChecks();
      renderArenaEmptyPreview();
    });

    $("arenaTuneBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onTogglePopover) onTogglePopover("arenaTuneBtn", "arenaTunePopover");
    });
    $("arenaTunePopover")?.addEventListener("click", (e) => e.stopPropagation());
    $("arenaRandomSeedBtn")?.addEventListener("click", () => {
      if ($("arenaSeedInput")) $("arenaSeedInput").value = "-1";
      if ($("arenaTuneLabel")) $("arenaTuneLabel").textContent = "同 Seed";
      if ($("arenaSeedBadge") && !arenaRunning) $("arenaSeedBadge").textContent = "Seed 随机";
    });
    $("arenaSeedInput")?.addEventListener("change", () => {
      const val = Number($("arenaSeedInput").value || -1);
      if ($("arenaTuneLabel")) $("arenaTuneLabel").textContent = val >= 0 ? `Seed ${val}` : "同 Seed";
      if ($("arenaSeedBadge") && !arenaRunning) {
        $("arenaSeedBadge").textContent = val >= 0 ? `Seed ${val}` : "Seed 随机";
      }
    });

    // Video inline stage & unified composer controls（预设词已收敛至 Slash Command 面板）
    $("videoGoDownloadBtn")?.addEventListener("click", async () => {
      openModelDrawer();
      if (!activeDownload) {
        try {
          await startModelDownload("ltx-2.3-video");
        } catch (err) {
          showToast(String(err), true);
        }
      }
    });

    $("videoModelPill")?.addEventListener("click", openModelDrawer);
    $("videoClearRefBtn")?.addEventListener("click", () => setVideoRefImage(null));
    $("videoRefStrengthBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onTogglePopover) onTogglePopover("videoTuneBtn", "videoTunePopover");
    });

    $("videoResBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onTogglePopover) onTogglePopover("videoResBtn", "videoResPopover");
    });
    $("videoResPopover")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const opt = e.target.closest("[data-vres]");
      if (!opt) return;
      videoResolution = opt.dataset.vres;
      $("videoResPopover")
        .querySelectorAll(".menu-opt")
        .forEach((el) => el.classList.toggle("selected", el === opt));
      if ($("videoResBtnLabel")) $("videoResBtnLabel").textContent = videoResolution.replace("x", "×");
      if (onClosePopovers) onClosePopovers();
    });

    $("videoTuneBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onTogglePopover) onTogglePopover("videoTuneBtn", "videoTunePopover");
    });
    $("videoTunePopover")?.addEventListener("click", (e) => e.stopPropagation());
    $("videoFramesSelect")?.addEventListener("change", syncVideoTuneSummary);
    $("videoFpsSelect")?.addEventListener("change", syncVideoTuneSummary);
    $("videoStrengthSlider")?.addEventListener("input", syncVideoTuneSummary);

    // S4 Model Drawer actions
    $("modelsRefreshBtn")?.addEventListener("click", async () => {
      await refreshCatalog();
      showToast("已刷新本地模型库状态");
    });
    $("activeDlCancelBtn")?.addEventListener("click", cancelModelDownload);

    $("s4ModelDrawer")?.addEventListener("click", async (e) => {
      const dlBtn = e.target.closest("[data-model-dl]");
      if (dlBtn) {
        const mid = dlBtn.dataset.modelDl;
        try {
          await startModelDownload(mid);
        } catch (err) {
          showToast(String(err), true);
        }
        return;
      }

      const cancelBtn = e.target.closest("[data-dl-cancel]");
      if (cancelBtn) {
        cancelModelDownload();
        return;
      }

      const useBtn = e.target.closest("[data-model-use]");
      if (useBtn) {
        const mid = useBtn.dataset.modelUse;
        const meta = findModel(mid);
        if (!meta) return;
        if (meta.category === "video") {
          closeModelDrawer();
          if (onPrepareCrossModeSession) onPrepareCrossModeSession("video");
          switchMode("video");
        } else {
          if (onSelectModel) onSelectModel(mid);
          renderModelsView();
          closeModelDrawer();
          if (onPrepareCrossModeSession) onPrepareCrossModeSession("chat");
          switchMode("chat");
          showToast(`已切换当前生图模型为 ${meta.name}`);
        }
        return;
      }

      const pkBtn = e.target.closest("[data-model-pk]");
      if (pkBtn) {
        const mid = pkBtn.dataset.modelPk;
        arenaSelectedModels.add(mid);
        renderArenaModelChecks();
        renderArenaEmptyPreview();
        closeModelDrawer();
        if (onPrepareCrossModeSession) onPrepareCrossModeSession("arena");
        switchMode("arena");
        showToast("已加入「模型 PK」对比列表");
        return;
      }

      const delBtn = e.target.closest("[data-model-del]");
      if (delBtn) {
        const mid = delBtn.dataset.modelDel;
        const meta = findModel(mid);
        try {
          const updated = await invoke("delete_local_model", { modelId: mid });
          if (Array.isArray(updated)) syncCatalog(updated);
          showToast(`已释放「${meta?.name || mid}」本地权重空间`);
        } catch (err) {
          showToast(String(err), true);
        }
      }
    });
  }

  // ==================== BACKEND EVENT SUBSCRIPTIONS ====================
  async function bindBackendListeners() {
    await listen("download-event", async (event) => {
      const ev = event.payload;
      if (!ev || !ev.type) return;

      if (ev.type === "download_start") {
        activeDownload = {
          model_id: ev.model_id,
          name: ev.name || ev.model_id,
          percent: 0,
          downloaded_gb: 0,
          total_gb: ev.total_gb || 0,
          speed_mbps: 0,
          message: ev.message,
        };
        renderModelsView();
        showToast(ev.message || `开始下载 ${ev.name}`);
      } else if (ev.type === "download_progress") {
        if (!activeDownload || activeDownload.model_id !== ev.model_id) {
          activeDownload = { model_id: ev.model_id, name: ev.model_id };
        }
        Object.assign(activeDownload, {
          downloaded_gb: ev.downloaded_gb,
          total_gb: ev.total_gb,
          percent: ev.percent,
          speed_mbps: ev.speed_mbps,
          message: ev.message,
        });
        renderModelsView();
      } else if (ev.type === "download_done") {
        activeDownload = null;
        await refreshCatalog();
        showToast(ev.message || "模型下载完成，已就绪！");
      } else if (ev.type === "download_cancelled") {
        activeDownload = null;
        await refreshCatalog();
        showToast(ev.message || "已暂停下载（保留断点）");
      } else if (ev.type === "download_error") {
        activeDownload = null;
        await refreshCatalog();
        showToast(ev.message || "模型下载出错", true);
      }

      if (onDownloadEvent) onDownloadEvent(ev);
    });

    await listen("video-event", async (event) => {
      const ev = event.payload;
      if (!ev || !ev.type) return;

      if (ev.type === "video_start") {
        if (onVideoStart) onVideoStart(ev);
      } else if (ev.type === "video_progress") {
        if (onVideoProgress) onVideoProgress(ev);
      } else if (ev.type === "video_preview" && ev.preview_b64) {
        if (onVideoPreview) onVideoPreview(ev);
      } else if (ev.type === "video_done") {
        setVideoBusy(false);
        if (onVideoDone) await onVideoDone(ev);
        showToast(`LTX-2.3 音画视频完成 · ${ev.elapsed_sec}s`);
      } else if (ev.type === "video_cancelled") {
        setVideoBusy(false);
        if (onVideoCancelled) await onVideoCancelled(ev);
        showToast(ev.message || "已停止视频生成");
      } else if (ev.type === "video_error") {
        setVideoBusy(false);
        if (onVideoError) await onVideoError(ev);
        showToast(ev.message || "视频生成出错", true);
      }
    });

    await listen("mlx-event", async (event) => {
      const ev = event.payload;
      if (!ev || !ev.type) return;

      if (ev.type === "pong" && Array.isArray(ev.catalog)) {
        syncCatalog(ev.catalog);
        return;
      }

      if (ev.type === "arena_start") {
        if ($("arenaSeedBadge")) $("arenaSeedBadge").textContent = `Seed ${ev.seed}`;
        if (onArenaSeedResolved) onArenaSeedResolved(ev.seed);
        return;
      }

      if (ev.type === "arena_model_start") {
        setEngineStatus("status-dot busy", `PK [${ev.index}/${ev.total}] ${ev.model_name}`);
        if (onArenaModelStart) onArenaModelStart(ev.model_id, ev.model_name, ev.index, ev.total);
        return;
      }

      if (ev.type === "progress" && arenaRunning && ev.model_id) {
        if (onArenaModelProgress) onArenaModelProgress(ev);
        return;
      }

      if (ev.type === "arena_model_done" && ev.result) {
        if (onArenaModelDone) await onArenaModelDone(ev.result);
        return;
      }

      if (ev.type === "arena_model_failed" && ev.model_id) {
        if (onArenaModelFailed) await onArenaModelFailed(ev.model_id, ev.error);
        return;
      }

      if (ev.type === "arena_complete") {
        setArenaBusy(false);
        const sec = ((Date.now() - arenaStartMs) / 1000).toFixed(1);
        if (onArenaComplete) await onArenaComplete(ev.seed, ev.count);
        if (ev.count > 0) {
          showToast(`模型 PK 完成（${ev.count} 款模型，共享 Seed ${ev.seed}，总计 ${sec}s）`);
        }
      }
    });
  }

  function sendImageToVideo(absPath) {
    if (!absPath) return;
    if (onPrepareCrossModeSession) onPrepareCrossModeSession("video");
    setVideoRefImage(absPath);
    switchMode("video");
    $("promptInput")?.focus();
    showToast("已新建视频会话并挂载该图片作为 LTX-2.3 首帧");
  }

  bindEvents();
  bindBackendListeners();
  syncDrawerMirrorUI();
  syncVideoTuneSummary();
  syncComposerForMode("chat");
  syncS1Thumb(false);
  if ($("videoTitleIcon")) {
    $("videoTitleIcon").innerHTML = renderModelBadgeHtml("ltx-2.3-video", "lg");
  }
  if ($("videoModelPillIcon")) {
    $("videoModelPillIcon").innerHTML = renderModelBadgeHtml("ltx-2.3-video", "xs");
  }

  return {
    switchMode,
    syncModeLockUI,
    openModelDrawer,
    closeModelDrawer,
    toggleModelDrawer,
    isModelDrawerOpen: () => drawerOpen,
    syncS1Thumb,
    syncCatalog,
    refreshCatalog,
    renderModelsView,
    setDiskFreeGb,
    setHardwareInfo,
    setEngineStatus,
    pulseMlxRelay,
    setMirrorMode,
    startModelDownload,
    cancelModelDownload,
    handleArenaRunOrStop,
    runArenaSubset,
    forceResetBusyStates,
    handleVideoRunOrStop,
    pickVideoFirstFrame,
    setVideoRefImage,
    setVideoSeed,
    setVideoResolution,
    syncVideoTuneSummary,
    setInitialVideos() {
      syncVideoReadinessBanner();
    },
    sendImageToVideo,
    getCatalog: () => catalog,
    isArenaRunning: () => arenaRunning,
    isVideoRunning: () => videoRunning,
    getCurrentMode: () => currentMode,
  };
}
