// Corse First-Run Compact Welcome Window (780×580) & Zero-CLI Auto-Setup Module
// Cursor-inspired focused setup: default HuggingFace official source with gentle mirror switch guide,
// true zero-CLI Python/.venv bootstrap, and smooth window expansion into the 1460×920 Studio.

import {
  MODEL_VISUALS,
  getModelVisual,
  renderModelBadgeHtml,
} from "./model_icons.js";
import { getLocale } from "./i18n.js";

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shortenPath(p) {
  if (!p) return "~/Documents/Corse/models";
  return String(p).replace(/^\/Users\/[^/]+/, "~");
}

const FEATURED_MODEL_IDS = Object.entries(MODEL_VISUALS)
  .filter(([, v]) => v.featuredStarter)
  .sort((a, b) => (a[1].starterOrder || 99) - (b[1].starterOrder || 99))
  .map(([id]) => id);

export function initOnboarding(ctx) {
  const {
    invoke,
    listen,
    showToast,
    onEnterWorkspace,
    onSelectInstalledModel,
    onStartDownload,
    onCancelDownload,
    onMirrorChange,
  } = ctx;

  let isOverlayOpen = false;
  let currentStep = 1; // 1 | 2
  let selectedModelId = "z-image-turbo";
  // Default to HuggingFace community official source unless user explicitly chose mirror
  let mirrorMode = localStorage.getItem("corse_mirror_mode") === "mirror" ? "mirror" : "official";
  let catalog = [];
  let appInfo = null;
  let deployingModelId = null;
  let envSettingUp = false;
  let switchingMirrorLive = false;
  let logLines = [];
  let stepTimers = [];

  function clearStepTimers() {
    stepTimers.forEach((id) => clearTimeout(id));
    stepTimers = [];
  }

  function findModel(id) {
    return catalog.find((m) => m.id === id) || null;
  }

  function getModelSizeGb(id) {
    const m = findModel(id);
    if (m?.size_gb) return Number(m.size_gb);
    const vis = getModelVisual(id);
    const match = String(vis.specCompact || "").match(/([\d.]+)\s*GB/i);
    return match ? Number(match[1]) : 5.5;
  }

  function pushLog(line) {
    if (!line) return;
    if (logLines[logLines.length - 1] === line) return;
    logLines.push(line);
    if (logLines.length > 3) logLines = logLines.slice(-3);
    const box = $("onbDeployLogBox");
    if (box) {
      box.innerHTML = logLines
        .map(
          (txt, idx) =>
            `<div class="onb-log-line ${idx === logLines.length - 1 ? "is-latest" : ""}">${escapeHtml(
              txt
            )}</div>`
        )
        .join("");
    }
  }

  function syncTopbarForOnboarding(open) {
    const wsRight = $("topRightWorkspace");
    const onbRight = $("topRightOnboarding");
    if (wsRight) wsRight.hidden = open;
    if (onbRight) onbRight.hidden = !open;
    document.body.classList.toggle("is-welcome-mode", open);
  }

  function syncSourceGuideUI() {
    const hint = $("onbSourceHint");
    const btn = $("onbMirrorBtn");
    const tipText = $("onbMirrorTipText");
    const tipBtn = $("onbSwitchMirrorLiveBtn");

    if (mirrorMode === "mirror") {
      if (hint) hint.textContent = "已切换国内加速镜像 (ModelScope / HF-Mirror) ·";
      if (btn) btn.textContent = "切回 HuggingFace 官方源";
      if (tipText) tipText.textContent = "当前使用国内加速镜像 (ModelScope / HF-Mirror)";
      if (tipBtn) tipBtn.textContent = "切回 HuggingFace 官方源";
    } else {
      if (hint) hint.textContent = "默认从 HuggingFace 社区获取 · 网络较慢？";
      if (btn) btn.textContent = "切换国内加速镜像";
      if (tipText) tipText.textContent = "下载较慢或网络受限？";
      if (tipBtn) tipBtn.textContent = "一键切换国内加速镜像继续断点续传";
    }
  }

  function buildStarterCardHtml(modelId) {
    const vis = getModelVisual(modelId);
    const meta = findModel(modelId);
    const isSelected = selectedModelId === modelId;
    const isInstalled = Boolean(meta?.installed);
    const hasPartial = !isInstalled && (meta?.disk_gb || 0) > 0.05;
    const isDefaultRec = modelId === "z-image-turbo";

    let badgeHtml = "";
    if (isInstalled) {
      badgeHtml = `<span class="onb-card-pill is-ready">✓ 本机已就绪</span>`;
    } else if (hasPartial) {
      badgeHtml = `<span class="onb-card-pill is-partial">已下 ${escapeHtml(
        String(meta.disk_gb)
      )} GB · 可续传</span>`;
    } else if (isDefaultRec) {
      badgeHtml = `<span class="onb-card-pill is-rec"><span class="onb-rec-dot"></span><span>${escapeHtml(
        vis.badgeTag
      )}</span></span>`;
    } else {
      badgeHtml = `<span class="onb-card-pill">${escapeHtml(vis.badgeTag)}</span>`;
    }

    const sizeGb = meta?.size_gb ?? getModelSizeGb(modelId);
    const steps = meta?.default_steps ?? (modelId === "flux3-image-klein" ? 16 : modelId === "flux2-klein-4b" ? 4 : 9);
    const specLine = `${sizeGb} GB · ${steps} 步`;

    return `
      <button
        type="button"
        class="onb-model-card ${isSelected ? "is-selected" : ""} ${isInstalled ? "is-installed" : ""}"
        data-onb-model="${escapeHtml(modelId)}"
        aria-pressed="${isSelected ? "true" : "false"}"
      >
        <div class="onb-card-top">
          <div class="onb-card-brand">
            ${renderModelBadgeHtml(modelId, "md")}
            <div class="onb-card-titles">
              <div class="onb-card-name">${escapeHtml(vis.shortTitle)}</div>
              <div class="onb-card-spec mono-val">${escapeHtml(specLine)}</div>
            </div>
          </div>
          <span class="onb-check" aria-hidden="true">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 8.5 6.8 11.8 12.8 4.8"/></svg>
          </span>
        </div>
        ${badgeHtml}
        <p class="onb-card-desc">${escapeHtml(vis.cardDesc)}</p>
      </button>
    `;
  }

  function updatePrimaryCta() {
    const textEl = $("onbStartDeployText");
    if (!textEl) return;
    const vis = getModelVisual(selectedModelId);
    const meta = findModel(selectedModelId);
    const sizeGb = meta?.size_gb ?? getModelSizeGb(selectedModelId);

    if (meta?.installed) {
      textEl.textContent = `已就绪 · 使用 ${vis.shortTitle} 进入工作台`;
    } else if ((meta?.disk_gb || 0) > 0.05) {
      textEl.textContent = `继续断点安装 ${vis.shortTitle} (${sizeGb} GB)`;
    } else {
      textEl.textContent = `一键安装并开始创作 (${sizeGb} GB)`;
    }
  }

  function renderCards() {
    const featuredGrid = $("onbFeaturedGrid");
    if (!featuredGrid) return;
    featuredGrid.innerHTML = FEATURED_MODEL_IDS.map(buildStarterCardHtml).join("");
    updatePrimaryCta();
  }

  function syncSelectedCardState() {
    document.querySelectorAll(".onb-model-card[data-onb-model]").forEach((card) => {
      const sel = card.dataset.onbModel === selectedModelId;
      card.classList.toggle("is-selected", sel);
      card.setAttribute("aria-pressed", sel ? "true" : "false");
    });
    updatePrimaryCta();
  }

  function setStep(step) {
    currentStep = step;
    const s1 = $("onboardStep1");
    const s2 = $("onboardStep2");
    if (s1) s1.classList.toggle("is-active", step === 1);
    if (s2) s2.classList.toggle("is-active", step === 2);
  }

  function setStageState(stageIdx, state, badgeText = null) {
    const el = $(`onbSt${stageIdx}`);
    if (!el) return;
    el.classList.remove("is-active", "is-done", "is-error");
    if (state === "active") el.classList.add("is-active");
    else if (state === "done") el.classList.add("is-done");
    else if (state === "error") el.classList.add("is-error");

    const badgeId = stageIdx === 2 ? "onbSt2Pct" : `onbSt${stageIdx}Badge`;
    const badge = $(badgeId);
    if (badge && badgeText != null) badge.textContent = badgeText;

    if (stageIdx === 1) {
      const indet = $("onbSt1Track");
      if (indet) indet.hidden = state !== "active";
    }
  }

  function getEffectiveMirrorMode() {
    return getLocale() === "zh-CN" ? mirrorMode : "official";
  }

  async function beginModelDownloadStage() {
    if (!deployingModelId) return;
    const vis = getModelVisual(deployingModelId);
    const effMode = getEffectiveMirrorMode();
    setStageState(1, "done", "✓ 已就绪");
    setStageState(2, "active", "连接中...");
    if ($("onbDeployBigPct")) $("onbDeployBigPct").textContent = "10%";
    if ($("onbSt2Title")) {
      $("onbSt2Title").textContent =
        effMode === "mirror"
          ? `从国内加速镜像拉取 ${vis.shortTitle} 权重分片`
          : `从 HuggingFace 拉取 ${vis.shortTitle} 权重分片`;
    }
    try {
      if (onStartDownload) {
        await onStartDownload(deployingModelId, effMode);
      }
    } catch (err) {
      setStageState(2, "error", "启动失败");
      pushLog(`[ERR] ${String(err)}`);
      showToast(String(err), true);
    }
  }

  async function startDeployFlow() {
    const meta = findModel(selectedModelId);
    if (meta?.installed) {
      if (onSelectInstalledModel) onSelectInstalledModel(selectedModelId);
      await closeOnboarding();
      if (onEnterWorkspace) onEnterWorkspace({ backgroundRelay: false });
      return;
    }

    clearStepTimers();
    deployingModelId = selectedModelId;
    const vis = getModelVisual(deployingModelId);
    const sizeGb = meta?.size_gb ?? getModelSizeGb(deployingModelId);

    const effMode = getEffectiveMirrorMode();
    if ($("onbDeployLogo")) $("onbDeployLogo").innerHTML = renderModelBadgeHtml(deployingModelId, "lg");
    if ($("onbDeployTitle")) $("onbDeployTitle").textContent = `正在安装 ${vis.shortTitle}`;
    if ($("onbDeploySubtitle")) {
      $("onbDeploySubtitle").textContent =
        effMode === "mirror"
          ? "国内加速镜像 (ModelScope / HF-Mirror) · 支持断点续传与后台继续"
          : "HuggingFace 社区官方源 · 支持断点续传与后台继续";
    }
    if ($("onbDeployBigPct")) $("onbDeployBigPct").textContent = "2%";
    if ($("onbSt2Title")) {
      $("onbSt2Title").textContent =
        effMode === "mirror"
          ? `从国内加速镜像拉取 ${vis.shortTitle} 权重分片`
          : `从 HuggingFace 拉取 ${vis.shortTitle} 权重分片`;
    }
    if ($("onbDeployBarFill")) $("onbDeployBarFill").style.width = "0%";
    if ($("onbDeployBytes")) $("onbDeployBytes").textContent = `0.00 / ${sizeGb.toFixed(1)} GB`;
    if ($("onbDeploySpeed")) $("onbDeploySpeed").textContent = "准备中...";
    if ($("onbPauseBtn")) $("onbPauseBtn").disabled = false;

    setStageState(1, "active", "配置中...");
    setStageState(2, "pending", "等待中");
    setStageState(3, "pending", "等待中");
    syncSourceGuideUI();

    logLines = [];
    const chipTxt = appInfo?.chip_name || "Apple Silicon";
    const diskTxt = appInfo?.disk_free_gb != null ? `${appInfo.disk_free_gb} GB 可用` : "SSD 就绪";
    pushLog(`[SYS] ${chipTxt} · ${diskTxt}`);

    setStep(2);

    // Stage 1: True zero-CLI Python/.venv auto-bootstrap via Rust command
    if (appInfo?.mlx_env_ready) {
      pushLog("[ENV] 本地 Python / MLX 虚拟环境已就绪，开始拉取模型权重...");
      const t1 = setTimeout(() => {
        beginModelDownloadStage();
      }, 320);
      stepTimers.push(t1);
      return;
    }

    envSettingUp = true;
    pushLog("[ENV] 正在自动检测并配置本地 Python / MLX 运行环境...");
    try {
      await invoke("ensure_mlx_env", { mirrorMode: effMode });
    } catch {
      // Browser preview / mock fallback
      envSettingUp = false;
      const t1 = setTimeout(() => {
        beginModelDownloadStage();
      }, 360);
      stepTimers.push(t1);
    }
  }

  function handleEnvSetupEvent(ev) {
    if (!ev || !ev.type || !deployingModelId) return;
    if (ev.type === "env_stage") {
      setStageState(1, "active", ev.stage === "deps" ? "安装依赖..." : "创建环境...");
      if ($("onbDeployBigPct")) $("onbDeployBigPct").textContent = ev.stage === "deps" ? "6%" : "3%";
      if (ev.message) pushLog(`[ENV] ${ev.message}`);
      return;
    }
    if (ev.type === "env_log") {
      if (ev.message) pushLog(ev.message);
      return;
    }
    if (ev.type === "env_done") {
      envSettingUp = false;
      if (appInfo) appInfo.mlx_env_ready = true;
      if (ev.message) pushLog(`[ENV] ${ev.message}`);
      beginModelDownloadStage();
      return;
    }
    if (ev.type === "env_error") {
      envSettingUp = false;
      setStageState(1, "error", "失败");
      pushLog(`[ERR] ${ev.message || "环境配置失败"}`);
      showToast(ev.message || "环境配置失败", true);
      deployingModelId = null;
    }
  }

  function handleDownloadEvent(ev) {
    if (!ev || !ev.type) return;
    if (!deployingModelId || (ev.model_id && ev.model_id !== deployingModelId)) {
      return;
    }

    if (ev.type === "download_start") {
      setStageState(1, "done", "✓ 已就绪");
      setStageState(2, "active", "0%");
      if (ev.message) pushLog(`[DL] ${ev.message}`);
      return;
    }

    if (ev.type === "download_progress") {
      const pct = Math.max(0, Math.min(100, Number(ev.percent) || 0));
      const overallPct = Math.min(94, Math.max(10, Math.round(10 + pct * 0.84)));
      setStageState(1, "done", "✓ 已就绪");
      setStageState(2, "active", `${pct}%`);
      if ($("onbDeployBigPct")) $("onbDeployBigPct").textContent = `${overallPct}%`;
      if ($("onbDeployBarFill")) $("onbDeployBarFill").style.width = `${Math.max(2, pct)}%`;
      if ($("onbDeployBytes")) {
        const dl = Number(ev.downloaded_gb ?? 0).toFixed(2);
        const tot = Number(ev.total_gb ?? getModelSizeGb(deployingModelId)).toFixed(2);
        $("onbDeployBytes").textContent = `${dl} / ${tot} GB`;
      }
      if ($("onbDeploySpeed")) {
        const sp = Number(ev.speed_mbps ?? 0);
        $("onbDeploySpeed").textContent = sp > 0 ? `${sp.toFixed(1)} MB/s` : "高速传输中...";
      }
      if (ev.message) pushLog(`[DL] ${ev.message}`);
      return;
    }

    if (ev.type === "download_done") {
      const finishedId = deployingModelId;
      setStageState(1, "done", "✓ 已就绪");
      setStageState(2, "done", "100%");
      if ($("onbDeployBarFill")) $("onbDeployBarFill").style.width = "100%";
      if ($("onbDeployBigPct")) $("onbDeployBigPct").textContent = "96%";
      if ($("onbPauseBtn")) $("onbPauseBtn").disabled = true;
      setStageState(3, "active", "启动引擎...");
      pushLog("[MLX] 模型校验通过，正在启动本地 MLX 引擎并展开工作台...");

      // Ensure resident MLX worker starts if this was a brand-new .venv setup
      if (!appInfo?.engine_ready) {
        invoke("restart_engine").catch(() => {});
      }

      const tReady = setTimeout(async () => {
        setStageState(3, "done", "✓ 已就绪");
        if ($("onbDeployBigPct")) $("onbDeployBigPct").textContent = "100%";
        deployingModelId = null;
        if (onSelectInstalledModel) onSelectInstalledModel(finishedId);
        if (isOverlayOpen) {
          await closeOnboarding();
          if (onEnterWorkspace) onEnterWorkspace({ backgroundRelay: false });
        }
      }, 650);
      stepTimers.push(tReady);
      return;
    }

    if (ev.type === "download_cancelled") {
      clearStepTimers();
      if (switchingMirrorLive && deployingModelId) {
        switchingMirrorLive = false;
        pushLog(
          mirrorMode === "mirror"
            ? "[NET] 已切换国内加速镜像，继续断点续传..."
            : "[NET] 已切回 HuggingFace 官方源，继续断点续传..."
        );
        const tResume = setTimeout(() => {
          beginModelDownloadStage();
        }, 300);
        stepTimers.push(tResume);
        return;
      }
      setStageState(2, "pending", "已暂停");
      if ($("onbDeploySpeed")) $("onbDeploySpeed").textContent = "已暂停（保留断点）";
      pushLog("[PAUSE] 已暂停下载，已拉取分片安全保留在内置 SSD，随时可继续。");
      deployingModelId = null;
      return;
    }

    if (ev.type === "download_error") {
      clearStepTimers();
      setStageState(2, "error", "出错");
      if ($("onbDeploySpeed")) $("onbDeploySpeed").textContent = "下载中断";
      pushLog(`[ERR] ${ev.message || "下载中断，可点击上方切换国内加速镜像后重试"}`);
      const tipBar = $("onbMirrorTipBar");
      if (tipBar) tipBar.classList.add("is-highlighted");
      deployingModelId = null;
    }
  }

  function openOnboarding(step = 1, opts = {}) {
    const overlay = $("onboardingOverlay");
    if (!overlay) return;
    isOverlayOpen = true;
    setStep(step);
    renderCards();
    syncSourceGuideUI();
    overlay.classList.add("is-open");
    overlay.setAttribute("aria-hidden", "false");
    syncTopbarForOnboarding(true);
    if (opts.compactWindow) {
      invoke("set_window_mode", { mode: "welcome" }).catch(() => {});
    }
  }

  async function closeOnboarding() {
    const overlay = $("onboardingOverlay");
    if (!overlay) return;
    isOverlayOpen = false;
    overlay.classList.remove("is-open");
    overlay.setAttribute("aria-hidden", "true");
    syncTopbarForOnboarding(false);
    try {
      await invoke("set_window_mode", { mode: "workspace" });
    } catch {
      // ignore in browser preview
    }
  }

  function syncAppInfo(info) {
    if (!info) return;
    appInfo = info;
    const chip = info.chip_name || "Apple Silicon";
    const mem = info.memory_gb || 32;
    const freeGb = info.disk_free_gb;

    if ($("onbChipVal")) $("onbChipVal").textContent = `${chip} · ${mem} GB`;
    if ($("onbDiskVal")) {
      $("onbDiskVal").textContent = freeGb != null ? `SSD 可用 ${freeGb} GB` : "内置 SSD 就绪";
      $("onbDiskVal").title = shortenPath(info.models_dir);
    }
    if ($("onbEnvVal")) {
      $("onbEnvVal").textContent = info.mlx_env_ready
        ? "Python / MLX 已就绪"
        : "Python / MLX 自动配置";
    }
  }

  function syncCatalog(list) {
    if (!Array.isArray(list)) return;
    catalog = list;
    renderCards();
  }

  function setMirrorMode(nextMode, silent = false) {
    mirrorMode = nextMode === "mirror" ? "mirror" : "official";
    localStorage.setItem("corse_mirror_mode", mirrorMode);
    syncSourceGuideUI();
    if (!silent && onMirrorChange) onMirrorChange(mirrorMode);
  }

  function bindEvents() {
    const handleCardClick = (e) => {
      const card = e.target.closest("[data-onb-model]");
      if (!card) return;
      selectedModelId = card.dataset.onbModel;
      syncSelectedCardState();
    };
    $("onbFeaturedGrid")?.addEventListener("click", handleCardClick);

    $("onbMirrorBtn")?.addEventListener("click", () => {
      const next = mirrorMode === "official" ? "mirror" : "official";
      setMirrorMode(next);
      showToast(
        next === "official"
          ? "已切换为 HuggingFace 官方源"
          : "已切换为国内高速源 (ModelScope / HF-Mirror)"
      );
    });

    $("onbSwitchMirrorLiveBtn")?.addEventListener("click", () => {
      const next = mirrorMode === "official" ? "mirror" : "official";
      setMirrorMode(next);
      $("onbMirrorTipBar")?.classList.remove("is-highlighted");
      if ($("onbDeploySubtitle")) {
        $("onbDeploySubtitle").textContent =
          next === "mirror"
            ? "国内加速镜像 (ModelScope / HF-Mirror) · 支持断点续传与后台继续"
            : "HuggingFace 社区官方源 · 支持断点续传与后台继续";
      }
      if (deployingModelId && !envSettingUp) {
        switchingMirrorLive = true;
        if (onCancelDownload) onCancelDownload();
      } else if (!deployingModelId) {
        startDeployFlow();
      }
    });

    $("onbOpenModelsDirBtn")?.addEventListener("click", () => {
      invoke("open_models_folder");
    });

    $("onbStartDeployBtn")?.addEventListener("click", startDeployFlow);

    $("onbPauseBtn")?.addEventListener("click", () => {
      switchingMirrorLive = false;
      if (onCancelDownload) onCancelDownload();
    });

    $("onbBackToSelectBtn")?.addEventListener("click", () => {
      switchingMirrorLive = false;
      setStep(1);
      renderCards();
    });

    $("onbBgContinueBtn")?.addEventListener("click", async () => {
      await closeOnboarding();
      if (onEnterWorkspace) onEnterWorkspace({ backgroundRelay: Boolean(deployingModelId) });
    });

    $("skipOnboardingBtn")?.addEventListener("click", async () => {
      await closeOnboarding();
      if (onEnterWorkspace) onEnterWorkspace({ backgroundRelay: Boolean(deployingModelId) });
    });
  }

  if (listen) {
    listen("env-setup-event", (event) => {
      handleEnvSetupEvent(event.payload);
    }).catch(() => {});
  }

  bindEvents();
  syncSourceGuideUI();
  renderCards();

  return {
    openOnboarding,
    closeOnboarding,
    syncAppInfo,
    syncCatalog,
    handleDownloadEvent,
    setMirrorMode,
    getMirrorMode: () => mirrorMode,
    isOpen: () => isOverlayOpen,
    isDeploying: () => Boolean(deployingModelId),
  };
}
