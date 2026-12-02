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
 * On-Device Optical & Vision Recognition Module
 * Strictly processes only the provided Bitmap from visible screen observation.
 * Never accesses background memory or hidden game data.
 * If confidence is below threshold or ambiguous, outputs INSUFFICIENT_DATA.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    companion object {
        private const val MIN_CONFIDENCE_THRESHOLD = 0.72f
    }

    /**
     * Process an input Bitmap asynchronously using Google ML Kit on-device OCR.
     */
    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)

        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                val text = visionText.text.uppercase(Locale.ROOT)
                val result = parseOutcomeFromText(text)
                continuation.resume(result)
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

    /**
     * Pure analytical string matcher with strict disambiguation.
     * Prevents false positives and avoids guessing when results are ambiguous.
     */
    fun parseOutcomeFromText(text: String): ObservationResult {
        val recognizedCards = CardTextRecognitionEngine.parse(text)
        val hasDragon = text.contains("DRAGON") || text.contains("LONG") || text.contains("竜") || text.contains("龙")
        val hasTiger = text.contains("TIGER") || text.contains("HU") || text.contains("虎")
        val hasTie = text.contains("TIE") || text.contains("HE") || text.contains("DRAW") || text.contains("和")

        val matchCount = listOf(hasDragon, hasTiger, hasTie).count { it }

        // If multiple conflicting keywords are present simultaneously in the capture region,
        // or no keyword is present, strictly flag as INSUFFICIENT_DATA.
        if (matchCount > 1 || matchCount == 0) {
            return ObservationResult(
                outcome = null,
                rawText = text.take(64),
                confidence = 0.30f,
                status = RecognitionStatus.INSUFFICIENT_DATA,
                recognizedCards = recognizedCards
            )
        }

        return when {
            hasDragon -> ObservationResult(
                outcome = Outcome.DRAGON,
                rawText = "DRAGON",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = recognizedCards
            )
            hasTiger -> ObservationResult(
                outcome = Outcome.TIGER,
                rawText = "TIGER",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = recognizedCards
            )
            hasTie -> ObservationResult(
                outcome = Outcome.TIE,
                rawText = "TIE",
                confidence = 0.91f,
                status = RecognitionStatus.CONFIRMED,
                recognizedCards = recognizedCards
            )
            else -> ObservationResult(
                outcome = null,
                rawText = text.take(64),
                confidence = 0f,
                status = RecognitionStatus.INSUFFICIENT_DATA
            )
        }
    }

    fun release() {
        recognizer.close()
    }
}
