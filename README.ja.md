<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/corse-wordmark-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/corse-wordmark-light.svg" />
  <img alt="Corse — Apple Silicon ローカル AI 制作＆TRACING スタジオ" src="assets/corse-wordmark-dark.svg" width="560" />
</picture>

<h3>最先端オープンソース AI モデルを、あなたの Mac の中へ。<br/>Apple Silicon（MLX）ネイティブの画像生成・モデル PK・音声付き動画・リアルタイム TRACING デスクトップスタジオ。</h3>

<p>
  <a href="README.md">English</a> &nbsp;·&nbsp;
  <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
  <strong>日本語</strong>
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
  <img src="assets/corse-demo.gif" alt="Corse デモプレビュー" width="840" />
</a>

<p>
  <sub>
    🎬 <strong>フル 1080p 60fps 音声付きプロモーションムービーを見る：</strong>
    &nbsp;<a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_16x9.mp4">16:9 横長版 (1920×1080 · 60fps)</a>
    &nbsp;|&nbsp;
    <a href="https://github.com/beace/corse/releases/download/v1.0.0/Corse_Promo_9x16.mp4">9:16 縦長版 (1080×1920 · 60fps)</a>
  </sub>
</p>

</div>

---

## Corse の特徴

**Corse** は **Tauri v2（Rust）** と **Apple MLX** で構築された macOS ネイティブのローカル AI 制作＆推論可観測性スタジオです。プロンプト・生成画像・動画・計測トレースはすべて **完全オフラインで Apple Silicon 上で完結** し、データが外部に送信されることはありません。

### 主な機能

- **ワンクリック初回導入ウィザード**：Apple Silicon チップ・ユニファイドメモリ・内蔵 SSD 空き容量・Python/MLX 環境を自動診断。レジューム対応・バックグラウンド継続ダウンロードで初期モデルを迷わず導入できます。
- **対話型ローカル画像生成 ＆ リアルタイム・デノイズプレビュー**：各ステップの潜在空間プレビュー（`S0 → S9 → Final`）とタイムラプス再生を内蔵。生成画像を参照したマルチターン Img2Img 修正にも対応。
- **マルチモデル PK（同一 Seed 比較ベンチマーク）**：1つのプロンプトと共通 Seed で最大 6 種類の画像モデルをユニファイドメモリ内で OOM ゼロのまま順次比較。2×2 モザイク付き履歴として自動保存されます。
- **リアルタイム `TRACING` テレメトリ**：総所要時間・TTFT・トークン速度（`tok/s`）・平均ステップ時間・使用中／ピークメモリをリアルタイム計測。ボトルネック自動検出、Span ウォーターフォール、`.trace.jsonl` 出力に対応。
- **音声同期ローカル動画生成（`LTX-2.3`）**：テキストから動画（T2V）・画像から動画（I2V）とネイティブ 48kHz 音声生成に対応。画像モデル自動アンロード（`--low-ram`）でメモリを保護します。
- **高精細 Lightbox ＆ スラッシュコマンド（`/`）**：常に中央基準の GPU ズーム、グラブ移動、マルチ画像切替、macOS ネイティブのクリップボードコピー＆別名保存。`/` 入力でテンプレートとクイック操作を瞬時に呼び出せます。
- **3言語ネイティブ UI ＆ 自動アップデート**：**日本語 / English / 简体中文** のリアルタイム切替（macOS メニューバーとダイアログ含む）および GitHub Releases（`latest.json` + Ed25519 署名）による公式自動アップデートを内蔵。

---

## スクリーンショット

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/01-onboarding.jpg" alt="ワンクリック初回導入" />
      <p align="center"><sub><strong>ワンクリック導入</strong> — ハードウェア診断とスターターモデル選択</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/02-denoise-preview.jpg" alt="9ステップ・リアルタイムデノイズ" />
      <p align="center"><sub><strong>リアルタイム・デノイズ</strong> — 各潜在ステップの生成過程を可視化</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/03-tracing.jpg" alt="TRACING テレメトリ" />
      <p align="center"><sub><strong>TRACING 可観測性</strong> — TTFT・ピークメモリ・Span ウォーターフォール</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/04-model-pk.jpg" alt="マルチモデル PK" />
      <p align="center"><sub><strong>マルチモデル PK</strong> — 同一プロンプト・同一 Seed でモデルを横並び比較</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/05-lightbox.jpg" alt="高精細 Lightbox" />
      <p align="center"><sub><strong>高精細 Lightbox</strong> — 中央ズーム・ドラッグ移動・コピー＆別名保存</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/06-slash-command.jpg" alt="スラッシュコマンド" />
      <p align="center"><sub><strong>スラッシュコマンド (/)</strong> — テンプレートと比率切替をキーボードで即実行</sub></p>
    </td>
  </tr>
</table>

---

## 対応ローカルモデル（全 7 モデル）

| モデル | 提供元 | 量子化 | 推奨ステップ | 容量 | 特徴 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Z-Image-Turbo 4-bit (6B)** | Alibaba Tongyi-MAI | 4-bit MLX | 9 | 5.5 GB | 標準推奨・Img2Img 対応・高精度な文字表現 |
| **Z-Image-Turbo 8-bit (6B)** | Alibaba Tongyi-MAI | 8-bit MLX | 9 | 10.2 GB | 高精度量子化・細部と階調表現が向上 |
| **FLUX.3 Image Klein (5.6B)** | Black Forest Labs | 6-bit MLX | 16 | 7.6 GB | 写実的な質感・光影・構図のフラッグシップ |
| **FLUX.2 Klein 4B** | Black Forest Labs | 4-bit MLX | 4 | 4.6 GB | 超軽量・4ステップ即座生成（16GB Mac 推奨） |
| **Qwen-Image-2.1 Turbo (7B)** | Alibaba Qwen | 4-bit MLX | 8 | 10.6 GB | Qwen3-VL 搭載・複雑なポスター組版と微細文字に強い |
| **Krea 2 Turbo (12B)** | Krea | 4-bit MLX | 8 | 15.8 GB | フィルム質感と自然な肌表現 |
| **LTX-2.3 Distilled** | Lightricks | 4-bit + 48kHz | — | 28.5 GB | 音声同期 T2V / I2V 動画生成（軽量取得で 39 GB 節約） |

---

## 動作環境・クイックスタート

### 動作環境
- **Apple Silicon 搭載 Mac**（M1 / M2 / M3 / M4、16 GB 以上推奨、モデル PK や動画生成は 32 GB 以上推奨）
- **macOS 14.0 (Sonoma)** 以降
- **Python 3.11+**

### 1. アプリのインストール

[**GitHub Releases**](https://github.com/beace/corse/releases/latest) から Apple Silicon 向けインストーラ（`Corse_*_aarch64.dmg`）をダウンロードし、**Corse** を `/Applications` にドラッグしてください。

### 2. ローカル MLX ランタイムのセットアップ

初回起動時に `~/Documents/Corse`（または環境変数 `CORSE_ROOT`）へワークスペースと Python ワーカーが自動配置されます。仮想環境を作成します：

```zsh
cd ~/Documents/Corse   # またはクローンしたリポジトリ直下
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

その後 **Corse** を起動すると、初回導入ガイドからモデルをワンクリックでダウンロードできます。

---

## ソースからのビルド

```zsh
git clone https://github.com/beace/corse.git
cd corse

# 1. Python / MLX 仮想環境
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 2. Tauri v2 デスクトップアプリ（Node.js 20+ / Rust stable が必要）
cd z-image-tauri
npm ci
npm run tauri dev
npx tauri build --target aarch64-apple-darwin
```

---

## ライセンス

[MIT License](LICENSE) のもとで公開されています。各 AI モデルの重みはそれぞれの提供元ライセンスに従います。
