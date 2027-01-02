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
          name: "Z-Image-Turbo 4-bit (6B)",
          group_label: "写实与通用",
          default_steps: 9,
          size_gb: 5.5,
          disk_gb: 5.5,
          supports_img2img: true,
          installed: true,
        },
      ];

  const readyModels = list.filter((m) => m.installed);
  const extraModels = list.filter((m) => !m.installed);
  const selectedReadyCount = readyModels.filter((m) => selectedIds.has(m.id)).length;

  const renderRow = (m) => {
    const vis = getModelVisual(m.id);
    const defaultQuant = Number(m.quantize) || (m.id === "flux3-image-klein" ? 6 : m.id === "z-image-turbo-q8" ? 8 : 4);
    const isSel = isMulti
      ? Boolean(m.installed && selectedIds.has(m.id))
      : Boolean(m.installed && activeModelId === m.id);
    const sizeGb = String(m.disk_gb || m.size_gb || "—");
    const steps = m.default_steps || 8;
    const groupLabel = m.group_label || vis.groupLabel || "";

    const subText = m.installed
      ? `${sizeGb} GB · ${steps} 步 · ${vis.tagline}`
      : `${steps} 步 · ${vis.tagline}`;

    let rightControlHtml = "";
    if (!m.installed) {
      rightControlHtml = `<span class="m1-dl-pill">未安装 · ↓ ${escapeHtml(String(m.size_gb || "—"))} GB</span>`;
    } else if (isMulti) {
      rightControlHtml = `
        <span class="m1-pk-check ${isSel ? "checked" : ""}" aria-hidden="true">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 8.5 6.8 11.8 12.8 4.8"/></svg>
        </span>
      `;
    } else {
      rightControlHtml = isSel
        ? `<span class="m1-tag active-pill">✓ 使用中</span>`
        : `<span class="m1-tag ready">✓ 已安装</span>`;
    }

    const groupBadgeHtml = groupLabel
      ? `<span class="m1-tag m1-tag-group">${escapeHtml(groupLabel)}</span>`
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
            ${groupBadgeHtml}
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

  const readySectionHtml = readyModels.length
    ? `
      <div class="m1-sec-head">
        <span>${isMulti ? "本机已安装 · 点击多选参与模型 PK" : "本机已安装 · 立即可用"}</span>
        <span class="mono-val m1-sec-count">${readyCountLabel}</span>
      </div>
      ${readyModels.map(renderRow).join("")}
    `
    : "";

  // 当已有本机模型时，未安装模型收敛为紧凑引导（点击「+ 新增模型」打开全量分类安装向导），保持弹层高度优雅；0 模型时展示前 4 款起步模型
  const extraSectionHtml =
    readyModels.length === 0 && extraModels.length
      ? `
        <div class="m1-sec-head is-extra">
          <span>未安装 · 推荐本地模型一键安装</span>
          <span class="mono-val">共 ${extraModels.length} 款未安装</span>
        </div>
        ${extraModels.slice(0, 4).map(renderRow).join("")}
      `
      : extraModels.length > 0
      ? `
        <button type="button" class="m1-discover-row" data-add-model="1">
          <span class="m1-discover-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </span>
          <span class="m1-discover-text">
            <span class="m1-discover-title">发现并安装更多本地模型</span>
            <span class="m1-discover-sub">已安装 ${readyModels.length} 款 · 另有 ${extraModels.length} 款未安装可一键添加</span>
          </span>
          <span class="m1-discover-arrow mono-val">${extraModels.length} 未安装 →</span>
        </button>
      `
      : "";

  const footerLeftHtml = isMulti
    ? `<span>按本机统一内存串行切换 · 零 OOM</span>`
    : `${renderModelBadgeHtml("ltx-2.3-video", "xs")}<span>共收录 ${catalog.length || list.length} 款 MLX 模型</span>`;

  containerEl.innerHTML = `
    <div class="m1-body">
      ${readySectionHtml}
      ${extraSectionHtml}
    </div>
    <div class="m1-footer">
      <span class="m1-footer-left">
        ${footerLeftHtml}
      </span>
      <div class="m1-footer-actions">
        <button type="button" class="m1-footer-btn m1-footer-btn-add" data-add-model="1">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>新增模型</span>
        </button>
        <button type="button" class="m1-footer-btn" data-open-models="1">模型库 →</button>
      </div>
    </div>
  `;
}
