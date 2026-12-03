package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.StoredRound

/**
 * Maps backend session rounds and analysis snapshots into companion UI statistics.
 */
object SessionHistoryMapper {

    fun toSessionStats(
        rounds: List<StoredRound>,
        analysis: AnalysisSnapshot?
    ): CompanionSessionStats {
        val total = rounds.size
        var dragonCount = 0
        var tigerCount = 0
        var tieCount = 0
        var currentStreakOutcome: Outcome? = null
        var currentStreakCount = 0
        var longestDragonStreak = 0
        var longestTigerStreak = 0

        for (round in rounds) {
            when (round.outcome) {
                Outcome.DRAGON -> dragonCount++
                Outcome.TIGER -> tigerCount++
                Outcome.TIE -> tieCount++
            }
            if (round.outcome == currentStreakOutcome) {
                currentStreakCount++
            } else {
                currentStreakOutcome = round.outcome
                currentStreakCount = 1
            }
            if (round.outcome == Outcome.DRAGON && currentStreakCount > longestDragonStreak) {
                longestDragonStreak = currentStreakCount
            } else if (round.outcome == Outcome.TIGER && currentStreakCount > longestTigerStreak) {
                longestTigerStreak = currentStreakCount
            }
        }

        val dragonPct = if (total > 0) (dragonCount.toFloat() / total) * 100f else 0f
        val tigerPct = if (total > 0) (tigerCount.toFloat() / total) * 100f else 0f
        val tiePct = if (total > 0) (tieCount.toFloat() / total) * 100f else 0f

        return CompanionSessionStats(
            totalRounds = total,
            dragonCount = dragonCount,
            tigerCount = tigerCount,
            tieCount = tieCount,
            dragonPct = dragonPct,
            tigerPct = tigerPct,
            tiePct = tiePct,
            currentStreakOutcome = currentStreakOutcome,
            currentStreakCount = currentStreakCount,
            longestDragonStreak = longestDragonStreak,
            longestTigerStreak = longestTigerStreak,
            experimentalDragonEstimate = analysis?.dragonModelShare,
            experimentalTigerEstimate = analysis?.tigerModelShare,
            experimentalTieEstimate = analysis?.tieModelShare,
            estimateSampleExplanation = analysis?.disclaimer ?: "Awaiting sufficient empirical sample",
            isEvidenceLimited = analysis?.isEvidenceLimited ?: true
        )
    }
}
