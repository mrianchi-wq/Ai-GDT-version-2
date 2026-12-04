package com.aigdt.companion.recognition

import android.content.Context
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

/**
 * Local persistent card-round history. Only rounds with both cards recognized
 * and whose card-derived result matches the independently read history strip
 * are stored. Repeated round IDs are ignored.
 */
class CardRoundStore(context: Context) {
    private val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
    private val gson = Gson()
    private val listType = object : TypeToken<List<CardRoundRecord>>() {}.type

    @Synchronized
    fun addIfAbsent(record: CardRoundRecord): Boolean {
        val records = readAll().toMutableList()
        if (records.any { it.roundId == record.roundId }) return false
        records.add(record)
        val retained = records.takeLast(MAX_RECORDS)
        preferences.edit().putString(KEY_RECORDS, gson.toJson(retained, listType)).apply()
        return true
    }

    @Synchronized
    fun readAll(): List<CardRoundRecord> {
        val json = preferences.getString(KEY_RECORDS, null) ?: return emptyList()
        return runCatching {
            gson.fromJson<List<CardRoundRecord>>(json, listType) ?: emptyList()
        }.getOrDefault(emptyList())
    }

    fun summary(): CardLearningSummary = CardLearningEngine.analyze(readAll())

    companion object {
        private const val PREFERENCES_NAME = "ai_gdt_card_history_v1"
        private const val KEY_RECORDS = "verified_card_rounds"
        private const val MAX_RECORDS = 5000
    }
}
