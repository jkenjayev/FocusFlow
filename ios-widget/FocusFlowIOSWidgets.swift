import SwiftUI
import WidgetKit

/// The iOS widget extension: the three home-screen widgets shared with macOS (macos-widget/)
/// plus the Live Activity.
@main
struct FocusFlowIOSWidgets: WidgetBundle {
    var body: some Widget {
        TimerWidget()
        TodayWidget()
        DashboardWidget()
        FocusLiveActivityWidget()
    }
}
