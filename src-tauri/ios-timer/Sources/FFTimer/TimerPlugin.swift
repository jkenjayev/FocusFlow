import Foundation
import Tauri
import UIKit
import WebKit
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The shared folder the app writes and the widget extension reads.
let appGroup = "group.com.focusflow.desktop"

struct WidgetArgs: Decodable {
    let state: String
}

/// iOS side of the `timer` plugin; same commands as Android's TimerPlugin.kt:
/// * show / hide: the running timer as a Live Activity (lock screen and Dynamic Island).
/// * widget: the app's summary for the home-screen widgets.
/// * pinWidget: iOS has no API to add a widget; reports that nothing was requested.
/// * insets: the safe area, in CSS pixels.
/// Button presses on the Live Activity come back as the `action` event with `{ id }`.
class TimerPlugin: Plugin {
    private var observer: NSObjectProtocol?

    override func load(webview: WKWebView) {
        // Draw edge to edge like Android: the page reaches under the status bar and the home
        // indicator, and pads itself with --safe-top / --safe-bottom (from `insets`). Without this
        // iOS insets the page and leaves a blank band above the home indicator.
        let edgeToEdge = {
            webview.scrollView.contentInsetAdjustmentBehavior = .never
            webview.scrollView.bounces = false
            webview.isOpaque = false
            webview.backgroundColor = .clear
            webview.setNeedsLayout()
        }
        if Thread.isMainThread { edgeToEdge() } else { DispatchQueue.main.sync(execute: edgeToEdge) }
        observer = NotificationCenter.default.addObserver(forName: FocusActions.notification, object: nil, queue: .main) { [weak self] note in
            let done = note.userInfo?["done"] as? () -> Void
            guard let id = note.userInfo?["id"] as? String, FocusActions.allowed.contains(id) else { done?(); return }
            let nowMs = Date().timeIntervalSince1970 * 1000
            let sent = note.userInfo?["at"] as? Double ?? nowMs
            // A press is never in the future, nor older than a minute.
            let at = min(nowMs, max(nowMs - 60_000, sent))
            self?.trigger("action", data: ["id": id, "at": at])
            if id == "toggle", #available(iOS 17.0, *) {
                Task {
                    await LiveActivities.toggleLocally(at: Date(timeIntervalSince1970: at / 1000))
                    done?()
                }
            } else {
                done?()
            }
        }
    }

    deinit {
        if let o = observer { NotificationCenter.default.removeObserver(o) }
    }

    @objc public func show(_ invoke: Invoke) throws {
        let args = try invoke.parseArgs(FocusShowArgs.self)
        let state = FocusLive.state(from: args, now: Date())
        if #available(iOS 17.0, *) {
            Task { await LiveActivities.show(state) }
        }
        invoke.resolve()
    }

    @objc public func hide(_ invoke: Invoke) throws {
        if #available(iOS 17.0, *) {
            Task { await LiveActivities.hide() }
        }
        invoke.resolve()
    }

    @objc public func widget(_ invoke: Invoke) throws {
        let args = try invoke.parseArgs(WidgetArgs.self)
        guard let data = args.state.data(using: .utf8), data.count < 20_000,
              (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else {
            invoke.reject("Invalid widget state")
            return
        }
        guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else {
            invoke.reject("App group unavailable")
            return
        }
        do {
            try data.write(to: dir.appendingPathComponent("widget.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            WidgetCenter.shared.reloadAllTimelines()
            invoke.resolve()
        } catch {
            invoke.reject("Could not save widget state")
        }
    }

    @objc public func pinWidget(_ invoke: Invoke) throws {
        invoke.resolve(["requested": false])
    }

    @objc public func insets(_ invoke: Invoke) throws {
        DispatchQueue.main.async {
            let window = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow } ?? UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first }.first
            let i = window?.safeAreaInsets ?? .zero
            invoke.resolve(["top": Double(i.top), "bottom": Double(i.bottom)])
        }
    }
}

@available(iOS 17.0, *)
enum LiveActivities {
    static func show(_ state: FocusLiveState) async {
        let content = ActivityContent(state: state, staleDate: state.staleDate)
        let running = Activity<FocusActivityAttributes>.activities
        if let current = running.first {
            await current.update(content)
            // Only ever one: end any left over from an earlier launch.
            for extra in running.dropFirst() { await extra.end(nil, dismissalPolicy: .immediate) }
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        _ = try? Activity.request(attributes: FocusActivityAttributes(), content: content, pushType: nil)
    }

    /// Pause / Resume shown at once; the web app confirms (or corrects) it with its next `show`.
    static func toggleLocally(at: Date) async {
        guard let current = Activity<FocusActivityAttributes>.activities.first else { return }
        let state = current.content.state
        guard !state.toggleLabel.isEmpty else { return } // locked (firm break): the button is hidden anyway
        let next = FocusActions.toggled(state, at: at)
        await current.update(ActivityContent(state: next, staleDate: next.staleDate))
    }

    static func hide() async {
        for activity in Activity<FocusActivityAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
}

@_cdecl("init_plugin_ff_timer")
public func initPlugin() -> Plugin {
    return TimerPlugin()
}
