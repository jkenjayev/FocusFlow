// Renders the widget faces to PNG files so the design can be checked without macOS showing a widget.
//   scripts/preview-widget.sh <output folder>
import AppKit
import SwiftUI

func fixture(_ edit: (inout FFState) -> Void) -> FFState {
    var s = FFState(); edit(&s); return s
}

let now = Date()
func endsIn(_ seconds: Double) -> Double { (now.timeIntervalSince1970 + seconds) * 1000 }

let running = fixture { $0.status = "running"; $0.endsAt = endsIn(18 * 60 + 42); $0.theme = "aurora"; $0.cycleDone = 2; $0.blockGoal = "Finish the quarterly report draft and send it"; $0.focusMinutesToday = 145; $0.sessionsToday = 5; $0.streakDays = 5 }
let paused = fixture { $0.status = "paused"; $0.remainingMs = 24 * 60_000 + 52_000; $0.lang = "uz"; $0.theme = "forest"; $0.cycleDone = 1; $0.focusMinutesToday = 100; $0.sessionsToday = 4; $0.skippedToday = 1; $0.streakDays = 2 }
let shortBreak = fixture { $0.kind = "shortBreak"; $0.status = "running"; $0.endsAt = endsIn(3 * 60 + 5); $0.plannedSeconds = 300; $0.lang = "ru"; $0.theme = "ocean"; $0.cycleDone = 2; $0.focusMinutesToday = 205; $0.sessionsToday = 8; $0.streakDays = 21; $0.skippedToday = 2 }
let idle = fixture { $0.lang = "en"; $0.theme = "sunset"; $0.remainingMs = 1_500_000; $0.focusMinutesToday = 0; $0.sessionsToday = 0 }
let timeUp = fixture { $0.status = "running"; $0.endsAt = endsIn(-30); $0.lang = "ru"; $0.theme = "rose" }
let weekFixture: (inout FFState) -> Void = {
    $0.week.days = [40, 95, 0, 120, 75, 140, 145]; $0.week.minutes = 615; $0.week.sessions = 25; $0.week.completion = 89; $0.week.skipped = 3
}
let dashA = fixture { weekFixture(&$0); $0.theme = "aurora"; $0.sessionsToday = 5; $0.goal = 8; $0.streakDays = 5 }
let dashB = fixture { weekFixture(&$0); $0.lang = "ru"; $0.theme = "forest"; $0.sessionsToday = 8; $0.streakDays = 21; $0.week.minutes = 1240; $0.week.sessions = 49; $0.week.skipped = 0; $0.week.completion = 100 }
let dashC = fixture { $0.lang = "uz"; $0.theme = "ocean"; $0.sessionsToday = 0; $0.streakDays = 0 }
let withEvent = fixture {
    $0.lang = "ru"; $0.theme = "aurora"; $0.focusMinutesToday = 100; $0.sessionsToday = 4; $0.streakDays = 3; $0.skippedToday = 1
    $0.nextEvent = NextEvent(title: "Планёрка команды", startsAt: endsIn(1500), endsAt: endsIn(3300))
}
let longUz = fixture { $0.lang = "uz"; $0.theme = "graphite"; $0.focusMinutesToday = 100; $0.sessionsToday = 4; $0.streakDays = 2; $0.skippedToday = 3 }

struct Sheet: View {
    let dark: Bool
    var body: some View {
        let small = CGSize(width: 158, height: 158)
        let medium = CGSize(width: 338, height: 158)
        let large = CGSize(width: 338, height: 354)
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 18) {
                tile(TimerContent(state: running, now: now, live: false), small, running.theme)
                tile(TimerContent(state: paused, now: now, live: false), small, paused.theme)
                tile(TimerContent(state: shortBreak, now: now, live: false), small, shortBreak.theme)
                tile(TimerContent(state: idle, now: now, live: false), small, idle.theme)
                tile(TimerContent(state: timeUp, now: now, live: false), small, timeUp.theme)
                tile(TimerContent(state: nil, now: now, live: false), small, "aurora")
            }
            HStack(spacing: 18) {
                tile(TodayContent(state: running, now: now), medium, running.theme)
                tile(TodayContent(state: withEvent, now: now), medium, withEvent.theme)
                tile(TodayContent(state: longUz, now: now), medium, longUz.theme)
            }
            HStack(spacing: 18) {
                tile(DashboardContent(state: dashA, now: now), large, dashA.theme)
                tile(DashboardContent(state: dashB, now: now), large, dashB.theme)
                tile(DashboardContent(state: dashC, now: now), large, dashC.theme)
            }
        }
        .padding(28)
        .background(LinearGradient(colors: dark ? [Color(red: 0.05, green: 0.08, blue: 0.22), Color(red: 0.22, green: 0.10, blue: 0.35)] : [Color(red: 0.45, green: 0.62, blue: 0.95), Color(red: 0.80, green: 0.62, blue: 0.92)], startPoint: .topLeading, endPoint: .bottomTrailing))
        .environment(\.colorScheme, dark ? .dark : .light)
    }

    func tile<V: View>(_ v: V, _ size: CGSize, _ theme: String) -> some View {
        v.padding(16).frame(width: size.width, height: size.height)
            .background(GlassBackground(tint: accent(theme, "focus")))
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Color.white.opacity(0.22), lineWidth: 0.7))
    }
}

@MainActor func render(dark: Bool, to path: String) {
    let r = ImageRenderer(content: Sheet(dark: dark))
    r.scale = 2
    guard let img = r.nsImage, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
          let png = rep.representation(using: .png, properties: [:]) else { print("render failed"); return }
    try? png.write(to: URL(fileURLWithPath: path))
    print("wrote \(path)")
}

let out = CommandLine.arguments.dropFirst().first ?? "."
MainActor.assumeIsolated {
    _ = NSApplication.shared
    render(dark: false, to: "\(out)/widgets-light.png")
    render(dark: true, to: "\(out)/widgets-dark.png")
}
