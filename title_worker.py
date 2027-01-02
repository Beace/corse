#!/usr/bin/env python3
"""
Corse 独立轻量异步标题浓缩脚本（仅加载本地 4-bit Qwen3-4B TextEncoder，不加载 S3-DiT/VAE）
- 完全异步于 mlx_worker.py 运行，绝不阻塞生图或任何其他 query 的发送与推理
- 冷加载约 0.6s、生成 ≤10 字标题约 0.4s，完成后进程立即退出并将 ~2.5 GB 显存完整归还系统
"""

import json
import os
import sys
import time
from pathlib import Path

CODE_DIR = Path(__file__).resolve().parent
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from model_registry import MODELS_DIR  # noqa: E402


def _find_q4_snapshot() -> Path | None:
    hub_snaps = MODELS_DIR / "hub" / "models--mflux-community--z-image-turbo-mflux-q4" / "snapshots"
    if hub_snaps.is_dir():
        for cand in sorted(hub_snaps.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
            if (cand / "text_encoder").is_dir() and (cand / "tokenizer").is_dir():
                return cand
    # 兜底扫描 models 与 models/local 目录下的任意 q4 / q8 本地权重
    for cand in (
        MODELS_DIR / "local" / "z-image-turbo",
        MODELS_DIR / "local" / "z-image-turbo-q8",
        MODELS_DIR / "z-image-turbo-mflux-q4",
        MODELS_DIR / "z-image-turbo-mflux-q8",
    ):
        if (cand / "text_encoder").is_dir() and (cand / "tokenizer").is_dir():
            return cand
    return None


def _clean_short_title(raw: str, fallback_prompt: str, max_chars: int = 10) -> str:
    text = (raw or "").strip()
    if text:
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        text = lines[0] if lines else ""
    for prefix in ("标题：", "标题:", "题目：", "题目:", "Title:", "Title："):
        if text.startswith(prefix):
            text = text[len(prefix) :].strip()
    strip_chars = " \"'“”‘’《》【】[]()（）.。，,、!！?？:：;；—-·•*#`"
    cleaned = "".join(ch for ch in text if ch not in strip_chars).strip()
    if not cleaned:
        cleaned = "".join(ch for ch in (fallback_prompt or "").strip() if ch not in strip_chars).strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars]
    return cleaned or "新对话"


def summarize_title(prompt_text: str, max_chars: int = 10) -> tuple[str, int, float]:
    t0 = time.perf_counter()
    snap = _find_q4_snapshot()
    if snap is None:
        return _clean_short_title("", prompt_text, max_chars=max_chars), 0, 0.0

    import mlx.core as mx
    import mlx.nn as nn
    from transformers import AutoTokenizer
    from mflux.models.z_image.model.z_image_text_encoder.attention import Attention as Qwen3Attention
    from mflux.models.z_image.model.z_image_text_encoder.text_encoder import TextEncoder

    tok = AutoTokenizer.from_pretrained(str(snap / "tokenizer"))
    te = TextEncoder()
    bits = 8 if "q8" in str(snap).lower() else 4
    nn.quantize(te, bits=bits, group_size=64)

    weights = {}
    for sf in sorted((snap / "text_encoder").glob("*.safetensors")):
        weights.update(mx.load(str(sf)))
    te.load_weights(list(weights.items()), strict=False)
    del weights
    mx.eval(te.parameters())

    chat_prompt = (
        "<|im_start|>system\n"
        f"你是标题提炼助手。请将用户的生图描述浓缩为一个不超过{max_chars}个字的简短中文标题。只输出标题文字本身，不要引号、书名号、标点或任何解释。<|im_end|>\n"
        f"<|im_start|>user\n{prompt_text[:500]}<|im_end|>\n"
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

    for _ in range(16):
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
        piece = tok.decode(generated, skip_special_tokens=True)
        if "\n" in piece or len(piece.strip()) >= max_chars + 4:
            break
        input_ids = mx.array([[next_tok]], dtype=mx.int32)

    raw = tok.decode(generated, skip_special_tokens=True) if generated else ""
    title = _clean_short_title(raw, prompt_text, max_chars=max_chars)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    return title, len(generated), elapsed_ms


def main() -> None:
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    raw_in = sys.stdin.read().strip()
    if not raw_in:
        sys.exit(0)
    payload = json.loads(raw_in)
    session_id = str(payload.get("session_id", ""))
    prompt = str(payload.get("prompt", "")).strip()
    max_chars = int(payload.get("max_chars", 10))
    if not prompt:
        sys.exit(0)
    title, ntok, elapsed_ms = summarize_title(prompt, max_chars=max_chars)
    sys.stdout.write(
        json.dumps(
            {
                "type": "session_title",
                "session_id": session_id,
                "title": title,
                "tokens": ntok,
                "duration_ms": elapsed_ms,
            },
            ensure_ascii=False,
        )
        + "\n"
    )
    sys.stdout.flush()


if __name__ == "__main__":
    main()
