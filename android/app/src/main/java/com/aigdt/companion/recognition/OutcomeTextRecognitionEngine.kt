package com.aigdt.companion.recognition

import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import java.util.Locale

/**
 * Pure text-to-outcome parser. English labels require whole-word matches so
 * card names such as HEARTS cannot accidentally be interpreted as TIE.
 */
object OutcomeTextRecognitionEngine {
    private val dragonPattern = Regex("""\\bDRAGON\\b""")
    private val tigerPattern = Regex("""\\bTIGER\\b""")
    private val tiePattern = Regex("""\\b(TIE|DRAW)\\b""")

    fun parse(text: String): ObservationResult {
        val normalized = text.uppercase(Locale.ROOT)
        val cards = CardTextRecognitionEngine.parse(normalized)
        val hasDragon = dragonPattern.containsMatchIn(normalized) ||
            normalized.contains("竜") || normalized.contains("龙")
        val hasTiger = tigerPattern.containsMatchIn(normalized) || normalized.contains("虎")
        val hasTie = tiePattern.containsMatchIn(normalized) || normalized.contains("和")
        val matchCount = listOf(hasDragon, hasTiger, hasTie).count { it }

        if (matchCount != 1) {
            return ObservationResult(
                outcome = null,
                rawText = normalized.take(64),
                confidence = if (matchCount > 1) 0.30f else 0f,
                status = RecognitionStatus.INSUFFICIENT_DATA,
                recognizedCards = cards
            )
        }

        return when {
            hasDragon -> ObservationResult(
                outcome = Outcome.DRAGON,
                rawText = "DRAGON",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = cards
            )
            hasTiger -> ObservationResult(
                outcome = Outcome.TIGER,
                rawText = "TIGER",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = cards
            )
            else -> ObservationResult(
                outcome = Outcome.TIE,
                rawText = "TIE",
                confidence = 0.91f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = cards
            )
        }
    }
}
