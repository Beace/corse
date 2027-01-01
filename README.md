<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/corse-wordmark-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/corse-wordmark-light.svg" />
  <img alt="Corse — Apple Silicon Local AI Creation & TRACING Studio" src="assets/corse-wordmark-dark.svg" width="560" />
</picture>

<h3>Put top open-source AI models inside your Mac.<br/>One-click local Apple Silicon (MLX) studio for Image, Model PK, Audio-Video & real-time TRACING.</h3>

<p>
  <strong>English</strong> &nbsp;·&nbsp;
  <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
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
  <img src="assets/corse-demo.gif" alt="Corse Product Demo Reel" width="840" />
</a>

<p>
  <sub>
    🎬 <strong>Watch Full 1080p 60fps Product Film (with audio):</strong>
    &nbsp;<a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_16x9.mp4">16:9 Landscape (1920×1080 · 60fps)</a>
    &nbsp;|&nbsp;
    <a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_9x16.mp4">9:16 Vertical (1080×1920 · 60fps)</a>
  </sub>
</p>

</div>

---

## Why Corse?

**Corse** is a native macOS desktop studio built with **Tauri v2 (Rust)** and **Apple MLX**, fusing Ducati Rosso Corsa telemetry aesthetics with Apple HIG precision motion. Everything runs **100% locally and offline on Apple Silicon** — your prompts, images, videos, and trace telemetry never leave your Mac.

### Core Capabilities

- **One-Click First-Run Deployment**: Automatically inspects your Apple Silicon chip, unified memory, internal SSD space, and Python/MLX runtime; downloads starter models with resumable checkpoints and background handoff.
- **Conversational Local Image Studio**: Multi-turn text-to-image and image-to-image refinement with live per-step latent denoise filmstrip playback (`S0 → S9 → Final`) and zero-flicker keyed history sidebar.
- **Multi-Model PK (Shared-Seed Benchmark)**: Send a single prompt with a locked seed to serially benchmark up to 6 image models side-by-side in unified memory with zero OOM, saved as dedicated PK sessions with 2×2 mosaic thumbnails.
- **Real-Time `TRACING` Observability**: Full-pipeline telemetry recording Total Latency, TTFT, Token Throughput (`tok/s`), Average Step Time, Active/Peak Unified Memory, automatic bottleneck detection, interactive span waterfall, latent/tensor inspection, and `.trace.jsonl` export.
- **Native Audio-Video Generation (`LTX-2.3`)**: Text-to-Video (T2V) and Image-to-Video (I2V) with native 48kHz audio synthesis and automatic VRAM guard (`--low-ram`).
- **HD Lightbox & Slash Commands (`/`)**: Centered GPU zoom (`translate3d + scale`), grab-to-pan, multi-image gallery switching, native macOS AppKit clipboard copy & Save As, plus fuzzy-searchable `/` presets and quick actions.
- **Trilingual Native UI & Auto-Updater**: Built-in **English / 简体中文 / 日本語** live switching (including native macOS menu bar & dialogs) and Ed25519-signed automatic updates via GitHub Releases (`latest.json`).

---

## Visual Tour

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/01-onboarding.jpg" alt="One-Click Deployment Onboarding" />
      <p align="center"><sub><strong>One-Click Deployment</strong> — Hardware check & starter model picker</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/02-denoise-preview.jpg" alt="9-Step Live Denoise Preview" />
      <p align="center"><sub><strong>Live Denoise Filmstrip</strong> — Watch every latent step materialize</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/03-tracing.jpg" alt="TRACING Waterfall & Telemetry" />
      <p align="center"><sub><strong>TRACING Telemetry</strong> — TTFT, tokens/s, peak memory & bottleneck span</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/04-model-pk.jpg" alt="Multi-Model PK Comparison" />
      <p align="center"><sub><strong>Multi-Model PK</strong> — Same prompt, same seed, serial zero-OOM shootout</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/05-lightbox.jpg" alt="HD Lightbox Zoom and Pan" />
      <p align="center"><sub><strong>HD Lightbox</strong> — Centered zoom, grab pan, gallery strip & native copy</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/06-slash-command.jpg" alt="Slash Command Palette" />
      <p align="center"><sub><strong>Slash Command (/)</strong> — Instant fuzzy presets & keyboard shortcuts</sub></p>
    </td>
  </tr>
</table>

---

## Supported Local Models (7 Models Ready)

| Model | Vendor | Precision | Default Steps | Size | Highlights |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Z-Image-Turbo 4-bit (6B)** | Alibaba Tongyi-MAI | 4-bit MLX | 9 | 5.5 GB | Default starter · Img2Img · Sharp bilingual typography |
| **Z-Image-Turbo 8-bit (6B)** | Alibaba Tongyi-MAI | 8-bit MLX | 9 | 10.2 GB | Higher micro-detail & tonal precision · Img2Img |
| **FLUX.3 Image Klein (5.6B)** | Black Forest Labs | 6-bit MLX | 16 | 7.6 GB | Photorealistic materials, lighting & composition |
| **FLUX.2 Klein 4B** | Black Forest Labs | 4-bit MLX | 4 | 4.6 GB | Ultra-lightweight · 4-step instant generation |
| **Qwen-Image-2.1 Turbo (7B)** | Alibaba Qwen | 4-bit MLX | 8 | 10.6 GB | Qwen3-VL encoder · Complex poster & small-text rendering |
| **Krea 2 Turbo (12B)** | Krea | 4-bit MLX | 8 | 15.8 GB | Analog film grain & natural skin aesthetics |
| **LTX-2.3 Distilled** | Lightricks | 4-bit + 48kHz | — | 28.5 GB | T2V / I2V synchronized audio-video (pruned download saves 39 GB) |

---

## Requirements & Quick Start

### System Requirements
- **Mac with Apple Silicon** (M1 / M2 / M3 / M4, 16 GB+ Unified Memory recommended; 32 GB+ for full Model PK & LTX-2.3)
- **macOS 14.0 (Sonoma)** or later
- **Python 3.11+** (for the local MLX inference runtime)

### 1. Install the Desktop App

Download the latest macOS Apple Silicon installer (`Corse_*_aarch64.dmg`) from [**GitHub Releases**](https://github.com/beace/corse/releases/latest) and drag **Corse** into `/Applications`.

> Built-in auto-updates check GitHub Releases automatically and verify Ed25519 signatures before installing.

### 2. Set Up Local MLX Python Runtime

On first launch, Corse creates its workspace at `~/Documents/Corse` (or set `CORSE_ROOT` to your repo checkout) and provisions the Python workers automatically. Create the local `.venv`:

```zsh
cd ~/Documents/Corse   # or your cloned beace/corse directory
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Then open **Corse** — the First-Run Onboarding wizard will check your chip/SSD and guide you through one-click model deployment.

---

## Develop & Build from Source

```zsh
git clone https://github.com/beace/corse.git
cd corse

# 1. Local MLX Python environment
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 2. Tauri v2 Desktop App (requires Node.js 20+ & Rust stable)
cd z-image-tauri
npm ci

# Hot-reload development mode
npm run tauri dev

# Build macOS Apple Silicon .app & .dmg
npx tauri build --target aarch64-apple-darwin
```

---

## Architecture

```text
corse/
├── mlx_worker.py               # Resident Apple MLX inference engine & span tracer
├── model_registry.py           # Unified 7-model catalog & local SSD scanner
├── model_downloader.py         # Resumable ModelScope / HF-Mirror / HuggingFace downloader
├── title_worker.py             # Async Qwen3-4B session title summarizer
├── video_worker.py             # LTX-2.3 Distilled T2V / I2V audio-video worker
├── requirements.txt            # Python MLX runtime dependencies
├── assets/                     # SVG/PNG brand logos, demo GIF & UI screenshots
├── .github/workflows/
│   ├── ci.yml                  # Python syntax + Vite build + Rust check/test on macOS 14
│   └── release.yml             # Tagged Apple Silicon build, DMG + Ed25519 latest.json release
└── z-image-tauri/
    ├── index.html              # Composer-first 3-pane workspace + S1/S4 + Lightbox + Onboarding
    ├── src/
    │   ├── main.js             # Keyed DOM chat flow, TRACING waterfall & Lightbox controller
    │   ├── studio_modules.js   # S1 mode switcher, Multi-Model PK, Video Studio & S4 Model Drawer
    │   ├── onboarding.js       # First-run hardware audit & 4-stage deployment pipeline
    │   ├── model_picker.js     # Shared M1 single/multi model selector component
    │   ├── model_icons.js      # Official brand badge registry
    │   ├── slash_commands.js   # Fuzzy `/` command & preset palette
    │   ├── i18n.js             # Live trilingual (zh-CN / en / ja) non-destructive localizer
    │   ├── updater.js          # Tauri v2 official auto-updater controller
    │   └── styles.css          # Ducati Corse × Apple HIG dark telemetry design system
    └── src-tauri/
        ├── tauri.conf.json     # Tauri v2 app, bundled worker resources & updater config
        └── src/
            ├── lib.rs          # Tauri commands, trilingual macOS menu bar, AppKit clipboard
            ├── engine.rs       # Portable workspace resolver & Python worker supervisor
            └── sessions.rs     # Persistent session & trace storage
```

---

## License

Released under the [MIT License](LICENSE). Model weights are subject to their respective open-source licenses (Tongyi-MAI Apache 2.0, Black Forest Labs, Qwen, Krea, Lightricks).
