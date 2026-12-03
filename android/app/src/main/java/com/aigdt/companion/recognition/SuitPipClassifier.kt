package com.aigdt.companion.recognition

import android.graphics.Bitmap
import android.graphics.Color
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Geometric + color classifier for visible playing-card suit pips (♠ ♥ ♦ ♣)
 * and card presence detection in a cropped card region.
 *
 * Strictly returns null when ink color separation or pip geometry is ambiguous,
 * ensuring card suits are never guessed from noise or card backs.
 */
object SuitPipClassifier {

    /**
     * Checks whether a cropped card slot visually shows an exposed light card face
     * rather than empty green/dark table felt or a face-down card back.
     */
    fun isCardFaceVisible(cardCrop: Bitmap): Boolean {
        val w = cardCrop.width
        val h = cardCrop.height
        if (w < 12 || h < 16) return false

        var sampled = 0
        var brightCardPixels = 0
        val stepX = max(1, w / 24)
        val stepY = max(1, h / 28)

        val startX = (w * 0.12f).toInt()
        val endX = (w * 0.88f).toInt()
        val startY = (h * 0.10f).toInt()
        val endY = (h * 0.90f).toInt()

        var y = startY
        while (y < endY) {
            var x = startX
            while (x < endX) {
                val pixel = cardCrop.getPixel(x, y)
                val r = Color.red(pixel)
                val g = Color.green(pixel)
                val b = Color.blue(pixel)
                val maxC = max(r, max(g, b))
                val minC = min(r, min(g, b))
                val luma = (0.299f * r + 0.587f * g + 0.114f * b)
                // White / off-white card paper has high luminance and low-to-moderate chroma.
                if (luma >= 185f && (maxC - minC) <= 65) {
                    brightCardPixels++
                }
                sampled++
                x += stepX
            }
            y += stepY
        }

        if (sampled == 0) return false
        return brightCardPixels.toFloat() / sampled.toFloat() >= 0.24f
    }

    /**
     * Classifies the graphical suit pip from the top-left corner of an exposed card crop
     * (falling back to the center pip if the corner pip has too few pixels).
     */
    fun classifyCardCrop(cardCrop: Bitmap): CardSuit? {
        if (!isCardFaceVisible(cardCrop)) return null

        val cornerAttempt = classifyRegion(
            bitmap = cardCrop,
            leftNorm = 0.04f,
            topNorm = 0.21f,
            rightNorm = 0.34f,
            bottomNorm = 0.54f
        )
        if (cornerAttempt != null) return cornerAttempt

        return classifyRegion(
            bitmap = cardCrop,
            leftNorm = 0.24f,
            topNorm = 0.30f,
            rightNorm = 0.76f,
            bottomNorm = 0.72f
        )
    }

    private fun classifyRegion(
        bitmap: Bitmap,
        leftNorm: Float,
        topNorm: Float,
        rightNorm: Float,
        bottomNorm: Float
    ): CardSuit? {
        val w = bitmap.width
        val h = bitmap.height
        val x0 = (w * leftNorm).toInt().coerceIn(0, max(0, w - 1))
        val y0 = (h * topNorm).toInt().coerceIn(0, max(0, h - 1))
        val x1 = (w * rightNorm).toInt().coerceIn(x0 + 1, w)
        val y1 = (h * bottomNorm).toInt().coerceIn(y0 + 1, h)
        val rw = x1 - x0
        val rh = y1 - y0
        if (rw < 8 || rh < 8) return null

        var redCount = 0
        var blackCount = 0
        var lightBgCount = 0

        val redMask = BooleanArray(rw * rh)
        val blackMask = BooleanArray(rw * rh)

        for (py in 0 until rh) {
            for (px in 0 until rw) {
                val pixel = bitmap.getPixel(x0 + px, y0 + py)
                val r = Color.red(pixel)
                val g = Color.green(pixel)
                val b = Color.blue(pixel)
                val maxC = max(r, max(g, b))
                val minC = min(r, min(g, b))
                val luma = 0.299f * r + 0.587f * g + 0.114f * b

                if (luma >= 175f && (maxC - minC) <= 65) {
                    lightBgCount++
                }

                val idx = py * rw + px
                val isRed = r >= 110 && (r - max(g, b)) >= 35
                val isBlack = maxC <= 105 && (maxC - minC) <= 40

                if (isRed) {
                    redMask[idx] = true
                    redCount++
                } else if (isBlack) {
                    blackMask[idx] = true
                    blackCount++
                }
            }
        }

        // Must be an actual light card region with enough colored/dark pip pixels.
        if (lightBgCount < (rw * rh) * 0.20f) return null
        val totalInk = redCount + blackCount
        if (totalInk < 16) return null

        val redRatio = redCount.toFloat() / totalInk.toFloat()
        val blackRatio = blackCount.toFloat() / totalInk.toFloat()

        return when {
            redRatio >= 0.72f -> classifyPipGrid(redMask, rw, rh, isRed = true)
            blackRatio >= 0.72f -> classifyPipGrid(blackMask, rw, rh, isRed = false)
            else -> null
        }
    }

    /**
     * Pure geometric classifier operating on a binary foreground mask of a single pip region.
     * Kept free of Android framework calls so it can be unit tested directly on the JVM.
     */
    internal fun classifyPipGrid(
        foreground: BooleanArray,
        width: Int,
        height: Int,
        isRed: Boolean
    ): CardSuit? {
        if (width <= 0 || height <= 0 || foreground.size != width * height) return null

        var minX = width
        var maxX = -1
        var minY = height
        var maxY = -1
        var fgCount = 0

        for (y in 0 until height) {
            for (x in 0 until width) {
                if (foreground[y * width + x]) {
                    fgCount++
                    if (x < minX) minX = x
                    if (x > maxX) maxX = x
                    if (y < minY) minY = y
                    if (y > maxY) maxY = y
                }
            }
        }

        val boxW = maxX - minX + 1
        val boxH = maxY - minY + 1
        if (fgCount < 16 || boxW < 5 || boxH < 5) return null

        // Sample normalized horizontal row widths (spanning leftmost to rightmost foreground pixel per row)
        // and top-center cleft occupancy to separate Diamond/Heart and Spade/Club shapes.
        fun rowSpanFraction(normYStart: Float, normYEnd: Float): Float {
            val yA = (minY + (normYStart * (boxH - 1)).toInt()).coerceIn(minY, maxY)
            val yB = (minY + (normYEnd * (boxH - 1)).toInt()).coerceIn(yA, maxY)
            var sum = 0f
            var rows = 0
            for (y in yA..yB) {
                var rowMin = width
                var rowMax = -1
                for (x in minX..maxX) {
                    if (foreground[y * width + x]) {
                        if (x < rowMin) rowMin = x
                        if (x > rowMax) rowMax = x
                    }
                }
                if (rowMax >= rowMin) {
                    sum += (rowMax - rowMin + 1).toFloat() / boxW.toFloat()
                    rows++
                }
            }
            return if (rows > 0) sum / rows else 0f
        }

        fun regionFillFraction(
            nx0: Float,
            ny0: Float,
            nx1: Float,
            ny1: Float
        ): Float {
            val xA = (minX + (nx0 * (boxW - 1)).toInt()).coerceIn(minX, maxX)
            val xB = (minX + (nx1 * (boxW - 1)).toInt()).coerceIn(xA, maxX)
            val yA = (minY + (ny0 * (boxH - 1)).toInt()).coerceIn(minY, maxY)
            val yB = (minY + (ny1 * (boxH - 1)).toInt()).coerceIn(yA, maxY)
            var total = 0
            var filled = 0
            for (y in yA..yB) {
                for (x in xA..xB) {
                    total++
                    if (foreground[y * width + x]) filled++
                }
            }
            return if (total > 0) filled.toFloat() / total.toFloat() else 0f
        }

        val topSpan = rowSpanFraction(0.05f, 0.22f)
        val upperMidSpan = rowSpanFraction(0.24f, 0.42f)
        val centerSpan = rowSpanFraction(0.42f, 0.58f)
        val lowerMidSpan = rowSpanFraction(0.58f, 0.76f)
        val bottomSpan = rowSpanFraction(0.78f, 0.95f)

        return if (isRed) {
            // Heart vs Diamond:
            // Heart has broad twin lobes near top (topSpan > 0.48), a dip/notch at top center,
            // and is wider in upper third than lower third.
            // Diamond peaks cleanly in the center, tapers sharply at both top and bottom,
            // and has high fill at very top-center apex relative to outer top corners.
            val topCleftFill = regionFillFraction(0.42f, 0.0f, 0.58f, 0.20f)
            val topLobesFill =
                (regionFillFraction(0.12f, 0.05f, 0.36f, 0.30f) +
                    regionFillFraction(0.64f, 0.05f, 0.88f, 0.30f)) / 2f
            val topCornerEmptyForDiamond = topLobesFill < topCleftFill + 0.05f
            val upperVsLower = upperMidSpan - lowerMidSpan
            val topBottomSymmetry = 1f - abs(topSpan - bottomSpan)

            val heartScore =
                (if (topLobesFill > topCleftFill + 0.12f) 0.45f else 0f) +
                    (if (topSpan >= 0.48f) 0.25f else 0f) +
                    (if (upperVsLower >= 0.12f) 0.20f else 0f) +
                    (if (topSpan > bottomSpan + 0.15f) 0.10f else 0f)

            val diamondScore =
                (if (topCornerEmptyForDiamond && centerSpan > topSpan + 0.28f) 0.45f else 0f) +
                    (if (topSpan <= 0.45f && bottomSpan <= 0.45f) 0.25f else 0f) +
                    (if (topBottomSymmetry >= 0.75f) 0.20f else 0f) +
                    (if (centerSpan >= upperMidSpan && centerSpan >= lowerMidSpan) 0.10f else 0f)

            when {
                heartScore - diamondScore >= 0.15f -> CardSuit.HEARTS
                diamondScore - heartScore >= 0.15f -> CardSuit.DIAMONDS
                else -> null
            }
        } else {
            // Spade vs Club:
            // Spade has a pointed top (narrow topSpan <= 0.48, top-center filled, side-top corners empty),
            // widens monotonically to lower-middle (0.55..0.72), no pinched neck near 0.32..0.44.
            // Club has a rounded top lobe + two wide side lobes around 0.45..0.72, creating a narrower
            // waist/neck gap in the outer margins near y ~ 0.32..0.44.
            val waistSpan = rowSpanFraction(0.28f, 0.40f)
            val sideLobeSpan = rowSpanFraction(0.46f, 0.68f)
            val topCenterFill = regionFillFraction(0.38f, 0.02f, 0.62f, 0.24f)
            val topOuterFill =
                (regionFillFraction(0.05f, 0.04f, 0.28f, 0.26f) +
                    regionFillFraction(0.72f, 0.04f, 0.95f, 0.26f)) / 2f
            val neckPinch = sideLobeSpan - waistSpan
            // A pointed spade tip has a narrow top and less filled top-center than
            // the rounded upper leaf of a club. Keep this separate from the lower stem.
            val pointedSpadeTip = topSpan <= 0.30f && topCenterFill < 0.82f
            val roundedClubTop = topCenterFill >= 0.82f

            val spadeScore =
                (if (topSpan <= 0.46f && topCenterFill > topOuterFill + 0.25f) 0.40f else 0f) +
                    (if (pointedSpadeTip) 0.15f else 0f) +
                    (if (lowerMidSpan >= upperMidSpan && sideLobeSpan >= 0.72f) 0.25f else 0f) +
                    (if (neckPinch < 0.22f) 0.20f else 0f) +
                    (if (bottomSpan <= 0.55f) 0.15f else 0f)

            val clubScore =
                (if (neckPinch >= 0.22f) 0.40f else 0f) +
                    (if (roundedClubTop && topSpan in 0.28f..0.66f && upperMidSpan <= 0.65f && sideLobeSpan >= 0.78f) 0.30f else 0f) +
                    (if (centerSpan >= waistSpan + 0.18f) 0.20f else 0f) +
                    (if (bottomSpan <= 0.55f) 0.10f else 0f)

            when {
                spadeScore - clubScore >= 0.15f -> CardSuit.SPADES
                clubScore - spadeScore >= 0.15f -> CardSuit.CLUBS
                else -> null
            }
        }
    }
}
