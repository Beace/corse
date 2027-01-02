// Corse Slash Command (/) Engine & Floating Apple-Glass Command Palette
// Replaces cramped horizontal quick-prompt pills with instant / fuzzy search + keyboard navigation

export const SLASH_COMMANDS = [
  // ==================== 生图 (chat) 预设模板 ====================
  {
    id: "chat-chaguan",
    command: "/chaguan",
    title: "江南茶馆",
    tag: "生图模板",
    kind: "prompt",
    mode: "chat",
    aliases: ["jiangnan", "chaguan", "tea", "书法", "牌匾", "古镇", "灯笼", "茶馆", "中式"],
    prompt:
      "夜晚的江南水乡古镇街道，青石板路反射着温暖的灯光，一家古朴的木质茶馆门前挂着红灯笼和木牌匾，牌匾上清晰写着中文书法“云深不知处”，门口小黑板写着“OPEN”，电影级光影，超高清摄影细节，85mm镜头",
  },
  {
    id: "chat-xiangshui",
    command: "/xiangshui",
    title: "山茶香水",
    tag: "生图模板",
    kind: "prompt",
    mode: "chat",
    aliases: ["xiangshui", "camellia", "perfume", "产品", "微距", "商业", "香水", "山茶", "玻璃"],
    prompt:
      "极简主义商业产品摄影，一瓶磨砂玻璃香水放在潮湿的黑色玄武岩上，周围有清晨露珠与白色山茶花，瓶身金色烫金标签清晰印着“山茶物语”，柔和侧逆光，哈苏中画幅微距质感",
  },
  {
    id: "chat-jumao",
    command: "/jumao",
    title: "国潮橘猫",
    tag: "生图模板",
    kind: "prompt",
    mode: "chat",
    aliases: ["jumao", "cat", "guochao", "橘猫", "国潮", "插画", "海报", "电驴", "梧桐"],
    prompt:
      "国潮插画海报风格，一只戴着复古飞行员护目镜的橘猫骑着黄色小电驴穿过秋天的梧桐树街道，画面上方醒目排版中文标题“周末去兜风”，色彩明快，笔触细腻",
  },
  {
    id: "chat-shancheng",
    command: "/shancheng",
    title: "赛博山城",
    tag: "生图模板",
    kind: "prompt",
    mode: "chat",
    aliases: ["shancheng", "cyberpunk", "chongqing", "赛博", "重庆", "洪崖洞", "霓虹", "夜景", "雨夜"],
    prompt:
      "雨夜赛博朋克重庆洪崖洞立体街景，潮湿柏油路倒映霓虹灯牌，空中全息广告牌清晰显示中文“山城未来”与“2077”，电影宽银幕光影，超清细节",
  },
  {
    id: "chat-jiaopian",
    command: "/jiaopian",
    title: "富士胶片",
    tag: "生图模板",
    kind: "prompt",
    mode: "chat",
    aliases: ["jiaopian", "fuji", "leica", "coffee", "富士", "胶片", "徕卡", "书桌", "咖啡", "纪实"],
    prompt:
      "清晨阳光透过木百叶窗洒在胡桃木书桌上，一台徕卡复古胶片相机、一本摊开的手账和一杯冒着热气的手冲咖啡，空气中有细微光斑，富士胶片色调，35mm纪实摄影",
  },
  {
    id: "chat-ziti",
    command: "/ziti",
    title: "声音之形字体",
    tag: "生图模板",
    kind: "prompt",
    mode: "chat",
    aliases: ["ziti", "font", "typography", "poster", "字体", "海报", "黑白", "排版", "实验"],
    prompt:
      "极简黑白实验平面设计海报，四宫格展示“回响、寂静、共振、脉动”四组极具张力的现代中文宋体字形与细腻声波肌理，高对比微距纸张纹理，瑞士国际主义排版美学",
  },

  // ==================== 模型 PK (arena) 横评模板 ====================
  {
    id: "arena-chaguan",
    command: "/pk-chaguan",
    title: "江南书法茶馆",
    tag: "PK 模板",
    kind: "prompt",
    mode: "arena",
    aliases: ["pk", "chaguan", "江南", "书法", "茶馆", "牌匾", "古镇"],
    prompt:
      "夜晚的江南水乡古镇街道，青石板路反射着温暖的灯光，一家古朴的木质茶馆门前挂着红灯笼和木牌匾，牌匾上清晰写着中文书法“云深不知处”，电影级光影，85mm 镜头超清摄影",
  },
  {
    id: "arena-xiangshui",
    command: "/pk-xiangshui",
    title: "山茶香水摄影",
    tag: "PK 模板",
    kind: "prompt",
    mode: "arena",
    aliases: ["pk", "xiangshui", "香水", "山茶", "产品", "微距", "玻璃"],
    prompt:
      "极简商业产品微距摄影，一瓶磨砂玻璃香水放在潮湿黑色玄武岩上，周围有清晨露珠与白色山茶花，瓶身金色烫金标签清晰印着“山茶物语”，柔和侧逆光，哈苏中画幅质感",
  },
  {
    id: "arena-renxiang",
    command: "/pk-renxiang",
    title: "胶片人像光影",
    tag: "PK 模板",
    kind: "prompt",
    mode: "arena",
    aliases: ["pk", "renxiang", "portrait", "tokyo", "kodak", "人像", "胶片", "肤质", "东京"],
    prompt:
      "东京黄昏电车站台，一位穿米色风衣的年轻女性侧身回眸，温暖夕阳逆光勾勒发丝轮廓，自然真实肌肤纹理与胶片颗粒，Kodak Portra 400 质感，50mm f/1.4",
  },
  {
    id: "arena-shancheng",
    command: "/pk-shancheng",
    title: "赛博山城夜景",
    tag: "PK 模板",
    kind: "prompt",
    mode: "arena",
    aliases: ["pk", "shancheng", "cyber", "chongqing", "赛博", "重庆", "霓虹", "夜景"],
    prompt:
      "雨夜赛博朋克重庆洪崖洞立体街景，潮湿柏油路倒映霓虹灯光，空中全息广告牌清晰显示中文“山城未来”与“2077”，电影宽银幕构图，丰富雨雾层次",
  },
  {
    id: "arena-ziti",
    command: "/pk-ziti",
    title: "声音之形字体横评",
    tag: "PK 模板",
    kind: "prompt",
    mode: "arena",
    aliases: ["pk", "ziti", "font", "typography", "字体", "排版", "黑白", "海报"],
    prompt:
      "极简黑白实验字体海报，画面清晰呈现“回响、寂静、共振、脉动”四组中文字形与声波肌理，高对比纸张微距质感，干净留白与精准双语副标",
  },

  // ==================== 视频 (video) 镜头模板 ====================
  {
    id: "video-jiangnan",
    command: "/vid-jiangnan",
    title: "江南雨夜推镜",
    tag: "视频模板",
    kind: "prompt",
    mode: "video",
    aliases: ["vid", "video", "jiangnan", "dolly", "江南", "雨夜", "推镜", "视频"],
    prompt:
      "Slow cinematic dolly forward along a quiet ancient Jiangnan water town canal at night in gentle rain, warm red lanterns reflecting on rippling dark water, subtle raindrop ripples and distant soft flute ambience, 35mm film look, realistic lighting",
  },
  {
    id: "video-xiangshui",
    command: "/vid-xiangshui",
    title: "山茶露珠微距",
    tag: "视频模板",
    kind: "prompt",
    mode: "video",
    aliases: ["vid", "video", "xiangshui", "macro", "perfume", "山茶", "露珠", "微距", "香水"],
    prompt:
      "Slow macro tracking shot across a frosted glass perfume bottle resting on wet black basalt stone beside white camellia petals, a glistening morning dewdrop slowly rolling down the glass surface, soft sunlight rays, crisp ambient nature sound",
  },
  {
    id: "video-tokyo",
    command: "/vid-tokyo",
    title: "富士胶片街景",
    tag: "视频模板",
    kind: "prompt",
    mode: "video",
    aliases: ["vid", "video", "tokyo", "shibuya", "kodak", "富士", "胶片", "街景", "东京", "涩谷"],
    prompt:
      "Handheld cinematic shot of a bustling Tokyo Shibuya crosswalk at dusk after rain, neon reflections shimmering on wet asphalt, pedestrians walking smoothly across frame, soft city traffic and distant train rumble audio, Kodak film tones",
  },

  // ==================== 快捷创作动作 (action) ====================
  {
    id: "act-ratio-16-9",
    command: "/16:9",
    title: "切换宽屏画幅 16:9",
    tag: "快捷动作",
    kind: "action",
    action: "ratio",
    payload: { ratio: "16:9", width: 1280, height: 720 },
    aliases: ["ratio", "wide", "169", "宽屏", "横屏", "画幅", "尺寸"],
    desc: "将输出尺寸切换为 1280×720（电影宽银幕比例）",
  },
  {
    id: "act-ratio-9-16",
    command: "/9:16",
    title: "切换竖屏画幅 9:16",
    tag: "快捷动作",
    kind: "action",
    action: "ratio",
    payload: { ratio: "9:16", width: 720, height: 1280 },
    aliases: ["ratio", "vertical", "916", "竖屏", "壁纸", "手机", "画幅"],
    desc: "将输出尺寸切换为 720×1280（竖屏海报/壁纸比例）",
  },
  {
    id: "act-ratio-1-1",
    command: "/1:1",
    title: "切换方形画幅 1:1",
    tag: "快捷动作",
    kind: "action",
    action: "ratio",
    payload: { ratio: "1:1", width: 1024, height: 1024 },
    aliases: ["ratio", "square", "11", "方图", "正方形", "画幅"],
    desc: "将输出尺寸复位为 1024×1024 标准方图",
  },
  {
    id: "act-ratio-3-4",
    command: "/3:4",
    title: "切换海报画幅 3:4",
    tag: "快捷动作",
    kind: "action",
    action: "ratio",
    payload: { ratio: "3:4", width: 896, height: 1152 },
    aliases: ["ratio", "portrait", "34", "海报", "小红书", "画幅"],
    desc: "将输出尺寸切换为 896×1152（经典竖构图海报）",
  },
  {
    id: "act-ratio-2k",
    command: "/2k",
    title: "切换 2K 超清画幅",
    tag: "快捷动作",
    kind: "action",
    action: "ratio",
    payload: { ratio: "2K", width: 1536, height: 1536 },
    aliases: ["ratio", "hd", "1536", "超清", "高清", "画幅"],
    desc: "将输出尺寸切换为 1536×1536 超清分辨率",
  },
  {
    id: "act-seed",
    command: "/seed",
    title: "重置随机种子",
    tag: "快捷动作",
    kind: "action",
    action: "reset_seed",
    aliases: ["random", "seed", "种子", "随机"],
    desc: "解除种子锁定并恢复为每次随机 (-1)",
  },
  {
    id: "act-models",
    command: "/models",
    title: "打开本地模型库",
    tag: "快捷动作",
    kind: "action",
    action: "open_models",
    aliases: ["hub", "drawer", "model", "模型", "模型库", "下载"],
    desc: "展开右侧 S4 本地模型库抽屉管理本地权重",
  },
  {
    id: "act-clear",
    command: "/clear",
    title: "清空输入与参考图",
    tag: "快捷动作",
    kind: "action",
    action: "clear",
    aliases: ["reset", "empty", "清空", "清除", "重置"],
    desc: "清空当前输入框文本并移除挂载的参考底图",
  },
];

const MODE_LABELS = {
  chat: "生图",
  arena: "模型 PK",
  video: "视频",
};

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function matchScore(cmd, q) {
  if (!q) return 1;
  const needle = q.toLowerCase();
  const slug = cmd.command.toLowerCase().slice(1);
  if (slug === needle) return 100;
  if (slug.startsWith(needle)) return 80;
  if (cmd.title.toLowerCase().includes(needle)) return 70;
  if (Array.isArray(cmd.aliases) && cmd.aliases.some((a) => a.toLowerCase().startsWith(needle))) {
    return 60;
  }
  if (Array.isArray(cmd.aliases) && cmd.aliases.some((a) => a.toLowerCase().includes(needle))) {
    return 45;
  }
  if (slug.includes(needle)) return 40;
  if ((cmd.prompt || cmd.desc || "").toLowerCase().includes(needle)) return 20;
  return 0;
}

export function initSlashCommands({
  textarea,
  popoverEl,
  triggerBtn,
  getCurrentMode,
  isModeLocked,
  onExecuteAction,
  onAfterPromptFill,
}) {
  let open = false;
  let manualBrowse = false; // opened via clicking `/` button without typing `/`
  let query = "";
  let rangeStart = 0;
  let rangeEnd = 0;
  let activeIndex = 0;
  let flatList = [];

  function detectSlashToken() {
    if (!textarea) return null;
    const pos = textarea.selectionStart ?? textarea.value.length;
    if (pos !== (textarea.selectionEnd ?? pos)) return null;
    const before = textarea.value.slice(0, pos);
    const match = before.match(/(^|[\s\n])\/([^\s\/]*)$/);
    if (!match) return null;
    const slashPos = pos - match[2].length - 1;
    return {
      query: match[2],
      start: slashPos,
      end: pos,
    };
  }

  function buildGroupedItems(q) {
    const mode = getCurrentMode ? getCurrentMode() : "chat";
    const locked = Boolean(isModeLocked && isModeLocked());
    const scored = [];
    for (const cmd of SLASH_COMMANDS) {
      const s = matchScore(cmd, q);
      if (s <= 0) continue;
      // When session mode is already locked (has messages) OR query is empty, strictly show only current mode's prompt templates.
      // When in an empty draft session and typing a query, allow discovering `/pk` or `/vid` templates and auto-switch draft mode!
      if ((locked || !q) && cmd.kind === "prompt" && cmd.mode !== mode) continue;
      scored.push({ cmd, score: s + (cmd.mode === mode ? 15 : 0) });
    }
    if (q) {
      scored.sort((a, b) => b.score - a.score);
    }

    const modeTemplates = scored.filter((x) => x.cmd.kind === "prompt" && x.cmd.mode === mode).map((x) => x.cmd);
    const otherTemplates = scored.filter((x) => x.cmd.kind === "prompt" && x.cmd.mode !== mode).map((x) => x.cmd);
    const actions = scored.filter((x) => x.cmd.kind === "action").map((x) => x.cmd);

    const groups = [];
    if (modeTemplates.length) {
      groups.push({ label: `${MODE_LABELS[mode] || "当前模式"}推荐模板`, items: modeTemplates });
    }
    if (otherTemplates.length) {
      groups.push({ label: "其他模式模板", items: otherTemplates });
    }
    if (actions.length) {
      groups.push({ label: "快捷动作", items: actions });
    }
    return { mode, groups };
  }

  function render() {
    if (!popoverEl) return;
    const { mode, groups } = buildGroupedItems(query);
    flatList = groups.flatMap((g) => g.items);
    if (activeIndex >= flatList.length) activeIndex = 0;
    if (activeIndex < 0) activeIndex = Math.max(0, flatList.length - 1);

    let flatCursor = 0;
    const listHtml = flatList.length
      ? groups
          .map((g) => {
            const rows = g.items
              .map((cmd) => {
                const idx = flatCursor++;
                const isAct = idx === activeIndex;
                const preview = cmd.kind === "prompt" ? cmd.prompt : cmd.desc;
                return `
                  <button type="button" class="slash-item ${isAct ? "is-active" : ""}" data-slash-idx="${idx}" role="option" aria-selected="${isAct ? "true" : "false"}">
                    <span class="slash-cmd ${cmd.kind === "action" ? "is-action" : ""} mono-val">${escapeHtml(cmd.command)}</span>
                    <span class="slash-main">
                      <span class="slash-title">${escapeHtml(cmd.title)}</span>
                      <span class="slash-desc" data-slash-kind="${cmd.kind}">${escapeHtml(preview)}</span>
                    </span>
                    <span class="slash-tag">${escapeHtml(cmd.tag)}</span>
                  </button>
                `;
              })
              .join("");
            return `<div class="slash-group-label">${escapeHtml(g.label)}</div>${rows}`;
          })
          .join("")
      : `<div class="slash-empty">未找到匹配「/${escapeHtml(query)}」的指令或模板</div>`;

    const badgeText = query ? `/${query}` : "/";
    popoverEl.innerHTML = `
      <div class="slash-head">
        <div class="slash-head-left">
          <span class="slash-badge mono-val">${escapeHtml(badgeText)}</span>
          <span>快捷指令与预设模板 · 已置顶「${escapeHtml(MODE_LABELS[mode] || "生图")}」</span>
        </div>
        <span class="slash-count mono-val">${flatList.length} 项</span>
      </div>
      <div class="slash-list" role="listbox">${listHtml}</div>
      <div class="slash-foot">
        <span><kbd class="mono-val">↑</kbd> <kbd class="mono-val">↓</kbd> 选择 · <kbd class="mono-val">Enter</kbd> / <kbd class="mono-val">Tab</kbd> 填入</span>
        <span><kbd class="mono-val">Esc</kbd> 关闭</span>
      </div>
    `;
  }

  function syncActiveRow() {
    if (!popoverEl) return;
    popoverEl.querySelectorAll(".slash-item").forEach((el) => {
      const idx = Number(el.dataset.slashIdx);
      const act = idx === activeIndex;
      el.classList.toggle("is-active", act);
      el.setAttribute("aria-selected", act ? "true" : "false");
      if (act) el.scrollIntoView({ block: "nearest" });
    });
  }

  function openPalette({ q = "", start = 0, end = 0, browse = false } = {}) {
    query = q;
    rangeStart = start;
    rangeEnd = end;
    manualBrowse = browse;
    activeIndex = 0;
    open = true;
    render();
    popoverEl?.classList.add("is-open");
    popoverEl?.setAttribute("aria-hidden", "false");
    triggerBtn?.classList.add("is-active");
  }

  function closePalette() {
    if (!open) return;
    open = false;
    manualBrowse = false;
    popoverEl?.classList.remove("is-open");
    popoverEl?.setAttribute("aria-hidden", "true");
    triggerBtn?.classList.remove("is-active");
  }

  function executeCommand(cmd) {
    if (!cmd || !textarea) return;
    const val = textarea.value;
    const hasTokenRange = !manualBrowse && rangeEnd > rangeStart && val[rangeStart] === "/";

    if (cmd.kind === "prompt") {
      let nextVal = "";
      let nextCaret = 0;
      if (hasTokenRange) {
        const before = val.slice(0, rangeStart);
        const after = val.slice(rangeEnd);
        nextVal = `${before}${cmd.prompt}${after}`;
        nextCaret = before.length + cmd.prompt.length;
      } else if (!val.trim()) {
        nextVal = cmd.prompt;
        nextCaret = nextVal.length;
      } else {
        const pos = textarea.selectionStart ?? val.length;
        const before = val.slice(0, pos);
        const after = val.slice(textarea.selectionEnd ?? pos);
        const spacer = before && !/[\s\n]$/.test(before) ? " " : "";
        nextVal = `${before}${spacer}${cmd.prompt}${after}`;
        nextCaret = before.length + spacer.length + cmd.prompt.length;
      }
      textarea.value = nextVal;
      textarea.focus();
      textarea.setSelectionRange(nextCaret, nextCaret);
      closePalette();
      if (onAfterPromptFill) onAfterPromptFill(cmd);
      return;
    }

    // Action command: strip `/...` token cleanly before executing action
    if (hasTokenRange) {
      const before = val.slice(0, rangeStart);
      const after = val.slice(rangeEnd);
      const cleaned = (before + after).replace(/[ \t]{2,}/g, " ").trimStart();
      textarea.value = cleaned;
      const caret = Math.min(before.length, cleaned.length);
      textarea.setSelectionRange(caret, caret);
    }
    closePalette();
    if (onExecuteAction) onExecuteAction(cmd);
    textarea.focus();
  }

  function syncFromInput() {
    const tok = detectSlashToken();
    if (tok) {
      const changed = !open || query !== tok.query;
      rangeStart = tok.start;
      rangeEnd = tok.end;
      manualBrowse = false;
      if (changed) {
        query = tok.query;
        activeIndex = 0;
        open = true;
        render();
        popoverEl?.classList.add("is-open");
        popoverEl?.setAttribute("aria-hidden", "false");
        triggerBtn?.classList.add("is-active");
      }
    } else if (open && !manualBrowse) {
      closePalette();
    }
  }

  if (textarea) {
    textarea.addEventListener("input", syncFromInput);
    textarea.addEventListener("click", () => {
      if (!manualBrowse) syncFromInput();
    });
    textarea.addEventListener("keyup", (e) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) && !manualBrowse) {
        syncFromInput();
      }
    });
    textarea.addEventListener("keydown", (e) => {
      if (!open || e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePalette();
        return;
      }
      if (!flatList.length) return;
      if (e.key === "ArrowDown" || (e.ctrlKey && e.key.toLowerCase() === "n")) {
        e.preventDefault();
        e.stopPropagation();
        activeIndex = (activeIndex + 1) % flatList.length;
        syncActiveRow();
        return;
      }
      if (e.key === "ArrowUp" || (e.ctrlKey && e.key.toLowerCase() === "p")) {
        e.preventDefault();
        e.stopPropagation();
        activeIndex = (activeIndex - 1 + flatList.length) % flatList.length;
        syncActiveRow();
        return;
      }
      if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.shiftKey) || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        executeCommand(flatList[activeIndex]);
      }
    });
  }

  if (popoverEl) {
    popoverEl.addEventListener("mousedown", (e) => {
      // Prevent textarea blur before click executes
      e.preventDefault();
    });
    popoverEl.addEventListener("mousemove", (e) => {
      const item = e.target.closest(".slash-item[data-slash-idx]");
      if (!item) return;
      const idx = Number(item.dataset.slashIdx);
      if (!Number.isNaN(idx) && idx !== activeIndex) {
        activeIndex = idx;
        popoverEl.querySelectorAll(".slash-item").forEach((el) => {
          const act = Number(el.dataset.slashIdx) === activeIndex;
          el.classList.toggle("is-active", act);
          el.setAttribute("aria-selected", act ? "true" : "false");
        });
      }
    });
    popoverEl.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = e.target.closest(".slash-item[data-slash-idx]");
      if (!item) return;
      const idx = Number(item.dataset.slashIdx);
      if (flatList[idx]) executeCommand(flatList[idx]);
    });
  }

  if (triggerBtn) {
    triggerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (open) {
        closePalette();
        textarea?.focus();
      } else {
        textarea?.focus();
        const tok = detectSlashToken();
        if (tok) {
          openPalette({ q: tok.query, start: tok.start, end: tok.end, browse: false });
        } else {
          openPalette({ q: "", start: 0, end: 0, browse: true });
        }
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (!open) return;
    if (popoverEl?.contains(e.target) || triggerBtn?.contains(e.target) || e.target === textarea) {
      return;
    }
    closePalette();
  });

  return {
    isOpen: () => open,
    close: closePalette,
    refresh: () => {
      if (open) render();
    },
  };
}
