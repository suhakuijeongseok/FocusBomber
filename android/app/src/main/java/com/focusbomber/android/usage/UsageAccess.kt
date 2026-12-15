package com.focusbomber.android.usage

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.Process
import java.time.LocalDate
import java.time.ZoneId

object UsageAccess {
    fun isGranted(context: Context): Boolean {
        val appOps = context.getSystemService(AppOpsManager::class.java)
        val mode = appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName,
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun usedTodayMillis(context: Context, packageName: String): Long {
        val start = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val now = System.currentTimeMillis()
        val manager = context.getSystemService(UsageStatsManager::class.java)
        return manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, now)
            .firstOrNull { it.packageName == packageName }
            ?.totalTimeInForeground
            ?: 0L
    }

    fun foregroundPackage(
        context: Context,
        sinceMillis: Long,
        previousPackage: String?,
    ): String? {
        val manager = context.getSystemService(UsageStatsManager::class.java)
        val events = manager.queryEvents(sinceMillis, System.currentTimeMillis())
        val event = UsageEvents.Event()
        var foregroundPackage = previousPackage
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val resumed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                event.eventType == UsageEvents.Event.ACTIVITY_RESUMED
            } else {
                @Suppress("DEPRECATION")
                event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
            }
            val paused = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                event.eventType == UsageEvents.Event.ACTIVITY_PAUSED ||
                    event.eventType == UsageEvents.Event.ACTIVITY_STOPPED
            } else {
                @Suppress("DEPRECATION")
                event.eventType == UsageEvents.Event.MOVE_TO_BACKGROUND
            }
            if (resumed) {
                foregroundPackage = event.packageName
            } else if (paused && foregroundPackage == event.packageName) {
                foregroundPackage = null
            }
        }
        return foregroundPackage
    }
}
