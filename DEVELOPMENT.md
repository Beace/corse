# Development

## Prerequisites

- Apple Silicon Mac (M1–M4) running macOS 14+
- Python 3.11+ (or [`uv`](https://docs.astral.sh/uv/))
- Node.js 20+
- Rust stable toolchain (`rustup`)
- Xcode Command Line Tools (`xcode-select --install`)

## Setup

```zsh
git clone https://github.com/Beace/corse.git
cd corse

# 1. (Optional) Pre-create dev Python / MLX environment under .corse-dev/
#    Note: the first-run Welcome screen can also create this automatically.
mkdir -p .corse-dev
python3 -m venv .corse-dev/.venv
.corse-dev/.venv/bin/pip install -r requirements.txt

# 2. Frontend dependencies
cd z-image-tauri
npm ci
```

## Run Locally & Storage Directories

```zsh
cd z-image-tauri
npm run tauri dev
```

Corse strictly separates **Python worker scripts** from **runtime data & model weights** (`CORSE_HOME`):

- **Development builds (`npm run tauri dev` / `debug`)**: runs `*.py` workers directly from the repository root and stores `.venv/`, `models/`, and `outputs/` inside gitignored `<repo>/.corse-dev/`.
- **Release builds (`Corse.app`)**: runs bundled workers from `Corse.app/Contents/Resources/workers/` and stores `.venv/`, `models/`, and `outputs/` under `~/.corse/`.
- **Custom override**: set `CORSE_HOME=/custom/path` to override the data & models directory in either mode.

## Build `.app` / `.dmg`

```zsh
cd z-image-tauri
npx tauri build --target aarch64-apple-darwin
```

If you want to sign local builds with a custom keychain certificate without modifying `tauri.conf.json`, create a gitignored `z-image-tauri/src-tauri/tauri.local.conf.json`:

```json
{
  "bundle": {
    "macOS": {
      "signingIdentity": "Your Local Certificate"
    }
  }
}
```

Then build with:

```zsh
npx tauri build --bundles app --config src-tauri/tauri.local.conf.json
```

## Checks

```zsh
# Python workers syntax check
python3 -m py_compile mlx_worker.py model_registry.py model_downloader.py title_worker.py video_worker.py

# Frontend bundle
cd z-image-tauri && npm run build

# Rust check & tests
cd src-tauri && cargo check --all-targets && cargo test
```

## Releasing

Pushing a version tag triggers `.github/workflows/release.yml`, which builds the Apple Silicon `.dmg`, signs the updater bundle with `TAURI_SIGNING_PRIVATE_KEY`, and publishes `latest.json` to GitHub Releases:

```zsh
git tag v1.0.1
git push origin v1.0.1
```
