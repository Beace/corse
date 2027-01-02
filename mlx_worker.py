#!/usr/bin/env python3
"""
Corse 单线程常驻 Apple MLX 推理引擎 Worker（含完整推理可观测性 Tracing 与实时 x0 去噪预览）
- 所有 MLX 模型初始化、编码、采样与解码严格固定在主线程执行，彻底杜绝多线程 Stream(cpu, 0) 崩溃
- 实时采集 100% 真实指标：TTFT（首步出图耗时）、Qwen3 Token 消耗与编码速度 (tok/s)、活跃/峰值显存、单步均耗与最耗时瓶颈自动识别
- 每步通过 Rectified Flow 一步预测洁净潜变量 x0_pred 生成实时预览图，支持极速潜空间 (~5ms) 与高清 VAE 解码
"""

import base64
import ctypes
import gc
import io
import json
import os
import random
import select
import signal
import sys
import time
import traceback
from datetime import datetime
from pathlib import Path

# 隔离 FD 1 专用于向 Tauri Rust 主进程发送纯净 JSON-Line 协议事件，普通 stdout 重定向至 stderr
_IPC_FD = os.dup(1)
os.dup2(2, 1)
_IPC_OUT = os.fdopen(_IPC_FD, "w", buffering=1, encoding="utf-8")

CODE_DIR = Path(__file__).resolve().parent
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from model_registry import (  # noqa: E402
    CATALOG_BY_ID,
    LOCAL_MODELS_DIR,
    MODELS_DIR,
    OUTPUTS_DIR,
    TRACES_DIR,
    get_catalog_with_status,
    get_local_model_dir,
    get_zimage_q8_dir,
    is_model_installed,
)

os.environ.setdefault("HF_HOME", str(MODELS_DIR))
os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_XET_HIGH_PERFORMANCE", "1")


def emit(payload: dict) -> None:
    try:
        _IPC_OUT.write(json.dumps(payload, ensure_ascii=False) + "\n")
        _IPC_OUT.flush()
    except BrokenPipeError:
        sys.exit(0)


signal.signal(signal.SIGINT, signal.SIG_IGN)

emit({"type": "status", "phase": "booting", "message": "正在初始化 Apple MLX 图形加速与遥测引擎..."})

import mlx.core as mx
import numpy as np
import PIL.Image
from mflux.callbacks.callback import AfterLoopCallback, BeforeLoopCallback, InLoopCallback
from mflux.models.common.config.config import Config
from mflux.models.common.config.model_config import AVAILABLE_MODELS, ModelConfig
from mflux.models.flux2.latent_creator.flux2_latent_creator import Flux2LatentCreator
from mflux.models.flux2.variants import Flux2Klein
from mflux.models.flux3.latent_creator.flux3_latent_creator import Flux3LatentCreator
from mflux.models.flux3.variants import Flux3Klein
from mflux.models.krea2.latent_creator import Krea2LatentCreator
from mflux.models.krea2.variants.txt2img.krea2 import Krea2
from mflux.models.qwen21.latent_creator.qwen21_latent_creator import Qwen21LatentCreator
from mflux.models.qwen21.variants.txt2img.qwen_image_21 import QwenImage21
from mflux.models.z_image.model.z_image_text_encoder.attention import Attention as Qwen3Attention
from mflux.models.common.latent_creator.latent_creator import Img2Img, LatentCreator
from mflux.models.z_image.latent_creator import ZImageLatentCreator
from mflux.models.z_image.variants.z_image import ZImage
from mflux.utils.exceptions import StopImageGenerationException
from mflux.utils.image_util import ImageUtil

# FLUX / Z-Image 16-channel AutoencoderKL 潜空间线性 RGB 近似投影矩阵（~5ms 零开销预览）
_FLUX_LATENT_RGB_FACTORS = mx.array(
    [
        [-0.0404, 0.0159, 0.0609],
        [0.0043, 0.0298, 0.0850],
        [-0.0328, -0.0749, -0.0503],
        [-0.0245, 0.0085, 0.0549],
        [0.0966, 0.0894, 0.0530],
        [0.0035, 0.0399, 0.0123],
        [0.0583, 0.1184, 0.1262],
        [-0.0191, -0.0206, -0.0306],
        [-0.0324, 0.0055, 0.1001],
        [0.0855, -0.0067, -0.0771],
        [0.0497, -0.0033, 0.0168],
        [-0.0300, -0.0091, 0.0014],
        [0.0291, -0.0252, 0.0040],
        [-0.0342, 0.0086, 0.0394],
        [-0.0250, -0.0019, 0.0131],
        [-0.0295, -0.0486, -0.0117],
    ],
    dtype=mx.float32,
)
_FLUX_LATENT_RGB_BIAS = mx.array([-0.0358, -0.0283, -0.0217], dtype=mx.float32)


def _mlx_mem_gb() -> tuple[float, float]:
    active = round(mx.get_active_memory() / (1024**3), 2)
    peak = round(mx.get_peak_memory() / (1024**3), 2)
    return active, peak


def _pil_to_jpeg_data_uri(img: PIL.Image.Image, max_side: int = 448, quality: int = 76) -> str:
    w, h = img.size
    if max(w, h) > max_side:
        scale = max_side / float(max(w, h))
        img = img.resize((max(16, int(w * scale)), max(16, int(h * scale))), PIL.Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=quality, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _fast_latent_preview(latents: mx.array, width: int, height: int) -> str:
    unpacked = ZImageLatentCreator.unpack_latents(latents, height, width)
    scaled = (unpacked[0].astype(mx.float32) / 0.3611) + 0.1159
    hwc = mx.transpose(scaled, (1, 2, 0))
    rgb = mx.matmul(hwc, _FLUX_LATENT_RGB_FACTORS) + _FLUX_LATENT_RGB_BIAS
    rgb = mx.clip((rgb + 1.0) * 0.5, 0.0, 1.0) * 255.0
    arr = np.array(rgb.astype(mx.uint8), copy=False)
    img = PIL.Image.fromarray(arr, mode="RGB")
    target_w = min(384, width)
    target_h = max(16, int(round(target_w * height / width)))
    img = img.resize((target_w, target_h), PIL.Image.Resampling.BICUBIC)
    return _pil_to_jpeg_data_uri(img, max_side=384, quality=76)


def _vae_latent_preview(model: ZImage, latents: mx.array, config: Config, prompt: str, seed: int) -> str:
    decoded = model._decode_latents(
        latents=latents,
        config=config,
        prompt=prompt,
        seed=seed,
        pid_decode=False,
        degrade_sigma=0.0,
    )
    mx.eval(decoded)
    pil_img = ImageUtil.to_image(
        decoded_latents=decoded,
        config=config,
        seed=seed,
        prompt=prompt,
        quantization=model.bits,
        lora_paths=model.lora_paths,
        lora_scales=model.lora_scales,
        generation_time=0.0,
    ).image
    return _pil_to_jpeg_data_uri(pil_img, max_side=480, quality=78)


class TraceRecorder:
    """层级 Waterfall Span 记录器，支持真实 TTFT、Token 速率、最慢步骤识别与 JSONL 落盘"""

    def __init__(self, trace_id: str, req_id: str, meta: dict):
        self.trace_id = trace_id
        self.req_id = req_id
        self.meta = meta
        self.t0 = time.perf_counter()
        self.started_at_iso = datetime.now().isoformat(timespec="milliseconds")
        self.spans: dict[str, dict] = {}
        self.span_order: list[str] = []
        emit(
            {
                "type": "trace_start",
                "req_id": req_id,
                "trace_id": trace_id,
                "started_at": self.started_at_iso,
                "meta": meta,
            }
        )

    def now_ms(self) -> float:
        return round((time.perf_counter() - self.t0) * 1000.0, 1)

    def start_span(
        self,
        span_id: str,
        parent_id: str | None,
        name: str,
        kind: str,
        label: str = "",
        attributes: dict | None = None,
    ) -> dict:
        active_gb, peak_gb = _mlx_mem_gb()
        span = {
            "span_id": span_id,
            "parent_id": parent_id,
            "name": name,
            "label": label or name,
            "kind": kind,
            "status": "running",
            "start_ms": self.now_ms(),
            "end_ms": None,
            "duration_ms": None,
            "mem_active_gb": active_gb,
            "mem_peak_gb": peak_gb,
            "attributes": dict(attributes or {}),
            "preview_b64": None,
        }
        self.spans[span_id] = span
        self.span_order.append(span_id)
        emit(
            {
                "type": "trace_span_start",
                "req_id": self.req_id,
                "trace_id": self.trace_id,
                "span": span,
            }
        )
        return span

    def end_span(
        self,
        span_id: str,
        status: str = "ok",
        attributes: dict | None = None,
        preview_b64: str | None = None,
    ) -> dict | None:
        span = self.spans.get(span_id)
        if span is None:
            return None
        end_ms = self.now_ms()
        active_gb, peak_gb = _mlx_mem_gb()
        span["end_ms"] = end_ms
        span["duration_ms"] = round(max(0.0, end_ms - span["start_ms"]), 1)
        span["status"] = status
        span["mem_active_gb"] = active_gb
        span["mem_peak_gb"] = peak_gb
        if attributes:
            span["attributes"].update(attributes)
        if preview_b64 is not None:
            span["preview_b64"] = preview_b64
        emit(
            {
                "type": "trace_span_end",
                "req_id": self.req_id,
                "trace_id": self.trace_id,
                "span": span,
            }
        )
        return span

    def compute_bottleneck(self, total_ms: float) -> dict | None:
        # 优先在所有独立执行单元（dit_step 及顶层非容器阶段）中找出耗时最长的瓶颈
        candidates = [
            sp
            for sp in self.spans.values()
            if sp["kind"] in ("dit_step", "model", "encoder", "vae", "latent")
            and sp["duration_ms"] is not None
        ]
        if not candidates:
            return None
        slowest = max(candidates, key=lambda s: s["duration_ms"])
        pct = round((slowest["duration_ms"] / max(total_ms, 1.0)) * 100.0, 1)

        hint = ""
        if slowest["span_id"] == "step_1":
            step2 = self.spans.get("step_2")
            if step2 and step2.get("duration_ms") and slowest["duration_ms"] > step2["duration_ms"] * 1.25:
                hint = "含首次 Metal Shader 编译"
            else:
                hint = "S3-DiT 主体扩散"
        elif slowest["kind"] == "dit_step":
            hint = "S3-DiT 扩散采样"
        elif slowest["kind"] == "model":
            hint = "首次冷加载权重"
        elif slowest["kind"] == "vae":
            hint = "高分辨率像素解码"
        elif slowest["kind"] == "encoder":
            hint = "Qwen3-4B 文本编码"

        return {
            "span_id": slowest["span_id"],
            "name": slowest["name"],
            "label": slowest["label"],
            "duration_ms": slowest["duration_ms"],
            "percent": pct,
            "hint": hint,
        }

    def save_jsonl(self, path: Path, final_summary: dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = path.with_suffix(path.suffix + ".tmp")
        with open(tmp_path, "w", encoding="utf-8") as f:
            header = {
                "record_type": "trace_meta",
                "trace_id": self.trace_id,
                "started_at": self.started_at_iso,
                "total_ms": self.now_ms(),
                "meta": self.meta,
                "summary": final_summary,
            }
            f.write(json.dumps(header, ensure_ascii=False) + "\n")
            for sid in self.span_order:
                sp = self.spans[sid]
                rec = {"record_type": "span", **sp}
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        os.replace(tmp_path, path)


_MODEL: ZImage | None = None
_MODEL_KEY: tuple[int, bool] | None = None
_EXTRA_MODEL = None
_EXTRA_MODEL_KEY: tuple[str, bool] | None = None
_IDLE_UNLOAD_SEC: int = max(0, int(os.environ.get("CORSE_IDLE_UNLOAD_SEC", "300")))


def _release_macos_malloc_pressure() -> None:
    """通知 macOS libmalloc 释放已空闲的虚拟内存竞技场页，使系统监视器读数立即回落。"""
    try:
        libc = ctypes.CDLL(None)
        libc.malloc_zone_pressure_relief.argtypes = [ctypes.c_void_p, ctypes.c_size_t]
        libc.malloc_zone_pressure_relief.restype = ctypes.c_size_t
        libc.malloc_zone_pressure_relief(None, 0)
    except Exception:
        pass


def _get_resident_model_id(use_fp16: bool | None = None) -> str | None:
    """返回当前常驻统一内存的模型 ID；若传入 use_fp16 则同时校验计算精度是否可直接命中热缓存。"""
    if _MODEL is not None and _MODEL_KEY is not None:
        q_bits, loaded_fp16 = _MODEL_KEY
        if use_fp16 is not None and bool(use_fp16) != bool(loaded_fp16):
            return None
        return "z-image-turbo-q8" if q_bits == 8 else "z-image-turbo"
    if _EXTRA_MODEL is not None and _EXTRA_MODEL_KEY is not None:
        mid, loaded_fp16 = _EXTRA_MODEL_KEY
        if use_fp16 is not None:
            meta = CATALOG_BY_ID.get(mid) or {}
            eff_fp16 = bool(use_fp16 and meta.get("supports_fp16", True))
            if eff_fp16 != bool(loaded_fp16):
                return None
        return mid
    return None


def _get_resident_model_label() -> str | None:
    mid = _get_resident_model_id(None)
    if not mid:
        return None
    meta = CATALOG_BY_ID.get(mid)
    return meta["name"] if meta else mid


def unload_all_models() -> None:
    global _MODEL, _MODEL_KEY, _EXTRA_MODEL, _EXTRA_MODEL_KEY
    if _MODEL is not None or _EXTRA_MODEL is not None:
        _MODEL = None
        _MODEL_KEY = None
        _EXTRA_MODEL = None
        _EXTRA_MODEL_KEY = None
        gc.collect()
        mx.clear_cache()
        _release_macos_malloc_pressure()


def ensure_model(quantize_bits: int, use_fp16: bool, req_id: str) -> tuple[ZImage, float, bool]:
    global _MODEL, _MODEL_KEY, _EXTRA_MODEL, _EXTRA_MODEL_KEY
    key = (quantize_bits, use_fp16)
    t0 = time.perf_counter()
    if _MODEL is not None and _MODEL_KEY == key:
        return _MODEL, 0.0, True

    if _MODEL is not None or _EXTRA_MODEL is not None:
        emit(
            {
                "type": "status",
                "req_id": req_id,
                "phase": "unloading",
                "message": "正在释放旧模型显存并切换模型...",
            }
        )
        unload_all_models()

    emit(
        {
            "type": "status",
            "req_id": req_id,
            "phase": "loading_model",
            "message": f"正在加载 Z-Image-Turbo ({quantize_bits}-bit) 到 Apple Silicon 统一内存...",
        }
    )
    compute_dtype = mx.float16 if use_fp16 else None
    q8_local = get_zimage_q8_dir() if quantize_bits == 8 else None
    q4_candidate = LOCAL_MODELS_DIR / "z-image-turbo"
    q4_local = (
        q4_candidate
        if quantize_bits == 4
        and q4_candidate.is_dir()
        and any(q4_candidate.rglob("*.safetensors"))
        else None
    )
    local_override = q8_local or q4_local
    if local_override is not None:
        model = ZImage(
            quantize=None,
            model_path=str(local_override),
            model_config=ModelConfig.z_image_turbo(),
            compute_precision=compute_dtype,
        )
    else:
        model = ZImage(
            quantize=quantize_bits,
            model_config=ModelConfig.z_image_turbo(),
            compute_precision=compute_dtype,
        )
    _MODEL = model
    _MODEL_KEY = key
    return model, round(time.perf_counter() - t0, 2), False


def ensure_extra_model(model_id: str, use_fp16: bool, req_id: str):
    global _MODEL, _MODEL_KEY, _EXTRA_MODEL, _EXTRA_MODEL_KEY
    meta = CATALOG_BY_ID.get(model_id)
    if not meta or meta["category"] != "image":
        raise ValueError(f"不支持的模型: {model_id}")
    installed, _ = is_model_installed(model_id)
    local_dir = get_local_model_dir(model_id)
    if not installed or local_dir is None:
        raise RuntimeError(
            f"模型「{meta['name']}」尚未下载！请先前往顶部「模型库」一键下载（{meta['source_label']}）。"
        )

    eff_fp16 = bool(use_fp16 and meta.get("supports_fp16", True))
    key = (model_id, eff_fp16)
    t0 = time.perf_counter()
    if _EXTRA_MODEL is not None and _EXTRA_MODEL_KEY == key:
        return _EXTRA_MODEL, 0.0, True

    if _MODEL is not None or _EXTRA_MODEL is not None:
        emit(
            {
                "type": "status",
                "req_id": req_id,
                "phase": "unloading",
                "message": "正在释放旧模型显存并加载新模型...",
            }
        )
        unload_all_models()

    emit(
        {
            "type": "status",
            "req_id": req_id,
            "phase": "loading_model",
            "message": f"正在加载 {meta['name']} 到 Apple Silicon 统一内存...",
        }
    )
    compute_dtype = mx.float16 if eff_fp16 else None
    mc = AVAILABLE_MODELS[meta["mflux_config"]]
    path_str = str(local_dir)

    if model_id == "flux3-image-klein":
        model = Flux3Klein(model_config=mc, quantize=None, model_path=path_str, compute_precision=compute_dtype)
    elif model_id == "qwen-image-2.1-turbo":
        model = QwenImage21(model_config=mc, quantize=None, model_path=path_str, compute_precision=compute_dtype)
    elif model_id in ("flux2-klein-4b", "flux2-klein-9b"):
        model = Flux2Klein(model_config=mc, quantize=None, model_path=path_str, compute_precision=compute_dtype)
    elif model_id == "krea-2":
        model = Krea2(model_config=mc, quantize=None, model_path=path_str)
    elif model_id == "iris-3b-turbo":
        from mflux.models.iris.variants.txt2img.iris import Iris

        model = Iris(model_config=mc, quantize=None, model_path=path_str)
    elif model_id == "ideogram-4.6-dev":
        from mflux.models.ideogram4_6.variants.txt2img.ideogram4_6 import Ideogram46

        model = Ideogram46(model_config=mc, quantize=None, model_path=path_str)
    elif model_id == "ming-image-design":
        from mflux.models.ming_image.variants.ming_image import MingImage

        model = MingImage(model_config=mc, quantize=None, model_path=path_str)
    elif model_id == "ernie-image-turbo":
        from mflux.models.ernie_image.variants.txt2img.ernie_image import ErnieImage

        model = ErnieImage(model_config=mc, quantize=None, model_path=path_str)
    elif model_id == "moss-image-sft":
        from mflux.models.moss_image.variants.txt2img.moss_image import MOSSImage

        model = MOSSImage(model_config=mc, quantize=None, model_path=path_str)
    elif model_id in ("anima-turbo", "anima-aesthetic"):
        from mflux.models.anima.variants.txt2img.anima import Anima

        model = Anima(model_config=mc, quantize=None, model_path=path_str, compute_precision=compute_dtype)
    elif model_id == "flux1-kontext-dev":
        from mflux.models.flux.variants.kontext.flux_kontext import Flux1Kontext

        model = Flux1Kontext(model_config=mc, quantize=None, model_path=path_str)
    elif model_id == "fibo-2.0-edit-turbo":
        from mflux.models.fibo2.variants.edit.fibo2_edit import Fibo2Edit

        model = Fibo2Edit(model_config=mc, quantize=None, model_path=path_str)
    else:
        raise ValueError(f"未实现的模型加载器: {model_id}")

    _EXTRA_MODEL = model
    _EXTRA_MODEL_KEY = key
    return model, round(time.perf_counter() - t0, 2), False


def _clean_short_title(raw: str, fallback_prompt: str, max_chars: int = 10) -> str:
    text = (raw or "").strip()
    if text:
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        text = lines[0] if lines else ""
    # 去掉前缀说明、引号、书名号、标点符号
    for prefix in ("标题：", "标题:", "题目：", "题目:", "Title:", "Title："):
        if text.startswith(prefix):
            text = text[len(prefix):].strip()
    strip_chars = " \"'“”‘’《》【】[]()（）.。，,、!！?？:：;；—-·•*#`"
    cleaned = "".join(ch for ch in text if ch not in strip_chars).strip()
    if not cleaned:
        cleaned = "".join(ch for ch in (fallback_prompt or "").strip() if ch not in strip_chars).strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars]
    return cleaned or "新对话"


def _qwen3_chat_generate(
    model: ZImage,
    system_prompt: str,
    user_prompt: str,
    max_new_tokens: int = 240,
    stop_on_newline: bool = False,
) -> tuple[str, int]:
    """复用常驻内存的 Z-Image 内置 Qwen3-4B (4-bit/8-bit)，按真实 RoPE 位置偏移与 KV-Cache 自回归生成文本。"""
    te = model.text_encoder
    tok = model.tokenizers["z_image"].tokenizer
    chat_prompt = (
        f"<|im_start|>system\n{system_prompt}<|im_end|>\n"
        f"<|im_start|>user\n{user_prompt}<|im_end|>\n"
        "<|im_start|>assistant\n<think>\n\n</think>\n"
    )
    ids = tok.encode(chat_prompt, add_special_tokens=False)
    input_ids = mx.array([ids], dtype=mx.int32)

    kv_cache: list[tuple[mx.array, mx.array] | None] = [None] * len(te.layers)
    pos_offset = 0
    generated: list[int] = []
    eos_ids = {
        tok.eos_token_id,
        tok.convert_tokens_to_ids("<|im_end|>"),
        tok.convert_tokens_to_ids("<|endoftext|>"),
    }

    for _ in range(max_new_tokens):
        bsz, seq_len = input_ids.shape
        h = te.embed_tokens(input_ids).astype(mx.float32)
        pos = mx.arange(pos_offset, pos_offset + seq_len, dtype=mx.float32)
        freqs = mx.outer(pos, te.rotary_emb.inv_freq)
        emb = mx.concatenate([freqs, freqs], axis=-1)
        cos = mx.cos(emb)[None, :, :]
        sin = mx.sin(emb)[None, :, :]
        mask = "causal" if seq_len > 1 else None

        for i, layer in enumerate(te.layers):
            residual = h
            x = layer.input_layernorm(h)
            attn = layer.self_attn
            q = attn.q_norm(attn.q_proj(x).reshape(bsz, seq_len, attn.num_heads, attn.head_dim))
            k = attn.k_norm(attn.k_proj(x).reshape(bsz, seq_len, attn.num_kv_heads, attn.head_dim))
            v = attn.v_proj(x).reshape(bsz, seq_len, attn.num_kv_heads, attn.head_dim)
            q, k = Qwen3Attention._apply_rotary_pos_emb(q, k, cos, sin)
            q = mx.transpose(q, (0, 2, 1, 3))
            k = mx.transpose(k, (0, 2, 1, 3))
            v = mx.transpose(v, (0, 2, 1, 3))

            if kv_cache[i] is not None:
                pk, pv = kv_cache[i]
                k = mx.concatenate([pk, k], axis=2)
                v = mx.concatenate([pv, v], axis=2)
            kv_cache[i] = (k, v)

            out = mx.fast.scaled_dot_product_attention(q, k, v, scale=attn.scale, mask=mask)
            out = mx.transpose(out, (0, 2, 1, 3)).reshape(bsz, seq_len, -1)
            h = residual + attn.o_proj(out)

            residual = h
            h = residual + layer.mlp(layer.post_attention_layernorm(h))

        h = te.norm(h[:, -1:, :])
        logits = te.embed_tokens.as_linear(h)
        next_tok = int(mx.argmax(logits[:, -1, :], axis=-1).item())
        pos_offset += seq_len

        if next_tok in eos_ids:
            break
        generated.append(next_tok)
        if stop_on_newline:
            piece = tok.decode(generated, skip_special_tokens=True)
            if "\n" in piece:
                break
        input_ids = mx.array([[next_tok]], dtype=mx.int32)

    del kv_cache
    raw = tok.decode(generated, skip_special_tokens=True) if generated else ""
    return raw.strip(), len(generated)


def _generate_session_title_qwen3(model: ZImage, prompt_text: str, max_chars: int = 10) -> tuple[str, int]:
    """复用常驻内存的 Z-Image 内置 Qwen3-4B (4-bit/8-bit) 文本编码器，生成 ≤10 字对话标题。"""
    raw, ntok = _qwen3_chat_generate(
        model,
        system_prompt=f"你是标题提炼助手。请将用户的生图描述浓缩为一个不超过{max_chars}个字的简短中文标题。只输出标题文字本身，不要引号、书名号、标点或任何解释。",
        user_prompt=prompt_text[:500],
        max_new_tokens=16,
        stop_on_newline=True,
    )
    return _clean_short_title(raw, prompt_text, max_chars=max_chars), ntok


_PURE_CONTINUATION_WORDS = {
    "继续",
    "继续吧",
    "继续生成",
    "继续生成吧",
    "继续画",
    "继续画吧",
    "接着",
    "接着画",
    "接着生成",
    "重新生成",
    "重试",
    "再试一次",
    "再来一张",
    "再画一张",
    "再生成一张",
    "再来",
    "重画",
    "再出图",
    "continue",
    "resume",
    "retry",
    "again",
    "goon",
    "keepgoing",
}


def _is_pure_continuation(text: str) -> bool:
    strip_chars = " \t\r\n　.。!！?？,，、~～…\"'“”‘’"
    cleaned = "".join(ch for ch in (text or "").strip().lower() if ch not in strip_chars)
    return cleaned in _PURE_CONTINUATION_WORDS


def _extract_last_effective_prompt(history: list[dict]) -> str:
    """从对话历史中提取最近一轮完整有效的画面描述（跳过纯“继续”等空洞短指令）。"""
    for item in reversed(history or []):
        if not isinstance(item, dict):
            continue
        eff = str(item.get("effective_prompt") or "").strip()
        if eff and not _is_pure_continuation(eff):
            return eff
        raw = str(item.get("prompt") or "").strip()
        if raw and not _is_pure_continuation(raw):
            return raw
    return ""


def _resolve_prompt_with_context(
    model: ZImage | None,
    prompt: str,
    history: list[dict],
) -> tuple[str, str, int, float]:
    """
    结合多轮对话历史解析最终送入扩散模型的 effective_prompt。
    返回: (effective_prompt, context_mode, output_tokens, duration_ms)
      - context_mode == "direct"    : 首轮对话，直接使用用户输入
      - context_mode == "carryover" : 纯续写/重试指令（如「继续」），0ms 无损沿用上一轮完整提示词
      - context_mode == "rewrite"   : 多轮追问/修改指令，利用内置 Qwen3-4B 将上下文与本轮修改融合为自包含完整提示词
    """
    if not history:
        return prompt, "direct", 0, 0.0

    last_scene = _extract_last_effective_prompt(history)
    if not last_scene:
        return prompt, "direct", 0, 0.0

    # 1. 纯续写指令（继续 / 重试 / 再来一张等）：0ms 100% 无损继承上一轮完整描述
    if _is_pure_continuation(prompt):
        return last_scene, "carryover", 0, 0.0

    # 2. 多轮修改/追问指令：使用已常驻的 Qwen3-4B 融合上下文与最新修改
    t0 = time.perf_counter()
    recent_notes: list[str] = []
    for item in history[-6:]:
        if not isinstance(item, dict):
            continue
        if item.get("role") == "user":
            p_txt = str(item.get("prompt") or "").strip()
            if p_txt and p_txt != last_scene and not _is_pure_continuation(p_txt):
                recent_notes.append(p_txt)

    if model is not None and hasattr(model, "text_encoder") and "z_image" in getattr(model, "tokenizers", {}):
        sys_prompt = (
            "你是专业的 AI 生图多轮对话上下文融合助手。请结合上一轮完整的画面描述与用户的最新修改指令，输出一段完整、具体、可直接交给生图模型渲染的画面描述。\n"
            "要求：\n"
            "1. 严格保留上一轮中未被要求改动的主体（动物/人物/物品）、数量、构图、镜头与画质风格；\n"
            "2. 精准落实用户最新指令中的修改、增删或风格调整；\n"
            "3. 若用户最新指令本身已是一个与前文完全无关、元素齐全的全新场景描述，则直接输出用户最新指令本身；\n"
            "4. 只输出最终画面描述文字，不要任何解释、前缀标签、引号或编号。"
        )
        history_block = f"上一轮完整画面描述：\n{last_scene[:800]}\n"
        if recent_notes:
            history_block += "\n此前用户补充过的指令：\n" + "\n".join(f"- {n[:160]}" for n in recent_notes[-3:]) + "\n"
        history_block += f"\n用户本轮最新指令：\n{prompt[:500]}\n\n请直接输出融合后的完整画面描述："

        try:
            raw, ntok = _qwen3_chat_generate(
                model,
                system_prompt=sys_prompt,
                user_prompt=history_block,
                max_new_tokens=260,
                stop_on_newline=False,
            )
            cleaned = raw.strip().strip('"“”\'`')
            for prefix in ("融合后的完整画面描述：", "完整画面描述：", "画面描述：", "新画面描述：", "最终提示词："):
                if cleaned.startswith(prefix):
                    cleaned = cleaned[len(prefix) :].strip()
            ms = round((time.perf_counter() - t0) * 1000.0, 1)
            if cleaned:
                return cleaned, "rewrite", ntok, ms
        except Exception:
            pass

    fallback = f"{last_scene}。在此基础上调整：{prompt}"
    ms = round((time.perf_counter() - t0) * 1000.0, 1)
    return fallback, "rewrite", 0, ms


_TOKENIZER_META_BY_MODEL = {
    "z-image-turbo": ("tokenizer.qwen3", "Qwen3-4B"),
    "z-image-turbo-q8": ("tokenizer.qwen3", "Qwen3-4B"),
    "qwen-image-2.1-turbo": ("tokenizer.qwen3_vl", "Qwen3-VL"),
    "flux2-klein-4b": ("tokenizer.qwen3", "Qwen3"),
    "flux2-klein-9b": ("tokenizer.qwen3", "Qwen3"),
    "flux3-image-klein": ("tokenizer.qwen3_vl", "Qwen3-VL"),
    "krea-2": ("tokenizer.qwen3_vl", "Qwen3-VL"),
    "anima-turbo": ("tokenizer.qwen3", "Qwen3"),
    "anima-aesthetic": ("tokenizer.qwen3", "Qwen3"),
    "fibo-2.0-edit-turbo": ("tokenizer.qwen3_vl", "Qwen3-VL"),
    "ming-image-design": ("tokenizer.qwen", "Qwen-VL"),
    "moss-image-sft": ("tokenizer.qwen", "Qwen"),
    "ernie-image-turbo": ("tokenizer.ernie", "ERNIE"),
    "ideogram-4.6-dev": ("tokenizer.ideogram", "Ideogram"),
    "iris-3b-turbo": ("tokenizer.iris", "Iris"),
    "flux1-kontext-dev": ("tokenizer.t5", "T5 / CLIP"),
}


def _extract_tokenizer_telemetry(model, model_id: str, effective_prompt: str) -> dict | None:
    """
    提取千问全系分词器（Qwen3-4B / Qwen3-VL / Qwen2TokenizerFast）的完整分词细节：
    - 统计含 ChatML 模板的总输入 token_count / max_tokens
    - 通过 return_offsets_mapping=True 提取用户 Query 正文的精确断词边界 (start, end) 与每个 token 对应的词表 ID
    - 对多字节 BPE 拆分的生僻字或 Emoji 自动关联原文字符并标注字节分片 (1/2, 2/2)，避免单 token 解码出现乱码替换符
    """
    tokenizers_map = getattr(model, "tokenizers", None) or {}
    if not tokenizers_map:
        return None

    lang_tok = None
    for k in ("z_image", "qwen21", "qwen3_vl", "qwen3vl", "qwen3"):
        if k in tokenizers_map:
            lang_tok = tokenizers_map[k]
            break
    if lang_tok is None:
        lang_tok = next(iter(tokenizers_map.values()))

    span_name, family_label = _TOKENIZER_META_BY_MODEL.get(model_id, ("tokenizer.qwen", "Qwen3"))
    tok_out = lang_tok.tokenize(effective_prompt)
    num_valid = int(mx.sum(tok_out.attention_mask[0]).item())
    max_tokens = int(getattr(lang_tok, "max_length", 512) or 512)
    full_ids = tok_out.input_ids[0].tolist()[:num_valid]
    inner_tok = getattr(lang_tok, "tokenizer", None)
    tok_cls_name = type(inner_tok).__name__ if inner_tok is not None else type(lang_tok).__name__

    full_pieces: list[dict] = []
    query_tokens: list[dict] = []
    query_token_count = 0
    query_truncated = False
    max_query_capture = 256

    if inner_tok is not None:
        for tid in full_ids[:120]:
            full_pieces.append({"id": int(tid), "text": inner_tok.decode([int(tid)])})

        try:
            enc = inner_tok(
                effective_prompt,
                add_special_tokens=False,
                return_offsets_mapping=True,
            )
            q_ids = list(enc["input_ids"])
            q_offsets = list(enc["offset_mapping"])
            query_token_count = len(q_ids)
            query_truncated = query_token_count > max_query_capture

            span_counts: dict[tuple[int, int], int] = {}
            for s_raw, e_raw in q_offsets[:max_query_capture]:
                s_i, e_i = int(s_raw), int(e_raw)
                if e_i > s_i:
                    span_counts[(s_i, e_i)] = span_counts.get((s_i, e_i), 0) + 1

            span_seen: dict[tuple[int, int], int] = {}
            prompt_len = len(effective_prompt)
            for idx, (tid, (s_raw, e_raw)) in enumerate(
                zip(q_ids[:max_query_capture], q_offsets[:max_query_capture])
            ):
                s_i, e_i = int(s_raw), int(e_raw)
                tid_int = int(tid)
                sub = effective_prompt[s_i:e_i] if (0 <= s_i < e_i <= prompt_len) else ""
                total_parts = span_counts.get((s_i, e_i), 1) if e_i > s_i else 1
                if total_parts > 1:
                    part_idx = span_seen.get((s_i, e_i), 0) + 1
                    span_seen[(s_i, e_i)] = part_idx
                    query_tokens.append(
                        {
                            "idx": idx,
                            "id": tid_int,
                            "text": sub,
                            "start": s_i,
                            "end": e_i,
                            "part": f"{part_idx}/{total_parts}",
                        }
                    )
                else:
                    piece_txt = sub if sub else inner_tok.decode([tid_int])
                    query_tokens.append(
                        {
                            "idx": idx,
                            "id": tid_int,
                            "text": piece_txt,
                            "start": s_i,
                            "end": e_i,
                        }
                    )
        except Exception:
            try:
                q_ids = list(inner_tok.encode(effective_prompt, add_special_tokens=False))
                query_token_count = len(q_ids)
                query_truncated = query_token_count > max_query_capture
                for idx, tid in enumerate(q_ids[:max_query_capture]):
                    tid_int = int(tid)
                    query_tokens.append(
                        {
                            "idx": idx,
                            "id": tid_int,
                            "text": inner_tok.decode([tid_int]),
                        }
                    )
            except Exception:
                pass

    template_tokens = max(0, num_valid - query_token_count) if query_token_count > 0 else 0
    return {
        "span_name": span_name,
        "tokenizer_family": family_label,
        "tokenizer_class": tok_cls_name,
        "token_count": num_valid,
        "query_token_count": query_token_count or num_valid,
        "template_token_count": template_tokens,
        "max_tokens": max_tokens,
        "query_text": effective_prompt,
        "query_tokens": query_tokens,
        "query_tokens_truncated": query_truncated,
        "tokens": full_pieces,
        "tokens_truncated": num_valid > 120,
    }


_LAST_STOP_KIND: str | None = None
_LAST_STOP_MSG: str | None = None


def handle_generate(cmd: dict, emit_done: bool = True) -> dict | None:
    global _LAST_STOP_KIND, _LAST_STOP_MSG
    _LAST_STOP_KIND = None
    _LAST_STOP_MSG = None
    model_id = str(cmd.get("model_id") or "z-image-turbo")
    if model_id not in ("z-image-turbo", "z-image-turbo-q8"):
        return handle_extra_model_generate(cmd, emit_done=emit_done)

    req_id = str(cmd.get("req_id", "1"))
    session_id = str(cmd.get("session_id", ""))
    prompt = str(cmd.get("prompt", "")).strip()
    history = cmd.get("history") or []
    if not prompt:
        emit({"type": "error", "req_id": req_id, "message": "提示词不能为空"})
        return

    quantize_bits = 8 if model_id == "z-image-turbo-q8" else int(cmd.get("quantize", 4))
    if quantize_bits == 8:
        model_id = "z-image-turbo-q8"
    model_display_name = "Z-Image-Turbo 8-bit (6B)" if quantize_bits == 8 else "Z-Image-Turbo 4-bit (6B)"
    width = max(256, (int(cmd.get("width", 1024)) // 16) * 16)
    height = max(256, (int(cmd.get("height", 1024)) // 16) * 16)
    steps = max(1, min(30, int(cmd.get("steps", 9))))
    seed_val = int(cmd.get("seed", -1))
    actual_seed = random.randint(0, 999_999_999) if seed_val < 0 else seed_val
    use_fp16 = bool(cmd.get("use_fp16", True))
    ref_image = cmd.get("ref_image") or None
    ref_strength = float(cmd.get("ref_strength", 0.35)) if ref_image else None
    preview_mode = str(cmd.get("preview_mode", "fast"))
    if preview_mode not in ("vae", "fast", "none"):
        preview_mode = "fast"

    if ref_image and not Path(ref_image).is_file():
        emit({"type": "error", "req_id": req_id, "message": f"参考底图不存在: {ref_image}"})
        return

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    trace_id = f"tr_{timestamp}_{actual_seed}"
    partial_trace_path = TRACES_DIR / f"partial_{trace_id}.trace.jsonl"

    trace = TraceRecorder(
        trace_id=trace_id,
        req_id=req_id,
        meta={
            "session_id": session_id,
            "partial_trace_path": str(partial_trace_path),
            "model_id": model_id,
            "model": f"{model_display_name} (S3-DiT)",
            "quantize_bits": quantize_bits,
            "compute_precision": "float16" if use_fp16 else "bfloat16",
            "width": width,
            "height": height,
            "steps": steps,
            "seed": actual_seed,
            "mode": "img2img" if ref_image else "txt2img",
            "ref_image": ref_image,
            "ref_strength": ref_strength,
            "preview_mode": preview_mode,
            "prompt": prompt,
            "device": str(mx.default_device()),
        },
    )

    root_id = "root"
    trace.start_span(
        span_id=root_id,
        parent_id=None,
        name="z_image.generate",
        label=f"z_image.generate ({width}×{height}, {steps}步)",
        kind="root",
        attributes={
            "architecture": "S3-DiT (30-layer + Qwen3-4B + 16ch VAE)",
            "seed": actual_seed,
            "quantize": f"{quantize_bits}-bit MLX",
            "compute_precision": "float16" if use_fp16 else "bfloat16",
            "preview_mode": preview_mode,
        },
    )

    open_spans: list[str] = [root_id]
    signal.signal(signal.SIGINT, signal.default_int_handler)

    # 追踪实时可观测摘要，用于在每一步后原子写入 partial trace，保证中途退出/强杀也能完整恢复 UI 与 Tracing
    live_state: dict = {
        "load_sec": 0.0,
        "num_valid": None,
        "max_tokens": 512,
        "token_speed_tps": None,
        "encode_cache_hit": False,
        "ttft_ms": None,
        "step_durations_ms": [],
        "total_steps": steps,
        "step_done": 0,
        "t_gen0": time.perf_counter(),
    }

    def flush_partial_trace(status_tag: str = "generating") -> None:
        try:
            active_gb_now, peak_gb_now = _mlx_mem_gb()
            now_total_ms = trace.now_ms()
            durs = live_state["step_durations_ms"]
            avg_ms = round(sum(durs) / len(durs), 1) if durs else None
            partial_summary = {
                "session_id": session_id,
                "trace_path": str(partial_trace_path),
                "status": status_tag,
                "step_done": live_state["step_done"],
                "steps": live_state["total_steps"],
                "width": width,
                "height": height,
                "seed": actual_seed,
                "quantize": quantize_bits,
                "elapsed_sec": round(time.perf_counter() - live_state["t_gen0"], 2),
                "total_ms": now_total_ms,
                "load_sec": live_state["load_sec"],
                "ttft_ms": live_state["ttft_ms"],
                "token_count": live_state["num_valid"],
                "max_tokens": live_state["max_tokens"],
                "token_speed_tps": live_state["token_speed_tps"],
                "encode_cache_hit": live_state["encode_cache_hit"],
                "avg_step_ms": avg_ms,
                "active_mem_gb": active_gb_now,
                "peak_mem_gb": peak_gb_now,
                "bottleneck": trace.compute_bottleneck(now_total_ms),
                "ref_image": ref_image,
                "ref_strength": ref_strength,
            }
            trace.save_jsonl(partial_trace_path, partial_summary)
        except Exception:
            pass

    try:
        mx.reset_peak_memory()

        # ---------- Span 1: Model Load / Cache Hit ----------
        trace.start_span(
            span_id="model_load",
            parent_id=root_id,
            name="model.load",
            label=f"model.load ({quantize_bits}-bit)",
            kind="model",
            attributes={"quantize_bits": quantize_bits, "use_fp16": use_fp16},
        )
        open_spans.append("model_load")
        model, load_sec, cache_hit = ensure_model(quantize_bits, use_fp16, req_id)
        trace.end_span(
            "model_load",
            status="ok",
            attributes={
                "cache_hit": cache_hit,
                "load_sec": load_sec,
                "weights_repo": f"mflux-community/z-image-turbo-mflux-q{quantize_bits}",
            },
        )
        open_spans.remove("model_load")

        # ---------- Optional Span 1.5: Multi-Turn Context Resolution (Carryover / Qwen3-4B Fusion) ----------
        effective_prompt = prompt
        context_mode = "direct"
        if history:
            emit(
                {
                    "type": "status",
                    "req_id": req_id,
                    "phase": "context_resolve",
                    "message": "正在结合多轮上下文解析完整画面描述...",
                }
            )
            trace.start_span(
                span_id="context_resolve",
                parent_id=root_id,
                name="llm.context_resolve",
                label="上下文解析 (Qwen3-4B)",
                kind="context",
                attributes={"history_turns": len(history), "original_prompt": prompt},
            )
            open_spans.append("context_resolve")
            effective_prompt, context_mode, ctx_toks, ctx_ms = _resolve_prompt_with_context(model, prompt, history)
            ctx_label = (
                "上下文续写 (无损沿用上文)"
                if context_mode == "carryover"
                else "上下文融合 (Qwen3-4B)"
                if context_mode == "rewrite"
                else "直接执行 (首轮)"
            )
            if "context_resolve" in trace.spans:
                trace.spans["context_resolve"]["label"] = ctx_label
            ctx_tps = round(ctx_toks / max(ctx_ms / 1000.0, 0.001), 1) if ctx_toks > 0 else None
            trace.end_span(
                "context_resolve",
                status="ok",
                attributes={
                    "context_mode": context_mode,
                    "history_turns": len(history),
                    "original_prompt": prompt,
                    "effective_prompt": effective_prompt,
                    "output_tokens": ctx_toks,
                    **({"context_speed_tps": ctx_tps} if ctx_tps is not None else {}),
                },
            )
            open_spans.remove("context_resolve")
            if ctx_toks > 0:
                mx.clear_cache()
            trace.meta["effective_prompt"] = effective_prompt
            trace.meta["context_mode"] = context_mode
            emit(
                {
                    "type": "context_resolved",
                    "req_id": req_id,
                    "session_id": session_id,
                    "context_mode": context_mode,
                    "effective_prompt": effective_prompt,
                    "duration_ms": ctx_ms,
                    "tokens": ctx_toks,
                }
            )

        # ---------- Span 2: Qwen3-4B Tokenizer ----------
        emit(
            {
                "type": "status",
                "req_id": req_id,
                "phase": "tokenizing",
                "message": "正在使用 Qwen3-4B 分词...",
            }
        )
        trace.start_span(
            span_id="tokenize",
            parent_id=root_id,
            name="tokenizer.qwen3",
            label="tokenizer.qwen3",
            kind="tokenize",
            attributes={"prompt_chars": len(effective_prompt)},
        )
        open_spans.append("tokenize")
        tok_info = _extract_tokenizer_telemetry(model, model_id, effective_prompt)
        if tok_info is not None:
            num_valid = tok_info["token_count"]
            query_token_count = tok_info["query_token_count"]
            max_tokens = tok_info["max_tokens"]
            if "tokenize" in trace.spans:
                trace.spans["tokenize"]["label"] = f"tokenizer.qwen3 ({query_token_count} 词)"
            trace.end_span(
                "tokenize",
                status="ok",
                attributes={
                    "prompt_chars": len(effective_prompt),
                    "tokenizer_family": tok_info["tokenizer_family"],
                    "tokenizer_class": tok_info["tokenizer_class"],
                    "token_count": num_valid,
                    "query_token_count": query_token_count,
                    "template_token_count": tok_info["template_token_count"],
                    "max_tokens": max_tokens,
                    "query_text": tok_info["query_text"],
                    "query_tokens": tok_info["query_tokens"],
                    "query_tokens_truncated": tok_info["query_tokens_truncated"],
                    "tokens": tok_info["tokens"],
                    "tokens_truncated": tok_info["tokens_truncated"],
                },
            )
        else:
            num_valid = 0
            query_token_count = 0
            max_tokens = 512
            trace.end_span("tokenize", status="ok", attributes={"prompt_chars": len(effective_prompt)})
        open_spans.remove("tokenize")

        # ---------- Span 3: Qwen3-4B Text Encoder ----------
        emit(
            {
                "type": "status",
                "req_id": req_id,
                "phase": "encoding",
                "message": f"正在通过 Qwen3-4B 编码 {num_valid} 个 Token...",
            }
        )
        trace.start_span(
            span_id="text_encode",
            parent_id=root_id,
            name="encoder.qwen3_4b",
            label=f"encoder.qwen3_4b ({num_valid} tok)",
            kind="encoder",
            attributes={"token_count": num_valid, "max_tokens": max_tokens},
        )
        open_spans.append("text_encode")
        t_gen0 = time.perf_counter()
        t_enc0 = time.perf_counter()

        supports_guidance = bool(model.model_config.supports_guidance)
        guidance = 0.0 if not supports_guidance else 3.5
        scheduler_name = "flow_match_euler_discrete" if supports_guidance else "linear"

        text_encodings, negative_encodings = model._encode_prompts(
            prompt=effective_prompt,
            negative_prompt=None,
            guidance=guidance,
        )
        mx.eval(text_encodings)
        enc_elapsed_sec = max(time.perf_counter() - t_enc0, 0.001)
        token_speed_tps = round(num_valid / enc_elapsed_sec, 1)
        encode_cache_hit = enc_elapsed_sec < 0.025

        te_f32 = text_encodings.astype(mx.float32)
        embed_shape = list(text_encodings.shape)
        embed_std = round(float(mx.std(te_f32).item()), 4)
        embed_norm = round(float(mx.sqrt(mx.sum(te_f32 * te_f32)).item()), 2)
        trace.end_span(
            "text_encode",
            status="ok",
            attributes={
                "token_count": num_valid,
                "max_tokens": max_tokens,
                "token_speed_tps": token_speed_tps,
                "encode_cache_hit": encode_cache_hit,
                "embedding_shape": str(embed_shape),
                "dtype": str(text_encodings.dtype),
                "embed_std": embed_std,
                "embed_l2_norm": embed_norm,
            },
        )
        open_spans.remove("text_encode")

        # ---------- Span 4: Latent Space & Sigma Schedule Init ----------
        emit(
            {
                "type": "status",
                "req_id": req_id,
                "phase": "latent_init",
                "message": "正在构建 16 通道潜空间张量与 Sigma 调度曲线...",
            }
        )
        trace.start_span(
            span_id="latent_init",
            parent_id=root_id,
            name="latent.init",
            label="latent.init (Step 0)",
            kind="latent",
            attributes={"mode": "img2img" if ref_image else "txt2img", "seed": actual_seed},
        )
        open_spans.append("latent_init")

        config = Config(
            width=width,
            height=height,
            guidance=guidance,
            scheduler=scheduler_name,
            image_path=ref_image,
            image_strength=ref_strength,
            model_config=model.model_config,
            num_inference_steps=steps,
        )
        latents = LatentCreator.create_for_txt2img_or_img2img(
            seed=actual_seed,
            width=config.width,
            height=config.height,
            img2img=Img2Img(
                vae=model.vae,
                latent_creator=ZImageLatentCreator,
                image_path=config.image_path,
                sigmas=config.scheduler.sigmas,
                init_time_step=config.init_time_step,
                tiling_config=model.tiling_config,
            ),
        )
        mx.eval(latents)
        sigmas_list = [round(float(s), 4) for s in config.scheduler.sigmas.tolist()]
        lat_f32 = latents.astype(mx.float32)
        init_mean = round(float(mx.mean(lat_f32).item()), 4)
        init_std = round(float(mx.std(lat_f32).item()), 4)
        patch_tokens = (config.width // 16) * (config.height // 16)

        step0_preview = None
        if preview_mode != "none":
            step0_preview = _fast_latent_preview(latents, config.width, config.height)

        trace.end_span(
            "latent_init",
            status="ok",
            attributes={
                "latent_shape": str(list(latents.shape)),
                "patch_tokens": patch_tokens,
                "dtype": str(latents.dtype),
                "scheduler": scheduler_name,
                "init_time_step": int(config.init_time_step),
                "sigma_schedule": sigmas_list,
                "latent_mean": init_mean,
                "latent_std": init_std,
            },
            preview_b64=step0_preview,
        )
        open_spans.remove("latent_init")

        # ---------- Span 5: S3-DiT Diffusion Denoising Loop ----------
        time_steps_list = list(config.time_steps)
        total_steps = max(1, len(time_steps_list))

        trace.start_span(
            span_id="denoise_loop",
            parent_id=root_id,
            name="diffusion.denoise_loop",
            label=f"diffusion.denoise_loop ({total_steps} 步)",
            kind="loop",
            attributes={
                "total_steps": total_steps,
                "patch_tokens": patch_tokens,
                "transformer": "S3-DiT (30 layers, 6.15B)",
                "preview_mode": preview_mode,
            },
        )
        open_spans.append("denoise_loop")

        emit(
            {
                "type": "progress",
                "req_id": req_id,
                "step": 0,
                "total_steps": total_steps,
                "percent": 4,
                "elapsed": round(time.perf_counter() - t_gen0, 1),
                "sigma": sigmas_list[config.init_time_step] if sigmas_list else 1.0,
                "token_count": num_valid,
                "max_tokens": max_tokens,
                "token_speed_tps": token_speed_tps,
                "partial_trace_path": str(partial_trace_path),
                "preview_b64": step0_preview,
                "message": f"初始潜空间就绪 (0 / {total_steps})，开始 S3-DiT 推理...",
            }
        )
        live_state.update(
            {
                "load_sec": load_sec,
                "num_valid": num_valid,
                "max_tokens": max_tokens,
                "token_speed_tps": token_speed_tps,
                "encode_cache_hit": encode_cache_hit,
                "total_steps": total_steps,
                "step_done": 0,
                "t_gen0": t_gen0,
            }
        )
        flush_partial_trace("generating")

        predict = model._predict(model.transformer, compile_predict=not model.ssd_stream)
        step_durations_ms: list[float] = []
        ttft_ms: float | None = None

        for step_idx, t in enumerate(time_steps_list, start=1):
            sigma_val = round(float(config.scheduler.sigmas[t].item()), 4)
            sigma_next = round(float(config.scheduler.sigmas[t + 1].item()), 4)
            dt_val = round(sigma_next - sigma_val, 4)
            timestep_val = round(1.0 - sigma_val, 4)

            step_span_id = f"step_{step_idx}"
            dit_span_id = f"step_{step_idx}_dit"
            sched_span_id = f"step_{step_idx}_sched"
            prev_span_id = f"step_{step_idx}_preview"

            trace.start_span(
                span_id=step_span_id,
                parent_id="denoise_loop",
                name=f"dit.step_{step_idx}",
                label=f"Step {step_idx}/{total_steps} σ={sigma_val:.3f}",
                kind="dit_step",
                attributes={
                    "step": step_idx,
                    "total_steps": total_steps,
                    "sigma_t": sigma_val,
                    "sigma_next": sigma_next,
                    "dt": dt_val,
                    "timestep": timestep_val,
                },
            )
            open_spans.append(step_span_id)

            # 5.i.a: S3-DiT Forward
            trace.start_span(
                span_id=dit_span_id,
                parent_id=step_span_id,
                name="transformer.s3_dit_forward",
                label=f"S3-DiT 前向 (t={timestep_val:.3f})",
                kind="transformer",
                attributes={"sigma_t": sigma_val, "timestep": timestep_val, "patch_tokens": patch_tokens},
            )
            open_spans.append(dit_span_id)

            sigma_t = config.scheduler.sigmas[t].reshape((1,))
            timestep_arr = mx.ones_like(sigma_t) - sigma_t
            t_dit0 = time.perf_counter()
            noise = predict(
                latents=latents,
                timestep=timestep_arr,
                sigmas=config.scheduler.sigmas,
                text_encodings=text_encodings,
                negative_encodings=negative_encodings,
                guidance=config.guidance,
            )
            mx.eval(noise)
            dit_sec = max(time.perf_counter() - t_dit0, 0.001)
            dit_patch_tps = round((patch_tokens + num_valid) / dit_sec, 1)

            noise_f32 = noise.astype(mx.float32)
            noise_std = round(float(mx.std(noise_f32).item()), 4)
            noise_rms = round(float(mx.sqrt(mx.mean(noise_f32 * noise_f32)).item()), 4)
            trace.end_span(
                dit_span_id,
                status="ok",
                attributes={
                    "noise_shape": str(list(noise.shape)),
                    "noise_std": noise_std,
                    "noise_rms": noise_rms,
                    "dit_token_speed_tps": dit_patch_tps,
                },
            )
            open_spans.remove(dit_span_id)

            # 5.i.b: Flow Euler Step + x0 Clean Estimate
            trace.start_span(
                span_id=sched_span_id,
                parent_id=step_span_id,
                name="scheduler.flow_euler_step",
                label="Flow Euler",
                kind="scheduler",
                attributes={"dt": dt_val},
            )
            open_spans.append(sched_span_id)

            x0_pred = latents - noise.astype(latents.dtype) * config.scheduler.sigmas[t].astype(latents.dtype)
            prev_latents = latents
            latents = config.scheduler.step(noise=noise, timestep=t, latents=latents)
            mx.eval(latents, x0_pred)

            diff_f32 = latents.astype(mx.float32) - prev_latents.astype(mx.float32)
            delta_rms = round(float(mx.sqrt(mx.mean(diff_f32 * diff_f32)).item()), 4)
            lat_std_now = round(float(mx.std(latents.astype(mx.float32)).item()), 4)
            trace.end_span(
                sched_span_id,
                status="ok",
                attributes={"delta_rms": delta_rms, "latent_std": lat_std_now},
            )
            open_spans.remove(sched_span_id)

            # 5.i.c: x0 Preview Decode
            step_preview_b64 = None
            if preview_mode != "none":
                trace.start_span(
                    span_id=prev_span_id,
                    parent_id=step_span_id,
                    name="preview.x0_decode",
                    label="x0 高清 VAE 预览" if preview_mode == "vae" else "x0 潜空间预览",
                    kind="preview",
                    attributes={"preview_mode": preview_mode},
                )
                open_spans.append(prev_span_id)
                if preview_mode == "vae":
                    step_preview_b64 = _vae_latent_preview(model, x0_pred, config, effective_prompt, actual_seed)
                else:
                    step_preview_b64 = _fast_latent_preview(x0_pred, config.width, config.height)
                trace.end_span(prev_span_id, status="ok", preview_b64=step_preview_b64)
                open_spans.remove(prev_span_id)

            # 记录 TTFT（首步出图 / 首帧视觉可用耗时）
            if step_idx == 1:
                ttft_ms = trace.now_ms()

            step_sp = trace.end_span(
                step_span_id,
                status="ok",
                attributes={
                    "noise_rms": noise_rms,
                    "delta_rms": delta_rms,
                    "latent_std": lat_std_now,
                    "dit_token_speed_tps": dit_patch_tps,
                    **({"ttft_ms": ttft_ms} if step_idx == 1 else {}),
                },
                preview_b64=step_preview_b64,
            )
            open_spans.remove(step_span_id)
            if step_sp and step_sp["duration_ms"] is not None:
                step_durations_ms.append(step_sp["duration_ms"])

            live_state["ttft_ms"] = ttft_ms
            live_state["step_durations_ms"] = step_durations_ms
            live_state["step_done"] = step_idx
            flush_partial_trace("generating")

            active_gb_step, peak_gb_step = _mlx_mem_gb()
            elapsed = round(time.perf_counter() - t_gen0, 1)
            pct = min(94, int(round((step_idx / total_steps) * 88)) + 5)
            emit(
                {
                    "type": "progress",
                    "req_id": req_id,
                    "step": step_idx,
                    "total_steps": total_steps,
                    "percent": pct,
                    "elapsed": elapsed,
                    "sigma": sigma_next,
                    "delta_rms": delta_rms,
                    "ttft_ms": ttft_ms,
                    "token_count": num_valid,
                    "max_tokens": max_tokens,
                    "token_speed_tps": token_speed_tps,
                    "active_mem_gb": active_gb_step,
                    "peak_mem_gb": peak_gb_step,
                    "partial_trace_path": str(partial_trace_path),
                    "preview_b64": step_preview_b64,
                    "message": f"Step {step_idx} / {total_steps}（σ={sigma_val:.3f} → {sigma_next:.3f}，已耗时 {elapsed}s）",
                }
            )

        del predict
        avg_step_ms = round(sum(step_durations_ms) / len(step_durations_ms), 1) if step_durations_ms else 0.0
        trace.end_span(
            "denoise_loop",
            status="ok",
            attributes={"avg_step_ms": avg_step_ms, "steps_completed": total_steps},
        )
        open_spans.remove("denoise_loop")

        # ---------- Span 6: Final 16-channel VAE Pixel Decode ----------
        emit(
            {
                "type": "progress",
                "req_id": req_id,
                "step": total_steps,
                "total_steps": total_steps,
                "percent": 96,
                "elapsed": round(time.perf_counter() - t_gen0, 1),
                "ttft_ms": ttft_ms,
                "message": "采样完成，正在执行 16 通道 VAE 像素解码...",
            }
        )
        trace.start_span(
            span_id="vae_decode",
            parent_id=root_id,
            name="vae.decode_final",
            label="VAE 像素解码",
            kind="vae",
            attributes={"input_latent_shape": str(list(latents.shape))},
        )
        open_spans.append("vae_decode")
        decoded = model._decode_latents(
            latents=latents,
            config=config,
            prompt=effective_prompt,
            seed=actual_seed,
            pid_decode=False,
            degrade_sigma=0.0,
        )
        mx.eval(decoded)
        trace.end_span(
            "vae_decode",
            status="ok",
            attributes={
                "output_rgb_shape": str(list(decoded.shape)),
                "vae_tiling": bool(model.tiling_config is not None),
            },
        )
        open_spans.remove("vae_decode")

        # ---------- Span 7: Save PNG + Export Trace JSONL ----------
        trace.start_span(
            span_id="io_save",
            parent_id=root_id,
            name="io.save_png",
            label="PNG 落盘与 Trace 保存",
            kind="io",
        )
        open_spans.append("io_save")

        gen_sec = round(time.perf_counter() - t_gen0, 2)
        result = ImageUtil.to_image(
            decoded_latents=decoded,
            config=config,
            seed=actual_seed,
            prompt=effective_prompt,
            quantization=model.bits,
            lora_paths=model.lora_paths,
            lora_scales=model.lora_scales,
            image_path=config.image_path,
            image_strength=config.image_strength,
            generation_time=gen_sec,
            negative_prompt=None,
            pid_decode=False,
            pid_degrade_sigma=0.0,
            generation_parameters=model._generation_parameters(),
        )

        filename = f"corse_{timestamp}_seed{actual_seed}.png"
        out_path = OUTPUTS_DIR / filename
        result.save(path=out_path, export_json_metadata=False, overwrite=True)

        final_preview_b64 = _pil_to_jpeg_data_uri(result.image, max_side=480, quality=80)
        active_gb, peak_gb = _mlx_mem_gb()
        file_mb = round(out_path.stat().st_size / (1024**2), 2)
        trace_path = TRACES_DIR / f"{out_path.stem}.trace.jsonl"

        trace.end_span(
            "io_save",
            status="ok",
            attributes={
                "output_path": str(out_path),
                "trace_path": str(trace_path),
                "file_size_mb": file_mb,
            },
            preview_b64=final_preview_b64,
        )
        open_spans.remove("io_save")

        total_ms = trace.now_ms()
        bottleneck = trace.compute_bottleneck(total_ms)

        trace.end_span(
            root_id,
            status="ok",
            attributes={
                "elapsed_sec": gen_sec,
                "load_sec": load_sec,
                "ttft_ms": ttft_ms,
                "token_count": num_valid,
                "max_tokens": max_tokens,
                "token_speed_tps": token_speed_tps,
                "encode_cache_hit": encode_cache_hit,
                "avg_step_ms": avg_step_ms,
                "active_mem_gb": active_gb,
                "peak_mem_gb": peak_gb,
                "bottleneck": bottleneck,
            },
            preview_b64=final_preview_b64,
        )
        open_spans.remove(root_id)

        summary = {
            "session_id": session_id,
            "image_path": str(out_path),
            "trace_path": str(trace_path),
            "filename": filename,
            "width": width,
            "height": height,
            "steps": total_steps,
            "seed": actual_seed,
            "quantize": quantize_bits,
            "elapsed_sec": gen_sec,
            "total_ms": total_ms,
            "load_sec": load_sec,
            "model_cache_hit": cache_hit,
            "ttft_ms": ttft_ms,
            "tokenizer_family": "Qwen3-4B",
            "token_count": num_valid,
            "query_token_count": query_token_count,
            "max_tokens": max_tokens,
            "token_speed_tps": token_speed_tps,
            "encode_cache_hit": encode_cache_hit,
            "avg_step_ms": avg_step_ms,
            "active_mem_gb": active_gb,
            "peak_mem_gb": peak_gb,
            "file_size_mb": file_mb,
            "bottleneck": bottleneck,
            "ref_image": ref_image,
            "ref_strength": ref_strength,
        }
        trace.save_jsonl(trace_path, summary)
        try:
            if partial_trace_path.exists():
                partial_trace_path.unlink()
        except OSError:
            pass
        mx.clear_cache()

        done_ev = {
            "type": "done",
            "req_id": req_id,
            "session_id": session_id,
            "model_id": model_id,
            "model_name": model_display_name,
            "trace_id": trace_id,
            "trace_path": str(trace_path),
            "image_path": str(out_path),
            "filename": filename,
            "prompt": prompt,
            "effective_prompt": effective_prompt,
            "context_mode": context_mode,
            "width": width,
            "height": height,
            "steps": total_steps,
            "seed": actual_seed,
            "quantize": quantize_bits,
            "use_fp16": use_fp16,
            "elapsed_sec": gen_sec,
            "total_ms": total_ms,
            "load_sec": load_sec,
            "model_cache_hit": cache_hit,
            "ttft_ms": ttft_ms,
            "tokenizer_family": "Qwen3-4B",
            "token_count": num_valid,
            "query_token_count": query_token_count,
            "max_tokens": max_tokens,
            "token_speed_tps": token_speed_tps,
            "encode_cache_hit": encode_cache_hit,
            "avg_step_ms": avg_step_ms,
            "active_mem_gb": active_gb,
            "peak_mem_gb": peak_gb,
            "file_size_mb": file_mb,
            "bottleneck": bottleneck,
            "ref_image": ref_image,
            "ref_strength": ref_strength,
        }
        if emit_done:
            emit(done_ev)
        return done_ev
    except (StopImageGenerationException, KeyboardInterrupt):
        _LAST_STOP_KIND = "cancelled"
        _LAST_STOP_MSG = "已停止当前生成"
        for sid in reversed(open_spans):
            trace.end_span(sid, status="cancelled")
        flush_partial_trace("cancelled")
        mx.clear_cache()
        emit(
            {
                "type": "cancelled",
                "req_id": req_id,
                "trace_id": trace_id,
                "partial_trace_path": str(partial_trace_path),
                "message": "已停止当前生成（已保留当前步骤快照与 Tracing）",
            }
        )
        return None
    except Exception as exc:  # noqa: BLE001
        _LAST_STOP_KIND = "error"
        _LAST_STOP_MSG = str(exc)
        for sid in reversed(open_spans):
            trace.end_span(sid, status="error", attributes={"error": str(exc)})
        flush_partial_trace("error")
        mx.clear_cache()
        tb = traceback.format_exc()
        sys.stderr.write(tb + "\n")
        emit(
            {
                "type": "error",
                "req_id": req_id,
                "trace_id": trace_id,
                "partial_trace_path": str(partial_trace_path),
                "message": f"生图出错: {exc}",
            }
        )
        return None
    finally:
        signal.signal(signal.SIGINT, signal.SIG_IGN)


_EXTRA_FILE_PREFIX = {
    "flux3-image-klein": "flux3",
    "qwen-image-2.1-turbo": "qwen21",
    "flux2-klein-4b": "flux2",
    "flux2-klein-9b": "flux2_9b",
    "krea-2": "krea2",
    "iris-3b-turbo": "iris3b",
    "ideogram-4.6-dev": "ideogram46",
    "ming-image-design": "ming",
    "ernie-image-turbo": "ernie",
    "moss-image-sft": "moss",
    "anima-turbo": "anima",
    "anima-aesthetic": "anima_aes",
    "flux1-kontext-dev": "kontext",
    "fibo-2.0-edit-turbo": "fibo2edit",
}


def _generic_vae_preview(model, latent_creator, latents: mx.array, config: Config, prompt: str, seed: int) -> str | None:
    if latent_creator is None:
        return None
    try:
        unpacked = latent_creator.unpack_latents(latents=latents, height=config.height, width=config.width)
        vae = getattr(model, "vae", None)
        if vae is None:
            return None
        vae_ch = getattr(vae, "latent_channels", 32)
        if hasattr(vae, "decode_packed_latents") and unpacked.ndim >= 2 and unpacked.shape[1] > vae_ch:
            decoded = vae.decode_packed_latents(unpacked)
        else:
            decoded = vae.decode(unpacked)
        mx.eval(decoded)
        pil_img = ImageUtil.to_image(
            decoded_latents=decoded,
            config=config,
            seed=seed,
            prompt=prompt,
            quantization=getattr(model, "bits", None),
            generation_time=0.0,
        ).image
        return _pil_to_jpeg_data_uri(pil_img, max_side=448, quality=74)
    except Exception:
        return None


class _MultiModelTraceCallback(BeforeLoopCallback, InLoopCallback, AfterLoopCallback):
    def __init__(
        self,
        trace,
        req_id,
        model_id,
        model_name,
        model,
        latent_creator,
        preview_mode,
        open_spans,
        t_gen0,
        token_count: int | None = None,
        max_tokens: int | None = None,
    ):
        self.trace = trace
        self.req_id = req_id
        self.model_id = model_id
        self.model_name = model_name
        self.model = model
        self.latent_creator = latent_creator
        self.preview_mode = preview_mode
        self.open_spans = open_spans
        self.t_gen0 = t_gen0
        self.token_count = token_count
        self.max_tokens = max_tokens
        self.token_speed_tps: float | None = None
        self.encode_cache_hit: bool = False
        self.step_count = 0
        self.total_steps = 8
        self.current_step_span: str | None = None
        self.step_durations_ms: list[float] = []
        self.ttft_ms: float | None = None
        self.prev_latents: mx.array | None = None

    def call_before_loop(self, seed, prompt, latents, config, **kwargs) -> None:
        if "prompt_encode" in self.open_spans:
            enc_sp = self.trace.spans.get("prompt_encode")
            enc_ms = max(1.0, self.trace.now_ms() - (enc_sp["start_ms"] if enc_sp else 0.0))
            enc_attrs = {"latent_shape": str(list(latents.shape))}
            if self.token_count and self.token_count > 0:
                self.token_speed_tps = round(self.token_count / max(enc_ms / 1000.0, 0.001), 1)
                self.encode_cache_hit = enc_ms < 25.0
                enc_attrs["token_count"] = self.token_count
                if self.max_tokens:
                    enc_attrs["max_tokens"] = self.max_tokens
                enc_attrs["token_speed_tps"] = self.token_speed_tps
                enc_attrs["encode_cache_hit"] = self.encode_cache_hit
            self.trace.end_span("prompt_encode", status="ok", attributes=enc_attrs)
            self.open_spans.remove("prompt_encode")
        init_step = getattr(config, "init_time_step", 0) or 0
        self.total_steps = max(1, int(config.num_inference_steps) - int(init_step))
        self.step_count = 0
        self.prev_latents = latents
        self.trace.start_span("denoise_loop", "root", "diffusion.denoise_loop", "loop", f"扩散去噪 ({self.total_steps}步)", {"total_steps": self.total_steps})
        self.open_spans.append("denoise_loop")
        self.current_step_span = "step_1"
        self.trace.start_span("step_1", "denoise_loop", "dit.step_1", "dit_step", f"Step 1/{self.total_steps}", {"step": 1, "total_steps": self.total_steps})
        self.open_spans.append("step_1")
        emit({"type": "progress", "req_id": self.req_id, "model_id": self.model_id, "step": 0, "total_steps": self.total_steps, "percent": 8, "elapsed": round(time.perf_counter() - self.t_gen0, 1), "message": f"[{self.model_name}] 开始扩散采样 (0/{self.total_steps})..."})

    def call_in_loop(self, t, seed, prompt, latents, config, time_steps, denoised=None, **kwargs) -> None:
        self.step_count += 1
        sid = self.current_step_span or f"step_{self.step_count}"
        if self.step_count == 1:
            self.ttft_ms = self.trace.now_ms()
        delta_rms = None
        if self.prev_latents is not None and self.prev_latents.shape == latents.shape:
            try:
                diff = latents.astype(mx.float32) - self.prev_latents.astype(mx.float32)
                delta_rms = round(float(mx.sqrt(mx.mean(diff * diff)).item()), 4)
            except Exception:
                pass
        self.prev_latents = latents
        step_preview = None
        if self.preview_mode == "vae":
            step_preview = _generic_vae_preview(self.model, self.latent_creator, denoised if denoised is not None else latents, config, prompt, seed)
        sp = self.trace.end_span(sid, status="ok", attributes={"step": self.step_count, "delta_rms": delta_rms}, preview_b64=step_preview)
        if sid in self.open_spans:
            self.open_spans.remove(sid)
        if sp and sp["duration_ms"] is not None:
            self.step_durations_ms.append(sp["duration_ms"])
        active_gb, peak_gb = _mlx_mem_gb()
        elapsed = round(time.perf_counter() - self.t_gen0, 1)
        pct = min(94, int(round((self.step_count / self.total_steps) * 86)) + 8)
        emit({
            "type": "progress",
            "req_id": self.req_id,
            "model_id": self.model_id,
            "step": self.step_count,
            "total_steps": self.total_steps,
            "percent": pct,
            "elapsed": elapsed,
            "ttft_ms": self.ttft_ms,
            "active_mem_gb": active_gb,
            "peak_mem_gb": peak_gb,
            "preview_b64": step_preview,
            "message": f"[{self.model_name}] Step {self.step_count}/{self.total_steps}（已耗时 {elapsed}s）",
        })
        if self.step_count < self.total_steps:
            nxt = self.step_count + 1
            self.current_step_span = f"step_{nxt}"
            self.trace.start_span(self.current_step_span, "denoise_loop", f"dit.step_{nxt}", "dit_step", f"Step {nxt}/{self.total_steps}", {"step": nxt, "total_steps": self.total_steps})
            self.open_spans.append(self.current_step_span)
        else:
            self.current_step_span = None

    def call_after_loop(self, seed, prompt, latents, config, **kwargs) -> None:
        avg_ms = round(sum(self.step_durations_ms) / len(self.step_durations_ms), 1) if self.step_durations_ms else 0.0
        if "denoise_loop" in self.open_spans:
            self.trace.end_span("denoise_loop", status="ok", attributes={"avg_step_ms": avg_ms, "steps_completed": self.step_count})
            self.open_spans.remove("denoise_loop")
        self.trace.start_span("vae_decode", "root", "vae.decode_final", "vae", "VAE 像素解码")
        self.open_spans.append("vae_decode")
        emit({"type": "progress", "req_id": self.req_id, "model_id": self.model_id, "step": self.total_steps, "total_steps": self.total_steps, "percent": 96, "elapsed": round(time.perf_counter() - self.t_gen0, 1), "message": f"[{self.model_name}] 采样完成，正在 VAE 解码..."})


def handle_extra_model_generate(cmd: dict, emit_done: bool = True) -> dict | None:
    global _LAST_STOP_KIND, _LAST_STOP_MSG
    req_id = str(cmd.get("req_id", "1"))
    session_id = str(cmd.get("session_id", ""))
    model_id = str(cmd.get("model_id", "flux3-image-klein"))
    meta = CATALOG_BY_ID.get(model_id)
    if not meta or meta["category"] != "image":
        emit({"type": "error", "req_id": req_id, "message": f"不支持的生图模型: {model_id}"})
        return None

    prompt = str(cmd.get("prompt", "")).strip()
    history = cmd.get("history") or []
    if not prompt:
        emit({"type": "error", "req_id": req_id, "message": "提示词不能为空"})
        return None

    effective_prompt, context_mode, _, _ = _resolve_prompt_with_context(None, prompt, history)
    if context_mode != "direct":
        emit(
            {
                "type": "context_resolved",
                "req_id": req_id,
                "session_id": session_id,
                "context_mode": context_mode,
                "effective_prompt": effective_prompt,
                "duration_ms": 0.0,
                "tokens": 0,
            }
        )

    width = max(256, (int(cmd.get("width", 1024)) // 16) * 16)
    height = max(256, (int(cmd.get("height", 1024)) // 16) * 16)
    raw_steps = cmd.get("steps")
    steps = int(raw_steps) if (raw_steps is not None and int(raw_steps) > 0) else int(meta["default_steps"])
    steps = max(1, min(40, steps))
    seed_val = int(cmd.get("seed", -1))
    actual_seed = random.randint(0, 999_999_999) if seed_val < 0 else seed_val
    use_fp16 = bool(cmd.get("use_fp16", True))
    ref_image = cmd.get("ref_image") or None
    ref_strength = float(cmd.get("ref_strength", 0.35)) if ref_image else None
    preview_mode = str(cmd.get("preview_mode", "fast"))
    if preview_mode not in ("vae", "fast", "none"):
        preview_mode = "fast"

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    prefix = _EXTRA_FILE_PREFIX.get(model_id, "corse")
    trace_id = f"tr_{prefix}_{timestamp}_{actual_seed}"
    partial_trace_path = TRACES_DIR / f"partial_{trace_id}.trace.jsonl"

    trace = TraceRecorder(
        trace_id=trace_id,
        req_id=req_id,
        meta={
            "session_id": session_id,
            "partial_trace_path": str(partial_trace_path),
            "model_id": model_id,
            "model": meta["name"],
            "vendor": meta["vendor"],
            "quantize_label": meta["quant_label"],
            "width": width,
            "height": height,
            "steps": steps,
            "seed": actual_seed,
            "mode": "img2img" if ref_image else "txt2img",
            "ref_image": ref_image,
            "ref_strength": ref_strength,
            "prompt": prompt,
            "device": str(mx.default_device()),
        },
    )
    root_id = "root"
    trace.start_span(root_id, None, f"{prefix}.generate", "root", f"{meta['name']} ({width}×{height}, {steps}步)", {"model_id": model_id, "seed": actual_seed})
    open_spans: list[str] = [root_id]
    signal.signal(signal.SIGINT, signal.default_int_handler)

    try:
        mx.reset_peak_memory()
        trace.start_span("model_load", root_id, "model.load", "model", f"加载 {meta['name']}")
        open_spans.append("model_load")
        model, load_sec, cache_hit = ensure_extra_model(model_id, use_fp16, req_id)
        trace.end_span("model_load", status="ok", attributes={"cache_hit": cache_hit, "load_sec": load_sec, "repo": meta["repo_id"]})
        open_spans.remove("model_load")

        # 采集千问系分词器（Qwen3-VL / Qwen3）逐词 Token + 词表 ID 编号与 Query 断词边界
        tok_span_name, tok_family = _TOKENIZER_META_BY_MODEL.get(model_id, ("tokenizer.qwen", "Qwen3"))
        trace.start_span("tokenize", root_id, tok_span_name, "tokenize", tok_span_name, {"prompt_chars": len(effective_prompt)})
        open_spans.append("tokenize")
        tok_info = _extract_tokenizer_telemetry(model, model_id, effective_prompt)
        tok_num_valid = None
        tok_query_count = None
        tok_max_len = None
        if tok_info is not None:
            tok_num_valid = tok_info["token_count"]
            tok_query_count = tok_info["query_token_count"]
            tok_max_len = tok_info["max_tokens"]
            tok_family = tok_info["tokenizer_family"]
            if "tokenize" in trace.spans:
                trace.spans["tokenize"]["label"] = f"{tok_info['span_name']} ({tok_query_count} 词)"
            trace.end_span(
                "tokenize",
                status="ok",
                attributes={
                    "prompt_chars": len(effective_prompt),
                    "tokenizer_family": tok_family,
                    "tokenizer_class": tok_info["tokenizer_class"],
                    "token_count": tok_num_valid,
                    "query_token_count": tok_query_count,
                    "template_token_count": tok_info["template_token_count"],
                    "max_tokens": tok_max_len,
                    "query_text": tok_info["query_text"],
                    "query_tokens": tok_info["query_tokens"],
                    "query_tokens_truncated": tok_info["query_tokens_truncated"],
                    "tokens": tok_info["tokens"],
                    "tokens_truncated": tok_info["tokens_truncated"],
                },
            )
        else:
            trace.end_span("tokenize", status="ok", attributes={"prompt_chars": len(effective_prompt)})
        open_spans.remove("tokenize")

        t_gen0 = time.perf_counter()
        enc_label = (
            f"{tok_family} 文本编码 ({tok_num_valid} tok)"
            if tok_num_valid
            else f"{meta['name']} 文本编码与潜空间初始化"
        )
        trace.start_span("prompt_encode", root_id, "encoder.prompt_init", "encoder", enc_label)
        open_spans.append("prompt_encode")

        lc_map = {
            "flux3-image-klein": Flux3LatentCreator,
            "qwen-image-2.1-turbo": Qwen21LatentCreator,
            "flux2-klein-4b": Flux2LatentCreator,
            "flux2-klein-9b": Flux2LatentCreator,
            "krea-2": Krea2LatentCreator,
        }
        cb = _MultiModelTraceCallback(
            trace,
            req_id,
            model_id,
            meta["name"],
            model,
            lc_map.get(model_id),
            preview_mode,
            open_spans,
            t_gen0,
            token_count=tok_num_valid,
            max_tokens=tok_max_len,
        )
        if hasattr(model, "callbacks"):
            model.callbacks.before_loop.clear()
            model.callbacks.in_loop.clear()
            model.callbacks.after_loop.clear()
            model.callbacks.interrupt.clear()
            model.callbacks.register(cb)

        kwargs = {"seed": actual_seed, "prompt": effective_prompt, "num_inference_steps": steps, "height": height, "width": width}
        if model_id in ("flux2-klein-4b", "flux2-klein-9b", "qwen-image-2.1-turbo", "krea-2", "ernie-image-turbo"):
            kwargs["guidance"] = 1.0
            if ref_image and Path(ref_image).is_file():
                kwargs["image_path"] = ref_image
                kwargs["image_strength"] = ref_strength
        elif model_id == "ming-image-design":
            kwargs["guidance"] = 1.0
        elif model_id == "moss-image-sft":
            kwargs["guidance"] = 3.0
        elif model_id == "flux1-kontext-dev":
            kwargs["guidance"] = 4.0
            if ref_image and Path(ref_image).is_file():
                kwargs["image_path"] = ref_image
                kwargs["image_strength"] = ref_strength
        elif model_id == "fibo-2.0-edit-turbo":
            if not (ref_image and Path(ref_image).is_file()):
                raise RuntimeError("FIBO 2.0 Edit Turbo 为指令改图模型，请先挂载一张参考图片（点击输入框左下角 + 或在任意成图上点「引用修改」）再发送修改指令。")
            kwargs["image_paths"] = [ref_image]

        result = model.generate_image(**kwargs)
        if "vae_decode" in open_spans:
            trace.end_span("vae_decode", status="ok", attributes={"resolution": f"{width}x{height}"})
            open_spans.remove("vae_decode")

        trace.start_span("io_save", root_id, "io.save_png", "io", "PNG 落盘与 Trace 保存")
        open_spans.append("io_save")
        gen_sec = round(time.perf_counter() - t_gen0, 2)
        filename = f"{prefix}_{timestamp}_seed{actual_seed}.png"
        out_path = OUTPUTS_DIR / filename
        result.save(path=out_path, export_json_metadata=False, overwrite=True)

        final_preview_b64 = _pil_to_jpeg_data_uri(result.image, max_side=480, quality=80)
        active_gb, peak_gb = _mlx_mem_gb()
        file_mb = round(out_path.stat().st_size / (1024**2), 2)
        trace_path = TRACES_DIR / f"{out_path.stem}.trace.jsonl"
        avg_step_ms = round(sum(cb.step_durations_ms) / len(cb.step_durations_ms), 1) if cb.step_durations_ms else 0.0

        trace.end_span("io_save", status="ok", attributes={"output_path": str(out_path), "file_size_mb": file_mb}, preview_b64=final_preview_b64)
        open_spans.remove("io_save")

        total_ms = trace.now_ms()
        bottleneck = trace.compute_bottleneck(total_ms)
        trace.end_span(root_id, status="ok", attributes={"elapsed_sec": gen_sec, "ttft_ms": cb.ttft_ms, "peak_mem_gb": peak_gb, "avg_step_ms": avg_step_ms}, preview_b64=final_preview_b64)
        open_spans.remove(root_id)

        done_ev = {
            "type": "done",
            "req_id": req_id,
            "session_id": session_id,
            "model_id": model_id,
            "model_name": meta["name"],
            "vendor": meta["vendor"],
            "trace_id": trace_id,
            "trace_path": str(trace_path),
            "image_path": str(out_path),
            "filename": filename,
            "prompt": prompt,
            "effective_prompt": effective_prompt,
            "context_mode": context_mode,
            "width": width,
            "height": height,
            "steps": cb.total_steps,
            "seed": actual_seed,
            "quantize": int(meta.get("quantize") or 4),
            "elapsed_sec": gen_sec,
            "total_ms": total_ms,
            "load_sec": load_sec,
            "model_cache_hit": cache_hit,
            "ttft_ms": cb.ttft_ms,
            "tokenizer_family": tok_family,
            "token_count": tok_num_valid,
            "query_token_count": tok_query_count,
            "max_tokens": tok_max_len,
            "token_speed_tps": cb.token_speed_tps,
            "encode_cache_hit": cb.encode_cache_hit,
            "avg_step_ms": avg_step_ms,
            "active_mem_gb": active_gb,
            "peak_mem_gb": peak_gb,
            "file_size_mb": file_mb,
            "bottleneck": bottleneck,
            "ref_image": ref_image,
            "ref_strength": ref_strength,
        }
        trace.save_jsonl(trace_path, done_ev)
        mx.clear_cache()
        if emit_done:
            emit(done_ev)
        return done_ev
    except (StopImageGenerationException, KeyboardInterrupt):
        _LAST_STOP_KIND = "cancelled"
        _LAST_STOP_MSG = f"[{meta['name']}] 已停止当前生成"
        for sid in reversed(open_spans):
            trace.end_span(sid, status="cancelled")
        try:
            active_gb_now, peak_gb_now = _mlx_mem_gb()
            now_total_ms = trace.now_ms()
            trace.save_jsonl(
                partial_trace_path,
                {
                    "session_id": session_id,
                    "trace_path": str(partial_trace_path),
                    "model_id": model_id,
                    "model_name": meta["name"],
                    "status": "cancelled",
                    "width": width,
                    "height": height,
                    "steps": steps,
                    "seed": actual_seed,
                    "total_ms": now_total_ms,
                    "active_mem_gb": active_gb_now,
                    "peak_mem_gb": peak_gb_now,
                    "bottleneck": trace.compute_bottleneck(now_total_ms),
                },
            )
            saved_partial = str(partial_trace_path)
        except Exception:
            saved_partial = None
        mx.clear_cache()
        emit(
            {
                "type": "cancelled",
                "req_id": req_id,
                "model_id": model_id,
                "trace_id": trace_id,
                "partial_trace_path": saved_partial,
                "message": f"[{meta['name']}] 已停止当前生成（已保留当前步骤快照与 Tracing）",
            }
        )
        return None
    except Exception as exc:  # noqa: BLE001
        _LAST_STOP_KIND = "error"
        _LAST_STOP_MSG = str(exc)
        for sid in reversed(open_spans):
            trace.end_span(sid, status="error", attributes={"error": str(exc)})
        mx.clear_cache()
        sys.stderr.write(traceback.format_exc() + "\n")
        emit({"type": "error", "req_id": req_id, "model_id": model_id, "trace_id": trace_id, "message": f"[{meta['name']}] 出错: {exc}"})
        return None
    finally:
        signal.signal(signal.SIGINT, signal.SIG_IGN)


def handle_arena_generate(cmd: dict) -> None:
    req_id = str(cmd.get("req_id", "arena_1"))
    models = cmd.get("models") or []
    prompt = str(cmd.get("prompt", "")).strip()
    if not prompt or not models:
        emit({"type": "error", "req_id": req_id, "message": "请提供提示词并至少勾选 1 个已下载模型"})
        return

    seed_val = int(cmd.get("seed", -1))
    shared_seed = random.randint(0, 999_999_999) if seed_val < 0 else seed_val
    width = max(256, (int(cmd.get("width", 1024)) // 16) * 16)
    height = max(256, (int(cmd.get("height", 1024)) // 16) * 16)
    use_fp16 = bool(cmd.get("use_fp16", True))
    preview_mode = str(cmd.get("preview_mode", "fast"))
    use_default_steps = bool(cmd.get("use_default_steps", True))
    custom_steps = int(cmd.get("steps", 9))

    # 热缓存优先调度（Warm-First Arena Scheduling）：若勾选列表中包含当前已常驻统一内存的模型，优先第 1 个执行以白捡一次 0ms 缓存命中（前端网格保持原列序）
    resident_id = _get_resident_model_id(use_fp16)
    exec_models = list(models)
    warm_first_model = None
    if resident_id and resident_id in exec_models:
        warm_first_model = resident_id
        if exec_models[0] != resident_id:
            exec_models = [resident_id] + [m for m in exec_models if m != resident_id]

    emit(
        {
            "type": "arena_start",
            "req_id": req_id,
            "models": models,
            "exec_order": exec_models,
            "warm_first_model": warm_first_model,
            "prompt": prompt,
            "seed": shared_seed,
            "width": width,
            "height": height,
        }
    )
    results = []
    for idx, mid in enumerate(exec_models, start=1):
        meta = CATALOG_BY_ID.get(mid)
        if not meta:
            continue
        emit({"type": "arena_model_start", "req_id": req_id, "model_id": mid, "model_name": meta["name"], "index": idx, "total": len(exec_models)})
        sub_cmd = {
            "req_id": f"{req_id}_{mid}",
            "session_id": "",
            "model_id": mid,
            "prompt": prompt,
            "width": width,
            "height": height,
            "steps": meta["default_steps"] if use_default_steps else custom_steps,
            "seed": shared_seed,
            "quantize": int(meta.get("quantize") or 4),
            "use_fp16": use_fp16,
            "preview_mode": preview_mode,
        }
        res = handle_generate(sub_cmd, emit_done=False)
        if res is None:
            if _LAST_STOP_KIND == "cancelled":
                break
            emit(
                {
                    "type": "arena_model_failed",
                    "req_id": req_id,
                    "model_id": mid,
                    "error": _LAST_STOP_MSG or "模型推理失败",
                }
            )
            continue
        results.append(res)
        emit({"type": "arena_model_done", "req_id": req_id, "index": idx, "total": len(exec_models), "result": res})

    order_index = {m: i for i, m in enumerate(models)}
    results.sort(key=lambda r: order_index.get(r.get("model_id"), 999))
    emit({"type": "arena_complete", "req_id": req_id, "seed": shared_seed, "count": len(results), "results": results})


def _start_parent_watchdog() -> None:
    """父进程看门狗：若 Corse.app 被 kill -9 或异常崩溃，自动终止 MLX 进程释放显存。"""
    import threading

    orig_ppid = os.getppid()
    if orig_ppid <= 1:
        return

    def _watch() -> None:
        while True:
            time.sleep(1.0)
            if os.getppid() != orig_ppid:
                os._exit(0)

    t = threading.Thread(target=_watch, daemon=True)
    t.start()


def main() -> None:
    _start_parent_watchdog()
    emit(
        {
            "type": "ready",
            "models_dir": str(MODELS_DIR),
            "outputs_dir": str(OUTPUTS_DIR),
            "traces_dir": str(TRACES_DIR),
            "device": str(mx.default_device()),
            "idle_unload_sec": _IDLE_UNLOAD_SEC,
        }
    )

    stdin_buf = bytearray()
    last_active_ts = time.monotonic()

    while True:
        nl_pos = stdin_buf.find(b"\n")
        if nl_pos == -1:
            has_resident = (_MODEL is not None) or (_EXTRA_MODEL is not None)
            if has_resident and _IDLE_UNLOAD_SEC > 0:
                idle_elapsed = time.monotonic() - last_active_ts
                wait_timeout: float | None = max(0.25, _IDLE_UNLOAD_SEC - idle_elapsed)
            else:
                wait_timeout = None

            try:
                rlist, _, _ = select.select([0], [], [], wait_timeout)
            except InterruptedError:
                continue

            if not rlist:
                if (_MODEL is not None or _EXTRA_MODEL is not None) and (
                    time.monotonic() - last_active_ts
                ) >= _IDLE_UNLOAD_SEC:
                    unloaded_label = _get_resident_model_label()
                    unload_all_models()
                    active_gb, _ = _mlx_mem_gb()
                    idle_mins = max(1, round(_IDLE_UNLOAD_SEC / 60))
                    emit(
                        {
                            "type": "auto_unloaded",
                            "idle_sec": _IDLE_UNLOAD_SEC,
                            "unloaded_model": unloaded_label,
                            "active_mem_gb": active_gb,
                            "message": f"引擎空闲 {idle_mins} 分钟，已自动释放常驻模型显存",
                        }
                    )
                continue

            try:
                chunk = os.read(0, 65536)
            except OSError:
                break
            if not chunk:
                break
            stdin_buf.extend(chunk)
            continue

        raw_bytes = bytes(stdin_buf[:nl_pos])
        del stdin_buf[: nl_pos + 1]
        line = raw_bytes.decode("utf-8", errors="replace").strip()
        if not line:
            continue
        try:
            cmd = json.loads(line)
        except json.JSONDecodeError as err:
            emit({"type": "error", "req_id": "0", "message": f"指令解析失败: {err}"})
            continue

        action = cmd.get("action")
        if action == "ping":
            emit(
                {
                    "type": "pong",
                    "loaded_key": list(_MODEL_KEY) if _MODEL_KEY else None,
                    "resident_model_id": _get_resident_model_id(None),
                    "catalog": get_catalog_with_status(),
                }
            )
        elif action == "unload":
            unload_all_models()
            emit({"type": "unloaded", "message": "已释放生图模型显存"})
        elif action == "generate":
            last_active_ts = time.monotonic()
            handle_generate(cmd)
            last_active_ts = time.monotonic()
        elif action == "arena_generate":
            last_active_ts = time.monotonic()
            handle_arena_generate(cmd)
            last_active_ts = time.monotonic()
        elif action == "summarize_title":
            last_active_ts = time.monotonic()
            q_bits = int(cmd.get("quantize", 4))
            p_text = str(cmd.get("prompt", "")).strip()
            s_id = str(cmd.get("session_id", ""))
            model, _, _ = ensure_model(q_bits, True, str(cmd.get("req_id", "title")))
            t0 = time.perf_counter()
            title, ntok = _generate_session_title_qwen3(model, p_text, max_chars=10)
            mx.clear_cache()
            last_active_ts = time.monotonic()
            emit(
                {
                    "type": "session_title",
                    "req_id": str(cmd.get("req_id", "title")),
                    "session_id": s_id,
                    "title": title,
                    "duration_ms": round((time.perf_counter() - t0) * 1000.0, 1),
                    "tokens": ntok,
                }
            )
        elif action == "shutdown":
            sys.exit(0)
        else:
            emit({"type": "error", "req_id": "0", "message": f"未知指令: {action}"})


if __name__ == "__main__":
    main()
