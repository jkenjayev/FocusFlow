import SwiftUI
import WidgetKit

// MARK: - Data (the same summary the menu-bar popover gets; the app writes it to widget.json)

struct NextEvent: Decodable {
    var title: String
    var startsAt: Double
    var endsAt: Double
}

struct Week: Decodable {
    var days: [Int] = [0, 0, 0, 0, 0, 0, 0]   // focus minutes, oldest first, today last
    var minutes = 0
    var sessions = 0
    var skipped = 0
    var completion = 0                         // 0...100

    init() {}
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        let d = (try? c.decodeIfPresent([Int].self, forKey: .days)) ?? nil
        days = (d ?? days).suffix(7).map { max(0, $0) }
        while days.count < 7 { days.insert(0, at: 0) }
        minutes = max(0, (try? c.decodeIfPresent(Int.self, forKey: .minutes)) ?? 0)
        sessions = max(0, (try? c.decodeIfPresent(Int.self, forKey: .sessions)) ?? 0)
        skipped = max(0, (try? c.decodeIfPresent(Int.self, forKey: .skipped)) ?? 0)
        completion = min(100, max(0, (try? c.decodeIfPresent(Int.self, forKey: .completion)) ?? 0))
    }
    enum Keys: String, CodingKey { case days, minutes, sessions, skipped, completion }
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
    var week = Week()

    enum CodingKeys: String, CodingKey {
        case kind, status, endsAt, remainingMs, plannedSeconds, theme, lang, sessionsToday, goal
        case skippedToday, cycleDone, cycleLength, focusMinutesToday, streakDays, blockGoal, cycleGoal, nextEvent, week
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
        week = (try? c.decodeIfPresent(Week.self, forKey: .week)) ?? Week()
    }

    var endDate: Date? { endsAt.map { Date(timeIntervalSince1970: $0 / 1000) } }
    /// The goal under the clock: one line, at most 28 characters, ending in "…" when cut.
    var goalLine: String {
        let raw = blockGoal.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? cycleGoal : blockGoal
        let flat = raw.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        return flat.count <= 28 ? flat : String(flat.prefix(27)).trimmingCharacters(in: .whitespaces) + "…"
    }
}

enum Store {
    #if os(iOS)
    /// iOS: the app group folder the app's timer plugin writes to.
    static var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.focusflow.desktop")?.appendingPathComponent("widget.json")
    }
    #else
    /// The widget is sandboxed, so its own home is a container: read the real one.
    static var file: URL? {
        guard let pw = getpwuid(getuid()), let dir = pw.pointee.pw_dir else { return nil }
        let home = String(cString: dir)
        return URL(fileURLWithPath: home).appendingPathComponent("Library/Application Support/com.focusflow.desktop/widget.json")
    }
    #endif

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
    var thisWeek: String { lang == "ru" ? "За 7 дней" : lang == "uz" ? "Soʻnggi 7 kun" : "Last 7 days" }
    var completed: String { lang == "ru" ? "завершено" : lang == "uz" ? "yakunlangan" : "completed" }
    var noFocusYet: String { lang == "ru" ? "Начните первую сессию" : lang == "uz" ? "Birinchi seansni boshlang" : "Start your first session" }
    var dayStreak: String { lang == "ru" ? "серия" : lang == "uz" ? "seriya" : "streak" }

    /// Short weekday names for the chart ("Mon", "Пн", "Dush" cut to three letters), in the app's language (oldest of the last seven days first).
    func weekdayInitials(endingAt end: Date) -> [String] {
        var cal = Calendar.current
        cal.locale = Locale(identifier: lang == "uz" ? "uz-Latn" : lang)
        let symbols = cal.shortStandaloneWeekdaySymbols
        return (0..<7).map { i in
            let day = cal.date(byAdding: .day, value: i - 6, to: end) ?? end
            let name = symbols[(cal.component(.weekday, from: day) - 1) % symbols.count]
            return String(name.prefix(3)).prefix(1).uppercased() + String(name.prefix(3)).dropFirst()
        }
    }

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

    /// "1h 40m" in English, "1 ч 40 мин" in Russian, "1 soat 40 daq" in Uzbek (a thin gap before long units).
    func duration(minutes: Int) -> String {
        let h = minutes / 60, m = minutes % 60
        let gap = lang == "en" ? "" : "\u{202F}"
        return h > 0 ? "\(h)\(gap)\(unitH) \(m)\(gap)\(unitM)" : "\(m)\(gap)\(unitM)"
    }

    private func ruPlural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let a = abs(n) % 100, b = a % 10
        if a > 10 && a < 20 { return many }
        if b == 1 { return one }
        if b >= 2 && b <= 4 { return few }
        return many
    }
}

