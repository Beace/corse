#!/usr/bin/env python3
"""
统一多模型注册表与本机状态检测（17 款 Apple Silicon MLX 原生模型 · 5 大分类 · 支持 HF 官方源与 ModelScope / HF-Mirror 加速）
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


MODEL_CATEGORIES = [
    {"id": "all", "label": "全部"},
    {"id": "photoreal", "label": "写实与通用"},
    {"id": "design", "label": "中文与设计"},
    {"id": "anime", "label": "二次元动漫"},
    {"id": "editing", "label": "指令改图"},
    {"id": "video", "label": "音画视频"},
]


MODEL_CATALOG = [
    # ==================== 1. 写实与通用 (photoreal) ====================
    {
        "id": "z-image-turbo",
        "name": "Z-Image-Turbo 4-bit (6B)",
        "vendor": "阿里通义 Tongyi-MAI",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 9,
        "supports_img2img": True,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 5.5,
        "min_ram_gb": 8,
        "rec_ram_gb": 16,
        "description": "原生中文理解与中英文招牌书法最准，4-bit 轻量极速 9 步出图，Apache 2.0 协议",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/z-image-turbo-mflux-q4",
        "ms_repo_id": "Jiangdi/Z-Image-Turbo-mflux-4bit",
        "local_subdir": None,  # uses HF_HOME cache
        "mflux_config": "z-image-turbo",
    },
    {
        "id": "z-image-turbo-q8",
        "name": "Z-Image-Turbo 8-bit (6B)",
        "vendor": "阿里通义 Tongyi-MAI",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "8-bit MLX",
        "quantize": 8,
        "default_steps": 9,
        "supports_img2img": True,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 10.2,
        "min_ram_gb": 16,
        "rec_ram_gb": 24,
        "description": "Z-Image-Turbo 8-bit 高精度量化版，纹理锐度与细节还原更佳，9 步出图支持图生图",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "mflux-community/z-image-turbo-mflux-q8",
        "ms_repo_id": "OsaurusAI/Z-Image-Turbo-mflux-8bit",
        "local_subdir": "z-image-turbo-q8",
        "mflux_config": "z-image-turbo",
    },
    {
        "id": "flux3-image-klein",
        "name": "FLUX.3 Image Klein (5.6B)",
        "vendor": "Black Forest Labs",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "6-bit MLX",
        "quantize": 6,
        "default_steps": 16,
        "supports_img2img": False,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 7.6,
        "min_ram_gb": 16,
        "rec_ram_gb": 16,
        "description": "BFL 最新一代轻量写实旗舰，6-bit 高精度材质与构图理解极强",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "mflux-community/flux-3-image-klein-mflux-q6",
        "ms_repo_id": "OsaurusAI/FLUX-3-Image-Klein-mflux-6bit",
        "local_subdir": "flux3-image-klein",
        "mflux_config": "flux3-image-klein",
    },
    {
        "id": "flux2-klein-4b",
        "name": "FLUX.2 Klein 4B",
        "vendor": "Black Forest Labs",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 4,
        "supports_img2img": True,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 4.3,
        "min_ram_gb": 8,
        "rec_ram_gb": 16,
        "description": "社区下载榜第 1 名，仅需 4 步极速出图，立体光影与欧美写实摄影极佳",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/flux2-klein-4b-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "flux2-klein-4b",
        "mflux_config": "flux2-klein-4b",
    },
    {
        "id": "flux2-klein-9b",
        "name": "FLUX.2 Klein 9B",
        "vendor": "Black Forest Labs",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 4,
        "supports_img2img": True,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 8.9,
        "min_ram_gb": 16,
        "rec_ram_gb": 24,
        "description": "FLUX.2 Klein 4B 加强版，同样 4 步极速出图，复杂场景构图与质感厚重度显著提升",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/flux2-klein-9b-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "flux2-klein-9b",
        "mflux_config": "flux2-klein-9b",
    },
    {
        "id": "krea-2",
        "name": "Krea 2 Turbo (12B)",
        "vendor": "Krea",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 15.8,
        "min_ram_gb": 24,
        "rec_ram_gb": 32,
        "description": "顶级胶片审美与自然肤质，专门去除 AI 塑料油腻感，人像与艺术摄影首选",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/krea-2-turbo-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "krea-2",
        "mflux_config": "krea-2",
    },
    {
        "id": "iris-3b-turbo",
        "name": "Iris-3B Turbo (无 VAE)",
        "vendor": "Sperid Labs",
        "category": "image",
        "group": "photoreal",
        "group_label": "写实与通用",
        "quant_label": "8-bit MLX",
        "quantize": 8,
        "default_steps": 8,
        "supports_img2img": False,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 7.5,
        "min_ram_gb": 16,
        "rec_ram_gb": 16,
        "description": "纯像素空间扩散架构（无需 VAE 解码），无潜空间伪影与偏色，8-bit 满血轻巧极速",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/iris-3b-turbo-mflux-q8",
        "ms_repo_id": None,
        "local_subdir": "iris-3b-turbo",
        "mflux_config": "iris-3b",
    },
    # ==================== 2. 中文与设计 (design) ====================
    {
        "id": "qwen-image-2.1-turbo",
        "name": "Qwen-Image-2.1 Turbo (7B)",
        "vendor": "阿里千问 Qwen",
        "category": "image",
        "group": "design",
        "group_label": "中文与设计",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 10.6,
        "min_ram_gb": 16,
        "rec_ram_gb": 24,
        "description": "搭载 Qwen3-VL 视觉语言编码器，复杂中文海报排版与极小文字渲染天花板",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "mflux-community/qwen-image-2-1-turbo-mflux-q4",
        "ms_repo_id": "OsaurusAI/Qwen-Image-2.1-Turbo-mflux-4bit",
        "local_subdir": "qwen-image-2.1-turbo",
        "mflux_config": "qwen-image-2.1-turbo",
    },
    {
        "id": "ideogram-4.6-dev",
        "name": "Ideogram 4.6 Dev",
        "vendor": "Ideogram AI",
        "category": "image",
        "group": "design",
        "group_label": "中文与设计",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 12,
        "supports_img2img": True,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 10.0,
        "min_ram_gb": 16,
        "rec_ram_gb": 24,
        "description": "平面设计、Logo、品牌海报与英文精准排版天花板，支持参考图条件融合",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "OsaurusAI/Ideogram-4.6-dev-mflux-4bit",
        "ms_repo_id": "OsaurusAI/Ideogram-4.6-dev-mflux-4bit",
        "local_subdir": "ideogram-4.6-dev",
        "mflux_config": "ideogram-4.6-dev",
    },
    {
        "id": "ming-image-design",
        "name": "Ming-Image Design (6B)",
        "vendor": "蚂蚁 inclusionAI",
        "category": "image",
        "group": "design",
        "group_label": "中文与设计",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 12,
        "supports_img2img": False,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 12.6,
        "min_ram_gb": 24,
        "rec_ram_gb": 32,
        "description": "蚂蚁集团 inclusionAI 专攻 UI 界面、信息图、中文平面海报与商业设计稿生成",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/ming-image-0-1-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "ming-image-design",
        "mflux_config": "ming-image-design",
    },
    {
        "id": "ernie-image-turbo",
        "name": "ERNIE-Image Turbo",
        "vendor": "百度文心 Baidu",
        "category": "image",
        "group": "design",
        "group_label": "中文与设计",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 6.2,
        "min_ram_gb": 16,
        "rec_ram_gb": 16,
        "description": "百度文心 8 步蒸馏单流 DiT，中文语义与指令跟随扎实，Apache 2.0 轻量极速",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/ernie-image-turbo-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "ernie-image-turbo",
        "mflux_config": "ernie-image-turbo",
    },
    {
        "id": "moss-image-sft",
        "name": "MOSS-Image SFT (5B)",
        "vendor": "复旦 OpenMOSS",
        "category": "image",
        "group": "design",
        "group_label": "中文与设计",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 24,
        "supports_img2img": False,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 7.0,
        "min_ram_gb": 16,
        "rec_ram_gb": 16,
        "description": "支持高达 4K Token 超长精细剧本描述与复杂空间布局控制，Apache 2.0 协议",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/moss-image-sft-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "moss-image-sft",
        "mflux_config": "moss-image-sft",
    },
    # ==================== 3. 二次元动漫 (anime) ====================
    {
        "id": "anima-turbo",
        "name": "Anima Turbo (2B)",
        "vendor": "CircleStone × Comfy-Org",
        "category": "image",
        "group": "anime",
        "group_label": "二次元动漫",
        "quant_label": "8-bit MLX",
        "quantize": 8,
        "default_steps": 8,
        "supports_img2img": False,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 3.7,
        "min_ram_gb": 8,
        "rec_ram_gb": 16,
        "description": "HF 二次元角色与日系动漫插画口碑第一小钢炮，8-bit 满血仅 3.7 GB 极速出图",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/anima-turbo-mflux-q8",
        "ms_repo_id": None,
        "local_subdir": "anima-turbo",
        "mflux_config": "anima-turbo",
    },
    {
        "id": "anima-aesthetic",
        "name": "Anima Aesthetic (2B)",
        "vendor": "CircleStone × Comfy-Org",
        "category": "image",
        "group": "anime",
        "group_label": "二次元动漫",
        "quant_label": "8-bit MLX",
        "quantize": 8,
        "default_steps": 20,
        "supports_img2img": False,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 3.7,
        "min_ram_gb": 8,
        "rec_ram_gb": 16,
        "description": "Anima 高审美插画精调版，线条精致度与二次元光影氛围感更胜一筹",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/anima-aesthetic-mflux-q8",
        "ms_repo_id": None,
        "local_subdir": "anima-aesthetic",
        "mflux_config": "anima-aesthetic",
    },
    # ==================== 4. 指令改图 (editing) ====================
    {
        "id": "flux1-kontext-dev",
        "name": "FLUX.1 Kontext Dev",
        "vendor": "Black Forest Labs",
        "category": "image",
        "group": "editing",
        "group_label": "指令改图",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 20,
        "supports_img2img": True,
        "supports_fp16": False,
        "requires_ref_image": False,
        "size_gb": 9.0,
        "min_ram_gb": 16,
        "rec_ram_gb": 24,
        "description": "指令级一致性改图标杆：换装、换背景、改物体材质时严格保持人物五官与构图",
        "source_type": "modelscope",
        "source_label": "ModelScope 魔搭直下 (~20MB/s)",
        "repo_id": "mflux-community/flux-1-dev-kontext-mflux-q4",
        "ms_repo_id": "Jiangdi/FLUX.1-Kontext-dev-mflux-4bit",
        "local_subdir": "flux1-kontext-dev",
        "mflux_config": "dev-kontext",
    },
    {
        "id": "fibo-2.0-edit-turbo",
        "name": "FIBO 2.0 Edit Turbo (8B)",
        "vendor": "Bria AI",
        "category": "image",
        "group": "editing",
        "group_label": "指令改图",
        "quant_label": "4-bit MLX",
        "quantize": 4,
        "default_steps": 4,
        "supports_img2img": True,
        "supports_fp16": False,
        "requires_ref_image": True,
        "size_gb": 6.7,
        "min_ram_gb": 16,
        "rec_ram_gb": 16,
        "description": "仅需 4 步的极速自然语言指令修图模型，全合规版权数据训练，挂载参考图即刻精准编辑",
        "source_type": "hf_mirror",
        "source_label": "HF-Mirror 国内高速源",
        "repo_id": "mflux-community/fibo-2-0-edit-turbo-mflux-q4",
        "ms_repo_id": None,
        "local_subdir": "fibo-2.0-edit-turbo",
        "mflux_config": "fibo2-edit-turbo",
    },
    # ==================== 5. 音画视频 (video) ====================
    {
        "id": "ltx-2.3-video",
        "name": "LTX-2.3 Distilled 音画视频",
        "vendor": "Lightricks (MLX)",
        "category": "video",
        "group": "video",
        "group_label": "音画视频",
        "quant_label": "4-bit MLX + 48kHz 音频",
        "quantize": 4,
        "default_steps": 8,
        "supports_img2img": True,
        "supports_fp16": True,
        "requires_ref_image": False,
        "size_gb": 28.5,
        "min_ram_gb": 24,
        "rec_ram_gb": 32,
        "description": "32GB Mac 最快开源视频模型，支持文生视频/图生视频与原生音画同步（Gemma-3 走魔搭，主干精简拉取省 39GB）",
        "source_type": "hybrid_ltx",
        "source_label": "ModelScope (Gemma) + HF-Mirror (LTX精简版)",
        "repo_id": "dgrauet/ltx-2.3-mlx-q4",
        "ms_repo_id": None,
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
        # Allow manually populated complete mflux folders (including pixel-space models without vae/)
        if has_weights and (
            ((local_dir / "transformer").is_dir() and (local_dir / "vae").is_dir())
            or (local_dir / "model_index.json").is_file()
        ):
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
