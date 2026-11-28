package com.focusflow.desktop.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context

/** Home-screen summary of the day: focus time, goal ring, streak and skipped breaks. Tapping opens FocusFlow. */
class TodayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val state = WidgetStore.load(context)
        val now = System.currentTimeMillis()
        for (id in ids) manager.updateAppWidget(id, WidgetRenderer.today(context, state, now))
    }
}
