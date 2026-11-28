import SwiftUI
import WidgetKit

// MARK: - Data (the same summary the menu-bar popover gets; the app writes it to widget.json)

struct NextEvent: Decodable {
    var title: String
    var startsAt: Double
    var endsAt: Double
}

struct FFState: Decodable {
    var kind = "focus"          // focus | shortBreak | longBreak
    var status = "idle"         // idle | running | paused
    var endsAt: Double? = nil   // epoch milliseconds
    var remainingMs: Double = 1_500_000
    var plannedSeconds = 1500
    var theme = "aurora"
    var lang = "en"
    var sessionsToday = 0
    var goal = 8
    var skippedToday = 0
    var cycleDone = 0
    var cycleLength = 4
    var focusMinutesToday = 0
    var streakDays = 0
    var blockGoal = ""
    var cycleGoal = ""
    var nextEvent: NextEvent? = nil

    enum CodingKeys: String, CodingKey {
        case kind, status, endsAt, remainingMs, plannedSeconds, theme, lang, sessionsToday, goal
        case skippedToday, cycleDone, cycleLength, focusMinutesToday, streakDays, blockGoal, cycleGoal, nextEvent
    }

    init() {}

    // Tolerant: a missing or wrong-typed field keeps its default, so an older or newer app never blanks the widget.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func get<T: Decodable>(_ key: CodingKeys, _ fallback: T) -> T { (try? c.decodeIfPresent(T.self, forKey: key)) ?? fallback }
        kind = ["focus", "shortBreak", "longBreak"].contains(get(.kind, "focus")) ? get(.kind, "focus") : "focus"
        status = ["idle", "running", "paused"].contains(get(.status, "idle")) ? get(.status, "idle") : "idle"
        endsAt = (try? c.decodeIfPresent(Double.self, forKey: .endsAt)) ?? nil
        remainingMs = get(.remainingMs, 1_500_000)
        plannedSeconds = get(.plannedSeconds, 1500)
        theme = get(.theme, "aurora")
        lang = ["en", "ru", "uz"].contains(get(.lang, "en")) ? get(.lang, "en") : "en"
        sessionsToday = get(.sessionsToday, 0)
        goal = get(.goal, 8)
        skippedToday = get(.skippedToday, 0)
        cycleDone = get(.cycleDone, 0)
        cycleLength = get(.cycleLength, 4)
        focusMinutesToday = get(.focusMinutesToday, 0)
        streakDays = get(.streakDays, 0)
        blockGoal = get(.blockGoal, "")
        cycleGoal = get(.cycleGoal, "")
        nextEvent = (try? c.decodeIfPresent(NextEvent.self, forKey: .nextEvent)) ?? nil
    }

    var endDate: Date? { endsAt.map { Date(timeIntervalSince1970: $0 / 1000) } }
    var goalLine: String { (blockGoal.isEmpty ? cycleGoal : blockGoal).trimmingCharacters(in: .whitespaces) }
}

enum Store {
    /// The widget is sandboxed, so its own home is a container: read the real one.
    static var file: URL? {
        guard let pw = getpwuid(getuid()), let dir = pw.pointee.pw_dir else { return nil }
        let home = String(cString: dir)
        return URL(fileURLWithPath: home).appendingPathComponent("Library/Application Support/com.focusflow.desktop/widget.json")
    }

    static func load() -> FFState? {
        guard let url = file, let data = try? Data(contentsOf: url), data.count < 20_000 else { return nil }
        return try? JSONDecoder().decode(FFState.self, from: data)
    }
}

// MARK: - Colours (the app's palettes)

func hex(_ v: UInt32) -> Color {
    Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
}

func accent(_ theme: String, _ kind: String) -> Color {
    let focus: [String: UInt32] = ["aurora": 0x7C5CFF, "ocean": 0x0284C7, "forest": 0x15803D, "sunset": 0xEA580C, "rose": 0xE11D48, "graphite": 0x64748B]
    let short: [String: UInt32] = ["aurora": 0x14B8A6, "ocean": 0x14B8A6, "forest": 0xCA8A04, "sunset": 0xDB2777, "rose": 0x0D9488, "graphite": 0x0F766E]
    let long: [String: UInt32] = ["aurora": 0x38BDF8, "ocean": 0x6366F1, "forest": 0x0E7490, "sunset": 0x7C3AED, "rose": 0x4F46E5, "graphite": 0x1D4ED8]
    let table = kind == "shortBreak" ? short : kind == "longBreak" ? long : focus
    return hex(table[theme] ?? table["aurora"]!)
}

// MARK: - Text in the app's language

struct Words {
    let lang: String
    func phase(_ kind: String) -> String {
        switch (lang, kind) {
        case ("ru", "shortBreak"): return "Короткий перерыв"
        case ("ru", "longBreak"): return "Длинный перерыв"
        case ("ru", _): return "Фокус"
        case ("uz", "shortBreak"): return "Qisqa tanaffus"
        case ("uz", "longBreak"): return "Uzoq tanaffus"
        case ("uz", _): return "Fokus"
        case (_, "shortBreak"): return "Short break"
        case (_, "longBreak"): return "Long break"
        default: return "Focus"
        }
    }
    var paused: String { lang == "ru" ? "пауза" : lang == "uz" ? "pauza" : "paused" }
    var ready: String { lang == "ru" ? "готово" : lang == "uz" ? "tayyor" : "ready" }
    var timeUp: String { lang == "ru" ? "Время вышло" : lang == "uz" ? "Vaqt tugadi" : "Time's up" }
    var openApp: String { lang == "ru" ? "Откройте FocusFlow" : lang == "uz" ? "FocusFlow ilovasini oching" : "Open FocusFlow" }
    var today: String { lang == "ru" ? "Сегодня" : lang == "uz" ? "Bugun" : "Today" }
    var focusTime: String { lang == "ru" ? "в фокусе" : lang == "uz" ? "fokus vaqti" : "focus time" }
    var sessions: String { lang == "ru" ? "сессий" : lang == "uz" ? "seans" : "sessions" }
    var unitH: String { lang == "ru" ? "ч" : lang == "uz" ? "soat" : "h" }
    var unitM: String { lang == "ru" ? "мин" : lang == "uz" ? "daq" : "m" }
    var next: String { lang == "ru" ? "Далее" : lang == "uz" ? "Keyingi" : "Next" }

    func streak(_ n: Int) -> String {
        switch lang {
        case "ru": return "Серия: \(n) \(ruPlural(n, "день", "дня", "дней"))"
        case "uz": return "\(n) kunlik seriya"
        default: return "\(n)-day streak"
        }
    }

    func skipped(_ n: Int) -> String {
        switch lang {
        case "ru": return "\(n) \(ruPlural(n, "перерыв пропущен", "перерыва пропущено", "перерывов пропущено"))"
        case "uz": return "\(n) ta tanaffus oʻtkazib yuborildi"
        default: return n == 1 ? "1 break skipped" : "\(n) breaks skipped"
        }
    }

    func duration(minutes: Int) -> String {
        let h = minutes / 60, m = minutes % 60
        return h > 0 ? "\(h)\(unitH) \(m)\(unitM)" : "\(m)\(unitM)"
    }

    private func ruPlural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let a = abs(n) % 100, b = a % 10
        if a > 10 && a < 20 { return many }
        if b == 1 { return one }
        if b >= 2 && b <= 4 { return few }
        return many
    }
}

// MARK: - Timeline

struct Entry: TimelineEntry {
    let date: Date
    let state: FFState?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), state: FFState()) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), state: Store.load() ?? FFState()))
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

// MARK: - Views

struct TimerView: View {
    let entry: Entry
    var body: some View {
        let s = entry.state
        let w = Words(lang: s?.lang ?? "en")
        let tint = accent(s?.theme ?? "aurora", s?.kind ?? "focus")
        VStack(spacing: 4) {
            if let s = s {
                let running = s.status == "running" && (s.endDate ?? .distantPast) > entry.date
                Text(label(s, w, running).uppercased())
                    .font(.system(size: 10, weight: .semibold)).tracking(0.8).foregroundStyle(.secondary).lineLimit(1)
                if running, let end = s.endDate {
                    Text(timerInterval: entry.date...end, countsDown: true)
                        .font(.system(size: 34, weight: .semibold, design: .rounded)).monospacedDigit().multilineTextAlignment(.center)
                } else {
                    Text(clock(s.remainingMs)).font(.system(size: 34, weight: .semibold, design: .rounded)).monospacedDigit()
                }
                dots(s, tint)
                if !s.goalLine.isEmpty { Text(s.goalLine).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1) }
            } else {
                Text("FocusFlow").font(.system(size: 20, weight: .semibold, design: .rounded))
                Text(w.openApp).font(.system(size: 11)).foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 6)
        .containerBackground(for: .widget) { background(tint) }
    }

    private func label(_ s: FFState, _ w: Words, _ running: Bool) -> String {
        if running { return w.phase(s.kind) }
        if s.status == "paused" { return "\(w.phase(s.kind)) · \(w.paused)" }
        if s.status == "running" { return w.timeUp }
        return "\(w.phase(s.kind)) · \(w.ready)"
    }

    private func clock(_ ms: Double) -> String {
        let total = Int((max(0, ms) / 1000).rounded(.up))
        return String(format: "%02d:%02d", total / 60, total % 60)
    }

    private func dots(_ s: FFState, _ tint: Color) -> some View {
        HStack(spacing: 5) {
            ForEach(0..<max(1, min(12, s.cycleLength)), id: \.self) { i in
                Circle().fill(i < s.cycleDone ? tint : tint.opacity(0.22))
                    .frame(width: i == s.cycleDone && s.kind == "focus" ? 9 : 6, height: i == s.cycleDone && s.kind == "focus" ? 9 : 6)
            }
        }
    }
}

struct TodayView: View {
    let entry: Entry
    var body: some View {
        let s = entry.state ?? FFState()
        let w = Words(lang: s.lang)
        let tint = accent(s.theme, "focus")
        let progress = s.goal > 0 ? min(1, Double(s.sessionsToday) / Double(s.goal)) : 0
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(w.today.uppercased()).font(.system(size: 10, weight: .semibold)).tracking(0.8).foregroundStyle(.secondary)
                    Text(w.duration(minutes: s.focusMinutesToday)).font(.system(size: 32, weight: .semibold, design: .rounded))
                    Text(w.focusTime).font(.system(size: 12)).foregroundStyle(.secondary)
                }
                Spacer()
                ZStack {
                    Circle().stroke(tint.opacity(0.2), lineWidth: 7)
                    Circle().trim(from: 0, to: progress).stroke(tint, style: StrokeStyle(lineWidth: 7, lineCap: .round)).rotationEffect(.degrees(-90))
                    VStack(spacing: 0) {
                        Text("\(s.sessionsToday)/\(s.goal)").font(.system(size: 15, weight: .semibold, design: .rounded))
                        Text(w.sessions).font(.system(size: 8)).foregroundStyle(.secondary)
                    }
                }
                .frame(width: 66, height: 66)
            }
            HStack(spacing: 6) {
                if s.streakDays > 0 { chip(w.streak(s.streakDays), .primary, Color.primary.opacity(0.08)) }
                if s.skippedToday > 0 { chip(w.skipped(s.skippedToday), .orange, Color.orange.opacity(0.16)) }
                if let e = s.nextEvent, Date(timeIntervalSince1970: e.endsAt / 1000) > entry.date {
                    chip("\(w.next): \(e.title)", .primary, Color.primary.opacity(0.08))
                }
            }
        }
        .containerBackground(for: .widget) { background(tint) }
    }

    private func chip(_ text: String, _ color: Color, _ fill: Color) -> some View {
        Text(text).font(.system(size: 10.5, weight: .medium)).foregroundStyle(color).lineLimit(1)
            .padding(.horizontal, 8).padding(.vertical, 3).background(Capsule().fill(fill))
    }
}

func background(_ tint: Color) -> some View {
    ZStack {
        Rectangle().fill(.background)
        LinearGradient(colors: [tint.opacity(0.16), .clear], startPoint: .topTrailing, endPoint: .center)
    }
}

// MARK: - Widgets

struct TimerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FocusFlowTimer", provider: Provider()) { TimerView(entry: $0) }
            .configurationDisplayName("FocusFlow timer")
            .description("Live countdown for your focus blocks and breaks.")
            .supportedFamilies([.systemSmall])
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FocusFlowToday", provider: Provider()) { TodayView(entry: $0) }
            .configurationDisplayName("FocusFlow today")
            .description("Focus time, daily goal, streak and your next meeting.")
            .supportedFamilies([.systemMedium])
    }
}

@main
struct FocusFlowWidgets: WidgetBundle {
    var body: some Widget {
        TimerWidget()
        TodayWidget()
    }
}
