package com.aigdt.companion.recognition

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DragonTigerScreenClassifierTest {
    @Test
    fun requiresBothSidesAndGameMarker() {
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("YONO GAMES DRAGON VS TIGER"))
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON VS TIGER"))
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON TIE TIGER PLACE BET"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON TIGER RESULTS"))
    }

    @Test
    fun detectsPortraitLayoutEvenWithoutYonoText() {
        assertTrue(
            DragonTigerScreenClassifier.isPortraitGameLayout(
                ocrText = "DRAGON TIE TIGER BET",
                width = 720,
                height = 1600
            )
        )
        assertFalse(
            DragonTigerScreenClassifier.isPortraitGameLayout(
                ocrText = "DRAGON TIGER RESULTS",
                width = 720,
                height = 1600
            )
        )
    }
}
