package com.aigdt.companion.recognition

import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ResultRecognitionEnginePhaseTest {

    @Test
    fun parsesWinnerBannersAndIgnoresStaticTableHeaders() {
        assertEquals(
            Outcome.DRAGON,
            ResultRecognitionEngine.parseWinnerBannerText("ROUND #42\nDRAGON WIN")
        )
        assertEquals(
            Outcome.TIGER,
            ResultRecognitionEngine.parseWinnerBannerText("TIGER WINNER\nPAYOUT")
        )
        assertEquals(
            Outcome.TIE,
            ResultRecognitionEngine.parseWinnerBannerText("TIE WIN 8:1")
        )
        // Static betting headers alone must never produce a false winner banner
        assertNull(
            ResultRecognitionEngine.parseWinnerBannerText("DRAGON\nTIE 8:1\nTIGER")
        )
    }

    @Test
    fun classifiesBettingRevealedAndSettledPhasesAccurately() {
        assertEquals(
            GameplayPhase.BETTING_OR_IDLE,
            ResultRecognitionEngine.classifyGameplayPhase(
                fullText = "PLACE YOUR BET\nDRAGON  TIGER",
                bannerOutcome = null,
                cardsVisible = false
            )
        )
        assertEquals(
            GameplayPhase.CARDS_REVEALED,
            ResultRecognitionEngine.classifyGameplayPhase(
                fullText = "STOP BET\nDEALING CARDS",
                bannerOutcome = null,
                cardsVisible = false
            )
        )
        assertEquals(
            GameplayPhase.CARDS_REVEALED,
            ResultRecognitionEngine.classifyGameplayPhase(
                fullText = "DRAGON  TIGER",
                bannerOutcome = null,
                cardsVisible = true
            )
        )
        assertEquals(
            GameplayPhase.ROUND_SETTLED,
            ResultRecognitionEngine.classifyGameplayPhase(
                fullText = "DRAGON WIN",
                bannerOutcome = Outcome.DRAGON,
                cardsVisible = true
            )
        )
    }
}
