package com.focusbomber.android.overlay

import android.app.Service
import android.content.Intent
import android.graphics.PixelFormat
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import com.focusbomber.android.data.RuleStore

class BlockingOverlayService : Service(), AirRaidView.Actions {
    private var windowManager: WindowManager? = null
    private var overlayView: AirRaidView? = null
    private var blockedPackage = ""

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        blockedPackage = intent?.getStringExtra(EXTRA_PACKAGE).orEmpty()
        val label = intent?.getStringExtra(EXTRA_LABEL).orEmpty().ifBlank { "선택한 앱" }
        showOverlay(label)
        return START_NOT_STICKY
    }

    private fun showOverlay(label: String) {
        removeOverlay()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        overlayView = AirRaidView(this, label, this)
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP or Gravity.START }
        windowManager?.addView(overlayView, params)
    }

    override fun goHome() {
        startActivity(
            Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_HOME)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        stopSelf()
    }

    override fun extendFiveMinutes() {
        RuleStore(this).extendToday(blockedPackage, 5)
        stopSelf()
    }

    override fun onDestroy() {
        removeOverlay()
        super.onDestroy()
    }

    private fun removeOverlay() {
        overlayView?.let { runCatching { windowManager?.removeView(it) } }
        overlayView = null
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val EXTRA_PACKAGE = "blockedPackage"
        const val EXTRA_LABEL = "blockedLabel"
    }
}
