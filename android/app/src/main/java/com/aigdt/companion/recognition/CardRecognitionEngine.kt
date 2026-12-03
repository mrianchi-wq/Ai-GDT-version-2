package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.math.max
import kotlin.math.roundToInt

data class CardRecognitionResult(
    val card: PlayingCard?,
    val rawText: String,
    val isRecognized: Boolean
)

/**
 * Multi-stage recognizer for a bitmap already cropped to one visible playing card:
 * 1. Verifies an exposed light card face is present (skips empty table felt / card backs).
 * 2. Upscales the full card and its top-left corner rank region for crisp ML Kit Latin OCR.
 * 3. Uses full text label when rank + suit text are present, or combines unambiguous OCR rank
 *    with graphical suit pip classification ([SuitPipClassifier]).
 * 4. Returns null whenever rank or suit remains ambiguous; never guesses.
 */
class CardRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun recognizeCardCrop(cardCrop: Bitmap): CardRecognitionResult {
        if (!SuitPipClassifier.isCardFaceVisible(cardCrop)) {
            return CardRecognitionResult(
                card = null,
                rawText = "CARD_FACE_NOT_VISIBLE",
                isRecognized = false
            )
        }

        val upscaledFull = upscaleForOcr(cardCrop, targetMinWidth = 240)
        val cornerCrop = cropTopLeftCorner(cardCrop)
        val upscaledCorner = cornerCrop?.let { upscaleForOcr(it, targetMinWidth = 180) }

        return try {
            val fullText = runOcr(upscaledFull)
            val cornerText = upscaledCorner?.let { runOcr(it) }.orEmpty()
            val combinedRaw = listOf(cornerText.trim(), fullText.trim())
                .filter { it.isNotEmpty() }
                .joinToString(" | ")

            // 1. Direct text rank+suit label if OCR already captured both
            val directCard = CardTextParser.parseCardLabel(cornerText)
                ?: CardTextParser.parseCardLabel(fullText)
            if (directCard != null) {
                return CardRecognitionResult(
                    card = directCard,
                    rawText = combinedRaw,
                    isRecognized = true
                )
            }

            // 2. Otherwise require unambiguous rank OCR paired with graphical suit pip classification
            val rank = CardTextParser.parseRankOnly(cornerText)
                ?: CardTextParser.parseRankOnly(fullText)
            val suit = SuitPipClassifier.classifyCardCrop(cardCrop)

            val resolvedCard = if (rank != null && suit != null) PlayingCard(rank, suit) else null
            CardRecognitionResult(
                card = resolvedCard,
                rawText = combinedRaw.ifEmpty { "NO_TEXT" },
                isRecognized = resolvedCard != null
            )
        } finally {
            if (upscaledFull !== cardCrop) upscaledFull.recycle()
            upscaledCorner?.let {
                if (it !== cornerCrop) it.recycle()
            }
            cornerCrop?.recycle()
        }
    }

    private suspend fun runOcr(bitmap: Bitmap): String =
        suspendCancellableCoroutine { continuation ->
            val image = InputImage.fromBitmap(bitmap, 0)
            recognizer.process(image)
                .addOnSuccessListener { visionText ->
                    if (continuation.isActive) {
                        continuation.resume(visionText.text)
                    }
                }
                .addOnFailureListener {
                    if (continuation.isActive) {
                        continuation.resume("")
                    }
                }
        }

    private fun cropTopLeftCorner(cardCrop: Bitmap): Bitmap? {
        val w = cardCrop.width
        val h = cardCrop.height
        if (w < 20 || h < 20) return null
        val cw = (w * 0.42f).roundToInt().coerceIn(8, w)
        val ch = (h * 0.36f).roundToInt().coerceIn(8, h)
        return runCatching { Bitmap.createBitmap(cardCrop, 0, 0, cw, ch) }.getOrNull()
    }

    private fun upscaleForOcr(source: Bitmap, targetMinWidth: Int): Bitmap {
        val w = source.width.coerceAtLeast(1)
        val h = source.height.coerceAtLeast(1)
        if (w >= targetMinWidth) return source
        val scale = minOf(3.0f, targetMinWidth.toFloat() / w.toFloat())
        val newW = max(w, (w * scale).roundToInt())
        val newH = max(h, (h * scale).roundToInt())
        return runCatching { Bitmap.createScaledBitmap(source, newW, newH, true) }
            .getOrDefault(source)
    }

    fun release() {
        recognizer.close()
    }
}
