package com.focusflow.desktop.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context

/** Home-screen dashboard: the last seven days at a glance. Tapping opens FocusFlow. */
class DashboardWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val state = WidgetStore.load(context)
        val now = System.currentTimeMillis()
        for (id in ids) manager.updateAppWidget(id, WidgetRenderer.dashboard(context, state, now))
    }
}
