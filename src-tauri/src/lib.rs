mod focus;
mod island;
mod level;
mod opener;
mod overlay;
mod popover;
mod secrets;
mod sound;
mod storage;
mod trayclick;
mod vault;

use focus::{FocusController, SystemRunner};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};

type Focus = FocusController<SystemRunner>;
type Sound = sound::SoundController<SystemRunner>;

fn data_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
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
fn secret_set(token: String) -> Result<(), String> {
    secrets::set(&token)
}

#[tauri::command]
fn secret_get() -> Result<Option<String>, String> {
    secrets::get()
}

#[tauri::command]
fn secret_delete() -> Result<(), String> {
    secrets::delete()
}

// ---- focus controls (blocking work runs off the UI thread) -------------------

#[tauri::command]
async fn focus_dnd_enable(focus: State<'_, Focus>, on: String, off: String) -> Result<(), String> {
    focus.dnd_enable(&on, &off)
}

#[tauri::command]
async fn focus_dnd_disable(focus: State<'_, Focus>) -> Result<(), String> {
    focus.dnd_disable()
}

#[tauri::command]
async fn focus_shortcuts_list(focus: State<'_, Focus>) -> Result<Vec<String>, String> {
    focus.shortcuts_list()
}

#[tauri::command]
async fn focus_audio_silence(focus: State<'_, Focus>) -> Result<(), String> {
    focus.audio_silence()
}

#[tauri::command]
async fn focus_audio_restore(focus: State<'_, Focus>) -> Result<(), String> {
    focus.audio_restore()
}

#[tauri::command]
async fn focus_media_pause(focus: State<'_, Focus>) -> Result<Vec<String>, String> {
    Ok(focus.media_pause())
}

#[tauri::command]
async fn focus_apps_hide(focus: State<'_, Focus>, names: Vec<String>, quit: bool) -> Result<usize, String> {
    focus.apps_hide(&names, quit)
}

#[tauri::command]
async fn focus_apps_running(focus: State<'_, Focus>) -> Result<Vec<String>, String> {
    focus.apps_running()
}

// ---- Obsidian vault (every path is confined to the vault the user picked) ----------

#[tauri::command]
async fn vault_check(root: String) -> vault::VaultStatus {
    vault::check(&root)
}

#[tauri::command]
async fn vault_list(root: String, dir: String) -> Result<Vec<vault::VaultFile>, String> {
    vault::list(&root, &dir)
}

#[tauri::command]
async fn vault_read(root: String, rel: String) -> Result<String, String> {
    vault::read(&root, &rel)
}

#[tauri::command]
async fn vault_write(root: String, rel: String, content: String) -> Result<(), String> {
    vault::write(&root, &rel, &content)
}

// ---- signals --------------------------------------------------------------

#[tauri::command]
async fn sound_play(sound: State<'_, Sound>, name: String, volume: u8) -> Result<(), String> {
    sound.play(&name, volume)
}

#[tauri::command]
async fn sound_say(sound: State<'_, Sound>, text: String, volume: u8) -> Result<(), String> {
    sound.say(&text, volume)
}

// ---- overlay / tray ----------------------------------------------------------

#[tauri::command]
fn overlay_show(app: AppHandle, request: overlay::OverlayRequest) -> Result<(), String> {
    overlay::show(&app, &request)
}

#[tauri::command]
fn overlay_hide(app: AppHandle) {
    overlay::hide(&app);
}

#[tauri::command]
fn overlay_quote_like(app: AppHandle, id: String) -> Result<(), String> {
    overlay::request_quote_like(&app, &id)
}

#[tauri::command]
fn overlay_quote_start(app: AppHandle) {
    overlay::request_start(&app);
}

#[tauri::command]
fn overlay_skip(app: AppHandle) {
    overlay::request_skip(&app);
}

/// `false`: menu-bar only (no Dock icon). The bundle starts as an agent app (LSUIElement), so
/// only `true` needs to change anything.
#[tauri::command]
fn app_set_dock_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    app.set_dock_visibility(visible).map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, visible);
    Ok(())
}

/// Reads the saved "Show in the Dock" choice so the Dock icon is right from the first frame.
pub fn show_in_dock_from_json(json: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(json)
        .ok()
        .and_then(|v| v.pointer("/settings/showInDock").and_then(|b| b.as_bool()))
        .unwrap_or(false)
}

#[tauri::command]
fn island_configure(app: AppHandle, mode: String) -> Result<String, String> {
    island::configure(&app, island::Mode::parse(&mode)?).map(String::from)
}

#[tauri::command]
fn island_update(app: AppHandle, state: String) -> Result<(), String> {
    island::update(&app, state)
}

#[tauri::command]
fn island_set_expanded(app: AppHandle, expanded: bool) {
    island::set_expanded(&app, expanded);
}

#[tauri::command]
fn island_last_state(app: AppHandle) -> Option<String> {
    island::last_state(&app)
}

#[tauri::command]
fn popover_action(app: AppHandle, id: String) -> Result<(), String> {
    popover::action(&app, &id, show_main)
}

#[tauri::command]
fn island_action(app: AppHandle, id: String) -> Result<(), String> {
    island::action(&app, &id)
}

#[tauri::command]
fn open_notion_page(page_id: String) -> Result<(), String> {
    opener::open_notion_page(&page_id)
}

/// Changes what a click on the menu-bar timer does (and attaches/detaches the classic menu).
#[tauri::command]
fn tray_set_click_mode(app: AppHandle, mode: String) -> Result<(), String> {
    let mode = trayclick::ClickMode::parse(&mode)?;
    *app.state::<trayclick::TrayState>().mode.lock().map_err(|e| e.to_string())? = mode;
    if let Some(tray) = app.tray_by_id("main") {
        let menu = app.state::<TrayMenu>().0.clone();
        let res = if trayclick::menu_attached(mode) { tray.set_menu(Some(menu)) } else { tray.set_menu(None::<Menu<tauri::Wry>>) };
        res.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn tray_set_title(app: AppHandle, title: Option<String>) {
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_title(title.map(|t| t.chars().take(24).collect::<String>()));
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// The classic menu, kept so it can be attached or detached when the click mode changes.
struct TrayMenu(Menu<tauri::Wry>);

fn setup_tray(app: &AppHandle, mode: trayclick::ClickMode) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open FocusFlow", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Start / Pause", true, None::<&str>)?;
    let skip = MenuItem::with_id(app, "skip", "Skip phase", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit FocusFlow", true, Some("Cmd+Q"))?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &sep, &toggle, &skip, &sep2, &quit])?;

    app.manage(TrayMenu(menu.clone()));
    let mut builder = TrayIconBuilder::with_id("main")
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .icon_as_template(true)
        .tooltip("FocusFlow")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            let TrayIconEvent::Click { button, button_state: MouseButtonState::Up, rect, .. } = event else { return };
            let app = tray.app_handle();
            let btn = match button {
                MouseButton::Left => trayclick::Button::Primary,
                MouseButton::Right => trayclick::Button::Secondary,
                _ => trayclick::Button::Other,
            };
            let mode = app.state::<trayclick::TrayState>().mode.lock().map(|m| *m).unwrap_or_default();
            match trayclick::decide(mode, btn, popover::is_timer_paused(app)) {
                trayclick::Action::ToggleTimer => {
                    let _ = app.emit_to("main", "tray-action", "toggle".to_string());
                }
                trayclick::Action::OpenPopover => popover::toggle(app, &rect, false),
                trayclick::Action::OpenPopoverResuming => popover::toggle(app, &rect, true),
                trayclick::Action::Nothing => {}
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "quit" => app.exit(0),
            other => {
                let _ = app.emit_to("main", "tray-action", other.to_string());
            }
        })
        ;
    if trayclick::menu_attached(mode) {
        builder = builder.menu(&menu);
    }
    builder.build(app)?;
    Ok(())
}

/// The webview throttles its own timers while the window is hidden. A native pulse keeps
/// the countdown (and the end-of-phase actions) exact even when FocusFlow lives in the menu bar.
fn start_heartbeat(app: AppHandle) {
    std::thread::spawn(move || {
        let mut n: u64 = 0;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let _ = app.emit_to("main", "heartbeat", ());
            n += 1;
            // During a break, keep every monitor (including newly plugged-in ones) covered.
            if n % 2 == 0 {
                overlay::resync_if_active(&app);
            }
            // Follow display changes (monitor plugged in, lid closed) for the island.
            if n % 5 == 0 {
                island::resync(&app);
            }
        }
    });
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Focus::new(SystemRunner::default()))
        .manage(Sound::new(SystemRunner { timeout: std::time::Duration::from_secs(15) }))
        .manage(overlay::OverlayState::default())
        .manage(island::IslandState::default())
        .manage(popover::PopoverState::default())
        .manage(trayclick::TrayState::default())
        .setup(|app| {
            // Menu-bar app by default; honour the saved Dock choice before any window shows.
            #[cfg(target_os = "macos")]
            {
                let saved = data_dir(app.handle()).ok().and_then(|d| storage::read(&d, "device.json").ok().flatten());
                if saved.as_deref().map(show_in_dock_from_json).unwrap_or(false) {
                    let _ = app.handle().set_dock_visibility(true);
                }
            }
            let saved_mode = data_dir(app.handle())
                .ok()
                .and_then(|d| storage::read(&d, "device.json").ok().flatten())
                .map(|j| trayclick::mode_from_json(&j))
                .unwrap_or_default();
            *app.state::<trayclick::TrayState>().mode.lock().map_err(|e| e.to_string())? = saved_mode;
            setup_tray(app.handle(), saved_mode)?;
            start_heartbeat(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps the timer running in the menu bar.
            // The popover behaves like a menu: clicking anywhere else closes it.
            if window.label() == popover::LABEL {
                if let WindowEvent::Focused(false) = event {
                    popover::hide(window.app_handle());
                }
            }
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            storage_get,
            storage_set,
            storage_remove,
            secret_set,
            secret_get,
            secret_delete,
            focus_dnd_enable,
            focus_dnd_disable,
            focus_shortcuts_list,
            focus_audio_silence,
            focus_audio_restore,
            focus_media_pause,
            focus_apps_hide,
            focus_apps_running,
            overlay_show,
            overlay_hide,
            overlay_skip,
            overlay_quote_like,
            overlay_quote_start,
            vault_check,
            vault_list,
            vault_read,
            vault_write,
            tray_set_title,
            tray_set_click_mode,
            open_notion_page,
            sound_play,
            sound_say,
            app_set_dock_visible,
            island_configure,
            island_update,
            island_set_expanded,
            island_action,
            island_last_state,
            popover_action,
        ])
        .build(tauri::generate_context!())
        .expect("error while building FocusFlow");

    app.run(|handle, event| match event {
        // Clicking the Dock icon brings the hidden window back.
        RunEvent::Reopen { .. } => show_main(handle),
        // Never leave the Mac muted or in Do Not Disturb because we quit mid-focus.
        RunEvent::Exit => {
            if let Some(focus) = handle.try_state::<Focus>() {
                focus.release_all();
            }
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::show_in_dock_from_json;

    #[test]
    fn dock_is_hidden_unless_the_user_turned_it_on() {
        assert!(!show_in_dock_from_json(""));
        assert!(!show_in_dock_from_json("not json"));
        assert!(!show_in_dock_from_json(r#"{"deviceId":"x","settings":{}}"#));
        assert!(!show_in_dock_from_json(r#"{"settings":{"showInDock":"yes"}}"#));
        assert!(!show_in_dock_from_json(r#"{"settings":{"showInDock":false}}"#));
        assert!(show_in_dock_from_json(r#"{"deviceId":"x","settings":{"showInDock":true}}"#));
    }
}
