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
 * On-device OCR for user-approved visible screen capture.
 *
 * The history row is made of separate colored tiles, so ML Kit may return one
 * OCR element per tile rather than one long line. Collect the individual D/T/E
 * elements in the narrow history band, sort them by x-position, then parse the
 * ordered sequence. Full-word OCR remains a fallback for other supported layouts.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)

        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                if (!DragonTigerScreenClassifier.isSupportedGameScreen(visionText.text)) {
                    val unrecognized = ObservationResult(
                        outcome = null,
                        rawText = "GAME_NOT_RECOGNIZED",
                        confidence = 0f,
                        status = RecognitionStatus.INSUFFICIENT_DATA
                    )
                    if (continuation.isActive) continuation.resume(unrecognized)
                    return@addOnSuccessListener
                }

                val historyTokens = visionText.textBlocks
                    .flatMap { it.lines }
                    .flatMap { line -> line.elements }
                    .mapNotNull { element ->
                        val bounds = element.boundingBox ?: return@mapNotNull null
                        val centerX = bounds.centerX().toFloat() / bitmap.width.coerceAtLeast(1)
                        val centerY = bounds.centerY().toFloat() / bitmap.height.coerceAtLeast(1)

                        // Yono-style portrait screen: history tiles sit immediately
                        // above the companion overlay. Keep this band narrow so
                        // overlay labels and betting controls are not read as history.
                        val historyBounds = YonoDragonTigerPortraitProfile.outcomeHistoryStrip
                        val inHistoryBand = centerX in historyBounds.left..historyBounds.right &&
                            centerY in historyBounds.top..historyBounds.bottom
                        if (inHistoryBand) centerX to element.text.trim() else null
                    }
                    .sortedBy { it.first }
                    .map { it.second }

                val historyResult = OutcomeHistoryStripParser.parseTokens(historyTokens)
                val result = historyResult ?: OutcomeTextParser.parse(visionText.text)
                val profileAwareResult = if (DragonTigerScreenClassifier.isYonoPortraitScreen(visionText.text, bitmap.width, bitmap.height)) {
                    result.copy(cardProfileId = YonoDragonTigerPortraitProfile.PROFILE_ID)
                } else {
                    result
                }
                if (continuation.isActive) continuation.resume(profileAwareResult)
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

    fun parseOutcomeFromText(text: String): ObservationResult = OutcomeTextParser.parse(text)

    fun release() {
        recognizer.close()
    }
}
