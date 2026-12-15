package com.focusbomber.android.monitor

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.IBinder
import android.provider.Settings
import androidx.core.app.NotificationCompat
import com.focusbomber.android.R
import com.focusbomber.android.data.RuleStore
import com.focusbomber.android.overlay.BlockingOverlayService
import com.focusbomber.android.usage.UsageAccess
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class AppMonitorService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var monitorJob: Job? = null
    private var lastBlockedPackage: String? = null
    private var trackedForegroundPackage: String? = null
    private var lastUsageEventQuery = System.currentTimeMillis() - INITIAL_EVENT_LOOKBACK

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannel()
        startForeground(NOTIFICATION_ID, notification())
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (monitorJob?.isActive != true) {
            monitorJob = scope.launch { monitorApps() }
        }
        return START_STICKY
    }

    private suspend fun monitorApps() {
        val store = RuleStore(this)
        while (scope.isActive) {
            if (!UsageAccess.isGranted(this)) {
                delay(POLL_INTERVAL)
                continue
            }
            val queryStartedAt = System.currentTimeMillis()
            trackedForegroundPackage = UsageAccess.foregroundPackage(
                context = this,
                sinceMillis = lastUsageEventQuery,
                previousPackage = trackedForegroundPackage,
            )
            lastUsageEventQuery = queryStartedAt
            val foreground = trackedForegroundPackage
            if (foreground == null || foreground == packageName) {
                lastBlockedPackage = null
                delay(POLL_INTERVAL)
                continue
            }
            val rule = store.load().firstOrNull { it.enabled && it.packageName == foreground }
            val isOverLimit = rule != null && !store.isTemporarilyExtended(foreground) &&
                (rule.limitMinutes == 0 || UsageAccess.usedTodayMillis(this, foreground) >= rule.limitMinutes * 60_000L)

            if (isOverLimit && Settings.canDrawOverlays(this) && lastBlockedPackage != foreground) {
                lastBlockedPackage = foreground
                startService(
                    Intent(this, BlockingOverlayService::class.java)
                        .putExtra(BlockingOverlayService.EXTRA_PACKAGE, foreground)
                        .putExtra(BlockingOverlayService.EXTRA_LABEL, rule.label),
                )
            } else if (!isOverLimit) {
                lastBlockedPackage = null
            }
            delay(POLL_INTERVAL)
        }
    }

    private fun createNotificationChannel() {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                "집중 감시",
                NotificationManager.IMPORTANCE_LOW,
            ).apply { description = "선택한 앱의 사용시간을 기기에서 확인합니다." },
        )
    }

    private fun notification(): Notification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_launcher)
        .setContentTitle("Focus Bomber 감시 중")
        .setContentText("선택한 앱의 제한시간을 확인하고 있습니다.")
        .setOngoing(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .build()

    override fun onDestroy() {
        isRunning = false
        monitorJob?.cancel()
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        @Volatile var isRunning: Boolean = false
            private set

        private const val CHANNEL_ID = "focus_monitor"
        private const val NOTIFICATION_ID = 1001
        private const val POLL_INTERVAL = 1_500L
        private const val INITIAL_EVENT_LOOKBACK = 24 * 60 * 60 * 1_000L
    }
}
