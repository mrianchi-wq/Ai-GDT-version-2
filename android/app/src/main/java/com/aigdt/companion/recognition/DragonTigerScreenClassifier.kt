package com.aigdt.companion.recognition

import java.util.Locale

/**
 * Positive identification of a visible Dragon-vs-Tiger game screen.
 * Require both sides plus an explicit "vs" or Yono Games marker so unrelated
 * pages containing an isolated D/T result do not get recorded as game rounds.
 */
object DragonTigerScreenClassifier {
    fun isYonoPortraitScreen(ocrText: String): Boolean =
        Regex("\\bYONO\\b", RegexOption.IGNORE_CASE).containsMatchIn(ocrText)

    fun isSupportedGameScreen(ocrText: String): Boolean {
        val text = ocrText.uppercase(Locale.ROOT)
        val hasDragon = Regex("\\bDRAGON\\b").containsMatchIn(text)
        val hasTiger = Regex("\\bTIGER\\b").containsMatchIn(text)
        val hasGameMarker =
            Regex("\\bVS\\b").containsMatchIn(text) ||
            Regex("\\bYONO\\b").containsMatchIn(text)
        return hasDragon && hasTiger && hasGameMarker
    }
}
