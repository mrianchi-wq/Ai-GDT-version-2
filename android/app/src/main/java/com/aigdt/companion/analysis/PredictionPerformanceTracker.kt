package com.aigdt.companion.analysis

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PredictionPerformance
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.SmartOverlayDecision

/**
 * Scores verified round outcomes strictly against decisions that were locked
 * BEFORE the result was revealed for that exact round number.
 * Unverified outcomes (RecognitionStatus.INSUFFICIENT_DATA) are ignored so the
 * engine never learns from unrecognized or ambiguous captures.
 * Abstentions ("WAITING FOR SUFFICIENT DATA") are tracked separately and never
 * counted as predictions.
 */
object PredictionPerformanceTracker {

    fun evaluateRound(
        priorDecision: SmartOverlayDecision,
        priorPerformance: PredictionPerformance,
        recordedRoundNumber: Int,
        actualOutcome: Outcome,
        recognitionStatus: RecognitionStatus = RecognitionStatus.CONFIRMED
    ): PredictionPerformance {
        if (recognitionStatus == RecognitionStatus.INSUFFICIENT_DATA) {
            return priorPerformance
        }

        val wasPreLockedForThisRound = priorDecision.isLocked &&
            !priorDecision.isWaiting &&
            priorDecision.outcome != null &&
            priorDecision.targetRoundNumber == recordedRoundNumber

        if (!wasPreLockedForThisRound) {
            return priorPerformance.copy(
                abstainedRounds = priorPerformance.abstainedRounds + 1,
                lastActualOutcome = actualOutcome,
                lastWasCorrect = null,
                lastEvaluatedRoundNumber = recordedRoundNumber
            )
        }

        val wasCorrect = priorDecision.outcome == actualOutcome
        val predictedProb = ((priorDecision.evidencePct ?: 0).coerceIn(0, 100)) / 100.0
        val roundBrier = computeMulticlassBrierScore(priorDecision, actualOutcome)

        return PredictionPerformance(
            totalPredictions = priorPerformance.totalPredictions + 1,
            correctPredictions = priorPerformance.correctPredictions + if (wasCorrect) 1 else 0,
            incorrectPredictions = priorPerformance.incorrectPredictions + if (wasCorrect) 0 else 1,
            abstainedRounds = priorPerformance.abstainedRounds,
            lastPrediction = priorDecision.outcome,
            lastPredictionPct = priorDecision.evidencePct,
            lastActualOutcome = actualOutcome,
            lastWasCorrect = wasCorrect,
            lastEvaluatedRoundNumber = recordedRoundNumber,
            cumulativePredictedProb = priorPerformance.cumulativePredictedProb + predictedProb,
            brierScoreSum = priorPerformance.brierScoreSum + roundBrier
        )
    }

    private fun computeMulticlassBrierScore(
        decision: SmartOverlayDecision,
        actualOutcome: Outcome
    ): Double {
        val rawD = decision.dragonPct.toDouble().takeIf { it.isFinite() && it >= 0.0 } ?: 0.0
        val rawT = decision.tigerPct.toDouble().takeIf { it.isFinite() && it >= 0.0 } ?: 0.0
        val rawE = decision.tiePct.toDouble().takeIf { it.isFinite() && it >= 0.0 } ?: 0.0
        val sum = rawD + rawT + rawE

        val (pD, pT, pE) = if (sum > 0.0) {
            Triple(rawD / sum, rawT / sum, rawE / sum)
        } else {
            val edge = ((decision.evidencePct ?: 50).coerceIn(1, 99)) / 100.0
            val rest = (1.0 - edge) / 2.0
            when (decision.outcome) {
                Outcome.DRAGON -> Triple(edge, rest, rest)
                Outcome.TIGER -> Triple(rest, edge, rest)
                Outcome.TIE -> Triple(rest, rest, edge)
                null -> Triple(1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0)
            }
        }

        val yD = if (actualOutcome == Outcome.DRAGON) 1.0 else 0.0
        val yT = if (actualOutcome == Outcome.TIGER) 1.0 else 0.0
        val yE = if (actualOutcome == Outcome.TIE) 1.0 else 0.0
        val dDiff = pD - yD
        val tDiff = pT - yT
        val eDiff = pE - yE
        return (dDiff * dDiff + tDiff * tDiff + eDiff * eDiff) / 2.0
    }
}
