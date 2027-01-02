mod engine;
mod sessions;

use engine::{AppInfo, ArenaParams, GenerateParams, MlxEngine, VideoItem, VideoParams};
use serde_json::{json, Value};
use sessions::ChatSession;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

struct AppState {
    engine: Arc<MlxEngine>,
    allow_exit: AtomicBool,
    quit_dialog_open: AtomicBool,
    locale: Mutex<String>,
}

fn normalize_locale(raw: &str) -> &'static str {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.starts_with("ja") {
        "ja"
    } else if lower.starts_with("zh") {
        "zh-CN"
    } else {
        "en"
    }
}

fn current_locale(app: &AppHandle) -> &'static str {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(guard) = st.locale.lock() {
            return normalize_locale(&guard);
        }
    }
    "zh-CN"
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn request_quit_confirmation(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.allow_exit.load(Ordering::SeqCst) {
        return;
    }
    // 防止连续按 ⌘Q 弹出多个确认框
    if state.quit_dialog_open.swap(true, Ordering::SeqCst) {
        return;
    }

    let is_busy = state.engine.is_generating();
    let loc = current_locale(app);
    let (title, body, kind, buttons) = match (loc, is_busy) {
        ("en", true) => (
            "Quit Corse?",
            "Local MLX rendering is currently in progress.\n\nQuitting will stop the active generation and free unified memory. Click \"Keep Rendering\" or close the window (⌘W) to keep running in the background.",
            MessageDialogKind::Warning,
            MessageDialogButtons::OkCancelCustom("Quit Anyway".to_string(), "Keep Rendering".to_string()),
        ),
        ("en", false) => (
            "Quit Corse?",
            "Are you sure you want to quit Corse?\n\nQuitting will stop the local MLX engine and release resident memory. Close the window (⌘W) instead to hide Corse in the Dock and keep models warm.",
            MessageDialogKind::Info,
            MessageDialogButtons::OkCancelCustom("Quit Corse".to_string(), "Cancel".to_string()),
        ),
        ("ja", true) => (
            "Corse を終了しますか？",
            "現在ローカル MLX モデルでレンダリング中です。\n\n終了すると進行中の生成が中断され、メモリが解放されます。バックグラウンドで継続する場合は「生成を続ける」か、ウィンドウを閉じて（⌘W）Dock に隠してください。",
            MessageDialogKind::Warning,
            MessageDialogButtons::OkCancelCustom("強制終了".to_string(), "生成を続ける".to_string()),
        ),
        ("ja", false) => (
            "Corse を終了しますか？",
            "Corse を終了してもよろしいですか？\n\n終了するとローカル MLX 推論プロセスが停止し常駐メモリが解放されます。モデルを常駐させたまま隠す場合はウィンドウを閉じて（⌘W）ください。",
            MessageDialogKind::Info,
            MessageDialogButtons::OkCancelCustom("Corse を終了".to_string(), "キャンセル".to_string()),
        ),
        (_, true) => (
            "确认退出 Corse？",
            "当前有图片或视频正在使用本地 MLX 模型渲染中。\n\n退出应用将立即中断本次生成并释放显存；若希望保持后台继续算完，请点「继续渲染」，或点击窗口左上角红色关闭按钮将其隐藏到程序坞。",
            MessageDialogKind::Warning,
            MessageDialogButtons::OkCancelCustom("仍然退出".to_string(), "继续渲染".to_string()),
        ),
        (_, false) => (
            "确认退出 Corse？",
            "确定要退出 Corse 吗？\n\n退出后将关闭本地 MLX 推理进程并释放常驻内存；若想保留模型常驻后台，点击左上角红色关闭按钮即可隐藏窗口，随时从程序坞重新打开。",
            MessageDialogKind::Info,
            MessageDialogButtons::OkCancelCustom("退出 Corse".to_string(), "取消".to_string()),
        ),
    };

    let app_handle = app.clone();
    app.dialog()
        .message(body)
        .title(title)
        .kind(kind)
        .buttons(buttons)
        .show(move |confirmed| {
            let st = app_handle.state::<AppState>();
            st.quit_dialog_open.store(false, Ordering::SeqCst);
            if confirmed {
                st.allow_exit.store(true, Ordering::SeqCst);
                st.engine.shutdown_worker();
                app_handle.exit(0);
            }
        });
}

fn build_app_menu(app: &AppHandle, locale: &str) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let (
        about_l,
        check_upd_l,
        services_l,
        hide_l,
        hide_others_l,
        show_all_l,
        quit_l,
        edit_l,
        undo_l,
        redo_l,
        cut_l,
        copy_l,
        paste_l,
        select_all_l,
        win_l,
        show_main_l,
        min_l,
        zoom_l,
        close_l,
        front_l,
    ) = match normalize_locale(locale) {
        "en" => (
            "About Corse",
            "Check for Updates…",
            "Services",
            "Hide Corse",
            "Hide Others",
            "Show All",
            "Quit Corse",
            "Edit",
            "Undo",
            "Redo",
            "Cut",
            "Copy",
            "Paste",
            "Select All",
            "Window",
            "Show Main Window",
            "Minimize",
            "Zoom",
            "Hide Window",
            "Bring All to Front",
        ),
        "ja" => (
            "Corse について",
            "アップデートを確認…",
            "サービス",
            "Corse を非表示",
            "ほかを非表示",
            "すべてを表示",
            "Corse を終了",
            "編集",
            "取り消す",
            "やり直す",
            "カット",
            "コピー",
            "ペースト",
            "すべてを選択",
            "ウインドウ",
            "メインウインドウを表示",
            "しまう",
            "拡大／縮小",
            "ウインドウを隠す",
            "すべてを手前に移動",
        ),
        _ => (
            "关于 Corse",
            "检查更新…",
            "服务",
            "隐藏 Corse",
            "隐藏其他",
            "全部显示",
            "退出 Corse",
            "编辑",
            "撤销",
            "重做",
            "剪切",
            "拷贝",
            "粘贴",
            "全选",
            "窗口",
            "显示主窗口",
            "最小化",
            "缩放",
            "隐藏窗口",
            "前置全部窗口",
        ),
    };

    let check_updates_item = MenuItemBuilder::with_id("check_updates", check_upd_l).build(app)?;
    let quit_item = MenuItemBuilder::with_id("quit_corse", quit_l)
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;
    let show_main_item = MenuItemBuilder::with_id("show_main_window", show_main_l)
        .accelerator("CmdOrCtrl+0")
        .build(app)?;

    let app_submenu = SubmenuBuilder::new(app, "Corse")
        .item(&PredefinedMenuItem::about(app, Some(about_l), None)?)
        .item(&check_updates_item)
        .separator()
        .item(&PredefinedMenuItem::services(app, Some(services_l))?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some(hide_l))?)
        .item(&PredefinedMenuItem::hide_others(app, Some(hide_others_l))?)
        .item(&PredefinedMenuItem::show_all(app, Some(show_all_l))?)
        .separator()
        .item(&quit_item)
        .build()?;

    let edit_submenu = SubmenuBuilder::new(app, edit_l)
        .item(&PredefinedMenuItem::undo(app, Some(undo_l))?)
        .item(&PredefinedMenuItem::redo(app, Some(redo_l))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some(cut_l))?)
        .item(&PredefinedMenuItem::copy(app, Some(copy_l))?)
        .item(&PredefinedMenuItem::paste(app, Some(paste_l))?)
        .item(&PredefinedMenuItem::select_all(app, Some(select_all_l))?)
        .build()?;

    let window_submenu = SubmenuBuilder::new(app, win_l)
        .item(&show_main_item)
        .separator()
        .item(&PredefinedMenuItem::minimize(app, Some(min_l))?)
        .item(&PredefinedMenuItem::zoom(app, Some(zoom_l))?)
        .item(&PredefinedMenuItem::close_window(app, Some(close_l))?)
        .separator()
        .item(&PredefinedMenuItem::bring_all_to_front(app, Some(front_l))?)
        .build()?;

    MenuBuilder::new(app)
        .items(&[&app_submenu, &edit_submenu, &window_submenu])
        .build()
}

#[tauri::command]
fn set_app_locale(app: AppHandle, state: State<'_, AppState>, locale: String) -> Result<(), String> {
    let norm = normalize_locale(&locale);
    if let Ok(mut guard) = state.locale.lock() {
        *guard = norm.to_string();
    }
    let menu = build_app_menu(&app, norm).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn set_window_mode(app: AppHandle, mode: String) -> Result<(), String> {
    let Some(win) = app.get_webview_window("main") else {
        return Ok(());
    };
    if mode == "welcome" {
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(880.0, 620.0)));
        let _ = win.set_size(tauri::LogicalSize::new(1120.0, 760.0));
        let _ = win.center();
    } else {
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(1080.0, 700.0)));
        let scale = win.scale_factor().unwrap_or(2.0);
        let cur_logical_w = win
            .inner_size()
            .map(|s| (s.width as f64) / scale)
            .unwrap_or(780.0);
        if cur_logical_w < 1100.0 {
            let _ = win.set_size(tauri::LogicalSize::new(1460.0, 920.0));
            let _ = win.center();
        }
    }
    Ok(())
}

#[tauri::command]
fn ensure_mlx_env(state: State<'_, AppState>, mirror_mode: Option<String>) -> Result<(), String> {
    state.engine.ensure_mlx_env(mirror_mode)
}

#[tauri::command]
fn get_app_info(state: State<'_, AppState>) -> AppInfo {
    let _ = state.engine.send_command(&json!({"action": "ping"}));
    state.engine.app_info()
}

#[tauri::command]
fn save_sessions(state: State<'_, AppState>, sessions: Vec<ChatSession>) -> Result<(), String> {
    state.engine.sessions_store.save(&sessions)
}

#[tauri::command]
fn generate_image(state: State<'_, AppState>, params: GenerateParams) -> Result<(), String> {
    let cmd = json!({
        "action": "generate",
        "req_id": params.req_id,
        "session_id": params.session_id,
        "model_id": params.model_id.unwrap_or_else(|| "z-image-turbo".to_string()),
        "prompt": params.prompt,
        "width": params.width,
        "height": params.height,
        "steps": params.steps,
        "seed": params.seed,
        "quantize": params.quantize,
        "use_fp16": params.use_fp16,
        "ref_image": params.ref_image,
        "ref_strength": params.ref_strength.unwrap_or(0.35),
        "preview_mode": params.preview_mode.unwrap_or_else(|| "fast".to_string()),
        "needs_title": params.needs_title,
        "history": params.history,
    });
    state.engine.send_command(&cmd)
}

#[tauri::command]
fn get_model_catalog(state: State<'_, AppState>) -> Value {
    state.engine.query_catalog()
}

#[tauri::command]
fn arena_generate(state: State<'_, AppState>, params: ArenaParams) -> Result<(), String> {
    let cmd = json!({
        "action": "arena_generate",
        "req_id": params.req_id,
        "models": params.models,
        "prompt": params.prompt,
        "width": params.width,
        "height": params.height,
        "seed": params.seed,
        "use_fp16": params.use_fp16,
        "preview_mode": params.preview_mode.unwrap_or_else(|| "fast".to_string()),
        "use_default_steps": params.use_default_steps.unwrap_or(true),
        "steps": params.steps.unwrap_or(9),
    });
    state.engine.send_command(&cmd)
}

#[tauri::command]
fn start_model_download(
    state: State<'_, AppState>,
    model_id: String,
    mirror_mode: Option<String>,
) -> Result<(), String> {
    state.engine.start_download(model_id, mirror_mode)
}

#[tauri::command]
fn cancel_model_download(state: State<'_, AppState>) {
    state.engine.cancel_download();
}

#[tauri::command]
fn delete_local_model(state: State<'_, AppState>, model_id: String) -> Result<Value, String> {
    state.engine.delete_local_model(&model_id)?;
    Ok(state.engine.query_catalog())
}

#[tauri::command]
fn generate_video(state: State<'_, AppState>, params: VideoParams) -> Result<(), String> {
    state.engine.start_video_generation(params)
}

#[tauri::command]
fn cancel_video(state: State<'_, AppState>) {
    state.engine.cancel_video();
}

#[tauri::command]
fn list_videos(state: State<'_, AppState>) -> Vec<VideoItem> {
    state.engine.list_videos()
}

#[tauri::command]
fn save_pasted_image(
    state: State<'_, AppState>,
    bytes: Vec<u8>,
    mime: Option<String>,
) -> Result<String, String> {
    state.engine.save_pasted_image(bytes, mime)
}

#[tauri::command]
fn summarize_session_title(state: State<'_, AppState>, session_id: String, prompt: String) {
    state.engine.summarize_title_async(session_id, prompt);
}

#[tauri::command]
fn cancel_generation(state: State<'_, AppState>) {
    state.engine.cancel_current();
}

#[tauri::command]
fn restart_engine(state: State<'_, AppState>) {
    state.engine.spawn_worker();
}

#[tauri::command]
fn reveal_in_finder(path: String) {
    let _ = Command::new("open").arg("-R").arg(path).spawn();
}

#[tauri::command]
fn open_in_preview(path: String) {
    let _ = Command::new("open").arg(path).spawn();
}

fn decode_base64_str(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err("无效的 Base64 图像数据".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

fn decode_data_url(data_url: &str) -> Result<(Vec<u8>, &'static str), String> {
    let Some((header, b64)) = data_url.split_once(',') else {
        return Err("无效的 Data URL 图像".to_string());
    };
    let ext = if header.contains("image/jpeg") || header.contains("image/jpg") {
        "jpg"
    } else if header.contains("image/webp") {
        "webp"
    } else {
        "png"
    };
    let bytes = decode_base64_str(b64)?;
    if bytes.is_empty() {
        return Err("图像数据为空".to_string());
    }
    Ok((bytes, ext))
}

#[tauri::command]
fn copy_image_to_clipboard(path: Option<String>, data_url: Option<String>) -> Result<(), String> {
    let mut temp_file: Option<std::path::PathBuf> = None;
    let target_path: std::path::PathBuf = if let Some(p) = path.filter(|s| !s.trim().is_empty()) {
        let pb = std::path::PathBuf::from(&p);
        if !pb.is_file() {
            return Err("源图像文件不存在".to_string());
        }
        pb
    } else if let Some(du) = data_url.filter(|s| !s.trim().is_empty()) {
        let (bytes, ext) = decode_data_url(&du)?;
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let tmp = std::env::temp_dir().join(format!("corse_clip_{}.{}", ts, ext));
        std::fs::write(&tmp, bytes).map_err(|e| format!("写入临时剪贴板图像失败: {}", e))?;
        temp_file = Some(tmp.clone());
        tmp
    } else {
        return Err("未提供可复制的图像".to_string());
    };

    let jxa = r#"
ObjC.import('AppKit');
function run(argv) {
  var p = argv[0];
  var data = $.NSData.dataWithContentsOfFile(p);
  if (!data || data.isNil()) { throw new Error('无法读取图像文件'); }
  var img = $.NSImage.alloc.initWithData(data);
  if (!img || img.isNil()) { throw new Error('无效的图像格式'); }
  var pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  var tiff = img.TIFFRepresentation;
  var rep = tiff && !tiff.isNil() ? $.NSBitmapImageRep.imageRepWithData(tiff) : null;
  var png = rep && !rep.isNil() ? rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})) : null;
  if (png && !png.isNil()) {
    pb.setDataForType(png, $.NSPasteboardTypePNG);
  }
  if (tiff && !tiff.isNil()) {
    pb.setDataForType(tiff, $.NSPasteboardTypeTIFF);
  }
  return 'ok';
}
"#;

    let output = Command::new("osascript")
        .args(["-l", "JavaScript", "-e", jxa])
        .arg(&target_path)
        .output()
        .map_err(|e| format!("调用 macOS 剪贴板失败: {}", e))?;

    if let Some(tmp) = temp_file {
        let _ = std::fs::remove_file(tmp);
    }

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "复制图像到剪贴板失败".to_string()
        } else {
            format!("复制图像失败: {}", stderr)
        });
    }
    Ok(())
}

#[tauri::command]
async fn save_image_as(
    app: AppHandle,
    path: Option<String>,
    data_url: Option<String>,
    suggested_name: Option<String>,
) -> Result<Option<String>, String> {
    let default_name = suggested_name
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            path.as_ref()
                .and_then(|p| Path::new(p).file_name())
                .map(|n| n.to_string_lossy().to_string())
        })
        .unwrap_or_else(|| "corse_image.png".to_string());

    let loc = current_locale(&app);
    let (dialog_title, filter_label) = match loc {
        "en" => ("Save Image As", "Image Files"),
        "ja" => ("画像を別名で保存", "画像ファイル"),
        _ => ("另存为图片", "图像文件"),
    };

    let app_clone = app.clone();
    let default_name_clone = default_name.clone();
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .set_title(dialog_title)
            .set_file_name(&default_name_clone)
            .add_filter(filter_label, &["png", "jpg", "jpeg", "webp"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("打开另存为对话框失败: {}", e))?;

    let Some(file_path) = chosen else {
        return Ok(None);
    };
    let dest = file_path
        .into_path()
        .map_err(|_| "所选保存路径不受支持".to_string())?;

    if let Some(src) = path.filter(|s| !s.trim().is_empty()) {
        let src_pb = Path::new(&src);
        if !src_pb.is_file() {
            return Err("源图像文件不存在".to_string());
        }
        std::fs::copy(src_pb, &dest).map_err(|e| format!("保存图像失败: {}", e))?;
    } else if let Some(du) = data_url.filter(|s| !s.trim().is_empty()) {
        let (bytes, _) = decode_data_url(&du)?;
        std::fs::write(&dest, bytes).map_err(|e| format!("保存图像失败: {}", e))?;
    } else {
        return Err("未提供可保存的图像".to_string());
    }

    Ok(Some(dest.to_string_lossy().to_string()))
}

#[tauri::command]
fn open_outputs_folder(state: State<'_, AppState>) {
    let _ = Command::new("open").arg(&state.engine.outputs_dir).spawn();
}

#[tauri::command]
fn open_models_folder(state: State<'_, AppState>) {
    let _ = Command::new("open").arg(&state.engine.models_dir).spawn();
}

#[tauri::command]
fn get_trace_for_image(state: State<'_, AppState>, path: String) -> Result<Option<Value>, String> {
    state.engine.load_trace_for_image(&path)
}

#[tauri::command]
fn reveal_trace_file(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let tp = state.engine.trace_path_for_image(Path::new(&path));
    if !tp.is_file() {
        return Err("该图片尚未生成对应的 .trace.jsonl 文件".to_string());
    }
    let _ = Command::new("open").arg("-R").arg(&tp).spawn();
    Ok(())
}

#[tauri::command]
fn delete_image(state: State<'_, AppState>, path: String) -> Result<(), String> {
    state.engine.delete_output_image(&path)
}

#[tauri::command]
fn prepare_for_relaunch(state: State<'_, AppState>) {
    state.allow_exit.store(true, Ordering::SeqCst);
    state.engine.shutdown_worker();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let engine = Arc::new(MlxEngine::new(app.handle().clone()));
            let has_models = engine.has_any_installed_model();

            // 显式放行 ~/.corse、.corse-dev 与 outputs/videos 到 Tauri asset:// 协议白名单
            // （macOS Unix 下 Tauri 默认 requireLiteralLeadingDot=true 会拦截以 `.` 开头的目录）
            let asset_scope = app.asset_protocol_scope();
            let _ = asset_scope.allow_directory(&engine.data_dir, true);
            let _ = asset_scope.allow_directory(&engine.outputs_dir, true);
            let _ = asset_scope.allow_directory(&engine.videos_dir, true);

            app.manage(AppState {
                engine,
                allow_exit: AtomicBool::new(false),
                quit_dialog_open: AtomicBool::new(false),
                locale: Mutex::new("zh-CN".to_string()),
            });

            // 安装自定义 macOS 菜单栏：保留标准编辑/窗口快捷键，并将 ⌘Q 路由到二次确认退出
            let menu = build_app_menu(app.handle(), "zh-CN")?;
            app.set_menu(menu)?;

            // 首启 0 模型以宽敞 1120×760 Welcome 居中显示；已有模型直接 1460×920 展开工作台（零尺寸闪烁）
            if let Some(win) = app.get_webview_window("main") {
                if has_models {
                    let _ = win.set_min_size(Some(tauri::LogicalSize::new(1080.0, 700.0)));
                    let _ = win.set_size(tauri::LogicalSize::new(1460.0, 920.0));
                } else {
                    let _ = win.set_min_size(Some(tauri::LogicalSize::new(880.0, 620.0)));
                    let _ = win.set_size(tauri::LogicalSize::new(1120.0, 760.0));
                }
                let _ = win.center();
                let _ = win.show();
            }

            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "quit_corse" => request_quit_confirmation(app),
            "show_main_window" => show_main_window(app),
            "check_updates" => {
                show_main_window(app);
                let _ = app.emit("menu-check-updates", ());
            }
            _ => {}
        })
        .on_window_event(|window, event| {
            // 符合 macOS 原生习惯：点击左上角红灯 × 或按 ⌘W 隐藏窗口到后台，不退出应用、不中断渲染
            if let WindowEvent::CloseRequested { api, .. } = event {
                let st = window.app_handle().state::<AppState>();
                if !st.allow_exit.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            save_sessions,
            generate_image,
            save_pasted_image,
            summarize_session_title,
            cancel_generation,
            restart_engine,
            reveal_in_finder,
            open_in_preview,
            copy_image_to_clipboard,
            save_image_as,
            open_outputs_folder,
            open_models_folder,
            get_trace_for_image,
            reveal_trace_file,
            delete_image,
            get_model_catalog,
            arena_generate,
            start_model_download,
            cancel_model_download,
            delete_local_model,
            generate_video,
            cancel_video,
            list_videos,
            set_app_locale,
            get_app_version,
            set_window_mode,
            ensure_mlx_env,
            prepare_for_relaunch,
        ])
        .build(tauri::generate_context!())
        .expect("构建 Corse 应用失败");

    app.run(|app_handle, event| match event {
        // 点击 macOS 程序坞（Dock）图标时重新唤醒并聚焦隐藏的主窗口
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => {
            show_main_window(app_handle);
        }
        // 拦截非显式确认触发的退出请求，弹出确认提示
        RunEvent::ExitRequested { api, .. } => {
            let st = app_handle.state::<AppState>();
            if !st.allow_exit.load(Ordering::SeqCst) {
                api.prevent_exit();
                request_quit_confirmation(app_handle);
            }
        }
        // 确认真正退出时立即终止并回收本地 MLX 推理子进程
        RunEvent::Exit => {
            if let Some(state) = app_handle.try_state::<AppState>() {
                state.engine.shutdown_worker();
            }
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    #[test]
    fn tauri_conf_asset_protocol_allows_dot_corse_directories() {
        let raw = include_str!("../tauri.conf.json");
        let v: serde_json::Value = serde_json::from_str(raw).expect("valid tauri.conf.json");
        let scope = &v["app"]["security"]["assetProtocol"]["scope"];
        assert_eq!(
            scope["requireLiteralLeadingDot"].as_bool(),
            Some(false),
            "assetProtocol.scope.requireLiteralLeadingDot must be false so ~/.corse and .corse-dev load images/videos on macOS"
        );
        let allow = scope["allow"].as_array().expect("scope.allow array");
        assert!(
            allow.iter().any(|x| x.as_str() == Some("$HOME/.corse/**")),
            "scope.allow must explicitly include $HOME/.corse/**"
        );
    }
}
