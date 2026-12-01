package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.RecognitionStatus
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * On-device recognition of visible game-screen content.
 *
 * The Yono-style history-strip path looks for a wide, compact OCR line in the
 * upper game area, away from the floating companion's own controls. It then
 * parses repeated D/T/Tie tokens. Explicit full-word labels remain a fallback.
 *
 * Recognition is limited to the user-approved MediaProjection bitmap. It does
 * not inspect hidden app data, network traffic, or game memory.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)

        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                val historyResult = visionText.textBlocks
                    .flatMap { it.lines }
                    .mapNotNull { line ->
                        val bounds = line.boundingBox ?: return@mapNotNull null
                        val centerY = bounds.centerY().toFloat() / bitmap.height.coerceAtLeast(1)
                        val lineHeight = bounds.height().coerceAtLeast(1)
                        val aspectRatio = bounds.width().toFloat() / lineHeight
                        val isGameHistoryRegion =
                            centerY in 0.20f..0.48f &&
                            bounds.width() >= bitmap.width * 0.20f &&
                            aspectRatio >= 3.5f

                        if (isGameHistoryRegion) OutcomeHistoryStripParser.parse(line.text) else null
                    }
                    .maxByOrNull { it.rawText.length }

                val result = historyResult ?: OutcomeTextParser.parse(visionText.text)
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

    /** Explicit full-word parser retained for other supported screen layouts. */
    fun parseOutcomeFromText(text: String): ObservationResult = OutcomeTextParser.parse(text)

    fun release() {
        recognizer.close()
    }
}
