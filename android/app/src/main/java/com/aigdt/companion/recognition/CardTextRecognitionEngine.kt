package com.aigdt.companion.recognition

/**
 * Parses card labels already extracted by on-device OCR.
 *
 * This is deliberately a text parser, not a claim of full card-image detection.
 * A visible card-region crop and device validation are still required before
 * parsed cards can safely be attached to a Dragon/Tiger side.
 */
enum class CardSuit { SPADES, HEARTS, DIAMONDS, CLUBS }

data class RecognizedCard(
    val rankLabel: String,
    val rankValue: Int,
    val suit: CardSuit
)

object CardTextRecognitionEngine {
    private val compactPattern = Regex(
        """(?i)(10|[2-9]|[AJQK])\\s*(♠|♥|♦|♣|SPADES?|HEARTS?|DIAMONDS?|CLUBS?)"""
    )
    private val wordPattern = Regex(
        """(?i)\\b(ACE|KING|QUEEN|JACK|10|[2-9])\\s+OF\\s+(SPADES?|HEARTS?|DIAMONDS?|CLUBS?)\\b"""
    )

    fun parse(text: String): List<RecognizedCard> {
        val found = linkedMapOf<String, RecognizedCard>()
        compactPattern.findAll(text).forEach { match ->
            val rank = normalizeRank(match.groupValues[1])
            val suit = normalizeSuit(match.groupValues[2]) ?: return@forEach
            val card = RecognizedCard(rank.first, rank.second, suit)
            found["${card.rankLabel}-${card.suit}"] = card
        }
        wordPattern.findAll(text).forEach { match ->
            val rank = normalizeRank(match.groupValues[1])
            val suit = normalizeSuit(match.groupValues[2]) ?: return@forEach
            val card = RecognizedCard(rank.first, rank.second, suit)
            found["${card.rankLabel}-${card.suit}"] = card
        }
        return found.values.toList()
    }

    private fun normalizeRank(raw: String): Pair<String, Int> = when (raw.uppercase()) {
        "A", "ACE" -> "A" to 1 // Ace is explicitly the lowest rank.
        "J", "JACK" -> "J" to 11
        "Q", "QUEEN" -> "Q" to 12
        "K", "KING" -> "K" to 13
        else -> raw.toInt().toString() to raw.toInt()
    }

    private fun normalizeSuit(raw: String): CardSuit? = when (raw.uppercase()) {
        "♠", "SPADE", "SPADES" -> CardSuit.SPADES
        "♥", "HEART", "HEARTS" -> CardSuit.HEARTS
        "♦", "DIAMOND", "DIAMONDS" -> CardSuit.DIAMONDS
        "♣", "CLUB", "CLUBS" -> CardSuit.CLUBS
        else -> null
    }
}
