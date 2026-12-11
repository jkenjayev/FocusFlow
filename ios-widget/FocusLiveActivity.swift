import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// The running timer on the lock screen, in the Dynamic Island and on a paired Apple Watch's Smart Stack.
// The system animates the countdown and the progress bar on its own: the app updates the activity
// only when something changes (pause, resume, skip, next phase).

struct FocusLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FocusActivityAttributes.self) { context in
            LockScreenLiveView(state: context.state)
                .activityBackgroundTint(Color.black.opacity(0.78))
                .activitySystemActionForegroundColor(tintFor(context.state))
        } dynamicIsland: { context in
            let s = context.state
            let tint = tintFor(s)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label {
                        Text(s.title).font(.subheadline.weight(.semibold)).lineLimit(1)
                    } icon: {
                        Image(systemName: phaseIcon(s.kind)).foregroundStyle(tint)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    CountdownText(state: s)
                        .font(.system(size: 30, weight: .semibold, design: .rounded))
                        .foregroundStyle(s.paused ? Color.secondary : tint)
                        .frame(maxWidth: 120, alignment: .trailing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 10) {
                        PhaseProgress(state: s, tint: tint)
                        HStack(spacing: 10) {
                            if !s.text.isEmpty {
                                Text(s.text).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                            ActionButtons(state: s, tint: tint, size: 36)
                        }
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                Image(systemName: phaseIcon(s.kind)).foregroundStyle(tint)
            } compactTrailing: {
                CountdownText(state: s)
                    .font(.system(.body, design: .rounded).weight(.semibold))
                    .foregroundStyle(s.paused ? Color.secondary : tint)
                    .frame(maxWidth: 54)
            } minimal: {
                MiniRing(state: s, tint: tint)
            }
            .keylineTint(tint)
        }
    }
}

// MARK: - Lock screen

struct LockScreenLiveView: View {
    let state: FocusLiveState

    var body: some View {
        let tint = tintFor(state)
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: phaseIcon(state.kind))
                    .font(.caption.weight(.bold))
                    .foregroundStyle(tint)
                Text(state.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                Spacer(minLength: 4)
                SegmentDots(state: state, tint: tint)
            }
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    CountdownText(state: state, alignment: .leading)
                        .font(.system(size: 44, weight: .bold, design: .rounded))
                        .foregroundStyle(state.paused ? Color.white.opacity(0.6) : .white)
                        .frame(maxWidth: 170, alignment: .leading)
                    if !state.text.isEmpty {
                        Text(state.text)
                            .font(.caption)
                            .foregroundStyle(Color.white.opacity(0.7))
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                ActionButtons(state: state, tint: tint, size: 44)
            }
            PhaseProgress(state: state, tint: tint)
        }
        .padding(16)
    }
}

// MARK: - Pieces

/// The time left: ticks by itself while running, stands still while paused.
struct CountdownText: View {
    let state: FocusLiveState
    var alignment: TextAlignment = .trailing

    var body: some View {
        if !state.paused, let start = state.startsAt, let end = state.endsAt, end > Date() {
            Text(timerInterval: max(start, Date())...end, countsDown: true)
                .monospacedDigit()
                .multilineTextAlignment(alignment)
        } else {
            Text(FocusLive.clock(state.remaining)).monospacedDigit()
        }
    }
}

/// The share of the phase done: animated by the system while running.
struct PhaseProgress: View {
    let state: FocusLiveState
    let tint: Color

    var body: some View {
        Group {
            if !state.paused, let start = state.startsAt, let end = state.endsAt, end > start {
                ProgressView(timerInterval: start...end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            } else {
                ProgressView(value: state.progress(at: Date()))
            }
        }
        .progressViewStyle(.linear)
        .tint(tint)
    }
}

/// One dot per block of the cycle; the current one is a pill.
struct SegmentDots: View {
    let state: FocusLiveState
    let tint: Color

    var body: some View {
        if state.segments.count > 1 {
            HStack(spacing: 4) {
                ForEach(Array(state.segments.prefix(8).enumerated()), id: \.offset) { i, kind in
                    Capsule()
                        .fill(i < state.index ? tint.opacity(0.85) : i == state.index ? tint : Color.white.opacity(0.25))
                        .frame(width: i == state.index ? 14 : 6, height: 6)
                        .opacity(kind == "focus" ? 1 : 0.7)
                }
            }
            .accessibilityHidden(true)
        }
    }
}

/// Pause/Resume and Skip. iOS 17 runs them without opening the app.
struct ActionButtons: View {
    let state: FocusLiveState
    let tint: Color
    let size: CGFloat

    var body: some View {
        HStack(spacing: 8) {
            // An empty label means the action is not allowed now (a firm break): no button, as on Android.
            if !state.toggleLabel.isEmpty {
            Button(intent: FocusTimerActionIntent(action: "toggle")) {
                Image(systemName: state.paused ? "play.fill" : "pause.fill")
                    .font(.system(size: size * 0.38, weight: .bold))
                    .frame(width: size, height: size)
                    .background(Circle().fill(tint))
                    .foregroundStyle(.white)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(state.toggleLabel)
            }
            if !state.skipLabel.isEmpty {
            Button(intent: FocusTimerActionIntent(action: "skip")) {
                Image(systemName: "forward.end.fill")
                    .font(.system(size: size * 0.34, weight: .bold))
                    .frame(width: size, height: size)
                    .background(Circle().fill(Color.white.opacity(0.16)))
                    .foregroundStyle(.white)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(state.skipLabel)
            }
        }
    }
}

/// The Dynamic Island's smallest form: a ring of the phase done.
struct MiniRing: View {
    let state: FocusLiveState
    let tint: Color

    var body: some View {
        if !state.paused, let start = state.startsAt, let end = state.endsAt, end > start {
            ProgressView(timerInterval: start...end, countsDown: true) { EmptyView() } currentValueLabel: {
                Image(systemName: phaseIcon(state.kind)).font(.system(size: 9, weight: .bold))
            }
            .progressViewStyle(.circular)
            .tint(tint)
        } else {
            Image(systemName: state.paused ? "pause.fill" : phaseIcon(state.kind)).foregroundStyle(tint)
        }
    }
}

func tintFor(_ s: FocusLiveState) -> Color { accent(s.theme, s.kind) }

func phaseIcon(_ kind: String) -> String {
    switch kind {
    case "shortBreak": return "cup.and.saucer.fill"
    case "longBreak": return "leaf.fill"
    default: return "brain.head.profile"
    }
}
