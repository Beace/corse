#!/usr/bin/env python3
"""
统一多模型注册表与本机状态检测（单机版，默认优先 ModelScope 魔搭社区高速源）
"""

import os
from pathlib import Path

CODE_DIR = Path(__file__).resolve().parent


def resolve_data_dir() -> Path:
    """
    解析 Corse 运行时数据与模型存储根目录 (CORSE_HOME)：
    - 最高优先级：环境变量 CORSE_HOME（兼容旧版 CORSE_ROOT / ZIMAGE_ROOT）
    - 开发态直接运行仓库脚本（存在 .git）：<repo>/.corse-dev
    - Release 正式版默认：~/.corse
    """
    env_home = (
        os.environ.get("CORSE_HOME")
        or os.environ.get("CORSE_ROOT")
        or os.environ.get("ZIMAGE_ROOT")
        or ""
    ).strip()
    if env_home:
        return Path(env_home).expanduser().resolve()
    if (CODE_DIR / ".git").exists():
        return (CODE_DIR / ".corse-dev").resolve()
    return (Path.home() / ".corse").resolve()


DATA_DIR = resolve_data_dir()
BASE_DIR = DATA_DIR  # 兼容旧引用别名
MODELS_DIR = DATA_DIR / "models"
LOCAL_MODELS_DIR = MODELS_DIR / "local"
HF_HUB_DIR = MODELS_DIR / "hub"
OUTPUTS_DIR = DATA_DIR / "outputs"
TRACES_DIR = OUTPUTS_DIR / "traces"
VIDEOS_DIR = OUTPUTS_DIR / "videos"

for _d in (MODELS_DIR, LOCAL_MODELS_DIR, OUTPUTS_DIR, TRACES_DIR, VIDEOS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


MODEL_CATALOG = [
    {
        "id": "z-image-turbo",
        "name": "Z-Image-Turbo 4-bit (6B)",
        "vendor": "阿里通义 Tongyi-MAI",
        "category": "image",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 9,
        "supports_img2img": True,
        "supports_fp16": True,
        "size_gb": 5.5,
        "description": "原生中文理解与中英文招牌书法最准，4-bit 轻量极速 9 步出图，Apache 2.0 协议",
        "source_type": "hf_mirror",
        "source_label": "已预装 / HF-Mirror",
        "repo_id": "mflux-community/z-image-turbo-mflux-q4",
        "local_subdir": None,  # uses HF_HOME cache
        "mflux_config": "z-image-turbo",
    },
    {
        "id": "z-image-turbo-q8",
        "name": "Z-Image-Turbo 8-bit (6B)",
        "vendor": "阿里通义 Tongyi-MAI",
        "category": "image",
        "quant_label": "8-bit MLX",
        "quantize": 8,
        "default_steps": 9,
        "supports_img2img": True,
        "supports_fp16": True,
        "size_gb": 10.2,
        "description": "Z-Image-Turbo 8-bit 高精度量化版，纹理锐度与细节还原更佳，9 步出图支持图生图",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "OsaurusAI/Z-Image-Turbo-mflux-8bit",
        "local_subdir": "z-image-turbo-q8",
        "mflux_config": "z-image-turbo",
    },
    {
        "id": "flux3-image-klein",
        "name": "FLUX.3 Image Klein (5.6B)",
        "vendor": "Black Forest Labs",
        "category": "image",
        "quant_label": "6-bit MLX",
        "quantize": None,  # pre-quantized mflux-save directory
        "default_steps": 16,
        "supports_img2img": False,
        "supports_fp16": True,
        "size_gb": 7.6,
        "description": "BFL 最新一代轻量写实旗舰，6-bit 高精度材质与构图理解极强",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "OsaurusAI/FLUX-3-Image-Klein-mflux-6bit",
        "local_subdir": "flux3-image-klein",
        "mflux_config": "flux3-image-klein",
    },
    {
        "id": "qwen-image-2.1-turbo",
        "name": "Qwen-Image-2.1 Turbo (7B)",
        "vendor": "阿里千问 Qwen",
        "category": "image",
        "quant_label": "4-bit MLX",
        "quantize": None,  # pre-quantized mflux-save directory
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": True,
        "size_gb": 10.6,
        "description": "搭载 Qwen3-VL 视觉语言编码器，复杂中文海报排版与极小文字渲染天花板",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit",
        "local_subdir": "qwen-image-2.1-turbo",
        "mflux_config": "qwen-image-2.1-turbo",
    },
    {
        "id": "flux2-klein-4b",
        "name": "FLUX.2 Klein 4B",
        "vendor": "Black Forest Labs",
        "category": "image",
        "quant_label": "4-bit MLX",
        "quantize": None,  # pre-quantized mflux-community directory
        "default_steps": 4,
        "supports_img2img": True,
        "supports_fp16": True,
        "size_gb": 4.6,
        "description": "社区下载榜第 1 名，仅需 4 步极速出图，立体光影与欧美写实摄影极佳",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速镜像",
        "repo_id": "mflux-community/flux2-klein-4b-mflux-q4",
        "local_subdir": "flux2-klein-4b",
        "mflux_config": "flux2-klein-4b",
    },
    {
        "id": "krea-2",
        "name": "Krea 2 Turbo (12B)",
        "vendor": "Krea",
        "category": "image",
        "quant_label": "4-bit MLX",
        "quantize": None,  # pre-quantized mflux-community directory
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": False,
        "size_gb": 15.8,
        "description": "顶级胶片审美与自然肤质，专门去除 AI 塑料油腻感，人像与艺术摄影首选",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速镜像",
        "repo_id": "mflux-community/krea-2-turbo-mflux-q4",
        "local_subdir": "krea-2",
        "mflux_config": "krea-2",
    },
    {
        "id": "ltx-2.3-video",
        "name": "LTX-2.3 Distilled 音画视频",
        "vendor": "Lightricks (MLX)",
        "category": "video",
        "quant_label": "4-bit MLX + 48kHz 音频",
        "quantize": 4,
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": True,
        "size_gb": 28.5,
        "description": "32GB Mac 最快开源视频模型，支持文生视频/图生视频与原生音画同步（Gemma-3 走魔搭，主干精简拉取省 39GB）",
        "source_type": "hybrid_ltx",
        "source_label": "ModelScope (Gemma) + HF-Mirror (LTX精简版)",
        "repo_id": "dgrauet/ltx-2.3-mlx-q4",
        "gemma_repo_id": "mlx-community/gemma-3-12b-it-4bit",
        "local_subdir": "ltx-2.3-mlx-q4",
        "gemma_subdir": "gemma-3-12b-it-4bit",
        "mflux_config": None,
    },
]

CATALOG_BY_ID = {m["id"]: m for m in MODEL_CATALOG}

# LTX-2.3 --distilled 所需精确文件清单（仅 ~20.5 GB，跳过其余 39 GB 的 dev/旧版/LoRA 冗余文件）
LTX23_DISTILLED_PATTERNS = [
    "*.json",
    "LICENSE*",
    "transformer-distilled-1.1.safetensors",
    "connector.safetensors",
    "spatial_upscaler_x2_v1_1.safetensors",
    "vae_decoder.safetensors",
    "vae_encoder.safetensors",
    "audio_vae.safetensors",
    "vocoder.safetensors",
]


def _dir_size_gb(path: Path) -> float:
    if not path.exists():
        return 0.0
    total = 0
    for p in path.rglob("*"):
        if p.is_file() and not p.is_symlink():
            try:
                total += p.stat().st_size
            except OSError:
                pass
    return round(total / (1024**3), 2)


def get_local_model_dir(model_id: str) -> Path | None:
    meta = CATALOG_BY_ID.get(model_id)
    if not meta:
        return None
    sub = meta.get("local_subdir")
    if not sub:
        return None
    return LOCAL_MODELS_DIR / sub


def get_zimage_q8_dir() -> Path | None:
    """优先复用本机已有的 models/z-image-turbo-mflux-q8，其次查找 models/local/z-image-turbo-q8"""
    candidates = [
        MODELS_DIR / "z-image-turbo-mflux-q8",
        LOCAL_MODELS_DIR / "z-image-turbo-q8",
    ]
    for cand in candidates:
        if cand.is_dir() and any(cand.rglob("*.safetensors")):
            if (cand / ".complete").is_file() or (cand / ".download_complete").is_file() or (
                (cand / "transformer").is_dir() and (cand / "vae").is_dir()
            ):
                return cand
    return None


def get_gemma_dir() -> Path:
    return LOCAL_MODELS_DIR / "gemma-3-12b-it-4bit"


def is_model_installed(model_id: str) -> tuple[bool, float]:
    meta = CATALOG_BY_ID.get(model_id)
    if not meta:
        return False, 0.0

    if model_id == "z-image-turbo":
        cache_dir = HF_HUB_DIR / "models--mflux-community--z-image-turbo-mflux-q4"
        if cache_dir.exists() and any(cache_dir.rglob("*.safetensors")):
            # blobs hold actual weights
            sz = _dir_size_gb(HF_HUB_DIR / "blobs") if (HF_HUB_DIR / "blobs").exists() else 5.5
            return True, min(sz, 5.9) if sz > 0 else 5.5
        local_dir = LOCAL_MODELS_DIR / "z-image-turbo"
        if local_dir.exists() and any(local_dir.rglob("*.safetensors")):
            return True, _dir_size_gb(local_dir)
        return False, 0.0

    if model_id == "z-image-turbo-q8":
        q8_dir = get_zimage_q8_dir()
        if q8_dir is not None:
            return True, _dir_size_gb(q8_dir)
        # Check partial download size if any
        for partial in (MODELS_DIR / "z-image-turbo-mflux-q8", LOCAL_MODELS_DIR / "z-image-turbo-q8"):
            if partial.is_dir() and any(partial.rglob("*.safetensors")):
                return False, _dir_size_gb(partial)
        return False, 0.0

    if model_id == "ltx-2.3-video":
        ltx_dir = get_local_model_dir("ltx-2.3-video")
        gemma_dir = get_gemma_dir()
        has_ltx = (
            ltx_dir is not None
            and (ltx_dir / "transformer-distilled-1.1.safetensors").is_file()
            and (ltx_dir / "connector.safetensors").is_file()
            and (ltx_dir / "vae_decoder.safetensors").is_file()
            and (ltx_dir / "spatial_upscaler_x2_v1_1.safetensors").is_file()
        )
        has_gemma = gemma_dir.is_dir() and any(gemma_dir.glob("*.safetensors"))
        sz = round(_dir_size_gb(ltx_dir) + _dir_size_gb(gemma_dir), 2) if ltx_dir else 0.0
        return (has_ltx and has_gemma), sz

    local_dir = get_local_model_dir(model_id)
    if local_dir is not None and local_dir.is_dir():
        marker = local_dir / ".download_complete"
        has_weights = any(local_dir.rglob("*.safetensors"))
        if marker.is_file() and has_weights:
            return True, _dir_size_gb(local_dir)
        # Also allow manually populated complete folders containing transformer + vae
        if (local_dir / "transformer").is_dir() and (local_dir / "vae").is_dir() and has_weights:
            return True, _dir_size_gb(local_dir)
        if has_weights:
            return False, _dir_size_gb(local_dir)
    return False, 0.0


def get_catalog_with_status() -> list[dict]:
    items = []
    for meta in MODEL_CATALOG:
        installed, actual_gb = is_model_installed(meta["id"])
        local_dir = get_zimage_q8_dir() if meta["id"] == "z-image-turbo-q8" else get_local_model_dir(meta["id"])
        items.append(
            {
                **meta,
                "installed": installed,
                "disk_gb": actual_gb,
                "local_path": str(local_dir) if local_dir else str(HF_HUB_DIR),
            }
        )
    return items


if __name__ == "__main__":
    import json

    print(json.dumps(get_catalog_with_status(), ensure_ascii=False, indent=2))
