package com.aigdt.companion.recognition

import java.util.Locale

/**
 * Positive identification of a visible Dragon-vs-Tiger game screen.
 *
 * Accepts explicit "VS" / "YONO" markers as well as live table indicators
 * (TIE / DRAW / BET / PLAYERS / START / ROUND or a compact history strip)
 * so stylized "VS" badges do not drop live table frames, while generic
 * summary pages such as "DRAGON TIGER RESULTS" remain rejected.
 */
object DragonTigerScreenClassifier {
    private val dragonRegex = Regex("\\bDRAGON\\b")
    private val tigerRegex = Regex("\\bTIGER\\b")
    private val gameMarkerRegex = Regex("\\b(VS|V/S|V\\.S\\.|YONO|TIE|DRAW|BET|BETTING|PLAYERS|ROUND|START|DEAL|STOP)\\b")
    private val historyStripTokenRegex = Regex("(?<![A-Z0-9])[DTE](?![A-Z0-9])")

    fun isYonoPortraitScreen(ocrText: String): Boolean =
        Regex("\\bYONO\\b", RegexOption.IGNORE_CASE).containsMatchIn(ocrText)

    fun isPortraitGameLayout(ocrText: String, width: Int, height: Int): Boolean {
        if (isYonoPortraitScreen(ocrText)) return true
        return height > width && width > 0 && isSupportedGameScreen(ocrText)
    }

    fun isSupportedGameScreen(ocrText: String): Boolean {
        val text = ocrText.uppercase(Locale.ROOT)
        val hasDragon = dragonRegex.containsMatchIn(text) || text.contains("龙") || text.contains("竜")
        val hasTiger = tigerRegex.containsMatchIn(text) || text.contains("虎")
        if (!hasDragon || !hasTiger) return false

        if (gameMarkerRegex.containsMatchIn(text)) return true

        val stripMatches = historyStripTokenRegex.findAll(text).count()
        return stripMatches >= 4
    }
}
