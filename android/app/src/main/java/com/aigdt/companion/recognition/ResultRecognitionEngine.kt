package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * On-Device Optical & Vision Recognition Module
 * Strictly processes only the provided Bitmap from visible screen observation.
 * Never accesses background memory or hidden game data.
 * Ambiguous or missing labels produce INSUFFICIENT_DATA. ML Kit's text result
 * path does not provide a calibrated probability for the recognized outcome.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    /**
     * Process an input Bitmap asynchronously using Google ML Kit on-device OCR.
     */
    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)

        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                val result = parseOutcomeFromText(visionText.text)
                if (continuation.isActive) continuation.resume(result)
            }
            .addOnFailureListener { exception ->
                if (continuation.isActive) continuation.resume(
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
     * Parse only explicit, whole-word outcome labels. The parser deliberately
     * prefers INSUFFICIENT_DATA over guessing from short substrings.
     */
    fun parseOutcomeFromText(text: String): ObservationResult = OutcomeTextParser.parse(text)

    fun release() {
        recognizer.close()
    }
}
