package com.aigdt.companion.recognition

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DragonTigerScreenClassifierTest {
    @Test
    fun recognizesYonoDragonVsTigerTitle() {
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("Yono Games Dragon Vs Tiger"))
    }

    @Test
    fun recognizesDragonVsTigerTitleWithoutYonoBrand() {
        assertTrue(DragonTigerScreenClassifier.isSupportedGameScreen("DRAGON VS TIGER"))
    }

    @Test
    fun rejectsUnrelatedPagesAndSingleOutcomeLabels() {
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("Winner Dragon"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("Tiger game"))
        assertFalse(DragonTigerScreenClassifier.isSupportedGameScreen("Dragon Tiger results"))
    }
}
