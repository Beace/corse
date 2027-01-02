#!/usr/bin/env python3
"""
多模型高速下载器（优先使用 ModelScope 魔搭社区 ~20MB/s，无魔搭镜像的预量化权重走 HF-Mirror 国内源）
支持实时按目录增量体积推送 JSON 进度事件，供 Tauri 桌面端和终端调用。
"""

import argparse
import json
import os
import sys
import threading
import time
from pathlib import Path

CODE_DIR = Path(__file__).resolve().parent
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from model_registry import (  # noqa: E402
    CATALOG_BY_ID,
    LOCAL_MODELS_DIR,
    LTX23_DISTILLED_PATTERNS,
    MODELS_DIR,
    get_gemma_dir,
    get_local_model_dir,
    is_model_installed,
)

DOWNLOAD_SOURCE = os.environ.get("CORSE_DOWNLOAD_SOURCE", "official").strip().lower()
if DOWNLOAD_SOURCE not in ("official", "mirror"):
    DOWNLOAD_SOURCE = "official"

DEFAULT_HF_ENDPOINT = "https://huggingface.co" if DOWNLOAD_SOURCE == "official" else "https://hf-mirror.com"
HF_ENDPOINT = os.environ.get("HF_ENDPOINT") or DEFAULT_HF_ENDPOINT

os.environ.setdefault("HF_HOME", str(MODELS_DIR))
os.environ["HF_ENDPOINT"] = HF_ENDPOINT
os.environ.setdefault("HF_XET_HIGH_PERFORMANCE", "1")
os.environ.setdefault("MODELSCOPE_CACHE", str(MODELS_DIR / "ms_cache"))


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _calc_dirs_bytes(dirs: list[Path]) -> int:
    total = 0
    for d in dirs:
        if not d.exists():
            continue
        for p in d.rglob("*"):
            if p.is_file() and not p.is_symlink():
                try:
                    total += p.stat().st_size
                except OSError:
                    pass
    return total


def _start_progress_monitor(model_id: str, watch_dirs: list[Path], expected_gb: float, stop_ev: threading.Event):
    expected_bytes = max(1.0, expected_gb * (1024**3))
    t_prev = time.perf_counter()
    b_prev = _calc_dirs_bytes(watch_dirs)

    def _loop():
        nonlocal t_prev, b_prev
        while not stop_ev.wait(1.0):
            now = time.perf_counter()
            cur = _calc_dirs_bytes(watch_dirs)
            dt = max(0.2, now - t_prev)
            speed_mb = max(0.0, (cur - b_prev) / dt / (1024**2))
            t_prev, b_prev = now, cur
            pct = min(98, int(round((cur / expected_bytes) * 100)))
            emit(
                {
                    "type": "download_progress",
                    "model_id": model_id,
                    "downloaded_gb": round(cur / (1024**3), 2),
                    "total_gb": expected_gb,
                    "percent": pct,
                    "speed_mbps": round(speed_mb, 1),
                    "message": f"正在下载 {model_id}: {round(cur / (1024**3), 2)} / {expected_gb} GB ({speed_mb:.1f} MB/s)",
                }
            )

    th = threading.Thread(target=_loop, daemon=True)
    th.start()
    return th


def download_model(model_id: str, force: bool = False) -> None:
    meta = CATALOG_BY_ID.get(model_id)
    if not meta:
        emit({"type": "download_error", "model_id": model_id, "message": f"未知模型 ID: {model_id}"})
        sys.exit(1)

    if not force:
        already_ok, disk_gb = is_model_installed(model_id)
        if already_ok:
            emit(
                {
                    "type": "download_done",
                    "model_id": model_id,
                    "name": meta["name"],
                    "already_installed": True,
                    "disk_gb": disk_gb,
                    "message": f"{meta['name']} 已在本机安装完成（{disk_gb} GB），无需重复下载！",
                }
            )
            return

    source_type = meta["source_type"]
    expected_gb = float(meta["size_gb"])
    effective_source_label = (
        "HuggingFace Official (huggingface.co)"
        if DOWNLOAD_SOURCE == "official"
        else meta["source_label"]
    )
    emit(
        {
            "type": "download_start",
            "model_id": model_id,
            "name": meta["name"],
            "source_label": effective_source_label,
            "total_gb": expected_gb,
            "message": f"开始下载 {meta['name']}（来源：{effective_source_label}）...",
        }
    )

    stop_ev = threading.Event()
    try:
        if source_type == "modelscope":
            target_dir = get_local_model_dir(model_id)
            assert target_dir is not None
            target_dir.mkdir(parents=True, exist_ok=True)
            _start_progress_monitor(model_id, [target_dir], expected_gb, stop_ev)
            hf_repo = meta["repo_id"]
            ms_repo = meta.get("ms_repo_id") or hf_repo
            if DOWNLOAD_SOURCE == "official":
                from huggingface_hub import snapshot_download as hf_download

                try:
                    hf_download(
                        repo_id=hf_repo,
                        local_dir=str(target_dir),
                        endpoint=HF_ENDPOINT,
                    )
                except Exception:
                    from modelscope.hub.snapshot_download import snapshot_download as ms_download

                    ms_download(model_id=ms_repo, local_dir=str(target_dir))
            else:
                from modelscope.hub.snapshot_download import snapshot_download as ms_download

                try:
                    ms_download(model_id=ms_repo, local_dir=str(target_dir))
                except Exception:
                    from huggingface_hub import snapshot_download as hf_download

                    hf_download(
                        repo_id=hf_repo,
                        local_dir=str(target_dir),
                        endpoint=HF_ENDPOINT,
                    )
            (target_dir / ".download_complete").write_text("ok\n", encoding="utf-8")

        elif source_type == "hf_mirror":
            from huggingface_hub import snapshot_download as hf_download

            target_dir = get_local_model_dir(model_id)
            if target_dir is None:
                target_dir = LOCAL_MODELS_DIR / model_id
            target_dir.mkdir(parents=True, exist_ok=True)
            _start_progress_monitor(model_id, [target_dir], expected_gb, stop_ev)
            ms_repo = meta.get("ms_repo_id")
            if DOWNLOAD_SOURCE == "mirror" and ms_repo:
                try:
                    from modelscope.hub.snapshot_download import snapshot_download as ms_download

                    ms_download(model_id=ms_repo, local_dir=str(target_dir))
                except Exception:
                    hf_download(
                        repo_id=meta["repo_id"],
                        local_dir=str(target_dir),
                        endpoint=HF_ENDPOINT,
                    )
            else:
                hf_download(
                    repo_id=meta["repo_id"],
                    local_dir=str(target_dir),
                    endpoint=HF_ENDPOINT,
                )
            (target_dir / ".download_complete").write_text("ok\n", encoding="utf-8")

        elif source_type == "hybrid_ltx":
            from huggingface_hub import snapshot_download as hf_download

            gemma_dir = get_gemma_dir()
            ltx_dir = get_local_model_dir(model_id)
            assert ltx_dir is not None
            gemma_dir.mkdir(parents=True, exist_ok=True)
            ltx_dir.mkdir(parents=True, exist_ok=True)

            _start_progress_monitor(model_id, [gemma_dir, ltx_dir], expected_gb, stop_ev)

            if not (gemma_dir / ".download_complete").is_file():
                emit(
                    {
                        "type": "download_progress",
                        "model_id": model_id,
                        "downloaded_gb": round(_calc_dirs_bytes([gemma_dir, ltx_dir]) / (1024**3), 2),
                        "total_gb": expected_gb,
                        "percent": 1,
                        "speed_mbps": 0.0,
                        "message": "步骤 1/2：正在下载 Gemma-3-12B-4bit 文本编码器 (~8.1 GB)...",
                    }
                )
                if DOWNLOAD_SOURCE == "official":
                    hf_download(
                        repo_id=meta["gemma_repo_id"],
                        local_dir=str(gemma_dir),
                        endpoint=HF_ENDPOINT,
                    )
                else:
                    from modelscope.hub.snapshot_download import snapshot_download as ms_download

                    ms_download(model_id=meta["gemma_repo_id"], local_dir=str(gemma_dir))
                (gemma_dir / ".download_complete").write_text("ok\n", encoding="utf-8")

            emit(
                {
                    "type": "download_progress",
                    "model_id": model_id,
                    "downloaded_gb": round(_calc_dirs_bytes([gemma_dir, ltx_dir]) / (1024**3), 2),
                    "total_gb": expected_gb,
                    "percent": 28,
                    "speed_mbps": 0.0,
                    "message": "步骤 2/2：正在精简拉取 LTX-2.3 Distilled 核心视频+音频权重 (~20.5 GB)...",
                }
            )
            hf_download(
                repo_id=meta["repo_id"],
                local_dir=str(ltx_dir),
                allow_patterns=LTX23_DISTILLED_PATTERNS,
                endpoint=HF_ENDPOINT,
            )
            (ltx_dir / ".download_complete").write_text("ok\n", encoding="utf-8")

        stop_ev.set()
        emit(
            {
                "type": "download_done",
                "model_id": model_id,
                "name": meta["name"],
                "message": f"{meta['name']} 下载完成，已就绪！",
            }
        )
    except KeyboardInterrupt:
        stop_ev.set()
        emit({"type": "download_cancelled", "model_id": model_id, "message": f"已暂停下载 {meta['name']}（支持断点续传）"})
        sys.exit(130)
    except Exception as exc:  # noqa: BLE001
        stop_ev.set()
        emit({"type": "download_error", "model_id": model_id, "message": f"下载 {meta['name']} 失败: {exc}"})
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description="Download MLX image/video models via ModelScope / HF-Mirror")
    parser.add_argument("model_id", help="Model ID from model_registry.py")
    parser.add_argument("--force", action="store_true", help="Force re-download even if already installed")
    args = parser.parse_args()
    download_model(args.model_id, force=args.force)


if __name__ == "__main__":
    main()
