<div align="center">

<img src="assets/corse-logo.svg" alt="Corse" width="72" />

<h1>Corse</h1>

<p>A macOS desktop app for pulling and running Hugging Face open-source image models locally on Apple Silicon.</p>

<p>
  <strong>English</strong> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/beace/corse/releases/latest">
    <img src="https://img.shields.io/github/v/release/beace/corse?style=flat-square&color=CC0000&label=Download" alt="Download" />
  </a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%2014%2B-18191E?style=flat-square" alt="Apple Silicon" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-18191E?style=flat-square" alt="MIT License" />
  </a>
</p>

</div>

<p align="center">
  <img src="assets/screenshots/workspace-en.jpg" alt="Corse workspace" width="100%" />
</p>

## Install

Requires an Apple Silicon Mac (M1–M4, 16 GB+ RAM recommended), macOS 14+, and Python 3.11+.

1. Download `Corse_*_aarch64.dmg` from [GitHub Releases](https://github.com/beace/corse/releases/latest) and drag **Corse** to `/Applications`.
2. Open the app and pick a starter model — Corse sets up its local Python/MLX `.venv` and model cache under `~/.corse` automatically.

## What it does

- Download and run Hugging Face MLX image models (`Z-Image-Turbo`, `FLUX.3`, `FLUX.2`, `Qwen-Image-2.1`, `Krea 2`, and more) directly from the app — no manual CLI setup.
- Chat-style text-to-image and image-to-image editing with live per-step previews and a `/` prompt preset menu.
- **Model PK**: run the same prompt and seed across multiple models side by side.
- Also supports local video generation (`LTX-2.3`), an image zoom lightbox, and an optional side panel for checking generation time and memory usage.
- Everything runs offline on your Mac. Includes English, Chinese, and Japanese UI with built-in auto-updates.

## Screenshots

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/models-en.jpg" alt="Hugging Face Model Library" />
      <p align="center"><sub>Pull &amp; manage Hugging Face models</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/pk-en.jpg" alt="Multi-Model PK" />
      <p align="center"><sub>Compare models on the same prompt &amp; seed</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="assets/screenshots/welcome-en.jpg" alt="First-run setup" width="66%" /><br/>
  <sub>First-run setup — pick a starter model and auto-configure MLX</sub>
</p>

## Recommended Models

These are the default recommended presets ready for one-click install — you are not limited to this list and can install additional MLX models from Hugging Face.

| Model | Hugging Face Repo | Quant | Size |
| :--- | :--- | :---: | :---: |
| Z-Image-Turbo 4-bit (6B) | [`mflux-community/z-image-turbo-mflux-q4`](https://huggingface.co/mflux-community/z-image-turbo-mflux-q4) | 4-bit MLX | 5.5 GB |
| Z-Image-Turbo 8-bit (6B) | [`OsaurusAI/Z-Image-Turbo-mflux-8bit`](https://huggingface.co/OsaurusAI/Z-Image-Turbo-mflux-8bit) | 8-bit MLX | 10.2 GB |
| FLUX.3 Image Klein (5.6B) | [`OsaurusAI/FLUX-3-Image-Klein-mflux-6bit`](https://huggingface.co/OsaurusAI/FLUX-3-Image-Klein-mflux-6bit) | 6-bit MLX | 7.6 GB |
| FLUX.2 Klein 4B | [`mflux-community/flux2-klein-4b-mflux-q4`](https://huggingface.co/mflux-community/flux2-klein-4b-mflux-q4) | 4-bit MLX | 4.6 GB |
| Qwen-Image-2.1 Turbo (7B) | [`OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit`](https://huggingface.co/OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit) | 4-bit MLX | 10.6 GB |
| Krea 2 Turbo (12B) | [`mflux-community/krea-2-turbo-mflux-q4`](https://huggingface.co/mflux-community/krea-2-turbo-mflux-q4) | 4-bit MLX | 15.8 GB |
| LTX-2.3 Distilled *(video)* | [`dgrauet/ltx-2.3-mlx-q4`](https://huggingface.co/dgrauet/ltx-2.3-mlx-q4) | 4-bit MLX | 28.5 GB |

## License

[MIT](LICENSE). Model weights follow their respective licenses on Hugging Face.

<sub>Want to build from source? See [DEVELOPMENT.md](DEVELOPMENT.md).</sub>
