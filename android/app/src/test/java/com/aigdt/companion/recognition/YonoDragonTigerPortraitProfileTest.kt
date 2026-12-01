package com.aigdt.companion.recognition

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class YonoDragonTigerPortraitProfileTest {

    @Test
    fun referenceScreenshotCropBoundsMatchMeasuredCardLocations() {
        val dragon = YonoDragonTigerPortraitProfile.dragonCard
            .toPixelRect(691, 1536)
        val tiger = YonoDragonTigerPortraitProfile.tigerCard
            .toPixelRect(691, 1536)
        val history = YonoDragonTigerPortraitProfile.outcomeHistoryStrip
            .toPixelRect(691, 1536)

        assertTrue(dragon.left in 160..170)
        assertTrue(dragon.top in 415..425)
        assertTrue(dragon.right in 270..280)
        assertTrue(dragon.bottom in 565..575)

        assertTrue(tiger.left in 420..430)
        assertTrue(tiger.top in 415..425)
        assertTrue(tiger.right in 530..540)
        assertTrue(tiger.bottom in 565..575)

        assertTrue(history.top > dragon.bottom)
        assertTrue(history.bottom > history.top)
    }

    @Test
    fun cropBoundsScaleToDifferentCaptureResolutions() {
        val dragon = YonoDragonTigerPortraitProfile.dragonCard
            .toPixelRect(1080, 2400)

        assertEquals(1080, dragon.right.let { 
            // Right edge remains within the target frame.
            if (it <= 1080) 1080 else -1
        })
        assertTrue(dragon.width > 150)
        assertTrue(dragon.height > 150)
    }
}
