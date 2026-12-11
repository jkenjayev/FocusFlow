import SwiftUI

// MARK: - The two widget faces. Plain SwiftUI (no WidgetKit types) so they can be rendered to images and checked.

enum Metrics {
    static let ring: CGFloat = 5.5
}

/// A progress ring: faint track plus a round-capped arc from the top.
struct Ring: View {
    var progress: Double
    var tint: Color
    var lineWidth: CGFloat = Metrics.ring

    var body: some View {
        ZStack {
            Circle().stroke(Color.primary.opacity(0.10), lineWidth: lineWidth)
            // Nothing done yet: no arc at all. A trimmed sliver with a round cap drew a stray dot at the top.
            if progress > 0.004 {
                Circle()
                    .trim(from: 0, to: min(1, progress))
                    .stroke(tint, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .widgetAccentableIfAvailable()
            }
        }
    }
}

extension View {
    /// Lets the system tint this part when the desktop uses the tinted/accented widget style.
    @ViewBuilder func widgetAccentableIfAvailable() -> some View {
        if #available(macOS 14.0, *) { self.modifier(AccentableModifier()) } else { self }
    }
}

#if canImport(WidgetKit)
import WidgetKit
@available(macOS 14.0, *)
struct AccentableModifier: ViewModifier { func body(content: Content) -> some View { content.widgetAccentable() } }
#else
struct AccentableModifier: ViewModifier { func body(content: Content) -> some View { content } }
#endif

// MARK: - Timer (small)

struct TimerContent: View {
    let state: FFState?
    let now: Date
    /// true inside the widget: the system animates the ring and the clock. false when rendering a still image.
    var live = true

    var body: some View {
        let s = state
        let words = Words(lang: s?.lang ?? "en")
        let tint = accent(s?.theme ?? "aurora", s?.kind ?? "focus")
        if let s = s {
            let running = s.status == "running" && (s.endDate ?? .distantPast) > now
            ZStack {
                ringView(s, running: running, tint: tint)
                VStack(spacing: 3) {
                    Text(caption(s, words, running))
                        .font(.system(size: 9.5, weight: .semibold)).tracking(0.7)
                        .foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
                    clock(s, running: running)
                    Dots(count: s.cycleLength, done: s.cycleDone, current: s.kind == "focus", tint: tint)
                    if !s.goalLine.isEmpty {
                        // Kept inside the ring: a long goal ends in "…" instead of running past it.
                        Text(s.goalLine).font(.system(size: 10.5)).foregroundStyle(.tertiary).lineLimit(1).truncationMode(.tail)
                            .minimumScaleFactor(0.85).frame(maxWidth: 100)
                    }
                }
                .padding(.horizontal, 14)
            }
            .padding(2)
        } else {
            VStack(spacing: 4) {
                Image(systemName: "timer").font(.system(size: 22, weight: .medium)).foregroundStyle(.secondary)
                Text("FocusFlow").font(.system(size: 15, weight: .semibold, design: .rounded))
                Text(words.openApp).font(.system(size: 10.5)).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
        }
    }

    private func caption(_ s: FFState, _ w: Words, _ running: Bool) -> String {
        let phase = w.phase(s.kind).uppercased()
        if s.status == "paused" { return "\(phase) · \(w.paused.uppercased())" }
        return phase
    }

    @ViewBuilder private func ringView(_ s: FFState, running: Bool, tint: Color) -> some View {
        let total = Double(max(1, s.plannedSeconds)) * 1000
        let progress = running || s.status == "paused" ? 1 - max(0, (s.endDate.map { $0.timeIntervalSince(now) * 1000 } ?? s.remainingMs) / total) : 0
        #if canImport(WidgetKit)
        if live, running, let end = s.endDate {
            ProgressView(timerInterval: end.addingTimeInterval(-Double(s.plannedSeconds))...end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                .progressViewStyle(.circular).tint(tint).widgetAccentableIfAvailable()
        } else {
            Ring(progress: s.status == "paused" ? 1 - s.remainingMs / total : progress, tint: tint)
        }
        #else
        Ring(progress: s.status == "paused" ? 1 - s.remainingMs / total : progress, tint: tint)
        #endif
    }

    @ViewBuilder private func clock(_ s: FFState, running: Bool) -> some View {
        let font = Font.system(size: 31, weight: .semibold, design: .rounded).monospacedDigit()
        let timeUp = s.status == "running" && !running
        if live, running, let end = s.endDate {
            Text(timerInterval: now...end, countsDown: true).font(font).multilineTextAlignment(.center).minimumScaleFactor(0.8)
        } else if timeUp {
            Text(Words(lang: s.lang).timeUp).font(.system(size: 19, weight: .semibold, design: .rounded)).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.6)
        } else {
            let remaining = running ? (s.endDate.map { max(0, $0.timeIntervalSince(now) * 1000) } ?? 0) : s.remainingMs
            Text(Clock.format(remaining)).font(font).minimumScaleFactor(0.8)
        }
    }
}

enum Clock {
    static func format(_ ms: Double) -> String {
        let total = Int((max(0, ms) / 1000).rounded(.up))
        return total >= 3600 ? String(format: "%d:%02d:%02d", total / 3600, (total % 3600) / 60, total % 60) : String(format: "%02d:%02d", total / 60, total % 60)
    }
}

struct Dots: View {
    let count: Int
    let done: Int
    let current: Bool
    let tint: Color
    var body: some View {
        HStack(spacing: 5) {
            ForEach(0..<max(1, min(12, count)), id: \.self) { i in
                let isCurrent = i == done && current
                Circle()
                    .fill(i < done ? tint : Color.primary.opacity(isCurrent ? 0.0 : 0.16))
                    .overlay(Circle().stroke(isCurrent ? tint : .clear, lineWidth: 1.4))
                    .frame(width: isCurrent ? 8 : 6, height: isCurrent ? 8 : 6)
            }
        }
        .widgetAccentableIfAvailable()
    }
}

// MARK: - Today (medium)

struct TodayContent: View {
    let state: FFState?
    let now: Date

    var body: some View {
        let s = state ?? FFState()
        let w = Words(lang: s.lang)
        let tint = accent(s.theme, "focus")
        let progress = s.goal > 0 ? min(1, Double(s.sessionsToday) / Double(s.goal)) : 0
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(w.today.uppercased()).font(.system(size: 9.5, weight: .semibold)).tracking(0.7).foregroundStyle(.secondary)
                    Text(w.duration(minutes: s.focusMinutesToday))
                        .font(.system(size: 30, weight: .semibold, design: .rounded)).monospacedDigit()
                        .lineLimit(1).minimumScaleFactor(0.6)
                    Text(w.focusTime).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer(minLength: 4)
                ZStack {
                    Ring(progress: progress, tint: tint, lineWidth: 6)
                    VStack(spacing: 0) {
                        Text("\(s.sessionsToday)/\(s.goal)").font(.system(size: 14, weight: .semibold, design: .rounded)).monospacedDigit()
                        Text(w.sessions).font(.system(size: 8)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
                .frame(width: 62, height: 62)
            }
            chips(s, w)
        }
    }

    @ViewBuilder private func chips(_ s: FFState, _ w: Words) -> some View {
        // Long wording (Uzbek, Russian) used to run into the edge: fall back to shorter rows, last to icon + number.
        ViewThatFits(in: .horizontal) {
            chipRow(s, w, showEvent: true, compact: false)
            chipRow(s, w, showEvent: false, compact: false)
            chipRow(s, w, showEvent: false, compact: true)
        }
    }

    private func chipRow(_ s: FFState, _ w: Words, showEvent: Bool, compact: Bool) -> some View {
        HStack(spacing: 6) {
            if s.streakDays > 0 { Chip(symbol: "flame.fill", text: compact ? "\(s.streakDays)" : w.streak(s.streakDays), color: .orange) }
            if s.skippedToday > 0 { Chip(symbol: "exclamationmark.triangle.fill", text: compact ? "\(s.skippedToday)" : w.skipped(s.skippedToday), color: .yellow) }
            if showEvent, let e = s.nextEvent, Date(timeIntervalSince1970: e.endsAt / 1000) > now {
                Chip(symbol: "calendar", text: e.title, color: .secondary)
            }
            Spacer(minLength: 0)
        }
    }
}

struct Chip: View {
    let symbol: String
    let text: String
    let color: Color
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: symbol).font(.system(size: 9, weight: .bold)).foregroundStyle(color)
            Text(text).font(.system(size: 10.5, weight: .medium)).foregroundStyle(.primary).lineLimit(1)
        }
        .padding(.horizontal, 8).padding(.vertical, 4)
        .background(Capsule().fill(Color.primary.opacity(0.07)))
        .overlay(Capsule().strokeBorder(Color.primary.opacity(0.06), lineWidth: 0.5))
        .fixedSize(horizontal: true, vertical: false)
    }
}

// MARK: - Glass

/// The container: the system's translucent material with a faint highlight and a whisper of the theme colour.
/// (On macOS 26 the system draws its own Liquid Glass around widgets; this stays neutral under it.)
struct GlassBackground: View {
    let tint: Color
    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial)
            LinearGradient(colors: [Color.white.opacity(0.16), Color.white.opacity(0.0)], startPoint: .topLeading, endPoint: .center)
            RadialGradient(colors: [tint.opacity(0.10), .clear], center: .topTrailing, startRadius: 0, endRadius: 190)
        }
    }
}


// MARK: - Dashboard (large)

struct DashboardContent: View {
    let state: FFState?
    let now: Date

    var body: some View {
        let s = state ?? FFState()
        let w = Words(lang: s.lang)
        let tint = accent(s.theme, "focus")
        let week = s.week
        let progress = s.goal > 0 ? min(1, Double(s.sessionsToday) / Double(s.goal)) : 0
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(w.thisWeek.uppercased()).font(.system(size: 9.5, weight: .semibold)).tracking(0.7).foregroundStyle(.secondary)
                Text(w.duration(minutes: week.minutes))
                    .font(.system(size: 32, weight: .semibold, design: .rounded)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                Text(w.focusTime).font(.system(size: 11)).foregroundStyle(.secondary)
            }
            HStack(spacing: 8) {
                Stat(symbol: "checkmark.circle.fill", value: "\(week.sessions)", label: w.sessions, color: tint)
                Stat(symbol: "flame.fill", value: "\(s.streakDays)", label: w.dayStreak, color: .orange)
                Stat(symbol: "target", value: "\(week.completion)%", label: w.completed, color: .green)
            }
            Bars(days: week.days, labels: w.weekdayInitials(endingAt: now), tint: tint)
                .overlay {
                    // An empty week was seven flat lines and a blank box: say so instead.
                    if week.days.allSatisfy({ $0 <= 0 }) {
                        Label(w.noFocusYet, systemImage: "sparkles")
                            .font(.system(size: 11.5, weight: .medium)).foregroundStyle(.secondary)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(Capsule().fill(Color.primary.opacity(0.07)))
                            .offset(y: -18)
                    }
                }
            HStack(spacing: 10) {
                ZStack {
                    Ring(progress: progress, tint: tint, lineWidth: 3.5)
                    Text("\(s.sessionsToday)").font(.system(size: 10, weight: .semibold, design: .rounded)).monospacedDigit()
                }
                .frame(width: 26, height: 26)
                Text("\(w.today) \(s.sessionsToday)/\(s.goal) \(w.sessions)").font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
                    .layoutPriority(1)
                Spacer(minLength: 4)
                if week.skipped > 0 {
                    ViewThatFits(in: .horizontal) {
                        Chip(symbol: "exclamationmark.triangle.fill", text: w.skipped(week.skipped), color: .yellow)
                        Chip(symbol: "exclamationmark.triangle.fill", text: "\(week.skipped)", color: .yellow)
                    }
                }
            }
        }
    }
}

struct Stat: View {
    let symbol: String
    let value: String
    let label: String
    let color: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Image(systemName: symbol).font(.system(size: 10, weight: .bold)).foregroundStyle(color)
                Text(value).font(.system(size: 17, weight: .semibold, design: .rounded)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
            }
            Text(label).font(.system(size: 10)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 10).padding(.vertical, 7)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.primary.opacity(0.07)))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.primary.opacity(0.06), lineWidth: 0.5))
    }
}

/// Seven bars, today (the last) in the full accent, earlier days softer, with the weekday under each.
struct Bars: View {
    let days: [Int]
    let labels: [String]
    let tint: Color
    var body: some View {
        let peak = max(30, days.max() ?? 0)
        HStack(alignment: .bottom, spacing: 9) {
            ForEach(Array(days.enumerated()), id: \.offset) { i, v in
                let today = i == days.count - 1
                VStack(spacing: 4) {
                    Spacer(minLength: 0)
                    if today && v > 0 {
                        Text("\(v)").font(.system(size: 9, weight: .semibold, design: .rounded)).monospacedDigit().foregroundStyle(.secondary)
                    }
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(today ? tint : tint.opacity(0.32))
                        .frame(height: max(4, CGFloat(v) / CGFloat(peak) * 86))
                        .widgetAccentableIfAvailable()
                    Text(i < labels.count ? labels[i] : "").font(.system(size: 9.5, weight: today ? .semibold : .regular)).foregroundStyle(today ? .primary : .secondary)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .frame(height: 112)
    }
}
