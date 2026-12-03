package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecordSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Test

class CardLearningEngineTest {

    @Test
    fun aceIsLowestAndKingIsHighest() {
        val ace = PlayingCard(CardRank.ACE, CardSuit.SPADES)
        val two = PlayingCard(CardRank.TWO, CardSuit.HEARTS)
        val king = PlayingCard(CardRank.KING, CardSuit.CLUBS)

        assertEquals(Outcome.TIGER, CardRoundRecord("r1", ace, two, 1L, RecordSource.OBSERVED).outcome)
        assertEquals(Outcome.DRAGON, CardRoundRecord("r2", king, two, 2L, RecordSource.OBSERVED).outcome)
        assertEquals(Outcome.TIE, CardRoundRecord("r3", ace, PlayingCard(CardRank.ACE, CardSuit.CLUBS), 3L, RecordSource.OBSERVED).outcome)
    }

    @Test
    fun parserRecognizesCompactAndWordCardLabels() {
        assertEquals(
            PlayingCard(CardRank.ACE, CardSuit.SPADES),
            CardTextParser.parseCardLabel("A♠")
        )
        assertEquals(
            PlayingCard(CardRank.TEN, CardSuit.HEARTS),
            CardTextParser.parseCardLabel("10H")
        )
        assertEquals(
            PlayingCard(CardRank.QUEEN, CardSuit.CLUBS),
            CardTextParser.parseCardLabel("QUEEN OF CLUBS")
        )
    }

    @Test
    fun parserRejectsAmbiguousOrNonCardText() {
        assertNull(CardTextParser.parseCardLabel("DRAGON TIGER"))
        assertNull(CardTextParser.parseCardLabel("A K SPADES"))
        assertNull(CardTextParser.parseCardLabel(""))
    }

    @Test
    fun parseRankOnlyExtractsUnambiguousRankAndRejectsConflicts() {
        assertEquals(CardRank.ACE, CardTextParser.parseRankOnly("A"))
        assertEquals(CardRank.TEN, CardTextParser.parseRankOnly("10"))
        assertEquals(CardRank.KING, CardTextParser.parseRankOnly("K"))
        assertNull(CardTextParser.parseRankOnly("10 K"))
        assertNull(CardTextParser.parseRankOnly("DRAGON"))
    }

    @Test
    fun analysisCountsEachRoundOnceAndSeparatesDragonTigerCards() {
        val first = CardRoundRecord(
            "round-1",
            PlayingCard(CardRank.ACE, CardSuit.SPADES),
            PlayingCard(CardRank.KING, CardSuit.HEARTS),
            100L,
            RecordSource.OBSERVED
        )
        val second = CardRoundRecord(
            "round-2",
            PlayingCard(CardRank.QUEEN, CardSuit.CLUBS),
            PlayingCard(CardRank.QUEEN, CardSuit.DIAMONDS),
            200L,
            RecordSource.MANUAL
        )

        val summary = CardLearningEngine.analyze(listOf(first, first, second))

        assertEquals(2, summary.totalRounds)
        assertEquals(1, summary.rankCount(CardSide.DRAGON, CardRank.ACE))
        assertEquals(1, summary.rankCount(CardSide.DRAGON, CardRank.QUEEN))
        assertEquals(1, summary.rankCount(CardSide.TIGER, CardRank.KING))
        assertEquals(1, summary.suitCount(CardSide.TIGER, CardSuit.HEARTS))
        assertEquals(1, summary.outcomeCounts[Outcome.TIGER])
        assertEquals(1, summary.outcomeCounts[Outcome.TIE])
        assertNotNull(summary.dragonRankCounts[CardRank.KING])
    }
}
