// Corse Official Tauri v2 Auto-Updater Controller
// Checks GitHub Releases latest.json silently on startup and on demand from topbar / macOS menu bar

import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { onLocaleChange, t } from "./i18n.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatMb(bytes) {
  const mb = (Number(bytes) || 0) / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function initAutoUpdater({ invoke, listen, showToast, isBusy, onOpenPopover }) {
  const btn = document.getElementById("updateBtn");
  const dot = document.getElementById("updateBtnDot");
  const pop = document.getElementById("updatePopover");
  if (!btn || !pop) return { close: () => {}, checkNow: () => {} };

  let currentVersion = "1.1.1";
  let status = "idle"; // "idle" | "checking" | "available" | "up_to_date" | "downloading" | "installing" | "error" | "dev"
  let pendingUpdate = null;
  let errorDetail = "";
  let dlReceived = 0;
  let dlTotal = 0;

  const isTauriRuntime = () =>
    typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);

  function syncButton() {
    const hasUpdate = status === "available" || status === "downloading" || status === "installing";
    if (dot) dot.hidden = !hasUpdate;
    btn.classList.toggle("has-update", hasUpdate);
    btn.classList.toggle("is-checking", status === "checking");
    const tip =
      hasUpdate && pendingUpdate?.version
        ? t("updater.tooltipAvailable", { version: pendingUpdate.version })
        : t("updater.tooltip");
    btn.setAttribute("data-tip", tip);
    btn.setAttribute("aria-label", tip);
  }

  function renderPopover() {
    syncButton();
    const verRow = `
      <div class="upd-ver-row mono-val">
        <span>${escapeHtml(t("updater.currentVersion"))} <b>v${escapeHtml(currentVersion)}</b></span>
        ${
          pendingUpdate?.version
            ? `<span class="upd-ver-arrow">→</span><span class="upd-ver-new">v${escapeHtml(pendingUpdate.version)}</span>`
            : ""
        }
      </div>
    `;

    let bodyHtml = "";
    let footerHtml = "";

    if (status === "checking") {
      bodyHtml = `
        <div class="upd-state-text">${escapeHtml(t("updater.checking"))}</div>
        <div class="indet-track"><div class="indet-bar"></div></div>
      `;
    } else if (status === "available" && pendingUpdate) {
      const notes = (pendingUpdate.body || "").trim() || t("updater.defaultNotes");
      bodyHtml = `
        <div class="upd-badge-new">${escapeHtml(t("updater.available", { version: pendingUpdate.version }))}</div>
        <div class="upd-notes" data-i18n-skip="1">${escapeHtml(notes)}</div>
      `;
      footerHtml = `
        <button type="button" class="btn-primary-sm upd-cta" id="updInstallBtn">${escapeHtml(
          t("updater.btnDownload")
        )}</button>
      `;
    } else if (status === "downloading" || status === "installing") {
      const pct = dlTotal > 0 ? Math.min(100, Math.round((dlReceived / dlTotal) * 100)) : 0;
      const label =
        status === "installing"
          ? t("updater.installing")
          : `${t("updater.downloading")} ${dlTotal > 0 ? `${pct}% (${formatMb(dlReceived)} / ${formatMb(dlTotal)})` : formatMb(dlReceived)}`;
      bodyHtml = `
        <div class="upd-state-text mono-val">${escapeHtml(label)}</div>
        <div class="gen-progress-track">
          <div class="gen-progress-fill active-sheen" style="width:${status === "installing" ? 100 : Math.max(4, pct)}%"></div>
        </div>
      `;
    } else if (status === "up_to_date") {
      bodyHtml = `
        <div class="upd-ok-row">
          <span class="upd-ok-dot"></span>
          <span>${escapeHtml(t("updater.upToDate"))}</span>
        </div>
        <div class="upd-desc">${escapeHtml(t("updater.upToDateDesc"))}</div>
      `;
      footerHtml = `
        <button type="button" class="btn-subtle" id="updRecheckBtn">${escapeHtml(t("updater.btnCheck"))}</button>
      `;
    } else if (status === "dev") {
      bodyHtml = `
        <div class="upd-desc">${escapeHtml(t("updater.devNotice"))}</div>
      `;
    } else if (status === "error") {
      bodyHtml = `
        <div class="upd-err-title">${escapeHtml(t("updater.errorTitle"))}</div>
        <div class="upd-desc">${escapeHtml(errorDetail || t("updater.errorOffline"))}</div>
      `;
      footerHtml = `
        <button type="button" class="btn-subtle" id="updRecheckBtn">${escapeHtml(t("updater.btnCheck"))}</button>
      `;
    } else {
      bodyHtml = `<div class="upd-desc">${escapeHtml(t("updater.upToDateDesc"))}</div>`;
      footerHtml = `
        <button type="button" class="btn-subtle" id="updRecheckBtn">${escapeHtml(t("updater.btnCheck"))}</button>
      `;
    }

    pop.innerHTML = `
      <div class="upd-head">
        <span class="upd-title">${escapeHtml(t("updater.title"))}</span>
        <span class="upd-repo mono-val">beace/corse</span>
      </div>
      ${verRow}
      <div class="upd-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="upd-foot">${footerHtml}</div>` : ""}
    `;
  }

  function close() {
    pop.classList.remove("is-open");
    pop.setAttribute("aria-hidden", "true");
    btn.classList.remove("is-active");
  }

  function openPopover() {
    if (onOpenPopover) onOpenPopover("update");
    renderPopover();
    pop.classList.add("is-open");
    pop.setAttribute("aria-hidden", "false");
    btn.classList.add("is-active");
  }

  async function checkNow({ silent = false, openUI = false } = {}) {
    if (status === "checking" || status === "downloading" || status === "installing") {
      if (openUI) openPopover();
      return;
    }
    if (!isTauriRuntime()) {
      status = "dev";
      if (openUI) openPopover();
      else renderPopover();
      return;
    }

    status = "checking";
    errorDetail = "";
    if (openUI) openPopover();
    else renderPopover();

    try {
      const update = await check({ timeout: 15000 });
      if (update && update.available !== false && update.version) {
        pendingUpdate = update;
        status = "available";
        renderPopover();
        if (silent && showToast) {
          showToast(t("updater.toastFound", { version: update.version }));
        }
      } else {
        pendingUpdate = null;
        status = "up_to_date";
        renderPopover();
        if (!silent && showToast) {
          showToast(t("updater.toastUpToDate", { version: currentVersion }));
        }
      }
    } catch (err) {
      status = silent ? "idle" : "error";
      errorDetail = t("updater.errorOffline");
      renderPopover();
      if (!silent && err) {
        // keep popover clean with friendly message
        console.warn("[Corse Updater]", err);
      }
    }
  }

  async function installPendingUpdate() {
    if (!pendingUpdate) return;
    if (isBusy && isBusy()) {
      if (showToast) showToast(t("updater.btnBusyWarn"), true);
      return;
    }

    status = "downloading";
    dlReceived = 0;
    dlTotal = 0;
    renderPopover();

    try {
      await pendingUpdate.downloadAndInstall((event) => {
        if (!event) return;
        if (event.event === "Started") {
          dlTotal = Number(event.data?.contentLength) || 0;
          dlReceived = 0;
          renderPopover();
        } else if (event.event === "Progress") {
          dlReceived += Number(event.data?.chunkLength) || 0;
          renderPopover();
        } else if (event.event === "Finished") {
          status = "installing";
          renderPopover();
        }
      });
      status = "installing";
      renderPopover();
      if (invoke) {
        await invoke("prepare_for_relaunch").catch(() => {});
      }
      await relaunch();
    } catch (err) {
      status = "error";
      errorDetail = String(err || t("updater.errorOffline"));
      renderPopover();
      if (showToast) showToast(errorDetail, true);
    }
  }

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (pop.classList.contains("is-open")) {
      close();
    } else if (status === "available" || status === "downloading" || status === "installing") {
      openPopover();
    } else {
      checkNow({ silent: false, openUI: true });
    }
  });

  pop.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target.closest("#updRecheckBtn")) {
      checkNow({ silent: false, openUI: true });
    } else if (e.target.closest("#updInstallBtn")) {
      installPendingUpdate();
    }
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

  onLocaleChange(renderPopover);

  // Fetch actual package version from Rust
  if (invoke) {
    invoke("get_app_version")
      .then((v) => {
        if (v) {
          currentVersion = String(v);
          renderPopover();
        }
      })
      .catch(() => {});
  }

  // Listen for macOS native menu bar "Check for Updates…"
  if (listen) {
    listen("menu-check-updates", () => {
      checkNow({ silent: false, openUI: true });
    }).catch(() => {});
  }

  // Silent background check 4 seconds after launch
  setTimeout(() => {
    checkNow({ silent: true, openUI: false });
  }, 4200);

  renderPopover();
  return { close, checkNow };
}
