// Shared M1 Model Selector Popover Component
// Reused identically by Single-Model Chat (#quantPopover) and Multi-Model Arena PK (#arenaModelsPopover)
import { getModelVisual, renderModelBadgeHtml } from "./model_icons.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderModelPickerPopover(containerEl, opts = {}) {
  if (!containerEl) return;
  const {
    mode = "single", // "single" | "multi"
    catalog = [],
    activeModelId = "z-image-turbo",
    activeQuantize = 4,
    selectedIds = new Set(),
    disabled = false,
  } = opts;

  const isMulti = mode === "multi";
  const imgModels = catalog.filter((m) => m.category === "image");
  const list = imgModels.length
    ? imgModels
    : [
        {
          id: "z-image-turbo",
          name: "Z-Image-Turbo (6B)",
          default_steps: 9,
          size_gb: 5.5,
          disk_gb: 5.5,
          supports_img2img: true,
          installed: true,
        },
      ];

  const readyModels = list.filter((m) => m.installed);
  const extraModels = list.filter((m) => !m.installed);
  const totalCount = catalog.length || list.length;
  const selectedReadyCount = readyModels.filter((m) => selectedIds.has(m.id)).length;

  const renderRow = (m) => {
    const vis = getModelVisual(m.id);
    const defaultQuant = Number(m.quantize) || (m.id === "flux3-image-klein" ? 6 : m.id === "z-image-turbo-q8" ? 8 : 4);
    const isSel = isMulti
      ? Boolean(m.installed && selectedIds.has(m.id))
      : Boolean(m.installed && activeModelId === m.id);
    const sizeGb = String(m.disk_gb || m.size_gb || "—");
    const steps = m.default_steps || 8;

    const subText = m.installed
      ? `${sizeGb} GB · ${steps} 步 · ${vis.tagline}`
      : `${steps} 步 · ${vis.tagline}`;

    let rightControlHtml = "";
    if (!m.installed) {
      rightControlHtml = `<span class="m1-dl-pill">↓ ${escapeHtml(String(m.size_gb || "—"))} GB</span>`;
    } else if (isMulti) {
      rightControlHtml = `
        <span class="m1-pk-check ${isSel ? "checked" : ""}" aria-hidden="true">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 8.5 6.8 11.8 12.8 4.8"/></svg>
        </span>
      `;
    } else {
      rightControlHtml = isSel
        ? `<span class="m1-tag active-pill">使用中</span>`
        : `<span class="m1-tag ready">已就绪</span>`;
    }

    const extraBadgeHtml =
      (m.id === "z-image-turbo" || m.id === "z-image-turbo-q8") && vis.badgeTag
        ? `<span class="m1-tag">${escapeHtml(vis.badgeTag)}</span>`
        : "";

    const rowDisabledCls = isMulti && disabled && m.installed ? " is-disabled" : "";
    const rowRole = isMulti ? "checkbox" : "button";
    const ariaState = isMulti ? `aria-checked="${isSel ? "true" : "false"}"` : "";

    return `
      <div class="m1-row ${m.installed ? "is-ready" : "is-uninstalled"} ${
        isSel ? "selected" : ""
      }${rowDisabledCls}" role="${rowRole}" ${ariaState} tabindex="0" data-model-id="${escapeHtml(
        m.id
      )}" data-quant="${defaultQuant}" data-installed="${m.installed ? "1" : "0"}">
        ${renderModelBadgeHtml(m.id, "md")}
        <div class="m1-row-main">
          <div class="m1-row-top">
            <span class="m1-name">${escapeHtml(vis.title)}</span>
            <span class="m1-tag mono-val">${escapeHtml(vis.paramTag)}</span>
            ${extraBadgeHtml}
          </div>
          <div class="m1-sub ${m.installed ? "mono-val" : ""}">${escapeHtml(subText)}</div>
        </div>
        ${rightControlHtml}
      </div>
    `;
  };

  const readyCountLabel = isMulti
    ? `已选 ${selectedReadyCount}/${readyModels.length} 款参与 PK`
    : `${readyModels.length} 款已装`;

  const readySectionHtml = `
    <div class="m1-sec-head">
      <span>${isMulti ? "本机就绪 · 点击多选参与模型 PK" : "本机就绪 · 立即可用"}</span>
      <span class="mono-val m1-sec-count">${readyCountLabel}</span>
    </div>
    ${readyModels.map(renderRow).join("")}
  `;

  const extraSectionHtml = extraModels.length
    ? `
      <div class="m1-sec-head is-extra">
        <span>扩展生图模型 · 未下载</span>
        <span class="mono-val">ModelScope / HF 镜像</span>
      </div>
      ${extraModels.map(renderRow).join("")}
    `
    : "";

  const footerLeftHtml = isMulti
    ? `<span>32GB 显存串行切换 · 零 OOM 公平对比</span>`
    : `${renderModelBadgeHtml("ltx-2.3-video", "xs")}<span>含 LTX-2.3 音画视频等全部 ${totalCount} 款模型</span>`;

  containerEl.innerHTML = `
    <div class="m1-body">
      ${readySectionHtml}
      ${extraSectionHtml}
    </div>
    <div class="m1-footer">
      <span class="m1-footer-left">
        ${footerLeftHtml}
      </span>
      <button type="button" class="m1-footer-btn" data-open-models="1">打开模型库 →</button>
    </div>
  `;
}
