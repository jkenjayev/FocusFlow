import WidgetKit

/// Called from the Rust app: redraw every FocusFlow widget now (their data file just changed).
@_cdecl("focusflow_reload_widgets")
public func focusflowReloadWidgets() {
    WidgetCenter.shared.reloadAllTimelines()
}
