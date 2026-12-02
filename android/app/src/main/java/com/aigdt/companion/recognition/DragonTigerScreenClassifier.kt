package com.aigdt.companion.recognition

import java.util.Locale

/**
 * Positive identification of a visible Dragon-vs-Tiger table.
 *
 * VS/YONO are optional OCR hints: these marks are commonly graphical and are
 * frequently omitted by Latin OCR. Require both side labels and at least one
 * additional table-specific marker to avoid accepting ordinary text/results.
 */
object DragonTigerScreenClassifier {
    private val tableMarkers = listOf(
        Regex("\\bVS\\b"),
        Regex("\\bV\\s*/\\s*S\\b"),
        Regex("\\bYONO\\b"),
        Regex("\\bTIE\\b"),
        Regex("\\bBET(?:TING)?\\b"),
        Regex("\\bDEAL(?:ER)?\\b"),
        Regex("\\bROAD\\b"),
        Regex("\\bHISTORY\\b"),
        Regex("\\bPLAYER\\b"),
        Regex("\\bBANKER\\b")
    )

    fun isYonoPortraitScreen(ocrText: String, width: Int? = null, height: Int? = null): Boolean {
        val text = ocrText.uppercase(Locale.ROOT)
        val portraitCapture = width != null && height != null && height > width
        if (!portraitCapture) return false
        if (Regex("\\bYONO\\b").containsMatchIn(text)) return true
        return
            Regex("\\bDRAGON\\b").containsMatchIn(text) &&
            Regex("\\bTIGER\\b").containsMatchIn(text) &&
            tableMarkers.drop(2).any { it.containsMatchIn(text) }
    }

    fun isSupportedGameScreen(ocrText: String): Boolean {
        val text = ocrText.uppercase(Locale.ROOT)
        val hasDragon = Regex("\\bDRAGON\\b").containsMatchIn(text)
        val hasTiger = Regex("\\bTIGER\\b").containsMatchIn(text)
        return hasDragon && hasTiger && tableMarkers.any { it.containsMatchIn(text) }
    }
}
