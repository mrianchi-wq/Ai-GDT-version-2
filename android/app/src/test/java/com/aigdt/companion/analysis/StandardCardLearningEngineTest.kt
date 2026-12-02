package com.aigdt.companion.analysis

import com.aigdt.companion.model.CardSuit
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognizedCard
import org.junit.Assert.assertEquals
import org.junit.Test

class StandardCardLearningEngineTest {
    private fun card(rank: String, value: Int, suit: CardSuit = CardSuit.SPADES) =
        RecognizedCard(rank, value, suit)

    @Test fun aceIsLowestAndKingIsHighest() {
        assertEquals(Outcome.TIGER, StandardCardLearningEngine.compareRanks(
            card("A", 1), card("2", 2)
        ))
        assertEquals(Outcome.DRAGON, StandardCardLearningEngine.compareRanks(
            card("K", 13), card("Q", 12)
        ))
    }

    @Test fun equalRanksProduceTieRegardlessOfSuit() {
        assertEquals(Outcome.TIE, StandardCardLearningEngine.compareRanks(
            card("9", 9, CardSuit.HEARTS), card("9", 9, CardSuit.CLUBS)
        ))
    }

    @Test fun summaryCountsOnlyVerifiedCardPairs() {
        val rounds = listOf(
            VerifiedCardRound(1, card("K", 13), card("Q", 12), Outcome.DRAGON, true),
            VerifiedCardRound(2, card("A", 1), card("2", 2, CardSuit.HEARTS), Outcome.TIGER, true),
            VerifiedCardRound(3, card("A", 1), card("K", 13), Outcome.DRAGON, false)
        )
        val summary = StandardCardLearningEngine.summarize(rounds)
        assertEquals(2, summary.verifiedRounds)
        assertEquals(1, summary.dragonRankCounts[13])
        assertEquals(1, summary.tigerRankCounts[2])
        assertEquals(2, summary.rankComparisonCorrect)
        assertEquals(100, summary.rankComparisonAccuracyPercent)
    }

    @Test fun emptyHistoryHasNoInventedAccuracy() {
        val summary = StandardCardLearningEngine.summarize(emptyList())
        assertEquals(0, summary.verifiedRounds)
        assertEquals(null, summary.rankComparisonAccuracyPercent)
    }
}
