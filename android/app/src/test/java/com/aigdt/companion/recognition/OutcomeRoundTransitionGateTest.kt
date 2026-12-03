package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OutcomeRoundTransitionGateTest {
    @Test fun requiresStableRecognitionBeforeAcceptingRound() {
        val gate = OutcomeRoundTransitionGate()
        assertNull(gate.onFrame(Outcome.DRAGON))
        assertEquals(Outcome.DRAGON, gate.onFrame(Outcome.DRAGON))
    }

    @Test fun persistentSameResultIsNotCountedAgain() {
        val gate = OutcomeRoundTransitionGate()
        gate.onFrame(Outcome.TIGER)
        assertEquals(Outcome.TIGER, gate.onFrame(Outcome.TIGER))
        repeat(8) { assertNull(gate.onFrame(Outcome.TIGER)) }
    }

    @Test fun consecutiveSameOutcomeCanBeCountedAfterClearTransition() {
        val gate = OutcomeRoundTransitionGate()
        gate.onFrame(Outcome.DRAGON)
        assertEquals(Outcome.DRAGON, gate.onFrame(Outcome.DRAGON))
        repeat(3) { assertNull(gate.onFrame(null)) }
        assertNull(gate.onFrame(Outcome.DRAGON))
        assertEquals(Outcome.DRAGON, gate.onFrame(Outcome.DRAGON))
    }

    @Test fun restoredLastOutcomeIsNotCountedAgainFromPersistentBanner() {
        val gate = OutcomeRoundTransitionGate()
        gate.seedLastAcceptedOutcome(Outcome.TIGER)
        repeat(5) { assertNull(gate.onFrame(Outcome.TIGER)) }
        repeat(3) { assertNull(gate.onFrame(null)) }
        assertNull(gate.onFrame(Outcome.TIGER))
        assertEquals(Outcome.TIGER, gate.onFrame(Outcome.TIGER))
    }

    @Test fun differentStableOutcomeCanStartNextRound() {
        val gate = OutcomeRoundTransitionGate()
        gate.onFrame(Outcome.DRAGON)
        gate.onFrame(Outcome.DRAGON)
        assertNull(gate.onFrame(Outcome.TIGER))
        assertEquals(Outcome.TIGER, gate.onFrame(Outcome.TIGER))
    }
}
