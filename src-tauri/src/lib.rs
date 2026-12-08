mod assets;
mod document;
mod links;

use std::{path::PathBuf, sync::Mutex};

use assets::{respond_to_request, CurrentDocumentDirectory};
use document::{find_document_in_args, read_document_at, DocumentPayload};
use links::validate_external_url;
use tauri::{Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

pub struct PendingDocument(Mutex<Option<PathBuf>>);

impl PendingDocument {
    fn new(path: Option<PathBuf>) -> Self {
        Self(Mutex::new(path))
    }

    fn set(&self, path: PathBuf) {
        let mut pending = lock(&self.0);
        *pending = Some(path);
    }

    fn take(&self) -> Option<PathBuf> {
        let mut pending = lock(&self.0);
        pending.take()
    }
}

#[tauri::command]
fn read_document(
    path: String,
    current_directory: State<'_, CurrentDocumentDirectory>,
) -> Result<DocumentPayload, String> {
    let payload =
        read_document_at(std::path::Path::new(&path)).map_err(|error| error.to_string())?;
    current_directory.set(
        PathBuf::from(&payload.path)
            .parent()
            .map(std::path::Path::to_path_buf),
    );
    Ok(payload)
}

#[tauri::command]
fn take_startup_document(pending: State<'_, PendingDocument>) -> Option<String> {
    pending
        .take()
        .and_then(|path| path.to_str().map(str::to_string))
}

#[tauri::command]
fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = validate_external_url(&url).map_err(|error| error.to_string())?;
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|error| error.to_string())
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup_document = find_document_in_args(std::env::args_os().skip(1), None);

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            if let Some(path) =
                find_document_in_args(argv.iter().skip(1), Some(std::path::Path::new(&cwd)))
            {
                app.state::<PendingDocument>().set(path);
                let _ = app.emit("paperline-document-requested", ());
            }
            focus_main_window(app);
        }))
        .manage(PendingDocument::new(startup_document))
        .manage(CurrentDocumentDirectory::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .register_uri_scheme_protocol("paperline-asset", |context, request| {
            respond_to_request(context.app_handle(), request)
        })
        .invoke_handler(tauri::generate_handler![
            read_document,
            take_startup_document,
            open_external_url
        ]);

    builder
        .run(tauri::generate_context!())
        .expect("error while running Paperline");
}
