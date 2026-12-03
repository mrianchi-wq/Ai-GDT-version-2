package com.aigdt.companion.recognition

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.math.abs

class SuitPipClassifierTest {

    private fun renderMask(w: Int, h: Int, predicate: (Float, Float) -> Boolean): BooleanArray {
        val out = BooleanArray(w * h)
        for (y in 0 until h) {
            val ny = y.toFloat() / (h - 1).toFloat()
            for (x in 0 until w) {
                val nx = x.toFloat() / (w - 1).toFloat()
                out[y * w + x] = predicate(nx, ny)
            }
        }
        return out
    }

    @Test
    fun distinguishesDiamondAndHeartFromNormalizedPipGeometry() {
        val w = 41
        val h = 41

        val diamond = renderMask(w, h) { nx, ny ->
            abs(nx - 0.5f) + abs(ny - 0.5f) <= 0.45f
        }
        assertEquals(
            CardSuit.DIAMONDS,
            SuitPipClassifier.classifyPipGrid(diamond, w, h, isRed = true)
        )

        val heart = renderMask(w, h) { nx, ny ->
            val leftLobe = ((nx - 0.30f) * (nx - 0.30f) + (ny - 0.28f) * (ny - 0.28f)) <= 0.22f * 0.22f
            val rightLobe = ((nx - 0.70f) * (nx - 0.70f) + (ny - 0.28f) * (ny - 0.28f)) <= 0.22f * 0.22f
            val lowerTriangle = ny >= 0.30f && abs(nx - 0.5f) <= (0.95f - ny) * 0.72f
            leftLobe || rightLobe || lowerTriangle
        }
        assertEquals(
            CardSuit.HEARTS,
            SuitPipClassifier.classifyPipGrid(heart, w, h, isRed = true)
        )
    }

    @Test
    fun distinguishesSpadeAndClubFromNormalizedPipGeometry() {
        val w = 41
        val h = 41

        val spade = renderMask(w, h) { nx, ny ->
            val upperPoint = ny <= 0.50f && abs(nx - 0.5f) <= ny * 0.90f
            val lowerBulb = ny in 0.45f..0.78f && abs(nx - 0.5f) <= 0.44f
            val stem = ny > 0.78f && abs(nx - 0.5f) <= 0.12f
            upperPoint || lowerBulb || stem
        }
        assertEquals(
            CardSuit.SPADES,
            SuitPipClassifier.classifyPipGrid(spade, w, h, isRed = false)
        )

        val club = renderMask(w, h) { nx, ny ->
            val topLeaf = ((nx - 0.50f) * (nx - 0.50f) + (ny - 0.24f) * (ny - 0.24f)) <= 0.20f * 0.20f
            val leftLeaf = ((nx - 0.26f) * (nx - 0.26f) + (ny - 0.56f) * (ny - 0.56f)) <= 0.22f * 0.22f
            val rightLeaf = ((nx - 0.74f) * (nx - 0.74f) + (ny - 0.56f) * (ny - 0.56f)) <= 0.22f * 0.22f
            val stem = ny > 0.70f && abs(nx - 0.5f) <= 0.10f
            topLeaf || leftLeaf || rightLeaf || stem
        }
        assertEquals(
            CardSuit.CLUBS,
            SuitPipClassifier.classifyPipGrid(club, w, h, isRed = false)
        )
    }

    @Test
    fun returnsNullOnAmbiguousOrTooSmallGrid() {
        val empty = BooleanArray(40 * 40) { false }
        assertNull(SuitPipClassifier.classifyPipGrid(empty, 40, 40, isRed = true))
    }
}
