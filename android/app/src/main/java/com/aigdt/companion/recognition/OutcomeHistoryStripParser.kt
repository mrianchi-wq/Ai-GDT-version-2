package com.aigdt.companion.recognition

import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import java.util.Locale

/**
 * Parses the compact, visible Dragon/Tiger history strip used by the Yono-style
 * game screen. Call only for a geometrically filtered, wide OCR line from the
 * upper game-history area, never arbitrary screen text.
 *
 * Single-letter D/T/E tokens are accepted only when at least four result tokens
 * make up at least 80% of the line's words. The final token is treated as the
 * newest item in the left-to-right history strip. Verify ordering on a live game
 * before enabling unattended automatic recording.
 *
 * Confidence is a parser-match heuristic, not a calibrated OCR or prediction probability.
 */
object OutcomeHistoryStripParser {
    private val tokenPattern =
        Regex("(?i)(?<![A-Z0-9])(DRAGON|TIGER|TIE|DRAW|D|T|E)(?![A-Z0-9])")
    private val wordPattern = Regex("[A-Z0-9]+")

    fun parse(lineText: String): ObservationResult? {
        val normalized = lineText.uppercase(Locale.ROOT)
        val tokens = tokenPattern.findAll(normalized).map { it.value }.toList()
        val words = wordPattern.findAll(normalized).map { it.value }.toList()
        if (words.isEmpty() || tokens.size < words.size * 0.8f) return null
        return parseTokens(tokens)
    }

    /** Combines OCR elements already filtered and sorted by screen position. */
    fun parseTokens(rawTokens: List<String>): ObservationResult? {
        val tokens = rawTokens.map { it.trim().uppercase(Locale.ROOT) }
            .filter { tokenPattern.matches(it) }
        if (tokens.size < 4) return null

        val latest = when (tokens.last()) {
            "D", "DRAGON" -> Outcome.DRAGON
            "T", "TIGER" -> Outcome.TIGER
            "E", "TIE", "DRAW" -> Outcome.TIE
            else -> return null
        }

        return ObservationResult(
            outcome = latest,
            rawText = ("HISTORY:" + tokens.joinToString(" ")).take(64),
            confidence = 0.75f,
            status = RecognitionStatus.CONFIRMED
        )
    }
}
