package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.StoredRound

data class SessionHistorySummary(
    val totalRounds: Int,
    val stats: CompanionSessionStats,
    val lastOutcome: Outcome?,
    val lastRecognitionStatus: RecognitionStatus,
    val lastConfidence: Float
)

/** Rebuilds overlay counters from actual backend rounds without inventing history. */
object SessionHistoryMapper {
    fun summarize(rounds: List<StoredRound>): SessionHistorySummary {
        val outcomes = rounds.map { it.outcome }
        val total = outcomes.size
        val dragon = outcomes.count { it == Outcome.DRAGON }
        val tiger = outcomes.count { it == Outcome.TIGER }
        val tie = outcomes.count { it == Outcome.TIE }
        val last = rounds.lastOrNull()
        val lastOutcome = last?.outcome

        var currentStreak = 0
        if (lastOutcome != null) {
            for (outcome in outcomes.asReversed()) {
                if (outcome != lastOutcome) break
                currentStreak++
            }
        }

        fun longestStreak(target: Outcome): Int {
            var current = 0
            var longest = 0
            outcomes.forEach { outcome ->
                if (outcome == target) {
                    current++
                    longest = maxOf(longest, current)
                } else {
                    current = 0
                }
            }
            return longest
        }

        val stats = CompanionSessionStats(
            totalRounds = total,
            dragonCount = dragon,
            tigerCount = tiger,
            tieCount = tie,
            dragonPct = if (total == 0) 0f else dragon * 100f / total,
            tigerPct = if (total == 0) 0f else tiger * 100f / total,
            tiePct = if (total == 0) 0f else tie * 100f / total,
            currentStreakOutcome = lastOutcome,
            currentStreakCount = currentStreak,
            longestDragonStreak = longestStreak(Outcome.DRAGON),
            longestTigerStreak = longestStreak(Outcome.TIGER)
        )

        return SessionHistorySummary(
            totalRounds = total,
            stats = stats,
            lastOutcome = lastOutcome,
            lastRecognitionStatus = last?.recognitionStatus ?: RecognitionStatus.INSUFFICIENT_DATA,
            lastConfidence = last?.confidence ?: 0f
        )
    }
}
