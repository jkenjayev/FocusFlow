import Foundation

// The Live Activity's data, shared word for word by the app (which starts and updates it) and the
// widget extension (which draws it). Plain Foundation so it can be unit-tested on a Mac.

/// What the web app sends with `plugin:timer|show` (same fields as on Android).
public struct FocusShowArgs: Decodable {
    public var title: String = ""
    public var text: String = ""
    /// End of the phase, Unix milliseconds; 0 when unknown.
    public var endsAt: Double = 0
    public var paused: Bool = false
    public var kind: String = "focus"
    public var theme: String = "aurora"
    public var plannedSeconds: Int = 0
    public var remainingMs: Double = 0
    public var segmentKinds: [String] = []
    public var segmentSeconds: [Int] = []
    public var index: Int = 0
    public var toggleLabel: String = ""
    public var skipLabel: String = ""

    public init() {}

    enum CodingKeys: String, CodingKey {
        case title, text, endsAt, paused, kind, theme, plannedSeconds, remainingMs, segmentKinds, segmentSeconds, index, toggleLabel, skipLabel
    }

    /// Every field is optional on the wire: a missing one keeps its default instead of failing the call.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = (try? c.decode(String.self, forKey: .title)) ?? ""
        text = (try? c.decode(String.self, forKey: .text)) ?? ""
        endsAt = (try? c.decode(Double.self, forKey: .endsAt)) ?? 0
        paused = (try? c.decode(Bool.self, forKey: .paused)) ?? false
        kind = (try? c.decode(String.self, forKey: .kind)) ?? "focus"
        theme = (try? c.decode(String.self, forKey: .theme)) ?? "aurora"
        plannedSeconds = (try? c.decode(Int.self, forKey: .plannedSeconds)) ?? 0
        remainingMs = (try? c.decode(Double.self, forKey: .remainingMs)) ?? 0
        segmentKinds = (try? c.decode([String].self, forKey: .segmentKinds)) ?? []
        segmentSeconds = (try? c.decode([Int].self, forKey: .segmentSeconds)) ?? []
        index = (try? c.decode(Int.self, forKey: .index)) ?? 0
        toggleLabel = (try? c.decode(String.self, forKey: .toggleLabel)) ?? ""
        skipLabel = (try? c.decode(String.self, forKey: .skipLabel)) ?? ""
    }
}

/// The Live Activity's content state. Small on purpose: ActivityKit caps it at 4 KB.
public struct FocusLiveState: Codable, Hashable {
    public var title: String
    public var text: String
    /// focus, shortBreak or longBreak.
    public var kind: String
    public var theme: String
    public var paused: Bool
    /// When the phase ends. Set only while running.
    public var endsAt: Date?
    /// Seconds left, rounded up like the app's clock. The figure shown while paused.
    public var remaining: Int
    /// Length of the whole phase, in seconds (at least `remaining`).
    public var planned: Int
    /// Position in the cycle and the kind of every block in it.
    public var index: Int
    public var segments: [String]
    public var toggleLabel: String
    public var skipLabel: String

    /// When the phase started, for the system-drawn progress bar.
    public var startsAt: Date? { endsAt.map { $0.addingTimeInterval(-Double(planned)) } }

    /// Share of the phase already done, 0...1.
    public func progress(at now: Date) -> Double {
        guard planned > 0 else { return 0 }
        let left: Double
        if let end = endsAt, !paused { left = max(0, end.timeIntervalSince(now)) } else { left = Double(remaining) }
        return min(1, max(0, 1 - left / Double(planned)))
    }

    /// After this the system greys the activity out: a minute past the end while running, never while paused.
    public var staleDate: Date? { paused ? nil : endsAt?.addingTimeInterval(60) }
}

public enum FocusLive {
    public static let maxSegments = 24
    static let maxText = 80
    static let maxLabel = 24
    static let kinds: Set<String> = ["focus", "shortBreak", "longBreak"]
    static let themes: Set<String> = ["aurora", "ocean", "forest", "sunset", "rose", "graphite"]

    /// Turns the web app's arguments into a bounded, consistent state. Never trusts the sizes it is given.
    public static func state(from a: FocusShowArgs, now: Date) -> FocusLiveState {
        let kind = kinds.contains(a.kind) ? a.kind : "focus"
        let theme = themes.contains(a.theme) ? a.theme : "aurora"
        let end = a.endsAt > 0 ? Date(timeIntervalSince1970: a.endsAt / 1000) : nil
        var paused = a.paused
        var remaining: Int
        if paused {
            remaining = clampSeconds(Int((a.remainingMs / 1000).rounded(.up)))
        } else if let end = end, end > now {
            remaining = clampSeconds(Int(end.timeIntervalSince(now).rounded(.up)))
        } else {
            // Running but already over (or no end given): show it as stopped at what is left.
            paused = true
            remaining = clampSeconds(Int((a.remainingMs / 1000).rounded(.up)))
        }
        let planned = max(clampSeconds(a.plannedSeconds), remaining, 1)
        let segments = Array(a.segmentKinds.prefix(maxSegments)).map { kinds.contains($0) ? $0 : "focus" }
        let index = segments.isEmpty ? 0 : min(max(0, a.index), segments.count - 1)
        return FocusLiveState(
            title: cut(a.title, maxText),
            text: cut(a.text, maxText),
            kind: kind,
            theme: theme,
            paused: paused,
            endsAt: paused ? nil : end,
            remaining: remaining,
            planned: planned,
            index: index,
            segments: segments,
            toggleLabel: cut(a.toggleLabel, maxLabel),
            skipLabel: cut(a.skipLabel, maxLabel)
        )
    }

    /// mm:ss, or h:mm:ss from an hour up.
    public static func clock(_ seconds: Int) -> String {
        let s = max(0, seconds)
        let h = s / 3600, m = (s % 3600) / 60, r = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%02d:%02d", m, r)
    }

    static func clampSeconds(_ v: Int) -> Int { min(max(0, v), 24 * 3600) }

    static func cut(_ s: String, _ n: Int) -> String {
        let flat = s.split(whereSeparator: { $0.isNewline }).joined(separator: " ").trimmingCharacters(in: .whitespaces)
        return flat.count <= n ? flat : String(flat.prefix(n - 1)).trimmingCharacters(in: .whitespaces) + "…"
    }
}

/// The Live Activity's buttons. Only these ids ever reach the web app.
public enum FocusActions {
    public static let notification = Notification.Name("com.focusflow.timer.action")
    public static let allowed: Set<String> = ["toggle", "skip"]

    /// Hands a button press to the plugin, which updates the activity and forwards it to the web app
    /// with the moment of the press (`at`, Unix ms), so a pause counts from the tap even if the web
    /// view was suspended. `done` is called once the plugin has handled it. Unknown ids are dropped.
    @discardableResult
    public static func post(_ id: String, at: Date = Date(), center: NotificationCenter = .default, done: (() -> Void)? = nil) -> Bool {
        guard allowed.contains(id) else { return false }
        var info: [AnyHashable: Any] = ["id": id, "at": at.timeIntervalSince1970 * 1000]
        if let done = done { info["done"] = done }
        center.post(name: notification, object: nil, userInfo: info)
        return true
    }

    /// Pause / Resume applied to the activity at once, before the (possibly suspended) web app catches up.
    public static func toggled(_ s: FocusLiveState, at now: Date) -> FocusLiveState {
        var next = s
        if s.paused {
            next.paused = false
            next.endsAt = now.addingTimeInterval(Double(s.remaining))
        } else {
            let left = s.endsAt.map { max(0, Int($0.timeIntervalSince(now).rounded(.up))) } ?? s.remaining
            next.paused = true
            next.remaining = left
            next.endsAt = nil
        }
        return next
    }
}
