<div align="center">

<img src="assets/corse-logo.svg" alt="Corse" width="72" />

<h1>Corse</h1>

<p>Hugging Face のオープンソース画像モデルを Apple Silicon 上で手軽にダウンロード・ローカル実行できる macOS デスクトップアプリ。</p>

<p>
  <a href="README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <strong>日本語</strong>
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
  <img src="assets/screenshots/workspace-ja.jpg" alt="Corse ワークスペース" width="100%" />
</p>

## できること

- Hugging Face の MLX 画像モデル（`Z-Image-Turbo` / `FLUX.3` / `FLUX.2` / `Qwen-Image-2.1` / `Krea 2`）をアプリ内からそのまま取得してローカル実行。初回起動時に Python / MLX 環境を自動セットアップします。
- チャット形式の Text-to-Image / Image-to-Image 生成、ステップごとのプレビュー、`/` プリセット入力。
- **モデル PK**：同じプロンプトと Seed で複数モデルの出力を並べて比較。
- ローカル動画生成（`LTX-2.3`）、拡大ビューア、処理時間やメモリ使用量を確認できるサイドパネルも付属しています。
- すべて Mac 上でオフライン動作。日本語 / 英語 / 中国語 UI と自動アップデートに対応。

## スクリーンショット

<table>
  <tr>
    <td width="50%">
      <img src="assets/screenshots/models-ja.jpg" alt="モデルライブラリ" />
      <p align="center"><sub>Hugging Face モデルの取得と管理</sub></p>
    </td>
    <td width="50%">
      <img src="assets/screenshots/pk-ja.jpg" alt="モデル PK" />
      <p align="center"><sub>同一プロンプト・同一 Seed でのモデル比較</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="assets/screenshots/welcome-ja.jpg" alt="初回セットアップ" width="66%" /><br/>
  <sub>初回セットアップ — 初期モデルを選ぶだけで MLX 環境を自動構成</sub>
</p>

## 対応モデル

| モデル | Hugging Face リポジトリ | 量子化 | 容量 |
| :--- | :--- | :---: | :---: |
| Z-Image-Turbo 4-bit (6B) | [`mflux-community/z-image-turbo-mflux-q4`](https://huggingface.co/mflux-community/z-image-turbo-mflux-q4) | 4-bit MLX | 5.5 GB |
| Z-Image-Turbo 8-bit (6B) | [`OsaurusAI/Z-Image-Turbo-mflux-8bit`](https://huggingface.co/OsaurusAI/Z-Image-Turbo-mflux-8bit) | 8-bit MLX | 10.2 GB |
| FLUX.3 Image Klein (5.6B) | [`OsaurusAI/FLUX-3-Image-Klein-mflux-6bit`](https://huggingface.co/OsaurusAI/FLUX-3-Image-Klein-mflux-6bit) | 6-bit MLX | 7.6 GB |
| FLUX.2 Klein 4B | [`mflux-community/flux2-klein-4b-mflux-q4`](https://huggingface.co/mflux-community/flux2-klein-4b-mflux-q4) | 4-bit MLX | 4.6 GB |
| Qwen-Image-2.1 Turbo (7B) | [`OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit`](https://huggingface.co/OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit) | 4-bit MLX | 10.6 GB |
| Krea 2 Turbo (12B) | [`mflux-community/krea-2-turbo-mflux-q4`](https://huggingface.co/mflux-community/krea-2-turbo-mflux-q4) | 4-bit MLX | 15.8 GB |
| LTX-2.3 Distilled *（動画）* | [`dgrauet/ltx-2.3-mlx-q4`](https://huggingface.co/dgrauet/ltx-2.3-mlx-q4) | 4-bit MLX | 28.5 GB |

## インストール

Apple Silicon Mac（M1–M4、メモリ 16 GB 以上推奨）、macOS 14 以降、Python 3.11 以降が必要です。

1. [GitHub Releases](https://github.com/beace/corse/releases/latest) から `Corse_*_aarch64.dmg` をダウンロードし、`/Applications` にドラッグします。
2. アプリを開いて初期モデルを選ぶと、`~/Documents/Corse` に Python / MLX 環境とモデルが自動セットアップされます。

## ソースから実行

```zsh
git clone https://github.com/beace/corse.git
cd corse

python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

cd z-image-tauri
npm ci
npm run tauri dev
```

## ライセンス

[MIT](LICENSE)。各モデルの重みは Hugging Face 上のライセンスに従います。
