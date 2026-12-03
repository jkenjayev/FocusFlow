//! Everything that only makes sense on a desktop: menu bar, popover, notch island, break overlay,
//! focus controls, Obsidian vault, Dock. Compiled out on Android/iOS.

use crate::focus::{self, FocusController, SystemRunner};
use crate::{calendar, island, level, opener, overlay, player, popover, sound, trayclick, vault};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};

type Focus = FocusController<SystemRunner>;
type Sound = sound::SoundController<SystemRunner>;

// ---- focus controls (blocking work runs off the UI thread) -------------------

#[tauri::command]
pub async fn focus_dnd_enable(focus: State<'_, Focus>, on: String, off: String) -> Result<(), String> {
    focus.dnd_enable(&on, &off)
}

#[tauri::command]
pub async fn focus_dnd_disable(focus: State<'_, Focus>) -> Result<(), String> {
    focus.dnd_disable()
}

#[tauri::command]
pub async fn focus_bgsounds_enable(focus: State<'_, Focus>, on: String, off: String) -> Result<(), String> {
    focus.bgsounds_enable(&on, &off)
}

#[tauri::command]
pub async fn focus_bgsounds_disable(focus: State<'_, Focus>) -> Result<(), String> {
    focus.bgsounds_disable()
}

// ---- focus music (YouTube in an off-screen window) -----------------------------

#[tauri::command]
pub async fn player_start(app: AppHandle, video: Option<String>, list: Option<String>, volume: i64) -> Result<(), String> {
    player::start(&app, video, list, volume)
}

#[tauri::command]
pub async fn player_resume(app: AppHandle) -> Result<(), String> {
    player::resume(&app)
}

#[tauri::command]
pub async fn player_pause(app: AppHandle) -> Result<(), String> {
    player::pause(&app)
}

#[tauri::command]
pub async fn player_volume(app: AppHandle, volume: i64) -> Result<(), String> {
    player::set_volume(&app, volume)
}

#[tauri::command]
pub async fn player_seek(app: AppHandle, seconds: i64) -> Result<(), String> {
    player::seek(&app, seconds)
}

#[tauri::command]
pub async fn tray_set_hide_when_notch(app: AppHandle, hide: bool) -> Result<(), String> {
    island::set_hide_tray(&app, hide);
    Ok(())
}

#[tauri::command]
pub async fn player_stop(app: AppHandle) -> Result<(), String> {
    player::stop(&app);
    Ok(())
}

#[tauri::command]
pub async fn focus_shortcuts_list(focus: State<'_, Focus>) -> Result<Vec<String>, String> {
    focus.shortcuts_list()
}

#[tauri::command]
pub async fn focus_audio_silence(focus: State<'_, Focus>) -> Result<(), String> {
    focus.audio_silence()
}

#[tauri::command]
pub async fn focus_audio_restore(focus: State<'_, Focus>) -> Result<(), String> {
    focus.audio_restore()
}

#[tauri::command]
pub async fn focus_media_pause(focus: State<'_, Focus>) -> Result<Vec<String>, String> {
    Ok(focus.media_pause())
}

#[tauri::command]
pub async fn focus_apps_hide(focus: State<'_, Focus>, names: Vec<String>, quit: bool) -> Result<usize, String> {
    focus.apps_hide(&names, quit)
}

#[tauri::command]
pub async fn focus_apps_running(focus: State<'_, Focus>) -> Result<Vec<String>, String> {
    focus.apps_running()
}

// ---- Obsidian vault (every path is confined to the vault the user picked) ----------

#[tauri::command]
pub async fn vault_check(root: String) -> vault::VaultStatus {
    vault::check(&root)
}

#[tauri::command]
pub async fn vault_list(root: String, dir: String) -> Result<Vec<vault::VaultFile>, String> {
    vault::list(&root, &dir)
}

#[tauri::command]
pub async fn vault_read(root: String, rel: String) -> Result<String, String> {
    vault::read(&root, &rel)
}

#[tauri::command]
pub async fn vault_write(root: String, rel: String, content: String) -> Result<(), String> {
    vault::write(&root, &rel, &content)
}

// ---- signals --------------------------------------------------------------

#[tauri::command]
pub async fn sound_play(sound: State<'_, Sound>, name: String, volume: u8) -> Result<(), String> {
    sound.play(&name, volume)
}

#[tauri::command]
pub async fn sound_say(sound: State<'_, Sound>, text: String, volume: u8) -> Result<(), String> {
    sound.say(&text, volume)
}

// ---- overlay / tray ----------------------------------------------------------

#[tauri::command]
pub fn overlay_show(app: AppHandle, request: overlay::OverlayRequest) -> Result<(), String> {
    overlay::show(&app, &request)
}

#[tauri::command]
pub fn overlay_hide(app: AppHandle) {
    overlay::hide(&app);
}

#[tauri::command]
pub fn overlay_quote_like(app: AppHandle, id: String) -> Result<(), String> {
    overlay::request_quote_like(&app, &id)
}

#[tauri::command]
pub fn overlay_quote_start(app: AppHandle) {
    overlay::request_start(&app);
}

#[tauri::command]
pub fn overlay_skip(app: AppHandle) {
    overlay::request_skip(&app);
}

/// `false`: menu-bar only (no Dock icon). The bundle starts as an agent app (LSUIElement), so
/// only `true` needs to change anything.
#[tauri::command]
pub fn app_set_dock_visible(app: AppHandle, visible: bool) -> Result<(), String> {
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
pub fn island_configure(app: AppHandle, mode: String) -> Result<String, String> {
    island::configure(&app, island::Mode::parse(&mode)?).map(String::from)
}

#[tauri::command]
pub fn island_update(app: AppHandle, state: String) -> Result<(), String> {
    island::update(&app, state)
}

#[tauri::command]
pub fn island_get_expanded(app: AppHandle) -> bool {
    island::is_expanded(&app)
}

#[tauri::command]
pub fn island_last_state(app: AppHandle) -> Option<String> {
    island::last_state(&app)
}

#[tauri::command]
pub fn popover_action(app: AppHandle, id: String) -> Result<(), String> {
    popover::action(&app, &id, show_main)
}

/// EventKit calls can block (the permission prompt, a slow calendar account), so they run on a
/// worker thread, never on the main thread that has to answer the prompt.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn calendar_status() -> Result<String, String> {
    blocking(|| Ok(calendar::status().to_string())).await
}

#[tauri::command]
pub async fn calendar_request_access() -> Result<bool, String> {
    blocking(calendar::request_access).await
}

#[tauri::command]
pub async fn calendar_list() -> Result<Vec<calendar::CalendarInfo>, String> {
    blocking(calendar::calendars).await
}

#[tauri::command]
pub async fn calendar_upcoming(from: i64, to: i64, calendar_ids: Vec<String>) -> Result<Vec<calendar::EventInfo>, String> {
    blocking(move || calendar::upcoming(from, to, &calendar_ids)).await
}

#[tauri::command]
pub async fn calendar_log(calendar_id: String, uid: String, title: String, starts_at: i64, ends_at: i64) -> Result<String, String> {
    blocking(move || calendar::add_event(&calendar_id, &uid, &title, starts_at, ends_at)).await
}

#[tauri::command]
pub fn popover_fit(app: AppHandle, height: f64) -> Result<(), String> {
    popover::fit(&app, height)
}

#[tauri::command]
pub fn island_action(app: AppHandle, id: String) -> Result<(), String> {
    island::action(&app, &id)
}

/// The island page measured how tall its open panel is (points).
#[tauri::command]
pub fn island_fit(app: AppHandle, height: f64) -> Result<f64, String> {
    island::set_fitted_height(&app, height)
}

#[tauri::command]
pub fn open_notion_page(page_id: String) -> Result<(), String> {
    opener::open_notion_page(&page_id)
}

/// Changes what a click on the menu-bar timer does (and attaches/detaches the classic menu).
#[tauri::command]
pub fn tray_set_click_mode(app: AppHandle, mode: String) -> Result<(), String> {
    let mode = trayclick::ClickMode::parse(&mode)?;
    *app.state::<trayclick::TrayState>().mode.lock().map_err(|e| e.to_string())? = mode;
    if let Some(tray) = app.tray_by_id("main") {
        let menu = app.state::<TrayMenu>().menu.clone();
        let res = if trayclick::menu_attached(mode) { tray.set_menu(Some(menu)) } else { tray.set_menu(None::<Menu<tauri::Wry>>) };
        res.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn tray_set_title(app: AppHandle, title: Option<String>) {
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_title(title.map(|t| t.chars().take(24).collect::<String>()));
    }
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Texts of the classic right-click tray menu in English, Russian and Uzbek. The product name
/// stays Latin everywhere. Kept as a plain table so it is easy to test.
pub mod tray_labels {
    #[derive(Debug, PartialEq, Eq, Clone, Copy)]
    pub struct Labels {
        pub open: &'static str,
        pub toggle: &'static str,
        pub skip: &'static str,
        pub quit: &'static str,
    }

    pub const EN: Labels = Labels { open: "Open FocusFlow", toggle: "Start / Pause", skip: "Skip phase", quit: "Quit FocusFlow" };
    pub const RU: Labels = Labels { open: "Открыть FocusFlow", toggle: "Старт / Пауза", skip: "Пропустить этап", quit: "Выйти из FocusFlow" };
    // Uzbek (Latin): oʻ and gʻ use U+02BB.
    pub const UZ: Labels = Labels { open: "FocusFlow ni ochish", toggle: "Boshlash / Pauza", skip: "Bosqichni oʻtkazib yuborish", quit: "FocusFlow dan chiqish" };

    /// "en" | "ru" | "uz"; anything else is English.
    pub fn normalize(lang: &str) -> &'static str {
        match lang {
            "ru" => "ru",
            "uz" => "uz",
            _ => "en",
        }
    }

    pub fn labels(lang: &str) -> Labels {
        match normalize(lang) {
            "ru" => RU,
            "uz" => UZ,
            _ => EN,
        }
    }
}

/// The classic menu, kept so it can be attached or detached when the click mode changes, and its
/// items so they can be relabelled when the app language changes.
pub struct TrayMenu {
    menu: Menu<tauri::Wry>,
    open: MenuItem<tauri::Wry>,
    toggle: MenuItem<tauri::Wry>,
    skip: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

/// Relabels the classic tray menu in the app's language ("en" | "ru" | "uz"; anything else is English).
#[tauri::command]
pub fn tray_set_language(app: AppHandle, lang: String) -> Result<(), String> {
    let l = tray_labels::labels(&lang);
    let m = app.state::<TrayMenu>();
    m.open.set_text(l.open).map_err(|e| e.to_string())?;
    m.toggle.set_text(l.toggle).map_err(|e| e.to_string())?;
    m.skip.set_text(l.skip).map_err(|e| e.to_string())?;
    m.quit.set_text(l.quit).map_err(|e| e.to_string())?;
    Ok(())
}

fn setup_tray(app: &AppHandle, mode: trayclick::ClickMode) -> tauri::Result<()> {
    let l = tray_labels::EN;
    let open = MenuItem::with_id(app, "open", l.open, true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", l.toggle, true, None::<&str>)?;
    let skip = MenuItem::with_id(app, "skip", l.skip, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", l.quit, true, Some("Cmd+Q"))?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &sep, &toggle, &skip, &sep2, &quit])?;

    app.manage(TrayMenu { menu: menu.clone(), open, toggle, skip, quit });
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



/// Registers the desktop state, setup and window behaviour on the builder.
pub fn configure(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    let _ = level::MAIN_MENU; // keep the module referenced on every platform
    let _ = focus::OSASCRIPT;
    builder
        .manage(Focus::new(SystemRunner::default()))
        .manage(Sound::new(SystemRunner { timeout: std::time::Duration::from_secs(15) }))
        .manage(overlay::OverlayState::default())
        .manage(island::IslandState::default())
        .manage(player::PlayerState::default())
        .manage(popover::PopoverState::default())
        .manage(trayclick::TrayState::default())
        .setup(|app| {
            // Menu-bar app by default; honour the saved Dock choice before any window shows.
            #[cfg(target_os = "macos")]
            {
                let saved = crate::data_dir(app.handle()).ok().and_then(|d| crate::storage::read(&d, "device.json").ok().flatten());
                if saved.as_deref().map(show_in_dock_from_json).unwrap_or(false) {
                    let _ = app.handle().set_dock_visibility(true);
                }
            }
            let saved_mode = crate::data_dir(app.handle())
                .ok()
                .and_then(|d| crate::storage::read(&d, "device.json").ok().flatten())
                .map(|j| trayclick::mode_from_json(&j))
                .unwrap_or_default();
            *app.state::<trayclick::TrayState>().mode.lock().map_err(|e| e.to_string())? = saved_mode;
            setup_tray(app.handle(), saved_mode)?;
            start_heartbeat(app.handle().clone());
            // A menu-bar app (no Dock icon) is not brought to the front by macOS on its own:
            // activate it and show the window so the first launch is visible.
            show_main(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            // The popover behaves like a menu: clicking anywhere else closes it.
            if window.label() == popover::LABEL {
                if let WindowEvent::Focused(false) = event {
                    popover::hide(window.app_handle());
                }
            }
            // Closing the window keeps the timer running in the menu bar.
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
}

pub fn on_run_event(handle: &AppHandle, event: &RunEvent) {
    match event {
        // Opening the app again (Finder, Spotlight, Dock) brings the hidden window back.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => show_main(handle),
        // Never leave the Mac muted or in Do Not Disturb because we quit mid-focus.
        RunEvent::Exit => {
            if let Some(focus) = handle.try_state::<Focus>() {
                focus.release_all();
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::show_in_dock_from_json;
    use super::tray_labels::{labels, normalize, EN, RU, UZ};

    fn all(l: super::tray_labels::Labels) -> [&'static str; 4] {
        [l.open, l.toggle, l.skip, l.quit]
    }

    #[test]
    fn every_language_has_every_tray_label() {
        for l in [EN, RU, UZ] {
            for text in all(l) {
                assert!(!text.trim().is_empty());
            }
        }
    }

    #[test]
    fn tray_labels_are_really_translated_and_keep_the_product_name() {
        for (en, (ru, uz)) in all(EN).iter().zip(all(RU).iter().zip(all(UZ).iter())) {
            assert_ne!(en, ru);
            assert_ne!(en, uz);
        }
        for l in [EN, RU, UZ] {
            assert!(l.open.contains("FocusFlow") && l.quit.contains("FocusFlow"));
        }
        assert!(all(RU).iter().all(|t| t.chars().any(|c| ('\u{0400}'..='\u{04FF}').contains(&c))));
        // Uzbek is Latin script and never uses a straight apostrophe after o or g.
        for t in all(UZ) {
            assert!(!t.chars().any(|c| ('\u{0400}'..='\u{04FF}').contains(&c)));
            assert!(!t.contains("o'") && !t.contains("g'"));
        }
    }

    #[test]
    fn unknown_language_falls_back_to_english() {
        assert_eq!(labels("de"), EN);
        assert_eq!(labels(""), EN);
        assert_eq!(labels("RU"), EN);
        assert_eq!(labels("ru"), RU);
        assert_eq!(labels("uz"), UZ);
        assert_eq!(normalize("fr"), "en");
        assert_eq!(normalize("ru"), "ru");
        assert_eq!(normalize("uz"), "uz");
    }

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
