package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.RecognitionStatus
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Locale
import kotlin.coroutines.resume

/**
 * On-device OCR for the visible screen supplied by MediaProjection.
 *
 * OCR card strings are exposed only as unassigned candidates. This class does
 * not infer Dragon/Tiger ownership from screen-wide text and does not claim
 * pixel-based card-image recognition. Outcome confirmation remains governed
 * by explicit result text and the round-transition gate.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    /**
     * Process an input Bitmap asynchronously using Google ML Kit on-device OCR.
     * Card strings are parsed from the OCR text as candidates, but are not
     * attached to either side because full-frame OCR has no verified card ROIs.
     */
    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)

        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                val text = visionText.text.uppercase(Locale.ROOT)
                val outcomeResult = parseOutcomeFromText(text)
                val cardCandidates = CardTextRecognitionEngine.parse(text)
                continuation.resume(outcomeResult.copy(recognizedCards = cardCandidates))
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
     * Prevents static DRAGON/TIGER table labels from becoming results.
     */
    fun parseOutcomeFromText(text: String): ObservationResult =
        OutcomeTextRecognitionEngine.parse(text)

    fun release() {
        recognizer.close()
    }
}
