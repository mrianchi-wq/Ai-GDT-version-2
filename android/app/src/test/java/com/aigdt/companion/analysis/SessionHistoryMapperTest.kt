package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.StoredRound
import org.junit.Assert.assertEquals
import org.junit.Test

class SessionHistoryMapperTest {

    @Test
    fun mapsRoundsAndAnalysisIntoCompanionSessionStats() {
        val rounds = listOf(
            StoredRound(1, Outcome.DRAGON),
            StoredRound(2, Outcome.DRAGON),
            StoredRound(3, Outcome.TIGER),
            StoredRound(4, Outcome.TIE),
            StoredRound(5, Outcome.TIGER),
            StoredRound(6, Outcome.TIGER),
            StoredRound(7, Outcome.TIGER)
        )
        val analysis = AnalysisSnapshot(
            dragonModelShare = 42.0f,
            tigerModelShare = 50.5f,
            tieModelShare = 7.5f,
            leadingSignal = "TIGER LEAN",
            analyticalStrength = 49.0f,
            roundsAnalyzed = 7,
            isEvidenceLimited = true,
            disclaimer = "Limited sample"
        )

        val stats = SessionHistoryMapper.toSessionStats(rounds, analysis)
        assertEquals(7, stats.totalRounds)
        assertEquals(2, stats.dragonCount)
        assertEquals(4, stats.tigerCount)
        assertEquals(1, stats.tieCount)
        assertEquals(Outcome.TIGER, stats.currentStreakOutcome)
        assertEquals(3, stats.currentStreakCount)
        assertEquals(2, stats.longestDragonStreak)
        assertEquals(3, stats.longestTigerStreak)
        assertEquals(50.5f, stats.experimentalTigerEstimate!!, 0.01f)
    }
}
