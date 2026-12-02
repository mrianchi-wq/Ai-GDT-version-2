package com.aigdt.companion.analysis

import com.aigdt.companion.model.CardSuit
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognizedCard

/**
 * Basic, non-sequential card learning over explicitly verified Dragon/Tiger card pairs.
 * It records rank/suit distributions and checks the visible rank comparison only.
 * It does not infer future outcomes or learn unapproved sequences.
 */
data class VerifiedCardRound(
    val roundNumber: Int,
    val dragonCard: RecognizedCard,
    val tigerCard: RecognizedCard,
    val actualOutcome: Outcome,
    val isVerified: Boolean
)

data class StandardCardLearningSummary(
    val verifiedRounds: Int,
    val dragonRankCounts: Map<Int, Int>,
    val tigerRankCounts: Map<Int, Int>,
    val dragonSuitCounts: Map<CardSuit, Int>,
    val tigerSuitCounts: Map<CardSuit, Int>,
    val rankComparisonEvaluatedRounds: Int,
    val rankComparisonCorrect: Int,
    val rankComparisonAccuracyPercent: Int?
)

object StandardCardLearningEngine {
    fun compareRanks(dragonCard: RecognizedCard, tigerCard: RecognizedCard): Outcome =
        when {
            dragonCard.rankValue > tigerCard.rankValue -> Outcome.DRAGON
            dragonCard.rankValue < tigerCard.rankValue -> Outcome.TIGER
            else -> Outcome.TIE
        }

    fun summarize(rounds: List<VerifiedCardRound>): StandardCardLearningSummary {
        val verified = rounds.filter {
            it.isVerified &&
                it.dragonCard.rankValue in 1..13 &&
                it.tigerCard.rankValue in 1..13
        }
        val evaluated = verified.filter { it.actualOutcome in Outcome.values() }
        val correct = evaluated.count {
            compareRanks(it.dragonCard, it.tigerCard) == it.actualOutcome
        }
        return StandardCardLearningSummary(
            verifiedRounds = verified.size,
            dragonRankCounts = verified.groupingBy { it.dragonCard.rankValue }.eachCount(),
            tigerRankCounts = verified.groupingBy { it.tigerCard.rankValue }.eachCount(),
            dragonSuitCounts = verified.groupingBy { it.dragonCard.suit }.eachCount(),
            tigerSuitCounts = verified.groupingBy { it.tigerCard.suit }.eachCount(),
            rankComparisonEvaluatedRounds = evaluated.size,
            rankComparisonCorrect = correct,
            rankComparisonAccuracyPercent = if (evaluated.isEmpty()) null
                else (correct * 100f / evaluated.size).toInt()
        )
    }
}
