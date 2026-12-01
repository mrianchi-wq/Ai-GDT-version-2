package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

data class CardRecognitionResult(
    val card: PlayingCard?,
    val rawText: String,
    val isRecognized: Boolean
)

/**
 * OCR recognizer for a bitmap already cropped to one visible playing card.
 *
 * The caller must supply a card crop from a user-approved screen capture.
 * This class intentionally does not guess screen coordinates or inspect
 * hidden game state. A null card means OCR did not produce one unambiguous
 * rank and suit; callers should not record that frame as a completed round.
 */
class CardRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun recognizeCardCrop(cardCrop: Bitmap): CardRecognitionResult =
        suspendCancellableCoroutine { continuation ->
            val image = InputImage.fromBitmap(cardCrop, 0)
            recognizer.process(image)
                .addOnSuccessListener { visionText ->
                    val rawText = visionText.text
                    val card = CardTextParser.parseCardLabel(rawText)
                    if (continuation.isActive) {
                        continuation.resume(
                            CardRecognitionResult(
                                card = card,
                                rawText = rawText,
                                isRecognized = card != null
                            )
                        )
                    }
                }
                .addOnFailureListener { exception ->
                    if (continuation.isActive) {
                        continuation.resume(
                            CardRecognitionResult(
                                card = null,
                                rawText = exception.localizedMessage ?: "Card OCR failed",
                                isRecognized = false
                            )
                        )
                    }
                }
        }

    fun release() {
        recognizer.close()
    }
}
