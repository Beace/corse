#!/usr/bin/env python3
"""
Apple MLX 本地视频生成引擎包装器（LTX-2.3 Distilled 音画同步 · 运行于独立 .venv-video）
- 支持文生视频 (T2V) 与图生视频 (I2V)
- 实时解析 ltx-2-mlx 推理日志并采集 --stepwise-image-output-dir 中间帧，推送 Corse Tracing 进度至 Tauri 前端
"""

import base64
import io
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

CODE_DIR = Path(__file__).resolve().parent
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from model_registry import (  # noqa: E402
    DATA_DIR,
    MODELS_DIR,
    TRACES_DIR,
    VIDEOS_DIR,
    get_gemma_dir,
    get_local_model_dir,
    is_model_installed,
)


def _resolve_ltx_cmd() -> list[str] | None:
    """
    优先从 CORSE_HOME (DATA_DIR) 下的 .venv-video 或 .venv 查找 ltx-2-mlx，
    并显式用对应虚拟环境的 python3 解释器驱动入口脚本，避免目录迁移后硬编码 shebang 失效。
    """
    for venv_name in (".venv-video", ".venv"):
        py_bin = DATA_DIR / venv_name / "bin" / "python3"
        cli_bin = DATA_DIR / venv_name / "bin" / "ltx-2-mlx"
        if py_bin.is_file() and cli_bin.is_file():
            return [str(py_bin), str(cli_bin)]
        if cli_bin.is_file():
            return [str(cli_bin)]
    return None


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _webp_to_jpeg_data_uri(path: Path) -> str | None:
    try:
        import PIL.Image

        with PIL.Image.open(path) as img:
            img.seek(0)
            rgb = img.convert("RGB")
            w, h = rgb.size
            if max(w, h) > 480:
                sc = 480 / float(max(w, h))
                rgb = rgb.resize((max(16, int(w * sc)), max(16, int(h * sc))), PIL.Image.Resampling.BILINEAR)
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=78)
            return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return None


def main() -> None:
    raw = sys.stdin.readline().strip()
    if not raw:
        emit({"type": "video_error", "message": "未收到视频生成参数"})
        sys.exit(1)

    cmd = json.loads(raw)
    req_id = str(cmd.get("req_id", "vid_1"))
    prompt = str(cmd.get("prompt", "")).strip()
    if not prompt:
        emit({"type": "video_error", "req_id": req_id, "message": "视频提示词不能为空"})
        sys.exit(1)

    installed, _ = is_model_installed("ltx-2.3-video")
    ltx_dir = get_local_model_dir("ltx-2.3-video")
    gemma_dir = get_gemma_dir()
    if not installed or ltx_dir is None:
        emit(
            {
                "type": "video_error",
                "req_id": req_id,
                "message": "LTX-2.3 视频模型尚未下载！请先前往顶部「模型库」点击下载 LTX-2.3 Distilled 音画视频引擎。",
            }
        )
        sys.exit(1)

    width = max(256, (int(cmd.get("width", 704)) // 32) * 32)
    height = max(256, (int(cmd.get("height", 480)) // 32) * 32)
    # LTX-2 要求帧数为 8k + 1（如 49≈2s, 73≈3s, 97≈4s, 121≈5s @ 24fps）
    frames_raw = int(cmd.get("frames", 73))
    frames = max(25, ((frames_raw - 1) // 8) * 8 + 1)
    fps = int(cmd.get("fps", 24))
    seed = int(cmd.get("seed", -1))
    low_ram = bool(cmd.get("low_ram", True))
    ref_image = cmd.get("ref_image") or None
    ref_strength = float(cmd.get("ref_strength", 0.95))

    VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
    TRACES_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    seed_tag = seed if seed >= 0 else int(time.time()) % 100000
    filename = f"ltx23_{ts}_seed{seed_tag}.mp4"
    out_mp4 = VIDEOS_DIR / filename

    t0 = time.perf_counter()
    trace_id = f"tr_ltx23_{ts}_{seed_tag}"
    emit(
        {
            "type": "video_start",
            "req_id": req_id,
            "trace_id": trace_id,
            "prompt": prompt,
            "width": width,
            "height": height,
            "frames": frames,
            "fps": fps,
            "mode": "i2v" if ref_image else "t2v",
        }
    )

    step_dir_obj = tempfile.TemporaryDirectory(prefix="ltx_steps_")
    step_dir = Path(step_dir_obj.name)

    ltx_cmd = _resolve_ltx_cmd()
    if not ltx_cmd:
        step_dir_obj.cleanup()
        emit(
            {
                "type": "video_error",
                "req_id": req_id,
                "message": f"未检测到 ltx-2-mlx 视频推理环境 ({DATA_DIR / '.venv-video'})",
            }
        )
        sys.exit(1)

    args = [
        *ltx_cmd,
        "generate",
        "--prompt",
        prompt,
        "--distilled",
        "--model",
        str(ltx_dir),
        "--gemma",
        str(gemma_dir),
        "-W",
        str(width),
        "-H",
        str(height),
        "-f",
        str(frames),
        "--frame-rate",
        str(fps),
        "--seed",
        str(seed_tag),
        "--stepwise-image-output-dir",
        str(step_dir),
        "--stepwise-frames",
        "1",
        "-o",
        str(out_mp4),
    ]
    if low_ram:
        args.append("--low-ram")
    if ref_image and Path(ref_image).is_file():
        args.extend(["--image", str(ref_image), "0", str(ref_strength)])

    env = os.environ.copy()
    env["HF_HOME"] = str(MODELS_DIR)
    env["HF_ENDPOINT"] = "https://hf-mirror.com"
    env["PYTHONUNBUFFERED"] = "1"
    env["PATH"] = f"/opt/homebrew/bin:{env.get('PATH', '')}"

    child = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
        env=env,
    )

    def _on_sigint(signum, frame):
        if child.poll() is None:
            child.send_signal(signal.SIGINT)

    signal.signal(signal.SIGINT, _on_sigint)

    stop_watch = threading.Event()
    seen_files: set[str] = set()

    def _watch_stepwise():
        while not stop_watch.wait(0.8):
            for p in sorted(step_dir.glob("*.webp")):
                if p.name in seen_files:
                    continue
                if p.stat().st_size > 1024:
                    seen_files.add(p.name)
                    b64 = _webp_to_jpeg_data_uri(p)
                    if b64:
                        emit(
                            {
                                "type": "video_preview",
                                "req_id": req_id,
                                "name": p.stem,
                                "preview_b64": b64,
                                "elapsed": round(time.perf_counter() - t0, 1),
                            }
                        )

    watcher = threading.Thread(target=_watch_stepwise, daemon=True)
    watcher.start()

    phase = "gemma_encode"
    pct = 5
    step_re = re.compile(r"(\d+)\s*/\s*(\d+)")
    logs_tail: list[str] = []

    try:
        assert child.stdout is not None
        for raw_line in child.stdout:
            line = raw_line.strip()
            if not line:
                continue
            logs_tail.append(line)
            if len(logs_tail) > 40:
                logs_tail.pop(0)

            low = line.lower()
            if "gemma" in low or "encoding prompt" in low:
                phase = "gemma_encode"
                pct = max(pct, 10)
            elif "stage 1" in low:
                phase = "stage1_denoise"
                pct = max(pct, 22)
            elif "upscal" in low:
                phase = "spatial_upscale"
                pct = max(pct, 62)
            elif "stage 2" in low:
                phase = "stage2_refine"
                pct = max(pct, 68)
            elif "vae" in low or "decod" in low or "vocoder" in low:
                phase = "vae_audio_decode"
                pct = max(pct, 88)
            elif "ffmpeg" in low or "mux" in low or "saved" in low:
                phase = "ffmpeg_mux"
                pct = max(pct, 95)

            m = step_re.search(line)
            if m and ("step" in low or "%" in low or "it/s" in low or "s/it" in low):
                cur_s, tot_s = int(m.group(1)), max(1, int(m.group(2)))
                if phase == "stage1_denoise":
                    pct = max(pct, min(60, 22 + int(38 * cur_s / tot_s)))
                elif phase == "stage2_refine":
                    pct = max(pct, min(86, 68 + int(18 * cur_s / tot_s)))

            emit(
                {
                    "type": "video_progress",
                    "req_id": req_id,
                    "phase": phase,
                    "percent": pct,
                    "elapsed": round(time.perf_counter() - t0, 1),
                    "log": line,
                }
            )

        rc = child.wait()
        stop_watch.set()
        step_dir_obj.cleanup()

        if rc == 0 and out_mp4.is_file():
            elapsed = round(time.perf_counter() - t0, 2)
            size_mb = round(out_mp4.stat().st_size / (1024**2), 2)
            duration_sec = round(frames / float(fps), 2)
            emit(
                {
                    "type": "video_done",
                    "req_id": req_id,
                    "trace_id": trace_id,
                    "video_path": str(out_mp4),
                    "filename": filename,
                    "prompt": prompt,
                    "width": width,
                    "height": height,
                    "frames": frames,
                    "fps": fps,
                    "duration_sec": duration_sec,
                    "seed": seed_tag,
                    "elapsed_sec": elapsed,
                    "file_size_mb": size_mb,
                }
            )
        elif rc in (-2, 130):
            emit({"type": "video_cancelled", "req_id": req_id, "message": "已停止当前视频生成"})
        else:
            err_tail = " | ".join(logs_tail[-4:])
            emit({"type": "video_error", "req_id": req_id, "message": f"视频生成失败 (exit={rc}): {err_tail}"})
    except KeyboardInterrupt:
        stop_watch.set()
        if child.poll() is None:
            child.terminate()
        step_dir_obj.cleanup()
        emit({"type": "video_cancelled", "req_id": req_id, "message": "已停止当前视频生成"})


if __name__ == "__main__":
    main()
