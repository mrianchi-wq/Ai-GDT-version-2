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
    }
}
