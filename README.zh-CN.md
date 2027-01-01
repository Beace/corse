<div align="center">

<img src="assets/corse-logo.svg" alt="Corse" width="72" />

<h1>Corse</h1>

<p>面向 macOS（Apple Silicon）的桌面应用，快速拉取并在本地运行 Hugging Face 开源图像模型。</p>

<p>
  <a href="README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/beace/corse/releases/latest">
    <img src="https://img.shields.io/github/v/release/beace/corse?style=flat-square&color=CC0000&label=下载" alt="下载" />
  </a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%2014%2B-18191E?style=flat-square" alt="Apple Silicon" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-18191E?style=flat-square" alt="MIT License" />
  </a>
</p>

</div>

<p align="center">
  <img src="assets/screenshots/workspace-zh.jpg" alt="Corse 主界面" width="100%" />
</p>

## 主要功能

- 打开即可拉取并运行 Hugging Face 上的 MLX 开源图像模型（`Z-Image-Turbo`、`FLUX.3`、`FLUX.2`、`Qwen-Image-2.1`、`Krea 2`），首次启动自动配置本地 Python / MLX 环境。
- 对话式文生图与图生图修改，支持实时去噪预览和 `/` 快捷提示词模板。
- **模型 PK**：同一提示词、同一 Seed，横排对比多个模型的出图效果。
- 顺带支持本地视频生成（`LTX-2.3`）、原图缩放检视，以及一个可选的耗时与显存 Tracing 面板。
- 全程本机离线运行，内置中 / 英 / 日三语界面与自动更新（中文界面可选切换国内加速镜像）。

## 界面预览

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/models-zh.jpg" alt="模型库" />
      <p align="center"><sub>内置 Hugging Face 模型库，一键拉取与切换</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/pk-zh.jpg" alt="多模型 PK" />
      <p align="center"><sub>同一提示词与 Seed 多模型并排对比</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="assets/screenshots/welcome-zh.jpg" alt="首次启动引导" width="66%" /><br/>
  <sub>首次启动引导 — 选一个起步模型，自动完成环境与权重部署</sub>
</p>

## 内置模型

| 模型 | Hugging Face 仓库 | 量化 | 体积 |
| :--- | :--- | :---: | :---: |
| Z-Image-Turbo 4-bit (6B) | [`mflux-community/z-image-turbo-mflux-q4`](https://huggingface.co/mflux-community/z-image-turbo-mflux-q4) | 4-bit MLX | 5.5 GB |
| Z-Image-Turbo 8-bit (6B) | [`OsaurusAI/Z-Image-Turbo-mflux-8bit`](https://huggingface.co/OsaurusAI/Z-Image-Turbo-mflux-8bit) | 8-bit MLX | 10.2 GB |
| FLUX.3 Image Klein (5.6B) | [`OsaurusAI/FLUX-3-Image-Klein-mflux-6bit`](https://huggingface.co/OsaurusAI/FLUX-3-Image-Klein-mflux-6bit) | 6-bit MLX | 7.6 GB |
| FLUX.2 Klein 4B | [`mflux-community/flux2-klein-4b-mflux-q4`](https://huggingface.co/mflux-community/flux2-klein-4b-mflux-q4) | 4-bit MLX | 4.6 GB |
| Qwen-Image-2.1 Turbo (7B) | [`OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit`](https://huggingface.co/OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit) | 4-bit MLX | 10.6 GB |
| Krea 2 Turbo (12B) | [`mflux-community/krea-2-turbo-mflux-q4`](https://huggingface.co/mflux-community/krea-2-turbo-mflux-q4) | 4-bit MLX | 15.8 GB |
| LTX-2.3 Distilled *（视频）* | [`dgrauet/ltx-2.3-mlx-q4`](https://huggingface.co/dgrauet/ltx-2.3-mlx-q4) | 4-bit MLX | 28.5 GB |

## 安装

需要 Apple Silicon Mac（M1–M4，建议 16 GB 以上内存）、macOS 14+、Python 3.11+。

1. 前往 [GitHub Releases](https://github.com/beace/corse/releases/latest) 下载 `Corse_*_aarch64.dmg`，拖入「应用程序」。
2. 打开后在欢迎窗口选一个起步模型，应用会在 `~/Documents/Corse` 自动创建 Python / MLX 环境并下载权重。

## 本地开发

```zsh
git clone https://github.com/beace/corse.git
cd corse

python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

cd z-image-tauri
npm ci
npm run tauri dev
```

## 开源协议

[MIT](LICENSE)。各模型权重遵循其在 Hugging Face 上的原始许可协议。
