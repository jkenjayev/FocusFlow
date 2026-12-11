// Unit tests for the Live Activity model (FocusLiveModel.swift). Plain Foundation, run on a Mac:
//   scripts/test-ios-swift.sh
import Foundation

var failures = 0
var passed = 0
func check(_ ok: Bool, _ name: String, file: String = #file, line: Int = #line) {
    if ok { passed += 1 } else { failures += 1; print("FAIL \(name) (line \(line))") }
}

let now = Date(timeIntervalSince1970: 1_800_000_000)
let nowMs = now.timeIntervalSince1970 * 1000

func args(_ json: String) -> FocusShowArgs {
    try! JSONDecoder().decode(FocusShowArgs.self, from: json.data(using: .utf8)!)
}

// Running: remaining from endsAt, rounded up like the app's clock.
do {
    let s = FocusLive.state(from: args(#"{"title":"Focus","endsAt":\#(nowMs + 600_400),"plannedSeconds":1500,"kind":"focus","theme":"ocean"}"#), now: now)
    check(!s.paused, "running stays running")
    check(s.remaining == 601, "remaining rounds up")
    check(s.planned == 1500, "planned kept")
    check(s.theme == "ocean", "theme kept")
    check(abs(s.progress(at: now) - (1 - 600.4 / 1500)) < 0.001, "progress from endsAt")
    check(s.startsAt == s.endsAt!.addingTimeInterval(-1500), "startsAt = end - planned")
    check(s.staleDate == s.endsAt!.addingTimeInterval(60), "stale a minute after the end")
}

// Paused: remaining from remainingMs, no end, never stale.
do {
    let s = FocusLive.state(from: args(#"{"paused":true,"remainingMs":90001,"plannedSeconds":300,"endsAt":0}"#), now: now)
    check(s.paused, "paused")
    check(s.remaining == 91, "paused remaining rounds up")
    check(s.endsAt == nil, "paused has no end")
    check(s.staleDate == nil, "paused never stale")
    check(abs(s.progress(at: now) - (1 - 91.0 / 300)) < 0.001, "paused progress")
}

// Running but already past its end: shown as stopped, not counting into negatives.
do {
    let s = FocusLive.state(from: args(#"{"endsAt":\#(nowMs - 5000),"remainingMs":0,"plannedSeconds":60}"#), now: now)
    check(s.paused && s.remaining == 0 && s.endsAt == nil, "past end shows stopped at zero")
}

// Untrusted input is bounded.
do {
    let kinds = (0..<40).map { _ in "\"shortBreak\"" }.joined(separator: ",")
    let long = String(repeating: "x", count: 500)
    let s = FocusLive.state(from: args(#"{"title":"\#(long)","kind":"evil","theme":"neon","plannedSeconds":999999999,"segmentKinds":[\#(kinds),"bogus"],"index":99,"toggleLabel":"\#(long)","paused":true,"remainingMs":-5}"#), now: now)
    check(s.kind == "focus", "unknown kind falls back")
    check(s.theme == "aurora", "unknown theme falls back")
    check(s.segments.count == FocusLive.maxSegments, "segments capped")
    check(s.index == FocusLive.maxSegments - 1, "index clamped")
    check(s.title.count <= 80 && s.title.hasSuffix("…"), "title cut with ellipsis")
    check(s.toggleLabel.count <= 24, "label cut")
    check(s.planned == 24 * 3600, "planned capped at a day")
    check(s.remaining == 0, "negative remaining clamped")
}

// Missing fields keep defaults instead of failing.
do {
    let s = FocusLive.state(from: args("{}"), now: now)
    check(s.paused && s.kind == "focus" && s.planned == 1 && s.segments.isEmpty && s.index == 0, "empty args are safe")
}

// Toggle applied at the moment of the press.
do {
    let running = FocusLive.state(from: args(#"{"endsAt":\#(nowMs + 120_000),"plannedSeconds":300,"toggleLabel":"Pause"}"#), now: now)
    let paused = FocusActions.toggled(running, at: now.addingTimeInterval(20))
    check(paused.paused && paused.remaining == 100 && paused.endsAt == nil, "pause freezes time left at the press")
    let resumed = FocusActions.toggled(paused, at: now.addingTimeInterval(50))
    check(!resumed.paused && resumed.endsAt == now.addingTimeInterval(150), "resume restarts from the press")
    check(resumed.planned == 300, "toggle keeps planned")
}

// Button presses: only known ids get through, with the press time and the done callback.
do {
    let center = NotificationCenter()
    var got: [String: Any] = [:]
    let token = center.addObserver(forName: FocusActions.notification, object: nil, queue: nil) { got = ($0.userInfo as? [String: Any]) ?? [:] }
    var called = false
    check(FocusActions.post("toggle", at: now, center: center, done: { called = true }), "toggle posted")
    check(got["id"] as? String == "toggle", "id delivered")
    check(got["at"] as? Double == nowMs, "press time delivered in ms")
    (got["done"] as? () -> Void)?()
    check(called, "done callback crosses the notification")
    got = [:]
    check(!FocusActions.post("rm -rf", center: center), "unknown id refused")
    check(got.isEmpty, "unknown id not delivered")
    center.removeObserver(token)
}

// Clock text.
check(FocusLive.clock(0) == "00:00", "clock zero")
check(FocusLive.clock(65) == "01:05", "clock minutes")
check(FocusLive.clock(3725) == "1:02:05", "clock hours")
check(FocusLive.clock(-3) == "00:00", "clock never negative")

// The state survives a JSON round trip (ActivityKit encodes it).
do {
    let s = FocusLive.state(from: args(#"{"endsAt":\#(nowMs + 1000),"plannedSeconds":60,"segmentKinds":["focus","shortBreak"],"index":1}"#), now: now)
    let back = try! JSONDecoder().decode(FocusLiveState.self, from: try! JSONEncoder().encode(s))
    check(back == s, "codable round trip")
    check(try! JSONEncoder().encode(s).count < 4096, "state well under ActivityKit's 4 KB")
}

print("\(passed) passed, \(failures) failed")
exit(failures == 0 ? 0 : 1)
