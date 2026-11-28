package com.focusflow.desktop.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context

/** Home-screen timer: live countdown inside a progress ring. Tapping opens FocusFlow. */
class TimerWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val state = WidgetStore.load(context)
        val now = System.currentTimeMillis()
        for (id in ids) manager.updateAppWidget(id, WidgetRenderer.timer(context, state, now))
    }
}
