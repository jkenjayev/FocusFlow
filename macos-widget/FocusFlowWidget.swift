import SwiftUI
import WidgetKit

// MARK: - Timeline

struct Entry: TimelineEntry {
    let date: Date
    let state: FFState?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), state: Sample.state(lang: Store.load()?.lang ?? "en")) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        // The widget gallery gets a designed sample (in the user's language); a real widget gets the real numbers.
        let real = Store.load()
        completion(Entry(date: Date(), state: context.isPreview ? Sample.state(lang: real?.lang ?? "en", theme: real?.theme ?? "aurora") : real))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let now = Date()
        let state = Store.load()
        var entries = [Entry(date: now, state: state)]
        var next = now.addingTimeInterval(15 * 60)
        if let s = state, s.status == "running", let end = s.endDate, end > now {
            // One more entry at the moment the phase ends, so "Time's up" appears by itself.
            var over = s
            over.status = "idle"
            over.endsAt = nil
            over.remainingMs = 0
            entries.append(Entry(date: end, state: over))
            next = end.addingTimeInterval(60)
        }
        completion(Timeline(entries: entries, policy: .after(next)))
    }
}

/// What the gallery shows: a focus block under way, a good day.
enum Sample {
    static func state(lang: String, theme: String = "aurora") -> FFState {
        var s = FFState()
        s.kind = "focus"; s.status = "running"
        s.endsAt = (Date().timeIntervalSince1970 + 18 * 60 + 42) * 1000
        s.plannedSeconds = 1500; s.lang = lang; s.theme = theme
        s.sessionsToday = 5; s.goal = 8; s.cycleDone = 2; s.cycleLength = 4
        s.focusMinutesToday = 145; s.streakDays = 5
        s.week.days = [40, 95, 0, 120, 75, 140, 145]; s.week.minutes = 615; s.week.sessions = 25; s.week.completion = 89
        return s
    }
}

// MARK: - Faces inside the widget container

struct TimerEntryView: View {
    let entry: Entry
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        TimerContent(state: entry.state, now: entry.date)
            .containerBackground(for: .widget) {
                // In the tinted/accented desktop style the system draws the background itself.
                if mode == .fullColor { GlassBackground(tint: accent(entry.state?.theme ?? "aurora", entry.state?.kind ?? "focus")) } else { Color.clear }
            }
    }
}

struct TodayEntryView: View {
    let entry: Entry
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        TodayContent(state: entry.state, now: entry.date)
            .containerBackground(for: .widget) {
                if mode == .fullColor { GlassBackground(tint: accent(entry.state?.theme ?? "aurora", "focus")) } else { Color.clear }
            }
    }
}

struct DashboardEntryView: View {
    let entry: Entry
    @Environment(\.widgetRenderingMode) private var mode

    var body: some View {
        DashboardContent(state: entry.state, now: entry.date)
            .containerBackground(for: .widget) {
                if mode == .fullColor { GlassBackground(tint: accent(entry.state?.theme ?? "aurora", "focus")) } else { Color.clear }
            }
    }
}

// MARK: - Widgets

struct TimerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FocusFlowTimer", provider: Provider()) { TimerEntryView(entry: $0) }
            .configurationDisplayName("FocusFlow timer")
            .description("Live countdown for your focus blocks and breaks.")
            .supportedFamilies([.systemSmall])
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FocusFlowToday", provider: Provider()) { TodayEntryView(entry: $0) }
            .configurationDisplayName("FocusFlow today")
            .description("Focus time, daily goal, streak and your next meeting.")
            .supportedFamilies([.systemMedium])
    }
}

struct DashboardWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FocusFlowDashboard", provider: Provider()) { DashboardEntryView(entry: $0) }
            .configurationDisplayName("FocusFlow dashboard")
            .description("This week at a glance: focus time, sessions, streak and a chart of the last seven days.")
            .supportedFamilies([.systemLarge])
    }
}

// iOS has its own bundle (ios-widget/), which adds the Live Activity.
#if os(macOS)
@main
struct FocusFlowWidgets: WidgetBundle {
    var body: some Widget {
        TimerWidget()
        TodayWidget()
        DashboardWidget()
    }
}
#endif
