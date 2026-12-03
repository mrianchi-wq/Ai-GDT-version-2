package com.aigdt.companion.recognition

import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import java.util.Locale

/**
 * Conservative full-frame OCR parser.
 *
 * Bare DRAGON/TIGER labels are not results: both labels commonly remain visible
 * on the game table throughout a round. Only explicit winner/result phrases are
 * admitted. A screen-layout-aware result-region recognizer is still required
 * for games that display only a bare winning-side label.
 */
object OutcomeTextRecognitionEngine {
    private val dragonWinnerPatterns = listOf(
        Regex("""\\bDRAGON\\s+(?:WINS?|WON|WINNER|VICTORY)\\b"""),
        Regex("""\\bWINNER\\s*[:\\-]?\\s*DRAGON\\b"""),
        Regex("""\\bDRAGON\\s*[:\\-]\\s*WIN\\b""")
    )
    private val tigerWinnerPatterns = listOf(
        Regex("""\\bTIGER\\s+(?:WINS?|WON|WINNER|VICTORY)\\b"""),
        Regex("""\\bWINNER\\s*[:\\-]?\\s*TIGER\\b"""),
        Regex("""\\bTIGER\\s*[:\\-]\\s*WIN\\b""")
    )
    private val tieResultPattern = Regex("""\\b(?:TIE|DRAW)\\s*(?:RESULT|WINS?|ROUND)?\\b""")

    fun parse(text: String): ObservationResult {
        val normalized = text.uppercase(Locale.ROOT)
        val cards = CardTextRecognitionEngine.parse(normalized)
        val dragonWin = dragonWinnerPatterns.any { it.containsMatchIn(normalized) }
        val tigerWin = tigerWinnerPatterns.any { it.containsMatchIn(normalized) }
        val tie = tieResultPattern.containsMatchIn(normalized)
        val matchCount = listOf(dragonWin, tigerWin, tie).count { it }

        if (matchCount != 1) {
            return ObservationResult(
                outcome = null,
                rawText = normalized.take(96),
                confidence = if (matchCount > 1) 0.30f else 0f,
                status = RecognitionStatus.INSUFFICIENT_DATA,
                recognizedCards = cards
            )
        }

        return when {
            dragonWin -> ObservationResult(
                outcome = Outcome.DRAGON,
                rawText = "DRAGON WIN RESULT",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = cards
            )
            tigerWin -> ObservationResult(
                outcome = Outcome.TIGER,
                rawText = "TIGER WIN RESULT",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = cards
            )
            else -> ObservationResult(
                outcome = Outcome.TIE,
                rawText = "TIE/DRAW RESULT",
                confidence = 0.91f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = cards
            )
        }
    }
}
