package com.aigdt.companion.recognition

import android.graphics.Bitmap
import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.math.roundToInt

/**
 * On-device OCR and layout analyzer for user-approved visible screen capture.
 *
 * Capabilities:
 * - Classifies Dragon vs Tiger game screens and Yono portrait card layouts.
 * - Extracts the compact D/T/E history strip (with cropped strip retry for small tiles).
 * - Separates live winner banners ("DRAGON WIN", "TIGER WIN", "TIE WIN") from static
 *   table side labels.
 * - Reports [GameplayPhase] (BETTING_OR_IDLE, CARDS_REVEALED, ROUND_SETTLED) so the
 *   Smart AI locks decisions strictly before cards/results are revealed.
 */
class ResultRecognitionEngine {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun analyzeFrame(bitmap: Bitmap): ObservationResult {
        val visionText = processImage(bitmap) ?: return ObservationResult(
            outcome = null,
            rawText = "OCR processing failed",
            confidence = 0f,
            status = RecognitionStatus.INSUFFICIENT_DATA,
            gameplayPhase = GameplayPhase.UNKNOWN
        )

        val fullText = visionText.text
        if (!DragonTigerScreenClassifier.isSupportedGameScreen(fullText)) {
            return ObservationResult(
                outcome = null,
                rawText = "GAME_NOT_RECOGNIZED",
                confidence = 0f,
                status = RecognitionStatus.INSUFFICIENT_DATA,
                gameplayPhase = GameplayPhase.UNKNOWN
            )
        }

        val isPortraitLayout = DragonTigerScreenClassifier.isPortraitGameLayout(
            ocrText = fullText,
            width = bitmap.width,
            height = bitmap.height
        )
        val profileId = if (isPortraitLayout) YonoDragonTigerPortraitProfile.PROFILE_ID else null

        // 1. Collect D/T/E history tokens from full-frame OCR in the Yono history band.
        var historyTokens = extractBandHistoryTokens(visionText, bitmap.width, bitmap.height)

        // 2. If full-frame OCR found < 4 valid tokens in the strip band, run a dedicated
        //    2x upscaled crop around the Yono outcomeHistoryStrip region.
        if (isPortraitLayout && historyTokens.size < 4) {
            val croppedStripTokens = extractCroppedStripTokens(bitmap)
            if (croppedStripTokens.size > historyTokens.size) {
                historyTokens = croppedStripTokens
            }
        }

        val historyResult = OutcomeHistoryStripParser.parseTokens(historyTokens)

        // 3. Parse explicit winner banner lines separately from static "DRAGON" / "TIGER" headers.
        val bannerOutcome = parseWinnerBannerOutcome(visionText, bitmap.height)

        // 4. Determine card visibility and current GameplayPhase.
        val cardsVisible = if (isPortraitLayout) {
            detectAnyCardFaceVisible(bitmap)
        } else {
            false
        }
        val gameplayPhase = classifyGameplayPhase(
            fullText = fullText,
            bannerOutcome = bannerOutcome,
            cardsVisible = cardsVisible
        )

        val resolvedResult: ObservationResult = when {
            historyResult != null -> historyResult.copy(
                cardProfileId = profileId,
                historyTokens = historyTokens,
                gameplayPhase = gameplayPhase,
                bannerOutcome = bannerOutcome
            )
            bannerOutcome != null -> ObservationResult(
                outcome = bannerOutcome,
                rawText = if (historyTokens.isNotEmpty()) {
                    "HISTORY:" + historyTokens.joinToString(" ")
                } else {
                    "BANNER:${bannerOutcome.name}"
                },
                confidence = 0.86f,
                status = RecognitionStatus.CONFIRMED,
                cardProfileId = profileId,
                historyTokens = historyTokens,
                gameplayPhase = GameplayPhase.ROUND_SETTLED,
                bannerOutcome = bannerOutcome
            )
            else -> {
                val fallback = OutcomeTextParser.parse(fullText)
                fallback.copy(
                    cardProfileId = profileId,
                    historyTokens = historyTokens,
                    gameplayPhase = gameplayPhase,
                    bannerOutcome = null
                )
            }
        }

        return resolvedResult
    }

    private fun extractBandHistoryTokens(
        visionText: Text,
        bitmapWidth: Int,
        bitmapHeight: Int
    ): List<String> {
        val w = bitmapWidth.coerceAtLeast(1)
        val h = bitmapHeight.coerceAtLeast(1)
        return visionText.textBlocks
            .flatMap { it.lines }
            .flatMap { line -> line.elements }
            .mapNotNull { element ->
                val bounds = element.boundingBox ?: return@mapNotNull null
                val centerX = bounds.centerX().toFloat() / w
                val centerY = bounds.centerY().toFloat() / h
                val inHistoryBand = centerY in 0.34f..0.44f && centerX in 0.12f..0.90f
                val token = normalizeHistoryElement(element.text)
                if (inHistoryBand && token != null) centerX to token else null
            }
            .sortedBy { it.first }
            .map { it.second }
    }

    private suspend fun extractCroppedStripTokens(bitmap: Bitmap): List<String> {
        val stripCropRegion = NormalizedCrop(
            left = 0.12f,
            top = 0.355f,
            right = 0.88f,
            bottom = 0.425f
        )
        val rawCrop = runCatching { GameCardCropper.crop(bitmap, stripCropRegion) }.getOrNull()
            ?: return emptyList()
        val upscaled = runCatching {
            Bitmap.createScaledBitmap(
                rawCrop,
                (rawCrop.width * 2).coerceAtLeast(1),
                (rawCrop.height * 2).coerceAtLeast(1),
                true
            )
        }.getOrDefault(rawCrop)

        return try {
            val stripText = processImage(upscaled) ?: return emptyList()
            stripText.textBlocks
                .flatMap { it.lines }
                .flatMap { it.elements }
                .mapNotNull { element ->
                    val bounds = element.boundingBox ?: return@mapNotNull null
                    val token = normalizeHistoryElement(element.text) ?: return@mapNotNull null
                    bounds.centerX().toFloat() to token
                }
                .sortedBy { it.first }
                .map { it.second }
        } finally {
            if (upscaled !== rawCrop) upscaled.recycle()
            rawCrop.recycle()
        }
    }

    private fun normalizeHistoryElement(raw: String): String? {
        val clean = raw.trim().uppercase(Locale.ROOT).replace(Regex("[^A-Z]"), "")
        return when (clean) {
            "D", "DRAGON" -> "D"
            "T", "TIGER" -> "T"
            "E", "TIE", "DRAW" -> "E"
            else -> null
        }
    }

    private fun parseWinnerBannerOutcome(visionText: Text, bitmapHeight: Int): Outcome? {
        val h = bitmapHeight.coerceAtLeast(1)
        val upperAndCenterText = visionText.textBlocks
            .filter { block ->
                val cy = (block.boundingBox?.centerY()?.toFloat() ?: 0f) / h
                cy in 0.14f..0.46f
            }
            .joinToString("\n") { it.text }
            .ifBlank { visionText.text }

        return parseWinnerBannerText(upperAndCenterText)
    }

    private fun detectAnyCardFaceVisible(bitmap: Bitmap): Boolean {
        val dCrop = runCatching {
            GameCardCropper.crop(bitmap, YonoDragonTigerPortraitProfile.dragonCard)
        }.getOrNull()
        val tCrop = runCatching {
            GameCardCropper.crop(bitmap, YonoDragonTigerPortraitProfile.tigerCard)
        }.getOrNull()
        return try {
            val dVisible = dCrop?.let { SuitPipClassifier.isCardFaceVisible(it) } == true
            val tVisible = tCrop?.let { SuitPipClassifier.isCardFaceVisible(it) } == true
            dVisible || tVisible
        } finally {
            dCrop?.recycle()
            tCrop?.recycle()
        }
    }

    private suspend fun processImage(bitmap: Bitmap): Text? =
        suspendCancellableCoroutine { continuation ->
            val image = InputImage.fromBitmap(bitmap, 0)
            recognizer.process(image)
                .addOnSuccessListener { visionText ->
                    if (continuation.isActive) continuation.resume(visionText)
                }
                .addOnFailureListener {
                    if (continuation.isActive) continuation.resume(null)
                }
        }

    fun parseOutcomeFromText(text: String): ObservationResult = OutcomeTextParser.parse(text)

    fun release() {
        recognizer.close()
    }

    companion object {
        private val dragonWinRegex = Regex("\\bDRAGON\\s*(WIN|WINS|WINNER)\\b|\\bWIN\\s*DRAGON\\b")
        private val tigerWinRegex = Regex("\\bTIGER\\s*(WIN|WINS|WINNER)\\b|\\bWIN\\s*TIGER\\b")
        private val tieWinRegex = Regex("\\b(TIE\\s*(WIN|WINS|WINNER)?|IT'?S\\s*A\\s*TIE|DRAW\\s*(WIN|WINS)?)\\b")
        private val bettingCueRegex = Regex("\\b(PLACE\\s*YOUR\\s*BET|START\\s*BET|BETTING\\s*OPEN|WAIT\\s*FOR\\s*NEXT)\\b")
        private val bettingClosedCueRegex = Regex("\\b(STOP\\s*BET|NO\\s*MORE\\s*BET|DEALING|SHOWDOWN)\\b")

        /**
         * Parses an explicit round-winner banner without triggering on static
         * betting-table headers such as "DRAGON" and "TIGER" appearing together.
         */
        internal fun parseWinnerBannerText(text: String): Outcome? {
            val upper = text.uppercase(Locale.ROOT)
            val dWin = dragonWinRegex.containsMatchIn(upper)
            val tWin = tigerWinRegex.containsMatchIn(upper)
            val eWin = tieWinRegex.containsMatchIn(upper) &&
                // Ignore static betting zone label "TIE 8:1" or "TIE BET"
                !Regex("\\bTIE\\s*(1:|8:|9:|11:|X|BET)\\b").containsMatchIn(upper)

            val matches = listOf(dWin, tWin, eWin).count { it }
            if (matches != 1) return null
            return when {
                dWin -> Outcome.DRAGON
                tWin -> Outcome.TIGER
                else -> Outcome.TIE
            }
        }

        internal fun classifyGameplayPhase(
            fullText: String,
            bannerOutcome: Outcome?,
            cardsVisible: Boolean
        ): GameplayPhase {
            if (bannerOutcome != null) return GameplayPhase.ROUND_SETTLED
            if (cardsVisible) return GameplayPhase.CARDS_REVEALED
            val upper = fullText.uppercase(Locale.ROOT)
            if (bettingClosedCueRegex.containsMatchIn(upper)) return GameplayPhase.CARDS_REVEALED
            if (bettingCueRegex.containsMatchIn(upper)) return GameplayPhase.BETTING_OR_IDLE
            return GameplayPhase.BETTING_OR_IDLE
        }
    }
}
