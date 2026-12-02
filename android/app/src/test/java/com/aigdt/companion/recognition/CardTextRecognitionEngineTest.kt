package com.aigdt.companion.recognition

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CardTextRecognitionEngineTest {
    @Test fun parsesCompactRankAndSuitSymbols() {
        val cards = CardTextRecognitionEngine.parse("A♠ 10♥ K♦ 7♣")
        assertEquals(4, cards.size)
        assertEquals(1, cards.first { it.rankLabel == "A" }.rankValue)
        assertEquals(13, cards.first { it.rankLabel == "K" }.rankValue)
    }

    @Test fun parsesWrittenCardNames() {
        val cards = CardTextRecognitionEngine.parse("ACE OF SPADES, QUEEN OF HEARTS")
        assertEquals(2, cards.size)
        assertEquals(1, cards.first { it.rankLabel == "A" }.rankValue)
        assertEquals(12, cards.first { it.rankLabel == "Q" }.rankValue)
    }

    @Test fun ignoresTextWithoutCardSuit() {
        assertTrue(CardTextRecognitionEngine.parse("Dragon 10 Tiger A").isEmpty())
    }

    @Test fun deduplicatesRepeatedOcrTokens() {
        assertEquals(1, CardTextRecognitionEngine.parse("A♠ A♠").size)
    }
}
