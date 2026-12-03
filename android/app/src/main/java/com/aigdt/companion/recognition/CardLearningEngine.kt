package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecordSource
import java.util.Locale

/**
 * Standard card-history learning primitives for Dragon vs Tiger.
 *
 * Card rank ordering follows the selected game rule: Ace is LOW.
 * This component deliberately records descriptive frequencies only; it does
 * not infer that past frequencies guarantee the next round's result.
 */
enum class CardRank(val strength: Int) {
    ACE(1),
    TWO(2),
    THREE(3),
    FOUR(4),
    FIVE(5),
    SIX(6),
    SEVEN(7),
    EIGHT(8),
    NINE(9),
    TEN(10),
    JACK(11),
    QUEEN(12),
    KING(13)
}

enum class CardSuit {
    SPADES,
    HEARTS,
    DIAMONDS,
    CLUBS
}

enum class CardSide {
    DRAGON,
    TIGER
}

data class PlayingCard(
    val rank: CardRank,
    val suit: CardSuit
)

/**
 * One completed round with both visible cards recognized or manually entered.
 * The outcome is derived from card ranks so it cannot disagree with the cards.
 */
data class CardRoundRecord(
    val roundId: String,
    val dragonCard: PlayingCard,
    val tigerCard: PlayingCard,
    val timestampMs: Long,
    val source: RecordSource
) {
    val outcome: Outcome
        get() = when {
            dragonCard.rank.strength > tigerCard.rank.strength -> Outcome.DRAGON
            dragonCard.rank.strength < tigerCard.rank.strength -> Outcome.TIGER
            else -> Outcome.TIE
        }
}

data class CardLearningSummary(
    val totalRounds: Int,
    val dragonRankCounts: Map<CardRank, Int>,
    val tigerRankCounts: Map<CardRank, Int>,
    val dragonSuitCounts: Map<CardSuit, Int>,
    val tigerSuitCounts: Map<CardSuit, Int>,
    val outcomeCounts: Map<Outcome, Int>
) {
    fun rankCount(side: CardSide, rank: CardRank): Int =
        (if (side == CardSide.DRAGON) dragonRankCounts else tigerRankCounts)[rank] ?: 0

    fun suitCount(side: CardSide, suit: CardSuit): Int =
        (if (side == CardSide.DRAGON) dragonSuitCounts else tigerSuitCounts)[suit] ?: 0
}

/**
 * Parses the label from a crop containing exactly one card face.
 *
 * Accepted examples: "A♠", "10H", "K CLUBS", "QUEEN OF HEARTS".
 * Callers must crop a card region first; parsing a whole game screen can
 * mistake unrelated UI labels for playing cards.
 */
object CardTextParser {
    private val compactCard = Regex("^(10|[2-9AJQK])([SHDC♠♥♦♣])$")

    fun parseCardLabel(rawText: String): PlayingCard? {
        val normalized = rawText.trim().uppercase(Locale.ROOT)
        if (normalized.isEmpty()) return null

        val compact = normalized.replace(Regex("\\s+"), "")
        val compactMatch = compactCard.matchEntire(compact)
        if (compactMatch != null) {
            val rank = parseRankToken(compactMatch.groupValues[1]) ?: return null
            val suit = parseSuitToken(compactMatch.groupValues[2]) ?: return null
            return PlayingCard(rank, suit)
        }

        val tokens = Regex("[A-Z0-9]+").findAll(normalized).map { it.value }.toList()
        val ranks = tokens.mapNotNull(::parseRankToken).distinct()
        val suitSymbols = normalized.filter { it in "♠♥♦♣" }.toList().distinct()
        // Build suit candidates explicitly. This avoids applying Iterable
        // collection operators to a CharSequence returned by String.filter.
        val suitCandidates = mutableListOf<CardSuit>()
        tokens.forEach { token ->
            val parsedSuit = parseSuitToken(token)
            if (parsedSuit != null) suitCandidates.add(parsedSuit)
        }
        suitSymbols.forEach { symbol ->
            val parsedSuit = parseSuitToken(symbol.toString())
            if (parsedSuit != null) suitCandidates.add(parsedSuit)
        }
        val suits = suitCandidates.distinct()

        if (ranks.size != 1 || suits.size != 1) return null
        return PlayingCard(ranks.single(), suits.single())
    }

    /**
     * Extracts a playing-card rank when text OCR reads only the rank (e.g. "10", "K", "A")
     * without a textual suit character, because graphical suit pips are classified separately.
     * Returns null if zero or multiple conflicting ranks appear.
     */
    fun parseRankOnly(rawText: String): CardRank? {
        val normalized = rawText.trim().uppercase(Locale.ROOT)
        if (normalized.isEmpty()) return null
        val tokens = Regex("[A-Z0-9]+").findAll(normalized).map { it.value }.toList()
        val ranks = tokens.mapNotNull(::parseRankToken).distinct()
        return if (ranks.size == 1) ranks.single() else null
    }

    private fun parseRankToken(token: String): CardRank? = when (token) {
        "A", "ACE" -> CardRank.ACE
        "2", "TWO" -> CardRank.TWO
        "3", "THREE" -> CardRank.THREE
        "4", "FOUR" -> CardRank.FOUR
        "5", "FIVE" -> CardRank.FIVE
        "6", "SIX" -> CardRank.SIX
        "7", "SEVEN" -> CardRank.SEVEN
        "8", "EIGHT" -> CardRank.EIGHT
        "9", "NINE" -> CardRank.NINE
        "10", "TEN" -> CardRank.TEN
        "J", "JACK" -> CardRank.JACK
        "Q", "QUEEN" -> CardRank.QUEEN
        "K", "KING" -> CardRank.KING
        else -> null
    }

    private fun parseSuitToken(token: String): CardSuit? = when (token) {
        "S", "SPADE", "SPADES", "♠" -> CardSuit.SPADES
        "H", "HEART", "HEARTS", "♥" -> CardSuit.HEARTS
        "D", "DIAMOND", "DIAMONDS", "♦" -> CardSuit.DIAMONDS
        "C", "CLUB", "CLUBS", "♣" -> CardSuit.CLUBS
        else -> null
    }
}

/**
 * Builds basic historical rank/suit/outcome frequencies from unique rounds.
 * Repeated frame captures with the same roundId count only once.
 */
object CardLearningEngine {
    fun analyze(records: List<CardRoundRecord>): CardLearningSummary {
        val uniqueRounds = records
            .asSequence()
            .filter { it.roundId.isNotBlank() }
            .distinctBy { it.roundId }
            .toList()

        val dragonRanks = CardRank.values().associateWith { 0 }.toMutableMap()
        val tigerRanks = CardRank.values().associateWith { 0 }.toMutableMap()
        val dragonSuits = CardSuit.values().associateWith { 0 }.toMutableMap()
        val tigerSuits = CardSuit.values().associateWith { 0 }.toMutableMap()
        val outcomes = Outcome.values().associateWith { 0 }.toMutableMap()

        uniqueRounds.forEach { round ->
            dragonRanks[round.dragonCard.rank] = (dragonRanks[round.dragonCard.rank] ?: 0) + 1
            tigerRanks[round.tigerCard.rank] = (tigerRanks[round.tigerCard.rank] ?: 0) + 1
            dragonSuits[round.dragonCard.suit] = (dragonSuits[round.dragonCard.suit] ?: 0) + 1
            tigerSuits[round.tigerCard.suit] = (tigerSuits[round.tigerCard.suit] ?: 0) + 1
            outcomes[round.outcome] = (outcomes[round.outcome] ?: 0) + 1
        }

        return CardLearningSummary(
            totalRounds = uniqueRounds.size,
            dragonRankCounts = dragonRanks,
            tigerRankCounts = tigerRanks,
            dragonSuitCounts = dragonSuits,
            tigerSuitCounts = tigerSuits,
            outcomeCounts = outcomes
        )
    }
}
