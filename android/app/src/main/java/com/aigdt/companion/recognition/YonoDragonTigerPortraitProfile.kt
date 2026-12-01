package com.aigdt.companion.recognition

import android.graphics.Bitmap
import kotlin.math.roundToInt

/**
 * Portrait Yono Games Dragon vs Tiger layout measured from the user-provided
 * 691x1536 screenshot. Coordinates are normalized so they scale with capture
 * resolution. This profile must be revalidated if the game UI/layout changes.
 */
data class NormalizedCrop(
    val left: Float,
    val top: Float,
    val right: Float,
    val bottom: Float
) {
    init {
        require(left >= 0f && top >= 0f)
        require(right <= 1f && bottom <= 1f)
        require(left < right && top < bottom)
    }

    fun toPixelRect(width: Int, height: Int): PixelCrop {
        require(width > 0 && height > 0)
        val l = (left * width).roundToInt().coerceIn(0, width - 1)
        val t = (top * height).roundToInt().coerceIn(0, height - 1)
        val r = (right * width).roundToInt().coerceIn(l + 1, width)
        val b = (bottom * height).roundToInt().coerceIn(t + 1, height)
        return PixelCrop(l, t, r, b)
    }
}

data class PixelCrop(
    val left: Int,
    val top: Int,
    val right: Int,
    val bottom: Int
) {
    val width: Int get() = right - left
    val height: Int get() = bottom - top
}

/**
 * Approximate card-face bounds from the supplied portrait screenshot:
 * Dragon face ~x166..269, Tiger face ~x430..533, y421..563 on 691x1536.
 * The crop includes a small safety margin for OCR but excludes the VS badge.
 */
object YonoDragonTigerPortraitProfile {
    const val PROFILE_ID = "yono_dragon_tiger_portrait_v1"
    const val REFERENCE_WIDTH = 691
    const val REFERENCE_HEIGHT = 1536

    val dragonCard = NormalizedCrop(
        left = 0.235f,
        top = 0.272f,
        right = 0.395f,
        bottom = 0.370f
    )

    val tigerCard = NormalizedCrop(
        left = 0.615f,
        top = 0.272f,
        right = 0.775f,
        bottom = 0.370f
    )

    /** D/T history badges beneath the cards; not a card-face OCR region. */
    val outcomeHistoryStrip = NormalizedCrop(
        left = 0.165f,
        top = 0.372f,
        right = 0.755f,
        bottom = 0.405f
    )
}

object GameCardCropper {
    fun crop(bitmap: Bitmap, region: NormalizedCrop): Bitmap {
        val rect = region.toPixelRect(bitmap.width, bitmap.height)
        return Bitmap.createBitmap(bitmap, rect.left, rect.top, rect.width, rect.height)
    }
}
