// Corse Unified First-Run Onboarding & Add-Model Discovery Center
// - Shows ALL categorized Apple Silicon MLX models on first launch and whenever opened via "+ 新增模型"
// - Dynamically captures Mac hardware resources (chip, CPU/GPU cores, unified memory, safe VRAM pool, SSD free)
//   and ranks/tags every model for the user's exact machine
// - Zero-CLI 3-stage auto-setup (Python/.venv bootstrap + HF Official / ModelScope mirror download + hot launch)

import {
  MODEL_GROUPS,
  MODEL_VISUALS,
  evaluateModelHardwareFit,
  getHardwareRecommendationSummary,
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
  if (!p) return "~/.corse/models";
  return String(p).replace(/^\/Users\/[^/]+/, "~");
}

const FALLBACK_CATALOG = Object.entries(MODEL_VISUALS)
  .sort((a, b) => (a[1].starterOrder || 99) - (b[1].starterOrder || 99))
  .map(([id, v]) => ({
    id,
    name: v.title,
    vendor: v.vendor,
    category: id === "ltx-2.3-video" ? "video" : "image",
    group: v.group,
    group_label: v.groupLabel,
    default_steps: id === "flux3-image-klein" ? 16 : id === "flux2-klein-4b" || id === "flux2-klein-9b" || id === "fibo-2.0-edit-turbo" ? 4 : 9,
    size_gb: Number(String(v.specCompact || "").match(/([\d.]+)\s*GB/i)?.[1] || 6.0),
    min_ram_gb: v.minRamGb || 16,
    rec_ram_gb: v.recRamGb || 24,
    installed: false,
    disk_gb: 0,
  }));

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
  let openMode = "first-run"; // "first-run" | "add"
  let currentStep = 1; // 1 | 2
  let activeCategory = "all"; // always defaults to "all" on open so user sees the full catalog
  let onlyRecommended = false;
  let installFilter = "all"; // "all" | "uninstalled" | "installed"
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

  function getActiveCatalog() {
    return catalog.length ? catalog : FALLBACK_CATALOG;
  }

  function findModel(id) {
    return getActiveCatalog().find((m) => m.id === id) || null;
  }

  function getModelSizeGb(id) {
    const m = findModel(id);
    if (m?.size_gb) return Number(m.size_gb);
    const vis = getModelVisual(id);
    const match = String(vis.specCompact || "").match(/([\d.]+)\s*GB/i);
    return match ? Number(match[1]) : 5.5;
  }

  function pickDefaultSelection(preferUninstalled = false) {
    const list = getActiveCatalog();
    if (preferUninstalled) {
      const bestNew =
        list.find((m) => !m.installed && evaluateModelHardwareFit(m, appInfo).level === "best") ||
        list.find((m) => !m.installed && evaluateModelHardwareFit(m, appInfo).recommended) ||
        list.find((m) => !m.installed);
      if (bestNew) return bestNew.id;
    }
    const z = list.find((m) => m.id === "z-image-turbo");
    if (z && evaluateModelHardwareFit(z, appInfo).recommended) return z.id;
    const best = list.find((m) => evaluateModelHardwareFit(m, appInfo).recommended);
    return best?.id || list[0]?.id || "z-image-turbo";
  }

  function pushLog(line) {
    if (!line) return;
    if (logLines[logLines.length - 1] === line) return;
    logLines.push(line);
    if (logLines.length > 4) logLines = logLines.slice(-4);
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
    const skipBtn = $("skipOnboardingBtn");
    if (skipBtn) {
      const installedCount = getActiveCatalog().filter((m) => m.installed).length;
      skipBtn.textContent =
        openMode === "add" || installedCount > 0 ? "返回工作台" : "稍后部署，先逛工作台";
    }
  }

  function syncHeroCopy() {
    const titleEl = $("onbHeroTitle");
    const subEl = $("onbHeroSub");
    const total = getActiveCatalog().length;
    const installedCount = getActiveCatalog().filter((m) => m.installed).length;

    if (openMode === "add" || installedCount > 0) {
      if (titleEl) titleEl.textContent = "发现与安装本地 AI 模型";
      if (subEl) {
        subEl.textContent = `全部 ${total} 款 Apple Silicon MLX 原生模型 · 按本机硬件算力智能推荐，一键安装即可在 Corse 使用`;
      }
    } else {
      if (titleEl) titleEl.textContent = "欢迎使用 Corse";
      if (subEl) {
        subEl.textContent = `已为你收录 ${total} 款 Apple Silicon MLX 本地离线模型 · 按你的 Mac 资源自动推荐，一键安装即可创作`;
      }
    }
  }

  function syncHardwareCard() {
    const list = getActiveCatalog();
    const summary = getHardwareRecommendationSummary(appInfo, list);
    const installedCount = list.filter((m) => m.installed).length;
    const uninstalledCount = list.length - installedCount;

    if ($("onbChipVal")) $("onbChipVal").textContent = summary.specLine;
    if ($("onbHwTierTag")) $("onbHwTierTag").textContent = summary.tierName;
    if ($("onbHwAdvice")) $("onbHwAdvice").textContent = summary.advice;
    if ($("onbDiskVal")) {
      $("onbDiskVal").title = shortenPath(appInfo?.models_dir);
    }
    if ($("onbEnvVal")) {
      $("onbEnvVal").textContent = appInfo?.mlx_env_ready
        ? "Python / MLX 已就绪"
        : "Python / MLX 自动配置";
      $("onbEnvVal").classList.toggle("is-ready", Boolean(appInfo?.mlx_env_ready));
    }
    if ($("onbInstalledPill")) {
      $("onbInstalledPill").textContent = `✓ 已安装 ${installedCount}`;
      $("onbInstalledPill").classList.toggle("is-ready", installedCount > 0);
    }
    if ($("onbUninstalledPill")) {
      $("onbUninstalledPill").textContent = `未安装 ${uninstalledCount}`;
      $("onbUninstalledPill").hidden = uninstalledCount === 0;
    }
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

  function getFilteredModels() {
    const list = getActiveCatalog();
    return list.filter((m) => {
      const vis = getModelVisual(m.id);
      const grp = m.group || vis.group || "photoreal";
      if (activeCategory !== "all" && grp !== activeCategory) return false;
      if (onlyRecommended && !evaluateModelHardwareFit(m, appInfo).recommended) return false;
      if (installFilter === "uninstalled" && m.installed) return false;
      if (installFilter === "installed" && !m.installed) return false;
      return true;
    });
  }

  function renderCategoryTabs() {
    const bar = $("onbCategoryTabs");
    if (!bar) return;
    const list = getActiveCatalog();
    const counts = { all: list.length };
    for (const m of list) {
      const vis = getModelVisual(m.id);
      const grp = m.group || vis.group || "photoreal";
      counts[grp] = (counts[grp] || 0) + 1;
    }

    bar.innerHTML = MODEL_GROUPS.map((g) => {
      const cnt = counts[g.id] || 0;
      const isAct = activeCategory === g.id;
      return `
        <button type="button" class="onb-cat-tab ${isAct ? "is-active" : ""}" data-onb-cat="${escapeHtml(
        g.id
      )}" aria-pressed="${isAct ? "true" : "false"}">
          <span>${escapeHtml(g.label)}</span>
          <span class="onb-cat-cnt mono-val">${cnt}</span>
        </button>
      `;
    }).join("");

    const installedCount = list.filter((m) => m.installed).length;
    const uninstalledCount = list.length - installedCount;
    const recBtn = $("onbRecOnlyBtn");
    if (recBtn) {
      recBtn.classList.toggle("is-active", onlyRecommended);
      recBtn.setAttribute("aria-pressed", onlyRecommended ? "true" : "false");
    }
    const uninstBtn = $("onbUninstalledOnlyBtn");
    if (uninstBtn) {
      const showUninst = installedCount > 0 && uninstalledCount > 0;
      uninstBtn.hidden = !showUninst;
      const isAct = installFilter === "uninstalled";
      uninstBtn.classList.toggle("is-active", isAct);
      uninstBtn.setAttribute("aria-pressed", isAct ? "true" : "false");
      uninstBtn.textContent = `未安装 (${uninstalledCount})`;
    }
    const instBtn = $("onbInstalledOnlyBtn");
    if (instBtn) {
      const showInst = installedCount > 0;
      instBtn.hidden = !showInst;
      const isAct = installFilter === "installed";
      instBtn.classList.toggle("is-active", isAct);
      instBtn.setAttribute("aria-pressed", isAct ? "true" : "false");
      instBtn.textContent = `✓ 已安装 (${installedCount})`;
    }
  }

  function buildModelCardHtml(m) {
    const vis = getModelVisual(m.id);
    const fit = evaluateModelHardwareFit(m, appInfo);
    const isSelected = selectedModelId === m.id;
    const isInstalled = Boolean(m.installed);
    const hasPartial = !isInstalled && (m.disk_gb || 0) > 0.05;
    const isDeployingThis = deployingModelId === m.id;

    const sizeGb = isInstalled && m.disk_gb ? m.disk_gb : m.size_gb ?? getModelSizeGb(m.id);
    const steps = m.default_steps ?? 8;
    const specLine =
      m.category === "video"
        ? `${sizeGb} GB · 4-bit + 48kHz`
        : `${sizeGb} GB · ${m.quant_label || vis.paramTag} · ${steps} 步`;
    const groupLabel = m.group_label || vis.groupLabel || "写实与通用";

    const fitCls =
      fit.level === "best"
        ? "is-fit-best"
        : fit.level === "good"
        ? "is-fit-good"
        : fit.level === "tight"
        ? "is-fit-tight"
        : "is-fit-heavy";

    const diskWarnHtml =
      !isInstalled && fit.diskTight
        ? `<span class="onb-card-pill is-fit-tight">SSD 偏紧</span>`
        : "";

    let stateBadgeHtml = "";
    let footStatus = "";
    let actionLabel = "";
    let actionCls = "onb-mini-act";
    if (isDeployingThis) {
      stateBadgeHtml = `<span class="onb-st-badge is-downloading">安装中</span>`;
      footStatus = "正在部署中...";
      actionLabel = "查看进度";
      actionCls += " is-accent";
    } else if (isInstalled) {
      stateBadgeHtml = `<span class="onb-st-badge is-installed">✓ 已安装</span>`;
      footStatus = "本机已就绪 · 无需重装";
      actionLabel = m.category === "video" ? "打开视频台" : "立即使用";
      actionCls += " is-ready";
    } else if (hasPartial) {
      stateBadgeHtml = `<span class="onb-st-badge is-partial">续传 · ${escapeHtml(String(m.disk_gb))}G</span>`;
      footStatus = `已下 ${m.disk_gb} GB · 断点已存`;
      actionLabel = "继续安装";
      actionCls += " is-accent";
    } else {
      stateBadgeHtml = isSelected
        ? `<span class="onb-st-badge is-selected-new">未安装 · 已选</span>`
        : `<span class="onb-st-badge is-uninstalled">未安装</span>`;
      footStatus =
        mirrorMode === "mirror"
          ? vis.mirrorShort || m.source_label || "国内高速源"
          : "HuggingFace 官方源";
      actionLabel = "↓ 一键安装";
      if (isSelected) actionCls += " is-accent";
    }

    return `
      <div
        class="onb-model-card ${isSelected ? "is-selected" : ""} ${isInstalled ? "is-installed" : "is-uninstalled"} ${
      fit.level === "heavy" ? "is-heavy" : ""
    }"
        data-onb-model="${escapeHtml(m.id)}"
        data-installed="${isInstalled ? "1" : "0"}"
        data-partial="${hasPartial ? "1" : "0"}"
        role="button"
        tabindex="0"
        aria-pressed="${isSelected ? "true" : "false"}"
      >
        <div class="onb-card-top">
          <div class="onb-card-brand">
            ${renderModelBadgeHtml(m.id, "md")}
            <div class="onb-card-titles">
              <div class="onb-card-name" title="${escapeHtml(vis.title)}">${escapeHtml(vis.title)}</div>
              <div class="onb-card-spec mono-val" title="${escapeHtml(specLine)}">${escapeHtml(specLine)}</div>
            </div>
          </div>
          ${stateBadgeHtml}
        </div>

        <div class="onb-card-pills">
          <span class="onb-card-pill ${fitCls}">${escapeHtml(fit.label)}</span>
          <span class="onb-card-pill is-cat">${escapeHtml(groupLabel)}</span>
          ${diskWarnHtml}
        </div>

        <p class="onb-card-desc">${escapeHtml(vis.cardDesc || m.description || "")}</p>

        <div class="onb-card-foot">
          <span class="onb-card-foot-src mono-val">${escapeHtml(footStatus)}</span>
          <button type="button" class="${actionCls}" data-onb-quick="${escapeHtml(m.id)}">${escapeHtml(
      actionLabel
    )}</button>
        </div>
      </div>
    `;
  }

  function updatePrimaryCta() {
    const btnEl = $("onbStartDeployBtn");
    const textEl = $("onbStartDeployText");
    if (!textEl) return;
    const vis = getModelVisual(selectedModelId);
    const meta = findModel(selectedModelId);
    const sizeGb = meta?.size_gb ?? getModelSizeGb(selectedModelId);
    const isInstalled = Boolean(meta?.installed);

    if (btnEl) {
      btnEl.classList.toggle("is-ready-cta", isInstalled && deployingModelId !== selectedModelId);
    }

    if (deployingModelId && deployingModelId === selectedModelId) {
      textEl.textContent = `查看 ${vis.shortTitle} 安装进度`;
    } else if (isInstalled) {
      textEl.textContent =
        meta.category === "video"
          ? `✓ 已安装 · 前往视频台使用 ${vis.shortTitle}`
          : `✓ 已安装 · 直接使用 ${vis.shortTitle}`;
    } else if ((meta?.disk_gb || 0) > 0.05) {
      textEl.textContent = `继续断点安装 ${vis.shortTitle} (${sizeGb} GB)`;
    } else {
      textEl.textContent = `一键安装 ${vis.shortTitle} (${sizeGb} GB)`;
    }
  }

  function renderCards() {
    syncHeroCopy();
    syncHardwareCard();
    renderCategoryTabs();

    const grid = $("onbFeaturedGrid");
    if (!grid) return;
    const filtered = getFilteredModels();

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="onb-empty-filter">
          当前筛选条件下暂无模型，点击上方「全部」查看完整 ${getActiveCatalog().length} 款 MLX 模型列表。
        </div>
      `;
    } else {
      grid.innerHTML = filtered.map(buildModelCardHtml).join("");
    }
    updatePrimaryCta();
  }

  function syncSelectedCardState() {
    document.querySelectorAll(".onb-model-card[data-onb-model]").forEach((card) => {
      const sel = card.dataset.onbModel === selectedModelId;
      const isInst = card.dataset.installed === "1";
      const isPartial = card.dataset.partial === "1";
      const isDeployingThis = deployingModelId === card.dataset.onbModel;
      card.classList.toggle("is-selected", sel);
      card.setAttribute("aria-pressed", sel ? "true" : "false");
      const quickBtn = card.querySelector("[data-onb-quick]");
      if (quickBtn && !isInst && !isPartial && !isDeployingThis) {
        quickBtn.classList.toggle("is-accent", sel);
      }
      const stBadge = card.querySelector(".onb-st-badge");
      if (stBadge && !isInst && !isPartial && !isDeployingThis) {
        stBadge.className = `onb-st-badge ${sel ? "is-selected-new" : "is-uninstalled"}`;
        stBadge.textContent = sel ? "未安装 · 已选" : "未安装";
      }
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
      deployingModelId = null;
    }
  }

  async function startDeployFlow(overrideModelId = null) {
    if (overrideModelId) {
      selectedModelId = overrideModelId;
    }
    if (deployingModelId && deployingModelId === selectedModelId) {
      setStep(2);
      return;
    }
    if (deployingModelId && deployingModelId !== selectedModelId) {
      showToast("当前已有模型正在下载中，请等待完成或先暂停", true);
      setStep(2);
      return;
    }

    const meta = findModel(selectedModelId);
    if (meta?.installed) {
      const vis = getModelVisual(selectedModelId);
      if (onSelectInstalledModel) onSelectInstalledModel(selectedModelId);
      await closeOnboarding();
      if (onEnterWorkspace) onEnterWorkspace({ backgroundRelay: false });
      showToast(`「${vis.shortTitle}」已安装，已直接为你切换使用（无需重复下载）`);
      return;
    }

    clearStepTimers();
    deployingModelId = selectedModelId;
    const vis = getModelVisual(deployingModelId);
    const sizeGb = meta?.size_gb ?? getModelSizeGb(deployingModelId);

    const effMode = getEffectiveMirrorMode();
    if ($("onbDeployLogo")) $("onbDeployLogo").innerHTML = renderModelBadgeHtml(deployingModelId, "lg");
    if ($("onbDeployTitle")) $("onbDeployTitle").textContent = `正在安装 ${vis.title}`;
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
    const summary = getHardwareRecommendationSummary(appInfo, getActiveCatalog());
    pushLog(`[SYS] ${summary.specLine}`);

    setStep(2);

    // Stage 1: True zero-CLI Python/.venv auto-bootstrap via Rust command
    if (appInfo?.mlx_env_ready) {
      pushLog("[ENV] 本地 Python / MLX 虚拟环境已就绪，开始拉取模型权重...");
      const t1 = setTimeout(() => {
        beginModelDownloadStage();
      }, 280);
      stepTimers.push(t1);
      return;
    }

    envSettingUp = true;
    pushLog("[ENV] 正在自动检测并配置本地 Python / MLX 运行环境...");
    try {
      await invoke("ensure_mlx_env", { mirrorMode: effMode });
    } catch {
      envSettingUp = false;
      const t1 = setTimeout(() => {
        beginModelDownloadStage();
      }, 320);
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
      pushLog("[MLX] 模型校验通过，已纳入本机模型库，即将为你切换使用...");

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
    openMode = opts.mode === "add" ? "add" : "first-run";
    // 每次进入默认展示「全部」分类，满足首次进来即看到完整分类列表
    activeCategory = opts.category || "all";
    onlyRecommended = false;
    installFilter = opts.installFilter || "all";
    if (opts.focusModelId && findModel(opts.focusModelId)) {
      selectedModelId = opts.focusModelId;
    } else if (!deployingModelId) {
      selectedModelId = pickDefaultSelection(openMode === "add");
    }

    setStep(deployingModelId && step === 2 ? 2 : step);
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
    syncHardwareCard();
    if (isOverlayOpen) renderCards();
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
    renderCards();
    if (!silent && onMirrorChange) onMirrorChange(mirrorMode);
  }

  function bindEvents() {
    $("onbCategoryTabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-onb-cat]");
      if (!btn) return;
      activeCategory = btn.dataset.onbCat || "all";
      renderCards();
    });

    $("onbRecOnlyBtn")?.addEventListener("click", () => {
      onlyRecommended = !onlyRecommended;
      renderCards();
    });

    $("onbUninstalledOnlyBtn")?.addEventListener("click", () => {
      installFilter = installFilter === "uninstalled" ? "all" : "uninstalled";
      renderCards();
    });

    $("onbInstalledOnlyBtn")?.addEventListener("click", () => {
      installFilter = installFilter === "installed" ? "all" : "installed";
      renderCards();
    });

    $("onbFeaturedGrid")?.addEventListener("click", (e) => {
      const quickBtn = e.target.closest("[data-onb-quick]");
      if (quickBtn) {
        e.stopPropagation();
        const mid = quickBtn.dataset.onbQuick;
        selectedModelId = mid;
        syncSelectedCardState();
        startDeployFlow(mid);
        return;
      }
      const card = e.target.closest("[data-onb-model]");
      if (!card) return;
      selectedModelId = card.dataset.onbModel;
      syncSelectedCardState();
    });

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

    $("onbStartDeployBtn")?.addEventListener("click", () => startDeployFlow());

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

    document.addEventListener("keydown", async (e) => {
      if (e.key !== "Escape" || !isOverlayOpen) return;
      if (currentStep === 1 && (openMode === "add" || getActiveCatalog().some((m) => m.installed))) {
        e.preventDefault();
        await closeOnboarding();
        if (onEnterWorkspace) onEnterWorkspace({ backgroundRelay: Boolean(deployingModelId) });
      }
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
