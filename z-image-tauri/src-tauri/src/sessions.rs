use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArenaModelResult {
    pub model_id: String,
    #[serde(default)]
    pub model_name: Option<String>,
    #[serde(default)]
    pub status: String, // "queued" | "running" | "done" | "failed" | "cancelled" | "interrupted"
    #[serde(default)]
    pub image_path: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub steps: Option<u32>,
    #[serde(default)]
    pub seed: Option<i64>,
    #[serde(default)]
    pub elapsed_sec: Option<f64>,
    #[serde(default)]
    pub ttft_ms: Option<f64>,
    #[serde(default)]
    pub peak_mem_gb: Option<f64>,
    #[serde(default)]
    pub active_mem_gb: Option<f64>,
    #[serde(default)]
    pub file_size_mb: Option<f64>,
    #[serde(default)]
    pub has_trace: bool,
    #[serde(default)]
    pub stopped_percent: Option<u32>,
    #[serde(default)]
    pub badge_text: Option<String>,
    #[serde(default)]
    pub partial_preview_b64: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: String,
    pub role: String, // "user" | "assistant"
    pub prompt: String,
    pub created_at_ms: u64,
    #[serde(default)]
    pub kind: Option<String>, // None | "single" | "arena" | "video"
    #[serde(default)]
    pub arena_models: Option<Vec<String>>,
    #[serde(default)]
    pub arena_results: Option<Vec<ArenaModelResult>>,
    #[serde(default)]
    pub ref_image: Option<String>,
    #[serde(default)]
    pub ref_strength: Option<f64>,
    #[serde(default)]
    pub image_path: Option<String>,
    #[serde(default)]
    pub video_path: Option<String>,
    #[serde(default)]
    pub frames: Option<u32>,
    #[serde(default)]
    pub fps: Option<u32>,
    #[serde(default)]
    pub duration_sec: Option<f64>,
    #[serde(default)]
    pub video_mode: Option<String>, // "t2v" | "i2v"
    #[serde(default)]
    pub video_phase: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub steps: Option<u32>,
    #[serde(default)]
    pub seed: Option<i64>,
    #[serde(default)]
    pub model_id: Option<String>,
    #[serde(default)]
    pub model_name: Option<String>,
    #[serde(default)]
    pub quantize: Option<u32>,
    #[serde(default)]
    pub elapsed_sec: Option<f64>,
    #[serde(default)]
    pub ttft_ms: Option<f64>,
    #[serde(default)]
    pub token_count: Option<u32>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub token_speed_tps: Option<f64>,
    #[serde(default)]
    pub active_mem_gb: Option<f64>,
    #[serde(default)]
    pub peak_mem_gb: Option<f64>,
    #[serde(default)]
    pub file_size_mb: Option<f64>,
    #[serde(default)]
    pub has_trace: bool,
    #[serde(default)]
    pub status: Option<String>, // "generating" | "interrupted" | "cancelled" | "error" | "done"
    #[serde(default)]
    pub stopped_step: Option<u32>,
    #[serde(default)]
    pub stopped_percent: Option<u32>,
    #[serde(default)]
    pub badge_text: Option<String>,
    #[serde(default)]
    pub partial_preview_b64: Option<String>,
    #[serde(default)]
    pub partial_trace_path: Option<String>,
    #[serde(default)]
    pub effective_prompt: Option<String>,
    #[serde(default)]
    pub context_mode: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatSession {
    pub id: String,
    pub title: String,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
    pub messages: Vec<ChatMessage>,
    #[serde(default)]
    pub session_kind: Option<String>, // None | "chat" | "arena" | "video"
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub archived_at_ms: Option<u64>,
}

pub struct SessionStore {
    outputs_dir: PathBuf,
    store_file: PathBuf,
}

impl SessionStore {
    pub fn new(outputs_dir: PathBuf) -> Self {
        let store_file = outputs_dir.join("sessions.json");
        Self {
            outputs_dir,
            store_file,
        }
    }

    /// 若 sessions.json 从旧目录（如仓库顶层 outputs/ 或旧版 ~/Documents/Corse/outputs/）迁移至当前 outputs_dir，
    /// 自动将其中指向旧 outputs 子树的图片、视频、参考图与 Trace 绝对路径重定基到当前 outputs_dir。
    fn rebase_moved_output_path(&self, slot: &mut Option<String>) -> bool {
        let Some(current) = slot.as_deref() else {
            return false;
        };
        if current.is_empty() {
            return false;
        }
        let cur_path = Path::new(current);
        if cur_path.starts_with(&self.outputs_dir) && cur_path.is_file() {
            return false;
        }

        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Some(idx) = current.rfind("/outputs/") {
            let rel = &current[idx + "/outputs/".len()..];
            if !rel.is_empty() && !rel.contains("..") {
                candidates.push(self.outputs_dir.join(rel));
            }
        }
        if !cur_path.is_file() {
            if let Some(fname) = cur_path.file_name() {
                candidates.push(self.outputs_dir.join(fname));
                candidates.push(self.outputs_dir.join("videos").join(fname));
                candidates.push(self.outputs_dir.join("refs").join(fname));
                candidates.push(self.outputs_dir.join("traces").join(fname));
            }
        }

        for cand in candidates {
            if cand.is_file() {
                let next_str = cand.to_string_lossy().to_string();
                if next_str != current {
                    *slot = Some(next_str);
                    return true;
                }
                break;
            }
        }
        false
    }

    pub fn load_or_migrate(&self) -> Vec<ChatSession> {
        let mut rebased_any = false;
        let mut sessions = if self.store_file.is_file() {
            fs::read_to_string(&self.store_file)
                .ok()
                .and_then(|raw| serde_json::from_str::<Vec<ChatSession>>(&raw).ok())
                .map(|mut loaded| {
                    // Rebase migrated paths & refresh has_trace for single-model and multi-model PK messages
                    for s in &mut loaded {
                        for m in &mut s.messages {
                            if self.rebase_moved_output_path(&mut m.image_path) {
                                rebased_any = true;
                            }
                            if self.rebase_moved_output_path(&mut m.video_path) {
                                rebased_any = true;
                            }
                            if self.rebase_moved_output_path(&mut m.ref_image) {
                                rebased_any = true;
                            }
                            if self.rebase_moved_output_path(&mut m.partial_trace_path) {
                                rebased_any = true;
                            }
                            if let Some(ref p) = m.image_path {
                                m.has_trace = self.trace_path_for(Path::new(p)).is_file();
                            }
                            if let Some(ref mut results) = m.arena_results {
                                for item in results.iter_mut() {
                                    if self.rebase_moved_output_path(&mut item.image_path) {
                                        rebased_any = true;
                                    }
                                    if let Some(ref p) = item.image_path {
                                        item.has_trace =
                                            self.trace_path_for(Path::new(p)).is_file();
                                    }
                                }
                            }
                        }
                    }
                    loaded
                })
                .unwrap_or_default()
        } else {
            self.migrate_existing_outputs()
        };

        let mut dirty = rebased_any || (!self.store_file.is_file() && !sessions.is_empty());
        if self.migrate_orphan_videos(&mut sessions) {
            dirty = true;
        }

        sessions.sort_by(|a, b| b.updated_at_ms.cmp(&a.updated_at_ms));
        if dirty {
            let _ = self.save(&sessions);
        }
        sessions
    }

    fn migrate_orphan_videos(&self, sessions: &mut Vec<ChatSession>) -> bool {
        let videos_dir = self.outputs_dir.join("videos");
        let Ok(rd) = fs::read_dir(&videos_dir) else {
            return false;
        };

        let marker_file = self.outputs_dir.join(".migrated_videos.json");
        let mut migrated_names: std::collections::HashSet<String> = fs::read_to_string(&marker_file)
            .ok()
            .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
            .map(|v| v.into_iter().collect())
            .unwrap_or_default();

        let mut referenced_paths: std::collections::HashSet<String> =
            std::collections::HashSet::new();
        for s in sessions.iter() {
            for m in &s.messages {
                if let Some(ref vp) = m.video_path {
                    referenced_paths.insert(vp.clone());
                }
            }
        }

        let mut mp4s: Vec<(u64, PathBuf, u64)> = Vec::new();
        for entry in rd.flatten() {
            let path = entry.path();
            let is_mp4 = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.eq_ignore_ascii_case("mp4"))
                .unwrap_or(false);
            if !is_mp4 {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let ts = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or_else(now_ms);
            mp4s.push((ts, path, meta.len()));
        }

        if mp4s.is_empty() {
            return false;
        }
        mp4s.sort_by(|a, b| b.0.cmp(&a.0));

        let mut imported_any = false;
        let mut marker_dirty = false;

        for (idx, (ts, path, byte_len)) in mp4s.into_iter().enumerate() {
            let path_str = path.to_string_lossy().to_string();
            let filename = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("video.mp4")
                .to_string();

            if referenced_paths.contains(&path_str) {
                if migrated_names.insert(filename) {
                    marker_dirty = true;
                }
                continue;
            }
            if migrated_names.contains(&filename) {
                continue;
            }

            let file_size_mb = ((byte_len as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0;
            let seed = extract_seed_from_filename(&filename);
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("video")
                .to_string();
            let title = format!("LTX-2.3 视频 · {}", stem.trim_start_matches("ltx23_"));
            let prompt = format!("历史生成视频 · {}", filename);

            let user_msg = ChatMessage {
                id: format!("msg_vu_{}_{}", ts, idx),
                role: "user".to_string(),
                prompt: prompt.clone(),
                created_at_ms: ts.saturating_sub(1000),
                kind: Some("video".to_string()),
                arena_models: None,
                arena_results: None,
                ref_image: None,
                ref_strength: None,
                image_path: None,
                video_path: None,
                frames: None,
                fps: None,
                duration_sec: None,
                video_mode: Some("t2v".to_string()),
                video_phase: None,
                filename: None,
                width: None,
                height: None,
                steps: None,
                seed,
                model_id: Some("ltx-2.3-video".to_string()),
                model_name: Some("LTX-2.3 Distilled".to_string()),
                quantize: Some(4),
                elapsed_sec: None,
                ttft_ms: None,
                token_count: None,
                max_tokens: None,
                token_speed_tps: None,
                active_mem_gb: None,
                peak_mem_gb: None,
                file_size_mb: None,
                has_trace: false,
                status: None,
                stopped_step: None,
                stopped_percent: None,
                badge_text: None,
                partial_preview_b64: None,
                partial_trace_path: None,
                effective_prompt: None,
                context_mode: None,
            };

            let assistant_msg = ChatMessage {
                id: format!("msg_va_{}_{}", ts, idx),
                role: "assistant".to_string(),
                prompt,
                created_at_ms: ts,
                kind: Some("video".to_string()),
                arena_models: None,
                arena_results: None,
                ref_image: None,
                ref_strength: None,
                image_path: None,
                video_path: Some(path_str),
                frames: None,
                fps: Some(24),
                duration_sec: None,
                video_mode: Some("t2v".to_string()),
                video_phase: None,
                filename: Some(filename.clone()),
                width: None,
                height: None,
                steps: None,
                seed,
                model_id: Some("ltx-2.3-video".to_string()),
                model_name: Some("LTX-2.3 Distilled".to_string()),
                quantize: Some(4),
                elapsed_sec: None,
                ttft_ms: None,
                token_count: None,
                max_tokens: None,
                token_speed_tps: None,
                active_mem_gb: None,
                peak_mem_gb: None,
                file_size_mb: Some(file_size_mb),
                has_trace: false,
                status: Some("done".to_string()),
                stopped_step: None,
                stopped_percent: Some(100),
                badge_text: None,
                partial_preview_b64: None,
                partial_trace_path: None,
                effective_prompt: None,
                context_mode: None,
            };

            sessions.push(ChatSession {
                id: format!("sess_vid_mig_{}_{}", ts, idx),
                title,
                created_at_ms: ts,
                updated_at_ms: ts,
                messages: vec![user_msg, assistant_msg],
                session_kind: Some("video".to_string()),
                archived: false,
                archived_at_ms: None,
            });

            migrated_names.insert(filename);
            imported_any = true;
            marker_dirty = true;
        }

        if marker_dirty {
            let mut list: Vec<String> = migrated_names.into_iter().collect();
            list.sort();
            if let Ok(json_str) = serde_json::to_string_pretty(&list) {
                let _ = fs::create_dir_all(&self.outputs_dir);
                let _ = fs::write(&marker_file, json_str);
            }
        }

        imported_any
    }

    pub fn save(&self, sessions: &[ChatSession]) -> Result<(), String> {
        let _ = fs::create_dir_all(&self.outputs_dir);
        let tmp = self.outputs_dir.join("sessions.json.tmp");
        let serialized = serde_json::to_string_pretty(sessions)
            .map_err(|e| format!("序列化会话失败: {}", e))?;
        fs::write(&tmp, serialized).map_err(|e| format!("写入会话临时文件失败: {}", e))?;
        fs::rename(&tmp, &self.store_file).map_err(|e| format!("保存会话文件失败: {}", e))
    }

    pub fn trace_path_for(&self, image_path: &Path) -> PathBuf {
        let stem = image_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("trace");
        self.outputs_dir
            .join("traces")
            .join(format!("{}.trace.jsonl", stem))
    }

    fn migrate_existing_outputs(&self) -> Vec<ChatSession> {
        let Ok(rd) = fs::read_dir(&self.outputs_dir) else {
            return Vec::new();
        };

        let mut files: Vec<(u64, PathBuf, u64)> = Vec::new();
        for entry in rd.flatten() {
            let path = entry.path();
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if ext != "png" && ext != "jpg" && ext != "jpeg" && ext != "webp" {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let ts = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or_else(now_ms);
            files.push((ts, path, meta.len()));
        }

        files.sort_by(|a, b| b.0.cmp(&a.0));

        let mut sessions = Vec::new();
        for (idx, (ts, path, byte_len)) in files.into_iter().enumerate() {
            let filename = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("image.png")
                .to_string();
            let (width, height) = read_png_dimensions(&path).unwrap_or((1024, 1024));
            let file_size_mb = ((byte_len as f64) / (1024.0 * 1024.0) * 100.0).round() / 100.0;
            let trace_path = self.trace_path_for(&path);
            let has_trace = trace_path.is_file();

            let mut prompt = format!("历史生成作品 · {}", filename);
            let mut seed = extract_seed_from_filename(&filename);
            let mut steps = Some(9u32);
            let mut quantize = Some(4u32);
            let mut elapsed_sec = None;
            let mut peak_mem_gb = None;
            let mut active_mem_gb = None;
            let mut token_count = None;
            let max_tokens = Some(512u32);
            let mut token_speed_tps = None;
            let mut ttft_ms = None;
            let mut ref_image = None;
            let mut ref_strength = None;

            if has_trace {
                if let Ok(raw) = fs::read_to_string(&trace_path) {
                    if let Some(first_line) = raw.lines().next() {
                        if let Ok(val) = serde_json::from_str::<Value>(first_line) {
                            if let Some(meta) = val.get("meta") {
                                if let Some(p) = meta.get("prompt").and_then(|v| v.as_str()) {
                                    if !p.trim().is_empty() {
                                        prompt = p.trim().to_string();
                                    }
                                }
                                if let Some(q) = meta.get("quantize_bits").and_then(|v| v.as_u64()) {
                                    quantize = Some(q as u32);
                                }
                                if let Some(r) = meta.get("ref_image").and_then(|v| v.as_str()) {
                                    if Path::new(r).is_file() {
                                        ref_image = Some(r.to_string());
                                    }
                                }
                                ref_strength = meta.get("ref_strength").and_then(|v| v.as_f64());
                            }
                            if let Some(sum) = val.get("summary") {
                                if let Some(s) = sum.get("seed").and_then(|v| v.as_i64()) {
                                    seed = Some(s);
                                }
                                if let Some(st) = sum.get("steps").and_then(|v| v.as_u64()) {
                                    steps = Some(st as u32);
                                }
                                elapsed_sec = sum.get("elapsed_sec").and_then(|v| v.as_f64());
                                peak_mem_gb = sum.get("peak_mem_gb").and_then(|v| v.as_f64());
                                active_mem_gb = sum.get("active_mem_gb").and_then(|v| v.as_f64());
                                token_count = sum
                                    .get("token_count")
                                    .and_then(|v| v.as_u64())
                                    .map(|n| n as u32);
                                token_speed_tps =
                                    sum.get("token_speed_tps").and_then(|v| v.as_f64());
                                ttft_ms = sum.get("ttft_ms").and_then(|v| v.as_f64());
                            }
                        }
                    }
                }
            }

            let title = summarize_title(&prompt, &filename);
            let sid = format!("sess_mig_{}_{}", ts, idx);

            let user_msg = ChatMessage {
                id: format!("msg_u_{}", idx),
                role: "user".to_string(),
                prompt: prompt.clone(),
                created_at_ms: ts.saturating_sub(1000),
                kind: None,
                arena_models: None,
                arena_results: None,
                ref_image: ref_image.clone(),
                ref_strength,
                image_path: None,
                video_path: None,
                frames: None,
                fps: None,
                duration_sec: None,
                video_mode: None,
                video_phase: None,
                filename: None,
                width: None,
                height: None,
                steps: None,
                seed: None,
                model_id: None,
                model_name: None,
                quantize: None,
                elapsed_sec: None,
                ttft_ms: None,
                token_count: None,
                max_tokens: None,
                token_speed_tps: None,
                active_mem_gb: None,
                peak_mem_gb: None,
                file_size_mb: None,
                has_trace: false,
                status: None,
                stopped_step: None,
                stopped_percent: None,
                badge_text: None,
                partial_preview_b64: None,
                partial_trace_path: None,
                effective_prompt: None,
                context_mode: None,
            };

            let assistant_msg = ChatMessage {
                id: format!("msg_a_{}", idx),
                role: "assistant".to_string(),
                prompt,
                created_at_ms: ts,
                kind: None,
                arena_models: None,
                arena_results: None,
                ref_image,
                ref_strength,
                image_path: Some(path.to_string_lossy().to_string()),
                video_path: None,
                frames: None,
                fps: None,
                duration_sec: None,
                video_mode: None,
                video_phase: None,
                filename: Some(filename),
                width: Some(width),
                height: Some(height),
                steps,
                seed,
                model_id: None,
                model_name: None,
                quantize,
                elapsed_sec,
                ttft_ms,
                token_count,
                max_tokens,
                token_speed_tps,
                active_mem_gb,
                peak_mem_gb,
                file_size_mb: Some(file_size_mb),
                has_trace,
                status: Some("done".to_string()),
                stopped_step: None,
                stopped_percent: None,
                badge_text: None,
                partial_preview_b64: None,
                partial_trace_path: None,
                effective_prompt: None,
                context_mode: None,
            };

            sessions.push(ChatSession {
                id: sid,
                title,
                created_at_ms: ts,
                updated_at_ms: ts,
                messages: vec![user_msg, assistant_msg],
                session_kind: None,
                archived: false,
                archived_at_ms: None,
            });
        }

        sessions
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn summarize_title(prompt: &str, fallback: &str) -> String {
    let cleaned = prompt
        .replace('\n', " ")
        .trim()
        .to_string();
    if cleaned.starts_with("历史生成作品") || cleaned.is_empty() {
        return fallback.trim_end_matches(".png").to_string();
    }
    let chars: Vec<char> = cleaned.chars().collect();
    if chars.len() <= 14 {
        cleaned
    } else {
        chars[..14].iter().collect::<String>() + "…"
    }
}

pub fn read_png_dimensions(path: &Path) -> Option<(u32, u32)> {
    let mut f = File::open(path).ok()?;
    let mut header = [0u8; 24];
    f.read_exact(&mut header).ok()?;
    if &header[0..8] != b"\x89PNG\r\n\x1a\n" {
        return None;
    }
    let w = u32::from_be_bytes([header[16], header[17], header[18], header[19]]);
    let h = u32::from_be_bytes([header[20], header[21], header[22], header[23]]);
    Some((w, h))
}

pub fn extract_seed_from_filename(name: &str) -> Option<i64> {
    let idx = name.find("_seed")?;
    let rest = &name[idx + 5..];
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<i64>().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orphan_videos_migrate_once_and_do_not_resurrect() {
        let tmp = std::env::temp_dir().join(format!("corse_vid_mig_{}", now_ms()));
        let vids = tmp.join("videos");
        fs::create_dir_all(&vids).unwrap();
        let mp4 = vids.join("ltx23_20270101_171105_seed94665.mp4");
        fs::write(&mp4, vec![0u8; 4096]).unwrap();

        let store = SessionStore::new(tmp.clone());
        let loaded = store.load_or_migrate();
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].session_kind.as_deref(), Some("video"));
        assert_eq!(loaded[0].messages.len(), 2);
        assert_eq!(
            loaded[0].messages[1].video_path.as_deref(),
            Some(mp4.to_string_lossy().as_ref())
        );
        assert_eq!(loaded[0].messages[1].seed, Some(94665));

        // Simulate user deleting the migrated session from the sidebar
        store.save(&[]).unwrap();
        let reloaded = store.load_or_migrate();
        assert!(reloaded.is_empty());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn moved_outputs_directory_rebases_session_paths_automatically() {
        let new_outputs = std::env::temp_dir().join(format!("corse_rebase_{}", now_ms()));
        let vids = new_outputs.join("videos");
        let refs = new_outputs.join("refs");
        let traces = new_outputs.join("traces");
        fs::create_dir_all(&vids).unwrap();
        fs::create_dir_all(&refs).unwrap();
        fs::create_dir_all(&traces).unwrap();

        let img_file = new_outputs.join("corse_20270102_seed42.png");
        let pk_file = new_outputs.join("flux3_20270102_seed42.png");
        let vid_file = vids.join("ltx23_20270102_seed99.mp4");
        let ref_file = refs.join("paste_123_1.png");
        let trace_file = traces.join("corse_20270102_seed42.trace.jsonl");
        for f in [&img_file, &pk_file, &vid_file, &ref_file, &trace_file] {
            fs::write(f, b"stub").unwrap();
        }

        let old_json = serde_json::json!([
            {
                "id": "sess_1",
                "title": "迁移测试",
                "created_at_ms": 1000,
                "updated_at_ms": 2000,
                "messages": [
                    {
                        "id": "m1",
                        "role": "assistant",
                        "prompt": "test",
                        "created_at_ms": 1500,
                        "image_path": "/Users/someone/Documents/Corse/outputs/corse_20270102_seed42.png",
                        "ref_image": "/Users/someone/Documents/Corse/outputs/refs/paste_123_1.png",
                        "video_path": "/Users/someone/Documents/local-llm/outputs/videos/ltx23_20270102_seed99.mp4",
                        "arena_results": [
                            {
                                "model_id": "flux3-image-klein",
                                "status": "done",
                                "image_path": "/Users/someone/Documents/local-llm/outputs/flux3_20270102_seed42.png"
                            }
                        ]
                    }
                ]
            }
        ]);
        fs::write(
            new_outputs.join("sessions.json"),
            serde_json::to_string_pretty(&old_json).unwrap(),
        )
        .unwrap();

        let store = SessionStore::new(new_outputs.clone());
        let loaded = store.load_or_migrate();
        let m = &loaded[0].messages[0];
        assert_eq!(
            m.image_path.as_deref(),
            Some(img_file.to_string_lossy().as_ref())
        );
        assert_eq!(
            m.ref_image.as_deref(),
            Some(ref_file.to_string_lossy().as_ref())
        );
        assert_eq!(
            m.video_path.as_deref(),
            Some(vid_file.to_string_lossy().as_ref())
        );
        assert!(m.has_trace);
        assert_eq!(
            m.arena_results.as_ref().unwrap()[0].image_path.as_deref(),
            Some(pk_file.to_string_lossy().as_ref())
        );

        let _ = fs::remove_dir_all(&new_outputs);
    }
}
