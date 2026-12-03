package com.aigdt.companion.analysis

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.StoredRound
import org.junit.Assert.assertEquals
import org.junit.Test

class SessionHistoryMapperTest {
    @Test
    fun restoresCountsPercentagesAndCurrentStreakFromSavedRounds() {
        val rounds = listOf(
            StoredRound(Outcome.DRAGON, RecordSource.OBSERVED, RecognitionStatus.CONFIRMED, 0.94f),
            StoredRound(Outcome.TIGER, RecordSource.MANUAL, RecognitionStatus.MANUAL_ENTRY, 1f),
            StoredRound(Outcome.TIE, RecordSource.MANUAL, RecognitionStatus.MANUAL_ENTRY, 1f),
            StoredRound(Outcome.DRAGON, RecordSource.OBSERVED, RecognitionStatus.CONFIRMED, 0.92f),
            StoredRound(Outcome.DRAGON, RecordSource.OBSERVED, RecognitionStatus.CONFIRMED, 0.95f)
        )
        val summary = SessionHistoryMapper.summarize(rounds)
        assertEquals(5, summary.totalRounds)
        assertEquals(3, summary.stats.dragonCount)
        assertEquals(1, summary.stats.tigerCount)
        assertEquals(1, summary.stats.tieCount)
        assertEquals(60f, summary.stats.dragonPct, 0.01f)
        assertEquals(Outcome.DRAGON, summary.stats.currentStreakOutcome)
        assertEquals(2, summary.stats.currentStreakCount)
        assertEquals(Outcome.DRAGON, summary.lastOutcome)
        assertEquals(RecognitionStatus.CONFIRMED, summary.lastRecognitionStatus)
    }

    @Test
    fun emptyHistoryDoesNotInventRounds() {
        val summary = SessionHistoryMapper.summarize(emptyList())
        assertEquals(0, summary.totalRounds)
        assertEquals(0, summary.stats.dragonCount)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, summary.lastRecognitionStatus)
    }
}
