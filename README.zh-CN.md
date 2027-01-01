<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/corse-wordmark-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/corse-wordmark-light.svg" />
  <img alt="Corse — Apple Silicon 本地 AI 创作与 TRACING 工作台" src="assets/corse-wordmark-dark.svg" width="560" />
</picture>

<h3>把顶级开源 AI 模型，装进你的 Mac。<br/>面向 Apple Silicon（MLX）的一键部署生图、模型 PK、音画视频与全链路 TRACING 桌面工作台。</h3>

<p>
  <a href="README.md">English</a> &nbsp;·&nbsp;
  <strong>简体中文</strong> &nbsp;·&nbsp;
  <a href="README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/beace/corse/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/beace/corse/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI" alt="CI Status" />
  </a>
  <a href="https://github.com/beace/corse/releases/latest">
    <img src="https://img.shields.io/github/v/release/beace/corse?style=flat-square&color=CC0000&label=Release" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%2014%2B-18191E?style=flat-square&logo=apple&logoColor=white" alt="Apple Silicon" />
  <img src="https://img.shields.io/badge/Tauri-v2-18191E?style=flat-square&logo=tauri&logoColor=24C8DB" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Engine-Apple%20MLX-18191E?style=flat-square" alt="Apple MLX" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-18191E?style=flat-square" alt="MIT License" />
  </a>
</p>

<br/>

<a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_16x9.mp4">
  <img src="assets/corse-demo.gif" alt="Corse 产品演示动图" width="840" />
</a>

<p>
  <sub>
    🎬 <strong>观看 1080p 60fps 完整有声产品宣传片：</strong>
    &nbsp;<a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_16x9.mp4">16:9 横屏版 (1920×1080 · 60fps)</a>
    &nbsp;|&nbsp;
    <a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_9x16.mp4">9:16 竖屏版 (1080×1920 · 60fps)</a>
  </sub>
</p>

</div>

---

## 产品亮点

**Corse** 是一款基于 **Tauri v2（Rust）** 与 **Apple MLX** 打造的 macOS 原生 AI 创作与推理可观测性工作台，将杜卡迪红（Ducati Rosso Corsa）机车遥测暗黑美学与 Apple HIG 精密动效合二为一。所有模型权重、提示词、生成作品与性能 Trace **100% 本地离线运行，数据不出本机**。

### 核心能力

- **首次启动一键部署引导**：自动体检芯片、统一内存、内置 SSD 可用空间与 Python / MLX 运行环境；默认推荐 `Z-Image-Turbo 4-bit`，支持 ModelScope / HF-Mirror / HuggingFace 源切换、断点续传与后台接力下载。
- **纯对话式本地生图 & 实时去噪预览**：上方零 Tab 的纯净三栏布局，内置每一步潜空间去噪预览胶片条（`S0 → S9 → Final`）与演化回放；出图后可围绕原图继续多轮对话修改（Img2Img）。
- **多模型 PK（共享 Seed 串行横评）**：一条提示词、同一随机种子，在统一内存内零 OOM 串行对比最多 6 款生图模型，自动落盘为左侧带 2×2 拼图徽标的专属 PK 会话。
- **全链路 `TRACING` 推理可观测性**：真实采集并呈现总耗时、TTFT 首帧、Token 消耗与速度（`tok/s`）、单步均耗、活跃/峰值显存，自动高亮最耗时瓶颈步骤，支持 Span 瀑布树检视与 `.trace.jsonl` 导出。
- **本地音画同步视频（`LTX-2.3`）**：支持文生视频（T2V）与图生视频（I2V 首帧挂载），生成原生 48kHz 同步音轨，内置 `--low-ram` 自动释放生图显存保护。
- **原图级高清 Lightbox 与 Slash Command (`/`)**：GPU 始终居中缩放、放大态小手拖拽平移、多图缩略图轨切换、原生 macOS 剪贴板复制与另存为；输入框键入 `/` 即刻模糊检索预设模板与快捷动作。
- **中 / 英 / 日三语 & 官方自动更新**：支持首次启动自动匹配系统语言与顶栏实时零闪烁三语切换（含 macOS 原生菜单与弹窗）；集成 Tauri v2 官方 Ed25519 签名自动更新，自动对接 GitHub Releases `latest.json`。

---

## 界面一览

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/01-onboarding.jpg" alt="首次启动一键部署引导" />
      <p align="center"><sub><strong>一键部署引导</strong> — 硬件自检与起步模型卡片</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/02-denoise-preview.jpg" alt="9 步实时去噪预览" />
      <p align="center"><sub><strong>9 步实时去噪预览</strong> — 潜空间演化过程实时呈现</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/03-tracing.jpg" alt="TRACING 全链路遥测面板" />
      <p align="center"><sub><strong>TRACING 可观测性</strong> — TTFT、显存峰值与 Span 瀑布树</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/04-model-pk.jpg" alt="多模型 PK 共享 Seed 横评" />
      <p align="center"><sub><strong>多模型 PK</strong> — 同提示词同 Seed 串行横评，一眼分高下</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/05-lightbox.jpg" alt="原图高清 Lightbox 检视器" />
      <p align="center"><sub><strong>原图级 Lightbox</strong> — 居中缩放、拖拽平移、多图切换与一键复制</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/06-slash-command.jpg" alt="Slash Command 悬浮指令面板" />
      <p align="center"><sub><strong>输入 / 唤起灵感</strong> — 模糊检索模板与快捷画幅指令</sub></p>
    </td>
  </tr>
</table>

---

## 内置支持的 7 款本地模型

| 模型 | 厂商 | 量化精度 | 推荐步数 | 体积 | 核心特色 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Z-Image-Turbo 4-bit (6B)** | 阿里通义 Tongyi-MAI | 4-bit MLX | 9 | 5.5 GB | 默认推荐 · 支持图生图 · 中英文招牌书法极准 |
| **Z-Image-Turbo 8-bit (6B)** | 阿里通义 Tongyi-MAI | 8-bit MLX | 9 | 10.2 GB | 更高纹理锐度与色彩层次 · 支持图生图 |
| **FLUX.3 Image Klein (5.6B)** | Black Forest Labs | 6-bit MLX | 16 | 7.6 GB | 轻量写实旗舰 · 高精度材质与光影构图 |
| **FLUX.2 Klein 4B** | Black Forest Labs | 4-bit MLX | 4 | 4.6 GB | 极致轻量 · 4 步秒出，低内存 Mac 首选 |
| **Qwen-Image-2.1 Turbo (7B)** | 阿里千问 Qwen | 4-bit MLX | 8 | 10.6 GB | 搭载 Qwen3-VL · 复杂中文海报与极小文字天花板 |
| **Krea 2 Turbo (12B)** | Krea | 4-bit MLX | 8 | 15.8 GB | 顶级胶片质感与自然肤质，去除 AI 塑料感 |
| **LTX-2.3 Distilled** | Lightricks | 4-bit + 48kHz | — | 28.5 GB | 文生 / 图生音画同步视频（精简拉取省 39 GB） |

---

## 安装与快速开始

### 系统要求
- **Apple Silicon Mac**（M1 / M2 / M3 / M4，建议 16GB+ 统一内存；32GB+ 可流畅运行全系 PK 与视频模型）
- **macOS 14.0 (Sonoma)** 及以上
- **Python 3.11+**

### 1. 下载桌面客户端

前往 [**GitHub Releases**](https://github.com/beace/corse/releases/latest) 下载 Apple Silicon 安装包（`Corse_*_aarch64.dmg`），将 **Corse** 拖入「应用程序」文件夹即可。

> 内置自动更新会自动检查 GitHub Releases 并校验 Ed25519 签名，支持一键下载并重启升级。

### 2. 配置本地 MLX 推理环境

首次启动后，Corse 会自动在 `~/Documents/Corse` 初始化工作目录与 Python Worker 脚本（也可通过环境变量 `CORSE_ROOT` 指定自定义目录）。配置虚拟环境只需三行命令：

```zsh
cd ~/Documents/Corse   # 或你 clone 的项目根目录
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

随后打开 **Corse**，首次引导向导将自动检测硬件并带你一键下载起步模型。

---

## 本地开发与源码编译

```zsh
git clone https://github.com/beace/corse.git
cd corse

# 1. 初始化本地 Python / MLX 虚拟环境
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 2. 启动 Tauri v2 桌面端（需 Node.js 20+ 与 Rust stable）
cd z-image-tauri
npm ci

# 开发热重载模式
npm run tauri dev

# 编译打包 Apple Silicon .app 与 .dmg
npx tauri build --target aarch64-apple-darwin
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。各本地 AI 模型权重遵循其原始开源许可协议（Tongyi-MAI Apache 2.0、Black Forest Labs、Qwen、Krea、Lightricks）。
