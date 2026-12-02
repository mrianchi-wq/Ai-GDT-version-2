package com.aigdt.companion.recognition

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class YonoHistoryColorParserTest {
    @Test
    fun recognizesDragonBlueTile() {
        assertEquals("D", YonoHistoryColorParser.classifyRgb(45, 75, 170))
    }

    @Test
    fun recognizesTigerOrangeTile() {
        assertEquals("T", YonoHistoryColorParser.classifyRgb(210, 105, 25))
    }

    @Test
    fun recognizesTieGreenTile() {
        assertEquals("TIE", YonoHistoryColorParser.classifyRgb(25, 145, 75))
    }

    @Test
    fun ignoresUnclassifiedBackgroundAndPurpleControls() {
        assertNull(YonoHistoryColorParser.classifyRgb(15, 25, 55))
        assertNull(YonoHistoryColorParser.classifyRgb(120, 75, 180))
    }
}
