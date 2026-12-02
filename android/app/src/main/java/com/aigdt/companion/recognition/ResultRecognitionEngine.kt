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
 * Parse the geometrically isolated Yono history strip before applying the
 * generic screen-text gate. On this game layout the logo/game title can be
 * missed by OCR even while the colored history tiles are readable.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult = suspendCancellableCoroutine { continuation ->
        val image = InputImage.fromBitmap(bitmap, 0)

        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                val historyTokens = visionText.textBlocks
                    .flatMap { it.lines }
                    .flatMap { line -> line.elements }
                    .mapNotNull { element ->
                        val bounds = element.boundingBox ?: return@mapNotNull null
                        val centerX = bounds.centerX().toFloat() / bitmap.width.coerceAtLeast(1)
                        val centerY = bounds.centerY().toFloat() / bitmap.height.coerceAtLeast(1)

                        // Yono portrait history tiles are immediately below the cards.
                        // Keep this normalized band away from the overlay and betting UI.
                        val inHistoryBand = centerY in 0.33f..0.43f && centerX in 0.12f..0.90f
                        if (inHistoryBand) centerX to element.text.trim() else null
                    }
                    .sortedBy { it.first }
                    .map { it.second }

                val ocrHistoryResult = OutcomeHistoryStripParser.parseTokens(historyTokens)
                val colorHistoryTokens = YonoHistoryColorParser.parse(bitmap)
                val colorHistoryResult = OutcomeHistoryStripParser.parseTokens(colorHistoryTokens)
                val isYono = DragonTigerScreenClassifier.isYonoPortraitScreen(visionText.text)
                // Prefer the visual tile sequence when it is complete; OCR remains
                // a fallback if the coloured chips are obscured or low contrast.
                val historyResult = if (isYono) colorHistoryResult ?: ocrHistoryResult else ocrHistoryResult
                val strictGameMatch = DragonTigerScreenClassifier.isSupportedGameScreen(visionText.text)
                val yonoHistoryMatch = isYono && historyResult != null

                // Accept a Yono frame when its brand and structured history strip
                // are both recognized, even if OCR misses "Dragon" or "Tiger" in
                // the small title. Do not accept arbitrary D/T text on other apps.
                if (!strictGameMatch && !yonoHistoryMatch) {
                    val unrecognized = ObservationResult(
                        outcome = null,
                        rawText = "GAME_NOT_RECOGNIZED: ${visionText.text.take(120)}",
                        confidence = 0f,
                        status = RecognitionStatus.INSUFFICIENT_DATA
                    )
                    if (continuation.isActive) continuation.resume(unrecognized)
                    return@addOnSuccessListener
                }

                val result = historyResult ?: OutcomeTextParser.parse(visionText.text)
                val profileAwareResult = if (DragonTigerScreenClassifier.isYonoPortraitScreen(visionText.text)) {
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
