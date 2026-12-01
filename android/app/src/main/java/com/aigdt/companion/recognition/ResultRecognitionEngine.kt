package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Locale
import kotlin.coroutines.resume

/**
 * On-device OCR for user-authorized visible-screen capture.
 *
 * ML Kit Text Recognition does not provide a calibrated per-result probability.
 * Therefore confidence is 0.0 (unavailable) for OCR detections. A result is
 * confirmed only when a complete, explicit result/winner phrase is present.
 * Ambiguous screens are rejected rather than guessed.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult =
        suspendCancellableCoroutine { continuation ->
            val image = InputImage.fromBitmap(bitmap, 0)
            recognizer.process(image)
                .addOnSuccessListener { visionText ->
                    continuation.resume(parseOutcomeFromText(visionText.text))
                }
                .addOnFailureListener { exception ->
                    continuation.resume(
                        ObservationResult(
                            outcome = null,
                            rawText = exception.localizedMessage ?: "OCR processing failed",
                            confidence = 0f,
                            status = RecognitionStatus.INSUFFICIENT_DATA
                        )
                    )
                }
        }

    fun release() {
        recognizer.close()
    }

    companion object {
        private val resultLinePatterns = listOf(
            Regex(
                """\b(?:ROUND\s+)?(?:RESULT|WINNER|WINNING\s+SIDE)\s*[:\-]\s*(DRAGON|TIGER|TIE|DRAW)\b""",
                RegexOption.IGNORE_CASE
            ),
            Regex(
                """\b(DRAGON|TIGER|TIE|DRAW)\s+(?:WINS?|WON|IS\s+THE\s+WINNER)\b""",
                RegexOption.IGNORE_CASE
            )
        )

        /**
         * Conservative text-only parser. It deliberately ignores loose words
         * such as "HU", "HE", "LONG", "DRAGON" or "TIGER" on their own because
         * those commonly appear in labels, menus and unrelated screen text.
         */
        fun parseOutcomeFromText(text: String): ObservationResult {
            val matches = text.uppercase(Locale.ROOT)
                .lineSequence()
                .mapNotNull { line ->
                    resultLinePatterns.flatMap { pattern ->
                        pattern.findAll(line).mapNotNull { it.groupValues.getOrNull(1) }.toList()
                    }.firstOrNull()
                }
                .map { token -> if (token == "DRAW") "TIE" else token }
                .toSet()

            if (matches.size != 1) {
                return ObservationResult(
                    outcome = null,
                    rawText = text.take(240),
                    confidence = 0f,
                    status = RecognitionStatus.INSUFFICIENT_DATA
                )
            }

            val outcome = when (matches.single()) {
                "DRAGON" -> Outcome.DRAGON
                "TIGER" -> Outcome.TIGER
                "TIE" -> Outcome.TIE
                else -> null
            }

            return if (outcome != null) {
                ObservationResult(
                    outcome = outcome,
                    rawText = text.take(240),
                    confidence = 0f,
                    status = RecognitionStatus.CONFIRMED
                )
            } else {
                ObservationResult(
                    outcome = null,
                    rawText = text.take(240),
                    confidence = 0f,
                    status = RecognitionStatus.INSUFFICIENT_DATA
                )
            }
        }
    }
}
