package com.focusbomber.android.overlay

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import kotlin.math.max
import kotlin.math.sin

@SuppressLint("ViewConstructor")
class AirRaidView(
    context: Context,
    private val blockedLabel: String,
    private val actions: Actions,
) : View(context) {
    interface Actions {
        fun goHome()
        fun extendFiveMinutes()
    }

    private val startedAt = SystemClock.uptimeMillis()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val homeButton = RectF()
    private val extendButton = RectF()

    init {
        isClickable = true
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
        contentDescription = "$blockedLabel 사용시간 초과"
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val elapsed = SystemClock.uptimeMillis() - startedAt
        val progress = (elapsed / 3_800f).coerceIn(0f, 1f)

        paint.color = Color.argb((120 + progress * 120).toInt(), 8, 10, 14)
        canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)

        if (elapsed < 3_900L) {
            drawRaid(canvas, elapsed)
            postInvalidateOnAnimation()
        } else {
            drawBlockedState(canvas)
        }
    }

    private fun drawRaid(canvas: Canvas, elapsed: Long) {
        paint.textAlign = Paint.Align.CENTER
        paint.typeface = android.graphics.Typeface.DEFAULT_BOLD
        paint.textSize = width * .043f
        paint.color = Color.rgb(255, 190, 45)
        canvas.drawText("TIME OVER · FORMATION AIR RAID", width / 2f, height * .09f, paint)

        repeat(5) { index ->
            val local = ((elapsed - index * 170L) / 2_250f).coerceIn(0f, 1f)
            val x = -width * .28f + local * width * 1.55f
            val y = height * (.72f - index * .105f) - sin(local * Math.PI).toFloat() * 34f
            drawFighter(canvas, x, y, width * .115f)

            if (local > .45f) {
                val bombProgress = ((local - .45f) / .55f).coerceIn(0f, 1f)
                val bx = x - width * .045f
                val by = y + bombProgress * height * .32f
                if (bombProgress < .78f) drawBomb(canvas, bx, by)
                else drawExplosion(canvas, bx, by, (bombProgress - .78f) / .22f)
            }
        }
    }

    private fun drawFighter(canvas: Canvas, x: Float, y: Float, size: Float) {
        canvas.save()
        canvas.rotate(-25f, x, y)
        val path = Path().apply {
            moveTo(x + size, y)
            lineTo(x - size * .55f, y - size * .18f)
            lineTo(x - size * .2f, y)
            lineTo(x - size * .55f, y + size * .18f)
            close()
        }
        paint.color = Color.rgb(180, 190, 198)
        paint.style = Paint.Style.FILL
        canvas.drawPath(path, paint)
        paint.color = Color.rgb(54, 63, 70)
        canvas.drawRect(x - size * .55f, y - size * .04f, x + size * .65f, y + size * .04f, paint)
        paint.color = Color.rgb(255, 185, 20)
        canvas.drawCircle(x + size * .45f, y, max(3f, size * .045f), paint)
        canvas.restore()
    }

    private fun drawBomb(canvas: Canvas, x: Float, y: Float) {
        paint.color = Color.rgb(40, 42, 46)
        canvas.drawOval(RectF(x - 8f, y - 16f, x + 8f, y + 16f), paint)
        paint.color = Color.rgb(255, 85, 35)
        canvas.drawRect(x - 10f, y - 20f, x + 10f, y - 14f, paint)
    }

    private fun drawExplosion(canvas: Canvas, x: Float, y: Float, progress: Float) {
        val radius = width * (.025f + progress * .12f)
        paint.color = Color.argb(((1f - progress) * 255).toInt(), 255, 65, 20)
        canvas.drawCircle(x, y, radius, paint)
        paint.color = Color.argb(((1f - progress) * 255).toInt(), 255, 210, 45)
        canvas.drawCircle(x, y, radius * .55f, paint)
        paint.color = Color.argb(((1f - progress) * 255).toInt(), 255, 250, 205)
        canvas.drawCircle(x, y, radius * .2f, paint)
    }

    private fun drawBlockedState(canvas: Canvas) {
        paint.color = Color.rgb(8, 10, 14)
        canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)

        paint.textAlign = Paint.Align.CENTER
        paint.typeface = android.graphics.Typeface.DEFAULT_BOLD
        paint.color = Color.rgb(255, 179, 0)
        paint.textSize = width * .065f
        canvas.drawText("MISSION COMPLETE", width / 2f, height * .31f, paint)

        paint.color = Color.WHITE
        paint.textSize = width * .052f
        canvas.drawText(blockedLabel, width / 2f, height * .40f, paint)
        paint.color = Color.LTGRAY
        paint.textSize = width * .038f
        canvas.drawText("오늘 제한시간을 모두 사용했습니다.", width / 2f, height * .46f, paint)

        val margin = width * .10f
        val gap = width * .04f
        val buttonWidth = (width - margin * 2 - gap) / 2
        val top = height * .58f
        val bottom = top + height * .075f
        homeButton.set(margin, top, margin + buttonWidth, bottom)
        extendButton.set(margin + buttonWidth + gap, top, width - margin, bottom)

        paint.color = Color.rgb(42, 46, 55)
        canvas.drawRoundRect(homeButton, 18f, 18f, paint)
        paint.color = Color.rgb(255, 179, 0)
        canvas.drawRoundRect(extendButton, 18f, 18f, paint)
        paint.textSize = width * .038f
        paint.color = Color.WHITE
        canvas.drawText("홈으로", homeButton.centerX(), homeButton.centerY() + paint.textSize * .35f, paint)
        paint.color = Color.BLACK
        canvas.drawText("5분 연장", extendButton.centerX(), extendButton.centerY() + paint.textSize * .35f, paint)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.action == MotionEvent.ACTION_UP && SystemClock.uptimeMillis() - startedAt >= 3_900L) {
            performClick()
            when {
                homeButton.contains(event.x, event.y) -> actions.goHome()
                extendButton.contains(event.x, event.y) -> actions.extendFiveMinutes()
            }
        }
        return true
    }

    override fun performClick(): Boolean {
        super.performClick()
        return true
    }
}
