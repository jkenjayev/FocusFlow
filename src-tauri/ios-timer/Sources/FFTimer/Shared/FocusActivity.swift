// The Live Activity's type and its buttons. Compiled into the app, the plugin and the widget extension:
// ActivityKit matches the activity to its view by this type's name.

#if canImport(ActivityKit) && os(iOS)
import ActivityKit
import Foundation

@available(iOS 16.1, *)
public struct FocusActivityAttributes: ActivityAttributes {
    public typealias ContentState = FocusLiveState
    public init() {}
}
#endif

#if canImport(AppIntents) && os(iOS)
import AppIntents
import Foundation

/// Pause / Resume and Skip on the lock screen and in the Dynamic Island. Runs in the app's process;
/// the plugin passes it on to the web app, which then updates the activity.
@available(iOS 17.0, *)
public struct FocusTimerActionIntent: LiveActivityIntent {
    public static var title: LocalizedStringResource = "FocusFlow timer"
    public static var isDiscoverable: Bool = false

    @Parameter(title: "Action")
    public var action: String

    public init() { action = "" }
    public init(action: String) { self.action = action }

    public func perform() async throws -> some IntentResult {
        // Wait (at most 2 s) for the plugin to update the activity: iOS may suspend the app right after.
        await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
            let once = ResumeOnce(cont)
            if !FocusActions.post(action, done: { once.resume() }) { once.resume() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { once.resume() }
        }
        return .result()
    }
}

/// Resumes a continuation exactly once, whichever comes first: the plugin's answer or the timeout.
final class ResumeOnce: @unchecked Sendable {
    private var cont: CheckedContinuation<Void, Never>?
    private let lock = NSLock()
    init(_ cont: CheckedContinuation<Void, Never>) { self.cont = cont }
    func resume() {
        lock.lock(); let c = cont; cont = nil; lock.unlock()
        c?.resume()
    }
}
#endif
