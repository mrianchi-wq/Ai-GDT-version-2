package com.aigdt.companion.recognition

import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus

/**
 * Deduplicates repeated screenshots while allowing a compact visible history
 * strip to advance to the same outcome on consecutive rounds.
 */
object HistoryStripRoundGate {
    fun shouldRecord(
        previousSignature: String?,
        nextSignature: String?,
        previousOutcome: Outcome?,
        nextOutcome: Outcome
    ): Boolean {
        if (!nextSignature.isNullOrBlank()) {
            return nextSignature != previousSignature
        }
        return previousOutcome != nextOutcome
    }
}

data class DetectedRoundEvent(
    val outcome: Outcome,
    val confidence: Float,
    val historySignature: String?
)

/**
 * Stateful live round completion detector that sits on top of frame-level OCR.
 *
 * Key guarantees:
 * 1. Anti-jitter: requires 2 consecutive frames agreeing on the new round evidence
 *    before emitting a completed round.
 * 2. Safe attach baseline: seeds existing pre-session history during BETTING_OR_IDLE
 *    instead of falsely recording an already-finished historical tile as a brand-new round.
 * 3. Full-strip identical-outcome shift support: detects when a fixed-length strip
 *    shifts left onto the same outcome (e.g. D..D -> D..D) via an observed round cycle
 *    (betting/cards -> ROUND_SETTLED) without double-counting the same settled banner.
 * 4. Early-shoe < 4 tile support: emits a new round from a verified winner banner
 *    even when fewer than 4 history tiles are visible on the table.
 */
class LiveRoundDetector {
    private var hasBaseline: Boolean = false
    private var lastCommittedTokens: List<String> = emptyList()
    private var lastCommittedSignature: String? = null
    private var lastCommittedBanner: Outcome? = null
    private var sawNonSettledPhaseSinceRecord: Boolean = false
    private var sawCardsRevealedInCycle: Boolean = false

    private var pendingCandidateKey: String? = null
    private var pendingCandidateCount: Int = 0

    @Synchronized
    fun reset() {
        hasBaseline = false
        lastCommittedTokens = emptyList()
        lastCommittedSignature = null
        lastCommittedBanner = null
        sawNonSettledPhaseSinceRecord = false
        sawCardsRevealedInCycle = false
        pendingCandidateKey = null
        pendingCandidateCount = 0
    }

    @Synchronized
    fun onFrame(observation: ObservationResult): DetectedRoundEvent? {
        val tokens = observation.historyTokens
        val signature = observation.rawText.takeIf { it.startsWith("HISTORY:") }
            ?: if (tokens.size >= 4) "HISTORY:" + tokens.joinToString(" ") else null

        if (observation.gameplayPhase == GameplayPhase.BETTING_OR_IDLE ||
            observation.gameplayPhase == GameplayPhase.CARDS_REVEALED
        ) {
            sawNonSettledPhaseSinceRecord = true
            lastCommittedBanner = null
            if (observation.gameplayPhase == GameplayPhase.CARDS_REVEALED) {
                sawCardsRevealedInCycle = true
            }
        }

        // Seed baseline on initial attach if we start on an already-idle strip so old rounds aren't replayed.
        if (!hasBaseline) {
            if (observation.gameplayPhase != GameplayPhase.ROUND_SETTLED && observation.bannerOutcome == null) {
                if (tokens.isNotEmpty() || signature != null) {
                    hasBaseline = true
                    lastCommittedTokens = tokens
                    lastCommittedSignature = signature
                    return null
                }
            }
        }

        val candidate = resolveCandidateEvent(observation, tokens, signature) ?: run {
            pendingCandidateKey = null
            pendingCandidateCount = 0
            return null
        }

        val candidateKey = "${candidate.outcome.name}|${candidate.historySignature ?: "NOBAN"}|${observation.gameplayPhase.name}"
        if (candidateKey == pendingCandidateKey) {
            pendingCandidateCount++
        } else {
            pendingCandidateKey = candidateKey
            pendingCandidateCount = 1
        }

        // Require 2 consecutive agreeing frames before committing a round.
        if (pendingCandidateCount < 2) {
            return null
        }

        // Commit state
        hasBaseline = true
        if (tokens.isNotEmpty()) {
            lastCommittedTokens = tokens
        }
        if (candidate.historySignature != null) {
            lastCommittedSignature = candidate.historySignature
        }
        if (observation.bannerOutcome != null) {
            lastCommittedBanner = observation.bannerOutcome
        }
        sawNonSettledPhaseSinceRecord = false
        sawCardsRevealedInCycle = false
        pendingCandidateKey = null
        pendingCandidateCount = 0

        return candidate
    }

    private fun resolveCandidateEvent(
        observation: ObservationResult,
        tokens: List<String>,
        signature: String?
    ): DetectedRoundEvent? {
        // Case 1: History strip signature clearly changed from baseline
        if (signature != null && signature != lastCommittedSignature) {
            val outcome = observation.outcome ?: parseSingleToken(tokens.lastOrNull()) ?: return null
            return DetectedRoundEvent(
                outcome = outcome,
                confidence = observation.confidence,
                historySignature = signature
            )
        }

        // Case 2: Explicit winner banner on a newly settled cycle (covers < 4 tiles AND homogeneous fixed-width strips)
        val bannerOutcome = observation.bannerOutcome
        if (bannerOutcome != null &&
            observation.gameplayPhase == GameplayPhase.ROUND_SETTLED &&
            (sawNonSettledPhaseSinceRecord || !hasBaseline) &&
            lastCommittedBanner == null
        ) {
            return DetectedRoundEvent(
                outcome = bannerOutcome,
                confidence = maxOf(observation.confidence, 0.85f),
                historySignature = signature ?: if (tokens.isNotEmpty()) {
                    "HISTORY:" + tokens.joinToString(" ")
                } else null
            )
        }

        // Case 3: Cards were visibly dealt in this cycle and now vanished / settled with a non-empty confirmed outcome change
        if (sawCardsRevealedInCycle &&
            observation.gameplayPhase == GameplayPhase.ROUND_SETTLED &&
            observation.status == RecognitionStatus.CONFIRMED &&
            observation.outcome != null
        ) {
            return DetectedRoundEvent(
                outcome = observation.outcome,
                confidence = observation.confidence,
                historySignature = signature
            )
        }

        // Case 4: Short strip growth (< 4 tokens) after baseline established
        if (hasBaseline && tokens.isNotEmpty() && tokens != lastCommittedTokens) {
            val latest = parseSingleToken(tokens.lastOrNull()) ?: return null
            return DetectedRoundEvent(
                outcome = latest,
                confidence = maxOf(observation.confidence, 0.78f),
                historySignature = signature ?: "HISTORY:" + tokens.joinToString(" ")
            )
        }

        return null
    }

    private fun parseSingleToken(token: String?): Outcome? = when (token?.uppercase()) {
        "D", "DRAGON" -> Outcome.DRAGON
        "T", "TIGER" -> Outcome.TIGER
        "E", "TIE", "DRAW" -> Outcome.TIE
        else -> null
    }
}
