use crate::sessions::{extract_seed_from_filename, ChatSession, SessionStore};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::SystemTime;
use tauri::{AppHandle, Emitter, Manager};

fn expand_tilde(raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed == "~" {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home);
        }
    } else if let Some(rest) = trimmed.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(rest);
        }
    }
    PathBuf::from(trimmed)
}

fn default_release_data_dir() -> PathBuf {
    if let Ok(home) = std::env::var("HOME") {
        if !home.trim().is_empty() {
            return PathBuf::from(home).join(".corse");
        }
    }
    PathBuf::from(".corse")
}

/// 定位开发仓库根目录（需同时包含 .git 与 mlx_worker.py），用于 Dev 模式下读取实时 Python 脚本并将数据隔离在 <repo>/.corse-dev。
fn find_dev_repo_root() -> Option<PathBuf> {
    let manifest_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(repo) = manifest_root.parent().and_then(|p| p.parent()) {
        if repo.join(".git").exists() && repo.join("mlx_worker.py").is_file() {
            return Some(repo.to_path_buf());
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        let mut cur: Option<&Path> = Some(cwd.as_path());
        for _ in 0..5 {
            if let Some(dir) = cur {
                if dir.join(".git").exists() && dir.join("mlx_worker.py").is_file() {
                    return Some(dir.to_path_buf());
                }
                cur = dir.parent();
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        let mut cur = exe.parent();
        for _ in 0..8 {
            if let Some(dir) = cur {
                if dir.join(".git").exists() && dir.join("mlx_worker.py").is_file() {
                    return Some(dir.to_path_buf());
                }
                cur = dir.parent();
            }
        }
    }
    None
}

/// 兼容老版本 Release 用户：若 ~/.corse 尚未初始化而旧版 ~/Documents/Corse 已存在模型或历史数据，自动无感迁入 ~/.corse。
fn migrate_legacy_documents_dir_if_needed(target_home: &Path) {
    let Ok(home) = std::env::var("HOME") else {
        return;
    };
    let legacy_docs = PathBuf::from(&home).join("Documents").join("Corse");
    if !legacy_docs.is_dir() || legacy_docs == target_home {
        return;
    }
    let target_has_data = target_home.join("models").exists()
        || target_home.join("outputs").join("sessions.json").exists();
    if target_has_data {
        return;
    }
    let _ = fs::create_dir_all(target_home);
    for sub in ["models", "outputs", ".venv", ".venv-video"] {
        let src = legacy_docs.join(sub);
        let dst = target_home.join(sub);
        if src.exists() && !dst.exists() {
            let _ = fs::rename(&src, &dst);
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct VideoItem {
    pub path: String,
    pub filename: String,
    pub file_size_mb: f64,
    pub seed: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct CacheStats {
    pub model_hits: u64,
    pub model_total: u64,
    pub encode_hits: u64,
    pub encode_total: u64,
}

fn scan_historical_cache_stats(traces_dir: &Path) -> CacheStats {
    let mut stats = CacheStats::default();
    let Ok(rd) = fs::read_dir(traces_dir) else {
        return stats;
    };
    for entry in rd.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(fname) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !fname.ends_with(".trace.jsonl") || fname.starts_with("partial_") {
            continue;
        }
        let Ok(file) = fs::File::open(&path) else {
            continue;
        };
        let reader = BufReader::new(file);
        let mut got_model = false;
        let mut got_encode = false;
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(v) = serde_json::from_str::<Value>(trimmed) else {
                continue;
            };
            match v.get("record_type").and_then(|r| r.as_str()) {
                Some("trace_meta") => {
                    if let Some(summary) = v.get("summary") {
                        if let Some(mh) = summary.get("model_cache_hit").and_then(|b| b.as_bool()) {
                            stats.model_total += 1;
                            if mh {
                                stats.model_hits += 1;
                            }
                            got_model = true;
                        }
                        if let Some(eh) = summary.get("encode_cache_hit").and_then(|b| b.as_bool()) {
                            stats.encode_total += 1;
                            if eh {
                                stats.encode_hits += 1;
                            }
                            got_encode = true;
                        }
                    }
                }
                Some("span") => {
                    let sid = v.get("span_id").and_then(|s| s.as_str()).unwrap_or("");
                    if !got_model && sid == "model_load" {
                        if let Some(mh) = v
                            .get("attributes")
                            .and_then(|a| a.get("cache_hit"))
                            .and_then(|b| b.as_bool())
                        {
                            stats.model_total += 1;
                            if mh {
                                stats.model_hits += 1;
                            }
                            got_model = true;
                        }
                    } else if !got_encode && (sid == "text_encode" || sid == "prompt_encode") {
                        if let Some(eh) = v
                            .get("attributes")
                            .and_then(|a| a.get("encode_cache_hit"))
                            .and_then(|b| b.as_bool())
                        {
                            stats.encode_total += 1;
                            if eh {
                                stats.encode_hits += 1;
                            }
                            got_encode = true;
                        }
                    }
                }
                _ => {}
            }
            if got_model && got_encode {
                break;
            }
        }
    }
    stats
}

#[derive(Debug, Clone, Serialize)]
pub struct AppInfo {
    pub root_dir: String,
    pub data_dir: String,
    pub workers_dir: String,
    pub storage_mode: String,
    pub models_dir: String,
    pub outputs_dir: String,
    pub videos_dir: String,
    pub engine_ready: bool,
    pub mlx_env_ready: bool,
    pub chip_name: String,
    pub cpu_cores: u32,
    pub gpu_cores: u32,
    pub memory_gb: u64,
    pub usable_vram_gb: f64,
    pub hardware_tier: String,
    pub disk_free_gb: f64,
    pub disk_total_gb: f64,
    pub device: String,
    pub sessions: Vec<ChatSession>,
    pub videos: Vec<VideoItem>,
    pub catalog: Value,
    pub cache_stats: CacheStats,
}

fn detect_chip_name() -> String {
    if let Ok(out) = Command::new("sysctl")
        .args(["-n", "machdep.cpu.brand_string"])
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !s.is_empty() {
                return s;
            }
        }
    }
    "Apple Silicon".to_string()
}

fn detect_cpu_cores() -> u32 {
    if let Ok(out) = Command::new("sysctl").args(["-n", "hw.physicalcpu"]).output() {
        if out.status.success() {
            if let Ok(n) = String::from_utf8_lossy(&out.stdout).trim().parse::<u32>() {
                if n > 0 {
                    return n;
                }
            }
        }
    }
    8
}

fn detect_gpu_cores() -> u32 {
    if let Ok(out) = Command::new("ioreg").args(["-rc", "AGXAccelerator"]).output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                if line.contains("\"gpu-core-count\"") {
                    if let Some((_, rhs)) = line.split_once('=') {
                        if let Ok(n) = rhs.trim().parse::<u32>() {
                            if n > 0 {
                                return n;
                            }
                        }
                    }
                }
            }
        }
    }
    0
}

fn detect_memory_gb() -> u64 {
    if let Ok(out) = Command::new("sysctl").args(["-n", "hw.memsize"]).output() {
        if out.status.success() {
            if let Ok(bytes) = String::from_utf8_lossy(&out.stdout).trim().parse::<u64>() {
                return (bytes + (1 << 29)) / (1 << 30);
            }
        }
    }
    32
}

fn compute_usable_vram_gb(memory_gb: u64) -> f64 {
    let raw = if memory_gb <= 8 {
        (memory_gb as f64) * 0.68
    } else if memory_gb <= 16 {
        (memory_gb as f64) * 0.72
    } else {
        (memory_gb as f64) * 0.72
    };
    (raw * 10.0).round() / 10.0
}

fn classify_hardware_tier(memory_gb: u64) -> &'static str {
    if memory_gb >= 64 {
        "studio_64gb"
    } else if memory_gb >= 32 {
        "pro_32gb"
    } else if memory_gb >= 24 {
        "balanced_24gb"
    } else if memory_gb >= 16 {
        "compact_16gb"
    } else {
        "entry_8gb"
    }
}

fn detect_disk_stats_gb(path: &Path) -> (f64, f64) {
    use std::ffi::CString;
    let Ok(cpath) = CString::new(path.to_string_lossy().as_bytes()) else {
        return (0.0, 0.0);
    };
    unsafe {
        let mut stat: libc::statvfs = std::mem::zeroed();
        if libc::statvfs(cpath.as_ptr(), &mut stat) == 0 {
            let free_bytes = (stat.f_bavail as u128) * (stat.f_frsize as u128);
            let total_bytes = (stat.f_blocks as u128) * (stat.f_frsize as u128);
            let free_gb = ((free_bytes as f64) / (1024.0 * 1024.0 * 1024.0) * 10.0).round() / 10.0;
            let total_gb = ((total_bytes as f64) / (1024.0 * 1024.0 * 1024.0) * 10.0).round() / 10.0;
            return (free_gb, total_gb);
        }
    }
    (0.0, 0.0)
}

#[derive(Debug, Clone, Deserialize)]
pub struct GenerateParams {
    pub req_id: String,
    pub session_id: String,
    #[serde(default)]
    pub model_id: Option<String>,
    pub prompt: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub seed: i64,
    pub quantize: u32,
    pub use_fp16: bool,
    pub ref_image: Option<String>,
    pub ref_strength: Option<f64>,
    pub preview_mode: Option<String>,
    #[serde(default)]
    pub needs_title: bool,
    #[serde(default)]
    pub history: Vec<Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ArenaParams {
    pub req_id: String,
    pub models: Vec<String>,
    pub prompt: String,
    pub width: u32,
    pub height: u32,
    pub seed: i64,
    pub use_fp16: bool,
    pub preview_mode: Option<String>,
    pub use_default_steps: Option<bool>,
    pub steps: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct VideoParams {
    pub req_id: String,
    pub prompt: String,
    pub width: u32,
    pub height: u32,
    pub frames: u32,
    pub fps: u32,
    pub seed: i64,
    pub low_ram: bool,
    pub ref_image: Option<String>,
    pub ref_strength: Option<f64>,
}

pub struct MlxEngine {
    pub data_dir: PathBuf,
    pub workers_dir: PathBuf,
    pub storage_mode: &'static str,
    pub models_dir: PathBuf,
    pub outputs_dir: PathBuf,
    pub videos_dir: PathBuf,
    pub sessions_store: SessionStore,
    stdin_tx: Arc<Mutex<Option<ChildStdin>>>,
    child_handle: Arc<Mutex<Option<Child>>>,
    child_pid: Arc<AtomicU32>,
    worker_epoch: Arc<AtomicU32>,
    video_pid: Arc<AtomicU32>,
    download_pid: Arc<AtomicU32>,
    env_setup_running: Arc<AtomicBool>,
    title_job_lock: Arc<Mutex<()>>,
    is_ready: Arc<AtomicBool>,
    is_generating: Arc<AtomicBool>,
    is_video_generating: Arc<AtomicBool>,
    device_name: Arc<Mutex<String>>,
    cache_stats: Arc<Mutex<CacheStats>>,
    app_handle: AppHandle,
}

impl MlxEngine {
    /// 解析只读 Python Worker 脚本目录 (`mlx_worker.py` / `requirements.txt` 等)：
    /// - Dev 模式 (`debug_assertions`) 优先读取仓库根目录，方便开发实时调试；
    /// - Release 模式优先读取 `Corse.app/Contents/Resources/workers`，确保每次升级客户端立即使用最新脚本，绝不将代码混入用户数据目录。
    pub fn resolve_workers_dir(app_handle: &AppHandle) -> PathBuf {
        if let Ok(env_w) = std::env::var("CORSE_WORKERS_DIR") {
            let p = expand_tilde(&env_w);
            if p.join("mlx_worker.py").is_file() {
                return p;
            }
        }

        let bundled_workers = app_handle
            .path()
            .resource_dir()
            .ok()
            .map(|d| d.join("workers"))
            .filter(|d| d.join("mlx_worker.py").is_file());

        if cfg!(debug_assertions) {
            if let Some(repo) = find_dev_repo_root() {
                return repo;
            }
            if let Some(bundled) = bundled_workers {
                return bundled;
            }
        } else {
            if let Some(bundled) = bundled_workers {
                return bundled;
            }
            if let Some(repo) = find_dev_repo_root() {
                return repo;
            }
        }

        std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
    }

    /// 解析可读写应用数据、模型权重与虚拟环境根目录 (`CORSE_HOME`)：
    /// 1. 环境变量显式指定 `CORSE_HOME`（兼容 `CORSE_ROOT` / `ZIMAGE_ROOT`）优先；
    /// 2. Dev 开发编译 (`cfg!(debug_assertions)`) 统一收纳在仓库内被 `.gitignore` 忽略的 `<repo>/.corse-dev`；
    /// 3. Release 正式版固定使用用户主目录 `~/.corse`。
    pub fn resolve_data_dir() -> (PathBuf, &'static str) {
        for key in ["CORSE_HOME", "CORSE_ROOT", "ZIMAGE_ROOT"] {
            if let Ok(val) = std::env::var(key) {
                if !val.trim().is_empty() {
                    return (expand_tilde(&val), "custom");
                }
            }
        }

        if cfg!(debug_assertions) {
            if let Some(repo) = find_dev_repo_root() {
                return (repo.join(".corse-dev"), "dev");
            }
            let fallback = std::env::current_dir()
                .unwrap_or_else(|_| PathBuf::from("."))
                .join(".corse-dev");
            return (fallback, "dev");
        }

        let rel_dir = default_release_data_dir();
        migrate_legacy_documents_dir_if_needed(&rel_dir);
        (rel_dir, "release")
    }

    pub fn new(app_handle: AppHandle) -> Self {
        let workers_dir = Self::resolve_workers_dir(&app_handle);
        let (data_dir, storage_mode) = Self::resolve_data_dir();
        let models_dir = data_dir.join("models");
        let outputs_dir = data_dir.join("outputs");
        let videos_dir = outputs_dir.join("videos");
        let _ = fs::create_dir_all(&data_dir);
        let _ = fs::create_dir_all(&models_dir);
        let _ = fs::create_dir_all(&outputs_dir);
        let _ = fs::create_dir_all(&videos_dir);

        let sessions_store = SessionStore::new(outputs_dir.clone());
        let initial_cache_stats = scan_historical_cache_stats(&outputs_dir.join("traces"));

        let engine = Self {
            data_dir,
            workers_dir,
            storage_mode,
            models_dir,
            outputs_dir,
            videos_dir,
            sessions_store,
            stdin_tx: Arc::new(Mutex::new(None)),
            child_handle: Arc::new(Mutex::new(None)),
            child_pid: Arc::new(AtomicU32::new(0)),
            worker_epoch: Arc::new(AtomicU32::new(0)),
            video_pid: Arc::new(AtomicU32::new(0)),
            download_pid: Arc::new(AtomicU32::new(0)),
            env_setup_running: Arc::new(AtomicBool::new(false)),
            title_job_lock: Arc::new(Mutex::new(())),
            is_ready: Arc::new(AtomicBool::new(false)),
            is_generating: Arc::new(AtomicBool::new(false)),
            is_video_generating: Arc::new(AtomicBool::new(false)),
            device_name: Arc::new(Mutex::new("Apple Silicon GPU".to_string())),
            cache_stats: Arc::new(Mutex::new(initial_cache_stats)),
            app_handle,
        };
        // Only auto-spawn MLX worker if local .venv exists; clean Macs run auto-setup inside Welcome first
        if engine.data_dir.join(".venv/bin/python3").is_file() {
            engine.spawn_worker();
        }
        engine
    }

    /// Fast (<1ms) pure-Rust check for whether any model is installed locally so we can size the window before showing it.
    pub fn has_any_installed_model(&self) -> bool {
        fn has_safetensors(dir: &Path, depth: u8) -> bool {
            if depth == 0 || !dir.is_dir() {
                return false;
            }
            let Ok(rd) = fs::read_dir(dir) else {
                return false;
            };
            for entry in rd.flatten() {
                let p = entry.path();
                if p.is_file() {
                    if p.extension().and_then(|e| e.to_str()) == Some("safetensors") {
                        return true;
                    }
                } else if p.is_dir() && has_safetensors(&p, depth - 1) {
                    return true;
                }
            }
            false
        }

        // 1. HuggingFace hub cache for default Z-Image-Turbo 4-bit
        let hf_q4 = self
            .models_dir
            .join("hub")
            .join("models--mflux-community--z-image-turbo-mflux-q4");
        if has_safetensors(&hf_q4, 4) {
            return true;
        }
        // 2. Legacy 8-bit directory
        let q8 = self.models_dir.join("z-image-turbo-mflux-q8");
        if has_safetensors(&q8, 3) {
            return true;
        }
        // 3. Managed local models directory
        let local_root = self.models_dir.join("local");
        if let Ok(rd) = fs::read_dir(&local_root) {
            for entry in rd.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                if p.join(".download_complete").is_file()
                    || (p.join("transformer").is_dir() && p.join("vae").is_dir())
                    || (p.file_name().and_then(|n| n.to_str()) == Some("z-image-turbo")
                        && has_safetensors(&p, 3))
                {
                    return true;
                }
            }
        }
        false
    }

    /// Zero-CLI automatic Python / MLX virtual environment bootstrapper.
    pub fn ensure_mlx_env(&self, mirror_mode: Option<String>) -> Result<(), String> {
        if self.env_setup_running.swap(true, Ordering::SeqCst) {
            return Ok(());
        }

        let data_dir = self.data_dir.clone();
        let workers_dir = self.workers_dir.clone();
        let app = self.app_handle.clone();
        let running = self.env_setup_running.clone();
        let use_mirror = mirror_mode.as_deref() == Some("mirror");

        thread::spawn(move || {
            let emit_env = |payload: Value| {
                let _ = app.emit("env-setup-event", payload);
            };

            let _ = fs::create_dir_all(&data_dir);
            let venv_py = data_dir.join(".venv/bin/python3");
            let check_ready = |py: &Path| -> bool {
                if !py.is_file() {
                    return false;
                }
                Command::new(py)
                    .args(["-c", "import mlx, mflux, huggingface_hub"])
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
                    .map(|s| s.success())
                    .unwrap_or(false)
            };

            if check_ready(&venv_py) {
                emit_env(json!({
                    "type": "env_done",
                    "already_ready": true,
                    "message": "Python / MLX 运行环境已就绪"
                }));
                running.store(false, Ordering::SeqCst);
                return;
            }

            // Locate uv (fast path) or Python 3.11+
            let home = std::env::var("HOME").unwrap_or_default();
            let uv_candidates = [
                PathBuf::from("/opt/homebrew/bin/uv"),
                PathBuf::from("/usr/local/bin/uv"),
                PathBuf::from(&home).join(".local/bin/uv"),
                PathBuf::from(&home).join(".cargo/bin/uv"),
            ];
            let uv_bin = uv_candidates.into_iter().find(|p| p.is_file());

            let py_candidates = [
                PathBuf::from("/opt/homebrew/bin/python3.12"),
                PathBuf::from("/opt/homebrew/bin/python3.11"),
                PathBuf::from("/opt/homebrew/bin/python3"),
                PathBuf::from("/usr/local/bin/python3"),
                PathBuf::from("/Library/Frameworks/Python.framework/Versions/Current/bin/python3"),
                PathBuf::from("/usr/bin/python3"),
            ];
            let sys_py = py_candidates.into_iter().find(|p| p.is_file());

            if uv_bin.is_none() && sys_py.is_none() {
                emit_env(json!({
                    "type": "env_error",
                    "message": "未检测到 Python 3，请先安装 Python 3.11+（brew install python@3.12 或 python.org）"
                }));
                running.store(false, Ordering::SeqCst);
                return;
            }

            // Step 1: Create .venv if missing
            if !venv_py.is_file() {
                emit_env(json!({
                    "type": "env_stage",
                    "stage": "venv",
                    "message": "正在创建本地 Python 虚拟环境 (.venv)..."
                }));
                let venv_status = if let Some(ref uv) = uv_bin {
                    Command::new(uv)
                        .args(["venv", ".venv", "--python", "3.12"])
                        .current_dir(&data_dir)
                        .status()
                        .or_else(|_| {
                            Command::new(uv)
                                .args(["venv", ".venv"])
                                .current_dir(&data_dir)
                                .status()
                        })
                } else {
                    Command::new(sys_py.as_ref().unwrap())
                        .args(["-m", "venv", ".venv"])
                        .current_dir(&data_dir)
                        .status()
                };
                match venv_status {
                    Ok(st) if st.success() && venv_py.is_file() => {}
                    _ => {
                        emit_env(json!({
                            "type": "env_error",
                            "message": "创建 Python .venv 虚拟环境失败，请确认本机已安装 Python 3.11+"
                        }));
                        running.store(false, Ordering::SeqCst);
                        return;
                    }
                }
            }

            // Step 2: Install requirements.txt from bundled/repo workers_dir
            let req_file = workers_dir.join("requirements.txt");
            emit_env(json!({
                "type": "env_stage",
                "stage": "deps",
                "message": "正在自动安装 Apple MLX 与模型依赖（首次约 1–2 分钟）..."
            }));

            let mut cmd = if let Some(ref uv) = uv_bin {
                let mut c = Command::new(uv);
                c.args(["pip", "install", "--python"])
                    .arg(&venv_py);
                if req_file.is_file() {
                    c.arg("-r").arg(&req_file);
                } else {
                    c.args(["mlx", "mflux", "huggingface-hub", "modelscope", "pillow", "numpy"]);
                }
                if use_mirror {
                    c.args(["--index-url", "https://pypi.tuna.tsinghua.edu.cn/simple"]);
                }
                c
            } else {
                let mut c = Command::new(&venv_py);
                c.args(["-m", "pip", "install", "--disable-pip-version-check"]);
                if req_file.is_file() {
                    c.arg("-r").arg(&req_file);
                } else {
                    c.args(["mlx", "mflux", "huggingface-hub", "modelscope", "pillow", "numpy"]);
                }
                if use_mirror {
                    c.args(["-i", "https://pypi.tuna.tsinghua.edu.cn/simple"]);
                }
                c
            };

            let spawned = cmd
                .current_dir(&data_dir)
                .env("CORSE_HOME", &data_dir)
                .env("PYTHONUNBUFFERED", "1")
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn();

            match spawned {
                Ok(mut child) => {
                    if let Some(out) = child.stdout.take() {
                        let app_l = app.clone();
                        thread::spawn(move || {
                            let reader = BufReader::new(out);
                            for line in reader.lines().map_while(Result::ok) {
                                let clean = line.trim();
                                if !clean.is_empty() {
                                    let _ = app_l.emit(
                                        "env-setup-event",
                                        json!({ "type": "env_log", "message": clean }),
                                    );
                                }
                            }
                        });
                    }
                    if let Some(err) = child.stderr.take() {
                        let app_l = app.clone();
                        thread::spawn(move || {
                            let reader = BufReader::new(err);
                            for line in reader.lines().map_while(Result::ok) {
                                let clean = line.trim();
                                if !clean.is_empty() {
                                    let _ = app_l.emit(
                                        "env-setup-event",
                                        json!({ "type": "env_log", "message": clean }),
                                    );
                                }
                            }
                        });
                    }
                    let ok = child.wait().map(|s| s.success()).unwrap_or(false);
                    if ok && check_ready(&venv_py) {
                        emit_env(json!({
                            "type": "env_done",
                            "already_ready": false,
                            "message": "Apple MLX 推理环境自动配置完成"
                        }));
                    } else {
                        emit_env(json!({
                            "type": "env_error",
                            "message": "安装 MLX 依赖失败，请检查网络连接或切换镜像后重试"
                        }));
                    }
                }
                Err(e) => {
                    emit_env(json!({
                        "type": "env_error",
                        "message": format!("启动 pip 安装器失败: {}", e)
                    }));
                }
            }

            running.store(false, Ordering::SeqCst);
        });

        Ok(())
    }

    pub fn spawn_worker(&self) {
        self.shutdown_worker();
        let my_epoch = self.worker_epoch.fetch_add(1, Ordering::SeqCst) + 1;
        self.is_ready.store(false, Ordering::SeqCst);
        self.is_generating.store(false, Ordering::SeqCst);

        let python_bin = self.data_dir.join(".venv/bin/python3");
        let worker_script = self.workers_dir.join("mlx_worker.py");

        if !python_bin.is_file() || !worker_script.is_file() {
            let _ = self.app_handle.emit(
                "mlx-event",
                serde_json::json!({
                    "type": "engine_crashed",
                    "reason": "env_missing",
                    "message": format!(
                        "未找到本地 Python / MLX 运行环境 ({})",
                        python_bin.display()
                    )
                }),
            );
            return;
        }

        let spawned = Command::new(&python_bin)
            .arg("-u")
            .arg(&worker_script)
            .current_dir(&self.data_dir)
            .env("CORSE_HOME", &self.data_dir)
            .env("HF_HOME", &self.models_dir)
            .env("HF_ENDPOINT", "https://hf-mirror.com")
            .env("HF_XET_HIGH_PERFORMANCE", "1")
            .env("PYTHONUNBUFFERED", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn();

        match spawned {
            Ok(mut child) => {
                let pid = child.id();
                self.child_pid.store(pid, Ordering::SeqCst);

                let stdin = child.stdin.take();
                let stdout = child.stdout.take();
                let stderr = child.stderr.take();

                if let Ok(mut guard) = self.stdin_tx.lock() {
                    *guard = stdin;
                }
                if let Ok(mut cguard) = self.child_handle.lock() {
                    *cguard = Some(child);
                }

                let stderr_tail: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));

                if let Some(err) = stderr {
                    let app = self.app_handle.clone();
                    let tail_ref = stderr_tail.clone();
                    thread::spawn(move || {
                        let mut reader = BufReader::new(err);
                        let mut buf = Vec::with_capacity(512);
                        let mut byte = [0u8; 1];
                        while let Ok(n) = reader.read(&mut byte) {
                            if n == 0 {
                                break;
                            }
                            if byte[0] == b'\n' || byte[0] == b'\r' {
                                if !buf.is_empty() {
                                    if let Ok(s) = String::from_utf8(buf.clone()) {
                                        let clean = s.trim().to_string();
                                        if !clean.is_empty() {
                                            if let Ok(mut t) = tail_ref.lock() {
                                                t.push(clean.clone());
                                                if t.len() > 8 {
                                                    t.remove(0);
                                                }
                                            }
                                            let _ = app.emit("mlx-log", clean);
                                        }
                                    }
                                    buf.clear();
                                }
                            } else {
                                buf.push(byte[0]);
                            }
                        }
                    });
                }

                if let Some(out) = stdout {
                    let app = self.app_handle.clone();
                    let ready_flag = self.is_ready.clone();
                    let gen_flag = self.is_generating.clone();
                    let dev_name = self.device_name.clone();
                    let epoch_ref = self.worker_epoch.clone();
                    let pid_ref = self.child_pid.clone();
                    let stdin_ref = self.stdin_tx.clone();
                    let child_ref = self.child_handle.clone();
                    let tail_ref = stderr_tail.clone();
                    let stats_ref = self.cache_stats.clone();

                    thread::spawn(move || {
                        let reader = BufReader::new(out);
                        for line in reader.lines().map_while(Result::ok) {
                            let trimmed = line.trim();
                            if trimmed.starts_with('{') {
                                if let Ok(mut val) = serde_json::from_str::<Value>(trimmed) {
                                    let ev_type = val
                                        .get("type")
                                        .and_then(|v| v.as_str())
                                        .map(|s| s.to_string());
                                    match ev_type.as_deref() {
                                        Some("ready") => {
                                            ready_flag.store(true, Ordering::SeqCst);
                                            if let Some(d) = val.get("device").and_then(|v| v.as_str()) {
                                                if let Ok(mut dn) = dev_name.lock() {
                                                    *dn = d.to_string();
                                                }
                                            }
                                        }
                                        Some("trace_start") | Some("arena_start") => {
                                            gen_flag.store(true, Ordering::SeqCst);
                                        }
                                        Some("done") => {
                                            gen_flag.store(false, Ordering::SeqCst);
                                            if let Ok(mut st) = stats_ref.lock() {
                                                if let Some(mh) = val.get("model_cache_hit").and_then(|b| b.as_bool()) {
                                                    st.model_total += 1;
                                                    if mh {
                                                        st.model_hits += 1;
                                                    }
                                                }
                                                if let Some(eh) = val.get("encode_cache_hit").and_then(|b| b.as_bool()) {
                                                    st.encode_total += 1;
                                                    if eh {
                                                        st.encode_hits += 1;
                                                    }
                                                }
                                                if let Some(obj) = val.as_object_mut() {
                                                    obj.insert("cache_stats".to_string(), json!(st.clone()));
                                                }
                                            }
                                        }
                                        Some("arena_model_done") => {
                                            if let Ok(mut st) = stats_ref.lock() {
                                                if let Some(res) = val.get("result") {
                                                    if let Some(mh) = res.get("model_cache_hit").and_then(|b| b.as_bool()) {
                                                        st.model_total += 1;
                                                        if mh {
                                                            st.model_hits += 1;
                                                        }
                                                    }
                                                    if let Some(eh) = res.get("encode_cache_hit").and_then(|b| b.as_bool()) {
                                                        st.encode_total += 1;
                                                        if eh {
                                                            st.encode_hits += 1;
                                                        }
                                                    }
                                                }
                                                if let Some(obj) = val.as_object_mut() {
                                                    obj.insert("cache_stats".to_string(), json!(st.clone()));
                                                }
                                            }
                                        }
                                        Some("cancelled") | Some("error") | Some("arena_complete") => {
                                            gen_flag.store(false, Ordering::SeqCst);
                                        }
                                        _ => {}
                                    }
                                    let _ = app.emit("mlx-event", val);
                                }
                            }
                        }

                        // Worker stdout reached EOF — check if this was an unexpected crash vs intentional shutdown
                        if epoch_ref.load(Ordering::SeqCst) == my_epoch {
                            ready_flag.store(false, Ordering::SeqCst);
                            gen_flag.store(false, Ordering::SeqCst);
                            pid_ref.store(0, Ordering::SeqCst);
                            if let Ok(mut sg) = stdin_ref.lock() {
                                *sg = None;
                            }
                            let exit_code = child_ref
                                .lock()
                                .ok()
                                .and_then(|mut cg| cg.take())
                                .and_then(|mut c| c.wait().ok())
                                .and_then(|st| st.code());

                            // Brief pause to let stderr flush final traceback line
                            thread::sleep(std::time::Duration::from_millis(60));
                            let tail_str = tail_ref
                                .lock()
                                .ok()
                                .map(|v| {
                                    v.iter()
                                        .rev()
                                        .take(3)
                                        .cloned()
                                        .collect::<Vec<_>>()
                                        .into_iter()
                                        .rev()
                                        .collect::<Vec<_>>()
                                        .join(" | ")
                                })
                                .unwrap_or_default();

                            let msg = match exit_code {
                                Some(137) | Some(9) | None => "MLX 推理引擎进程意外断开（可能因统一内存峰值过高被系统终止）".to_string(),
                                Some(code) => format!("MLX 推理引擎意外退出 (exit={})", code),
                            };
                            let _ = app.emit(
                                "mlx-event",
                                serde_json::json!({
                                    "type": "engine_crashed",
                                    "reason": "process_exited",
                                    "exit_code": exit_code,
                                    "stderr_tail": tail_str,
                                    "message": msg,
                                }),
                            );
                        }
                    });
                }
            }
            Err(err) => {
                let _ = self.app_handle.emit(
                    "mlx-event",
                    serde_json::json!({
                        "type": "engine_crashed",
                        "reason": "spawn_failed",
                        "message": format!("启动 MLX 引擎失败: {}", err)
                    }),
                );
            }
        }
    }

    pub fn is_generating(&self) -> bool {
        self.is_generating.load(Ordering::SeqCst) || self.is_video_generating.load(Ordering::SeqCst)
    }

    /// 异步启动独立轻量 4-bit Qwen3-4B 子进程浓缩 ≤10 字标题，完全不阻塞主 MLX 生图进程与后续 query
    pub fn summarize_title_async(&self, session_id: String, prompt: String) {
        let python_bin = self.data_dir.join(".venv/bin/python3");
        let title_script = self.workers_dir.join("title_worker.py");
        if !python_bin.is_file() || !title_script.is_file() {
            return;
        }
        let data_dir = self.data_dir.clone();
        let models_dir = self.models_dir.clone();
        let app = self.app_handle.clone();
        let job_lock = self.title_job_lock.clone();

        thread::spawn(move || {
            // 串行化后台标题任务，确保任何时刻最多只存在一个轻量标题进程，避免并发多占内存
            let _guard = match job_lock.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            let spawned = Command::new(&python_bin)
                .arg("-u")
                .arg(&title_script)
                .current_dir(&data_dir)
                .env("CORSE_HOME", &data_dir)
                .env("HF_HOME", &models_dir)
                .env("PYTHONUNBUFFERED", "1")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn();

            if let Ok(mut child) = spawned {
                if let Some(mut stdin) = child.stdin.take() {
                    let req = serde_json::json!({
                        "session_id": session_id,
                        "prompt": prompt,
                        "max_chars": 10,
                    });
                    let _ = stdin.write_all(req.to_string().as_bytes());
                }
                if let Ok(out) = child.wait_with_output() {
                    if let Ok(stdout_str) = String::from_utf8(out.stdout) {
                        for line in stdout_str.lines() {
                            let trimmed = line.trim();
                            if trimmed.starts_with('{') {
                                if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                                    let _ = app.emit("mlx-event", val);
                                }
                            }
                        }
                    }
                }
            }
        });
    }

    pub fn send_command(&self, payload: &Value) -> Result<(), String> {
        // Check if existing child died unexpectedly; auto-respawn once if .venv exists
        let needs_respawn = {
            let mut dead = false;
            if let Ok(mut cg) = self.child_handle.lock() {
                if let Some(child) = cg.as_mut() {
                    if let Ok(Some(_)) = child.try_wait() {
                        dead = true;
                    }
                } else {
                    dead = true;
                }
            }
            dead
        };

        if needs_respawn {
            let act = payload.get("action").and_then(|v| v.as_str());
            if act == Some("ping") || act == Some("unload") {
                if self.data_dir.join(".venv/bin/python3").is_file() && act == Some("ping") {
                    self.spawn_worker();
                } else {
                    return Err("MLX 引擎未运行".to_string());
                }
            } else if self.data_dir.join(".venv/bin/python3").is_file() {
                self.spawn_worker();
            }
        }

        let mut guard = self.stdin_tx.lock().map_err(|e| e.to_string())?;
        if let Some(stdin) = guard.as_mut() {
            let act = payload.get("action").and_then(|v| v.as_str());
            if act == Some("generate") || act == Some("arena_generate") {
                self.is_generating.store(true, Ordering::SeqCst);
            }
            let line = format!("{}\n", payload);
            stdin
                .write_all(line.as_bytes())
                .and_then(|_| stdin.flush())
                .map_err(|e| {
                    self.is_generating.store(false, Ordering::SeqCst);
                    format!("发送命令至 MLX 引擎失败（引擎可能已断开）: {}", e)
                })
        } else {
            Err("MLX 引擎未运行，请点击页面顶部「一键重启引擎」或修复运行环境".to_string())
        }
    }

    pub fn cancel_current(&self) {
        let pid = self.child_pid.load(Ordering::SeqCst);
        if pid > 0 {
            unsafe {
                libc::kill(pid as i32, libc::SIGINT);
            }
        }
    }

    pub fn shutdown_worker(&self) {
        self.worker_epoch.fetch_add(1, Ordering::SeqCst);
        self.cancel_video();
        self.cancel_download();
        self.is_ready.store(false, Ordering::SeqCst);
        self.is_generating.store(false, Ordering::SeqCst);
        if let Ok(mut guard) = self.stdin_tx.lock() {
            if let Some(mut stdin) = guard.take() {
                let _ = stdin.write_all(b"{\"action\":\"shutdown\"}\n");
                let _ = stdin.flush();
            }
        }
        self.child_pid.store(0, Ordering::SeqCst);
        if let Ok(mut cguard) = self.child_handle.lock() {
            if let Some(mut child) = cguard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }

    pub fn query_catalog(&self) -> Value {
        let venv_py = self.data_dir.join(".venv/bin/python3");
        let python_bin = if venv_py.is_file() {
            venv_py
        } else {
            PathBuf::from("python3")
        };
        let reg_script = self.workers_dir.join("model_registry.py");
        if let Ok(out) = Command::new(&python_bin)
            .arg(&reg_script)
            .current_dir(&self.data_dir)
            .env("CORSE_HOME", &self.data_dir)
            .env("HF_HOME", &self.models_dir)
            .output()
        {
            if out.status.success() {
                if let Ok(v) = serde_json::from_slice::<Value>(&out.stdout) {
                    return v;
                }
            }
        }
        json!([])
    }

    pub fn start_download(&self, model_id: String, mirror_mode: Option<String>) -> Result<(), String> {
        if self.download_pid.load(Ordering::SeqCst) > 0 {
            return Err("当前已有一个模型正在下载中，请等待完成或先点击暂停".to_string());
        }
        let venv_py = self.data_dir.join(".venv/bin/python3");
        let python_bin = if venv_py.is_file() {
            venv_py
        } else {
            PathBuf::from("python3")
        };
        let dl_script = self.workers_dir.join("model_downloader.py");
        let (source_mode, hf_endpoint) = match mirror_mode.as_deref() {
            Some("mirror") => ("mirror", "https://hf-mirror.com"),
            _ => ("official", "https://huggingface.co"),
        };
        let mut child = Command::new(&python_bin)
            .arg("-u")
            .arg(&dl_script)
            .arg(&model_id)
            .current_dir(&self.data_dir)
            .env("CORSE_HOME", &self.data_dir)
            .env("HF_HOME", &self.models_dir)
            .env("HF_ENDPOINT", hf_endpoint)
            .env("CORSE_DOWNLOAD_SOURCE", source_mode)
            .env("PYTHONUNBUFFERED", "1")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("启动下载器失败: {}", e))?;

        let pid = child.id();
        self.download_pid.store(pid, Ordering::SeqCst);
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let app = self.app_handle.clone();
        let pid_ref = self.download_pid.clone();
        let mid_for_err = model_id.clone();

        let dl_err_tail: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        if let Some(err) = stderr {
            let tail_ref = dl_err_tail.clone();
            thread::spawn(move || {
                let reader = BufReader::new(err);
                for line in reader.lines().map_while(Result::ok) {
                    let clean = line.trim().to_string();
                    if !clean.is_empty() {
                        if let Ok(mut t) = tail_ref.lock() {
                            t.push(clean);
                            if t.len() > 6 {
                                t.remove(0);
                            }
                        }
                    }
                }
            });
        }

        thread::spawn(move || {
            let mut saw_terminal = false;
            if let Some(out) = stdout {
                let reader = BufReader::new(out);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if trimmed.starts_with('{') {
                        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                            if matches!(
                                val.get("type").and_then(|v| v.as_str()),
                                Some("download_done") | Some("download_cancelled") | Some("download_error")
                            ) {
                                saw_terminal = true;
                            }
                            let _ = app.emit("download-event", val);
                        }
                    }
                }
            }
            let status = child.wait().ok();
            let was_active = pid_ref.swap(0, Ordering::SeqCst) > 0;
            if !saw_terminal {
                if !was_active {
                    let _ = app.emit(
                        "download-event",
                        json!({
                            "type": "download_cancelled",
                            "model_id": mid_for_err,
                            "message": "已暂停模型下载（已保留断点）"
                        }),
                    );
                } else {
                    let tail = dl_err_tail
                        .lock()
                        .ok()
                        .and_then(|v| v.last().cloned())
                        .unwrap_or_default();
                    let code = status.and_then(|s| s.code()).unwrap_or(-1);
                    let _ = app.emit(
                        "download-event",
                        json!({
                            "type": "download_error",
                            "model_id": mid_for_err,
                            "message": if tail.is_empty() {
                                format!("下载进程异常中断 (exit={})，已保留断点，可点击继续续传", code)
                            } else {
                                format!("下载中断: {}（已保留断点）", tail)
                            }
                        }),
                    );
                }
            }
        });
        Ok(())
    }

    pub fn cancel_download(&self) {
        let pid = self.download_pid.swap(0, Ordering::SeqCst);
        if pid > 0 {
            unsafe {
                libc::kill(pid as i32, libc::SIGINT);
            }
        }
    }

    pub fn delete_local_model(&self, model_id: &str) -> Result<(), String> {
        let local_root = self.models_dir.join("local");
        if model_id == "z-image-turbo" {
            return Err("Z-Image-Turbo 4-bit 为默认基础模型，暂不支持在界面内删除".to_string());
        }
        if model_id == "z-image-turbo-q8" {
            for p in [
                self.models_dir.join("z-image-turbo-mflux-q8"),
                local_root.join("z-image-turbo-q8"),
            ] {
                if p.exists() {
                    fs::remove_dir_all(&p).map_err(|e| format!("清理 8-bit 权重失败: {}", e))?;
                }
            }
            return Ok(());
        }
        if model_id == "ltx-2.3-video" {
            for sub in ["ltx-2.3-mlx-q4", "gemma-3-12b-it-4bit"] {
                let p = local_root.join(sub);
                if p.exists() {
                    fs::remove_dir_all(&p).map_err(|e| e.to_string())?;
                }
            }
            return Ok(());
        }
        let target = local_root.join(model_id);
        if target.exists() {
            fs::remove_dir_all(&target).map_err(|e| format!("清理模型失败: {}", e))?;
        }
        Ok(())
    }

    pub fn start_video_generation(&self, params: VideoParams) -> Result<(), String> {
        if self.video_pid.load(Ordering::SeqCst) > 0 {
            return Err("当前已有视频正在渲染中，请等待完成或先点击停止".to_string());
        }
        let _ = self.send_command(&json!({"action": "unload"}));
        let venv_vid_py = self.data_dir.join(".venv-video/bin/python3");
        let venv_main_py = self.data_dir.join(".venv/bin/python3");
        let python_bin = if venv_vid_py.is_file() {
            venv_vid_py
        } else if venv_main_py.is_file() && self.data_dir.join(".venv/bin/ltx-2-mlx").is_file() {
            venv_main_py
        } else {
            return Err("未检测到本地视频推理环境 (.venv-video)，请确认已安装 LTX-2.3 视频运行依赖".to_string());
        };
        let worker_script = self.workers_dir.join("video_worker.py");
        if !worker_script.is_file() {
            return Err("未找到视频推理脚本 (video_worker.py)".to_string());
        }

        let req_id_for_err = params.req_id.clone();
        let mut child = Command::new(&python_bin)
            .arg("-u")
            .arg(&worker_script)
            .current_dir(&self.data_dir)
            .env("CORSE_HOME", &self.data_dir)
            .env("HF_HOME", &self.models_dir)
            .env("HF_ENDPOINT", "https://hf-mirror.com")
            .env("PYTHONUNBUFFERED", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("启动 LTX-2.3 视频进程失败: {}", e))?;

        let pid = child.id();
        self.video_pid.store(pid, Ordering::SeqCst);
        self.is_video_generating.store(true, Ordering::SeqCst);

        if let Some(mut stdin) = child.stdin.take() {
            let payload = json!({
                "req_id": params.req_id,
                "prompt": params.prompt,
                "width": params.width,
                "height": params.height,
                "frames": params.frames,
                "fps": params.fps,
                "seed": params.seed,
                "low_ram": params.low_ram,
                "ref_image": params.ref_image,
                "ref_strength": params.ref_strength.unwrap_or(0.95),
            });
            let _ = stdin.write_all(format!("{}\n", payload).as_bytes());
            let _ = stdin.flush();
        }

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let app = self.app_handle.clone();
        let pid_ref = self.video_pid.clone();
        let vid_flag = self.is_video_generating.clone();

        let vid_err_tail: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
        if let Some(err) = stderr {
            let tail_ref = vid_err_tail.clone();
            thread::spawn(move || {
                let reader = BufReader::new(err);
                for line in reader.lines().map_while(Result::ok) {
                    let clean = line.trim().to_string();
                    if !clean.is_empty() {
                        if let Ok(mut t) = tail_ref.lock() {
                            t.push(clean);
                            if t.len() > 6 {
                                t.remove(0);
                            }
                        }
                    }
                }
            });
        }

        thread::spawn(move || {
            let mut saw_terminal = false;
            if let Some(out) = stdout {
                let reader = BufReader::new(out);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if trimmed.starts_with('{') {
                        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                            if matches!(
                                val.get("type").and_then(|v| v.as_str()),
                                Some("video_done") | Some("video_cancelled") | Some("video_error")
                            ) {
                                saw_terminal = true;
                            }
                            let _ = app.emit("video-event", val);
                        }
                    }
                }
            }
            let status = child.wait().ok();
            let was_active = pid_ref.swap(0, Ordering::SeqCst) > 0;
            vid_flag.store(false, Ordering::SeqCst);
            if !saw_terminal {
                if !was_active {
                    let _ = app.emit(
                        "video-event",
                        json!({
                            "type": "video_cancelled",
                            "req_id": req_id_for_err,
                            "message": "已停止当前视频生成"
                        }),
                    );
                } else {
                    let tail = vid_err_tail
                        .lock()
                        .ok()
                        .and_then(|v| v.last().cloned())
                        .unwrap_or_default();
                    let code = status.and_then(|s| s.code()).unwrap_or(-1);
                    let _ = app.emit(
                        "video-event",
                        json!({
                            "type": "video_error",
                            "req_id": req_id_for_err,
                            "message": if tail.is_empty() {
                                format!("视频推理进程异常退出 (exit={})，可能因显存不足或环境异常", code)
                            } else {
                                format!("视频进程异常退出: {}", tail)
                            }
                        }),
                    );
                }
            }
        });
        Ok(())
    }

    pub fn cancel_video(&self) {
        let pid = self.video_pid.swap(0, Ordering::SeqCst);
        self.is_video_generating.store(false, Ordering::SeqCst);
        if pid > 0 {
            unsafe {
                libc::kill(pid as i32, libc::SIGINT);
            }
        }
    }

    pub fn list_videos(&self) -> Vec<VideoItem> {
        let mut entries: Vec<(SystemTime, VideoItem)> = Vec::new();
        let Ok(read_dir) = fs::read_dir(&self.videos_dir) else {
            return Vec::new();
        };
        for entry in read_dir.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if ext != "mp4" && ext != "mov" && ext != "webm" {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let modified = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
            let file_size_mb = ((meta.len() as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0;
            let filename = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("video.mp4")
                .to_string();
            let seed = extract_seed_from_filename(&filename);
            entries.push((
                modified,
                VideoItem {
                    path: path.to_string_lossy().to_string(),
                    filename,
                    file_size_mb,
                    seed,
                },
            ));
        }
        entries.sort_by(|a, b| b.0.cmp(&a.0));
        entries.into_iter().map(|(_, item)| item).collect()
    }

    pub fn app_info(&self) -> AppInfo {
        let device = self
            .device_name
            .lock()
            .map(|d| d.clone())
            .unwrap_or_else(|_| "Apple Silicon GPU".to_string());
        let mlx_env_ready = self.data_dir.join(".venv/bin/python3").is_file()
            && self.workers_dir.join("mlx_worker.py").is_file();
        let cache_stats = self
            .cache_stats
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default();
        let data_dir_str = self.data_dir.to_string_lossy().to_string();
        let mem_gb = detect_memory_gb();
        let (disk_free_gb, disk_total_gb) = detect_disk_stats_gb(&self.models_dir);
        AppInfo {
            root_dir: data_dir_str.clone(),
            data_dir: data_dir_str,
            workers_dir: self.workers_dir.to_string_lossy().to_string(),
            storage_mode: self.storage_mode.to_string(),
            models_dir: self.models_dir.to_string_lossy().to_string(),
            outputs_dir: self.outputs_dir.to_string_lossy().to_string(),
            videos_dir: self.videos_dir.to_string_lossy().to_string(),
            engine_ready: self.is_ready.load(Ordering::SeqCst),
            mlx_env_ready,
            chip_name: detect_chip_name(),
            cpu_cores: detect_cpu_cores(),
            gpu_cores: detect_gpu_cores(),
            memory_gb: mem_gb,
            usable_vram_gb: compute_usable_vram_gb(mem_gb),
            hardware_tier: classify_hardware_tier(mem_gb).to_string(),
            disk_free_gb,
            disk_total_gb,
            device,
            sessions: self.sessions_store.load_or_migrate(),
            videos: self.list_videos(),
            catalog: self.query_catalog(),
            cache_stats,
        }
    }

    pub fn trace_path_for_image(&self, image_path: &Path) -> PathBuf {
        if let Some(name) = image_path.file_name().and_then(|s| s.to_str()) {
            if name.ends_with(".trace.jsonl") {
                return image_path.to_path_buf();
            }
        }
        self.sessions_store.trace_path_for(image_path)
    }

    pub fn load_trace_for_image(&self, image_path: &str) -> Result<Option<Value>, String> {
        let trace_path = self.trace_path_for_image(Path::new(image_path));
        if !trace_path.is_file() {
            return Ok(None);
        }
        let content =
            fs::read_to_string(&trace_path).map_err(|e| format!("读取 Trace 文件失败: {}", e))?;
        let mut header: Option<Value> = None;
        let mut spans: Vec<Value> = Vec::new();
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                match val.get("record_type").and_then(|v| v.as_str()) {
                    Some("trace_meta") => header = Some(val),
                    Some("span") => spans.push(val),
                    _ => {}
                }
            }
        }
        Ok(Some(serde_json::json!({
            "trace_path": trace_path.to_string_lossy(),
            "header": header,
            "spans": spans
        })))
    }

    /// 将输入框粘贴或拖入的图片二进制安全落盘到 outputs/refs/，返回本地绝对路径作为 ref_image 参数
    pub fn save_pasted_image(&self, bytes: Vec<u8>, mime: Option<String>) -> Result<String, String> {
        if bytes.is_empty() {
            return Err("粘贴的图片数据为空".to_string());
        }
        if bytes.len() > 30 * 1024 * 1024 {
            return Err("参考图片体积超过 30 MB 限制".to_string());
        }
        let ext = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "png"
        } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            "jpg"
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            "webp"
        } else if bytes.starts_with(b"GIF8") {
            "gif"
        } else {
            match mime.as_deref().unwrap_or("").to_lowercase().as_str() {
                "image/jpeg" | "image/jpg" => "jpg",
                "image/webp" => "webp",
                "image/gif" => "gif",
                _ => "png",
            }
        };

        let refs_dir = self.outputs_dir.join("refs");
        fs::create_dir_all(&refs_dir).map_err(|e| format!("创建参考图目录失败: {}", e))?;

        static PASTE_SEQ: AtomicU32 = AtomicU32::new(1);
        let ts_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let seq = PASTE_SEQ.fetch_add(1, Ordering::Relaxed);
        let target = refs_dir.join(format!("paste_{}_{}.{}", ts_ms, seq, ext));
        let tmp = refs_dir.join(format!(".paste_{}_{}.tmp", ts_ms, seq));
        fs::write(&tmp, &bytes).map_err(|e| format!("写入粘贴图片失败: {}", e))?;
        fs::rename(&tmp, &target).map_err(|e| format!("保存粘贴图片失败: {}", e))?;
        Ok(target.to_string_lossy().to_string())
    }

    pub fn delete_output_image(&self, path: &str) -> Result<(), String> {
        let target = fs::canonicalize(path).map_err(|e| format!("无法访问文件: {}", e))?;
        let outputs_canon =
            fs::canonicalize(&self.outputs_dir).map_err(|e| format!("目录无效: {}", e))?;
        if !target.starts_with(&outputs_canon) {
            return Err("安全限制：仅允许删除 outputs 目录下的作品图片".to_string());
        }
        let trace_file = self.trace_path_for_image(&target);
        if trace_file.is_file() {
            let _ = fs::remove_file(&trace_file);
        }
        fs::remove_file(&target).map_err(|e| format!("删除失败: {}", e))
    }
}

impl Drop for MlxEngine {
    fn drop(&mut self) {
        self.shutdown_worker();
    }
}
