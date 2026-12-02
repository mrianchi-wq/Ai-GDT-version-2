package com.aigdt.companion.recognition

import android.graphics.Bitmap

/**
 * Reads the coloured result chips in the known Yono portrait history strip.
 * D = blue, T = orange, Tie = green. This is a visual fallback to OCR, not a
 * replacement for validating the screen identity and the sequence signature.
 */
object YonoHistoryColorParser {
    private const val MIN_TOKEN_WIDTH_FRACTION = 0.018f

    fun parse(bitmap: Bitmap): List<String> {
        if (bitmap.width < 100 || bitmap.height < 200) return emptyList()

        val left = (bitmap.width * YonoDragonTigerPortraitProfile.outcomeHistoryStrip.left).toInt()
        val right = (bitmap.width * YonoDragonTigerPortraitProfile.outcomeHistoryStrip.right).toInt()
        val top = (bitmap.height * YonoDragonTigerPortraitProfile.outcomeHistoryStrip.top).toInt()
        val bottom = (bitmap.height * YonoDragonTigerPortraitProfile.outcomeHistoryStrip.bottom).toInt()
        val centerY = (top + bottom) / 2
        val sampleRadius = maxOf(1, (bottom - top) / 5)
        val minWidth = (bitmap.width * MIN_TOKEN_WIDTH_FRACTION).toInt().coerceAtLeast(6)

        val columns = (left until right).map { x ->
            val votes = mutableMapOf<String, Int>()
            for (y in (centerY - sampleRadius)..(centerY + sampleRadius)) {
                if (y !in 0 until bitmap.height) continue
                val pixel = bitmap.getPixel(x, y)
                classifyRgb((pixel shr 16) and 0xff, (pixel shr 8) and 0xff, pixel and 0xff)
                    ?.let { token -> votes[token] = (votes[token] ?: 0) + 1 }
            }
            votes.maxByOrNull { it.value }?.takeIf { it.value >= 3 }?.key
        }

        val segments = mutableListOf<Pair<String, Int>>()
        var activeToken: String? = null
        var start = -1
        var lastMatch = -1
        var pendingGap = 0

        fun finish() {
            val token = activeToken
            if (token != null && lastMatch - start + 1 >= minWidth) {
                segments += token to (lastMatch - start + 1)
            }
            activeToken = null
            start = -1
            lastMatch = -1
            pendingGap = 0
        }

        columns.forEachIndexed { index, token ->
            if (token == activeToken && token != null) {
                lastMatch = index
                pendingGap = 0
            } else if (token == null && activeToken != null && pendingGap < 2) {
                pendingGap++
            } else {
                finish()
                if (token != null) {
                    activeToken = token
                    start = index
                    lastMatch = index
                }
            }
        }
        finish()

        return segments.map { it.first }.take(20)
    }

    /** Pure RGB thresholds are separately testable without Android bitmap APIs. */
    internal fun classifyRgb(r: Int, g: Int, b: Int): String? = when {
        b >= 105 && g > r * 1.10 && b > r * 1.22 && b > g * 1.08 -> "D"
        r >= 125 && g >= 55 && r > g * 1.28 && g > b * 1.25 -> "T"
        g >= 95 && g > r * 1.18 && g > b * 1.08 -> "TIE"
        else -> null
    }
}
