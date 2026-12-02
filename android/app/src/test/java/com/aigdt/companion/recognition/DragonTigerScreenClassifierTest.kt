package com.aigdt.companion.recognition

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DragonTigerScreenClassifierTest {
    @Test
    fun requiresBothSidesAndGameMarker() {
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("YONO GAMES DRAGON VS TIGER"))
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON VS TIGER"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON TIGER RESULTS"))
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON TIGER BET"))
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON / TIGER TIE"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON TIGER WINNERS"))
    }

    @Test
    fun portraitProfileDoesNotRequireYonoLogoOcr() {
        assertTrue(
            DragonTigerScreenClassifier.isYonoPortraitScreen(
                "DRAGON TIGER BET HISTORY", width = 700, height = 1500
            )
        )
        assertFalse(
            DragonTigerScreenClassifier.isYonoPortraitScreen(
                "DRAGON TIGER BET HISTORY", width = 1500, height = 700
            )
        )
    }
}
