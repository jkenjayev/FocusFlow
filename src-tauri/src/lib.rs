// Desktop-only modules (menu bar, popover, island, overlay, focus controls, vault, sounds).
#[cfg(desktop)]
mod calendar;
#[cfg(desktop)]
mod desktop;
#[cfg(desktop)]
mod focus;
#[cfg(desktop)]
mod island;
#[cfg(desktop)]
mod level;
#[cfg(desktop)]
mod opener;
#[cfg(desktop)]
mod overlay;
#[cfg(desktop)]
mod player;
#[cfg(desktop)]
mod popover;
#[cfg(desktop)]
mod sound;
#[cfg(desktop)]
mod trayclick;
#[cfg(desktop)]
mod vault;
#[cfg(desktop)]
mod widget;
#[cfg(mobile)]
mod mobile_timer;
// Shared by every platform.
mod secrets;
mod storage;

use tauri::{AppHandle, Manager};

pub(crate) fn data_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

// ---- storage / secrets ------------------------------------------------------

#[tauri::command]
fn storage_get(app: AppHandle, name: String) -> Result<Option<String>, String> {
    storage::read(&data_dir(&app)?, &name)
}

#[tauri::command]
fn storage_set(app: AppHandle, name: String, value: String) -> Result<(), String> {
    storage::write_atomic(&data_dir(&app)?, &name, &value)
}

#[tauri::command]
fn storage_remove(app: AppHandle, name: String) -> Result<(), String> {
    storage::remove(&data_dir(&app)?, &name)
}

#[tauri::command]
fn secret_set(app: AppHandle, token: String) -> Result<(), String> {
    secrets::set(&data_dir(&app)?, &token)
}

#[tauri::command]
fn secret_get(app: AppHandle) -> Result<Option<String>, String> {
    secrets::get(&data_dir(&app)?)
}

#[tauri::command]
fn secret_delete(app: AppHandle) -> Result<(), String> {
    secrets::delete(&data_dir(&app)?)
}


#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(desktop)]
    let builder = desktop::configure(builder).invoke_handler(tauri::generate_handler![
        storage_get,
        storage_set,
        storage_remove,
        secret_set,
        secret_get,
        secret_delete,
        desktop::focus_dnd_enable,
        desktop::focus_dnd_disable,
        desktop::focus_shortcuts_list,
        desktop::focus_bgsounds_enable,
        desktop::focus_bgsounds_disable,
        desktop::player_start,
        desktop::player_resume,
        desktop::player_pause,
        desktop::player_volume,
        desktop::player_seek,
        desktop::tray_set_hide_when_notch,
        desktop::player_stop,
        desktop::focus_audio_silence,
        desktop::focus_audio_restore,
        desktop::focus_media_pause,
        desktop::focus_apps_hide,
        desktop::focus_apps_running,
        desktop::overlay_show,
        desktop::overlay_hide,
        desktop::overlay_skip,
        desktop::overlay_quote_like,
        desktop::overlay_quote_start,
        desktop::vault_check,
        desktop::vault_list,
        desktop::vault_read,
        desktop::vault_write,
        desktop::tray_set_title,
        desktop::tray_set_click_mode,
        desktop::tray_set_language,
        desktop::open_notion_page,
        desktop::sound_play,
        desktop::sound_say,
        desktop::app_set_dock_visible,
        desktop::island_configure,
        desktop::island_update,
        desktop::island_get_expanded,
        desktop::island_action,
        desktop::island_fit,
        desktop::island_last_state,
        desktop::popover_action,
        desktop::popover_fit,
        desktop::calendar_status,
        desktop::calendar_request_access,
        desktop::calendar_list,
        desktop::calendar_upcoming,
        desktop::calendar_log,
    ]);

    // Phones: the same storage and secret commands; links open through the opener plugin.
    #[cfg(mobile)]
    let builder = builder
        .plugin(tauri_plugin_opener::init())
        .plugin(mobile_timer::init())
        .invoke_handler(tauri::generate_handler![
            storage_get,
            storage_set,
            storage_remove,
            secret_set,
            secret_get,
            secret_delete,
        ]);

    let app = builder
        .build(tauri::generate_context!())
        .expect("error while building FocusFlow");

    #[cfg_attr(not(desktop), allow(unused_variables))]
    app.run(|handle, event| {
        #[cfg(desktop)]
        desktop::on_run_event(handle, &event);
    });
}
