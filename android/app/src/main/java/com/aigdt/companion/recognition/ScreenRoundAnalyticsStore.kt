package com.aigdt.companion.recognition

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Durable local archive of completed screen-observed rounds.
 *
 * This component records observations only. It does not predict outcomes or
 * automate gameplay. The unique round key prevents duplicate frame events
 * from creating duplicate rows.
 */
class ScreenRoundAnalyticsStore(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DATABASE_NAME, null, DATABASE_VERSION) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE $TABLE_ROUNDS (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                round_id TEXT NOT NULL UNIQUE,
                session_id TEXT NOT NULL,
                round_number INTEGER NOT NULL,
                timestamp_ms INTEGER NOT NULL,
                left_card TEXT,
                right_card TEXT,
                winner TEXT NOT NULL,
                raw_history TEXT NOT NULL,
                confidence REAL NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_round_session_time ON $TABLE_ROUNDS(session_id, timestamp_ms)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Versioned migrations are intentionally explicit; never discard user history.
    }

    @Synchronized
    fun recordCompletedRound(
        sessionId: String,
        roundNumber: Int,
        leftCard: String?,
        rightCard: String?,
        winner: String,
        rawHistory: String,
        confidence: Float,
        timestampMs: Long = System.currentTimeMillis()
    ): Boolean {
        val safeSession = sessionId.ifBlank { "local-session" }
        val roundId = "$safeSession-$roundNumber"
        val values = ContentValues().apply {
            put("round_id", roundId)
            put("session_id", safeSession)
            put("round_number", roundNumber)
            put("timestamp_ms", timestampMs)
            put("left_card", leftCard)
            put("right_card", rightCard)
            put("winner", winner)
            put("raw_history", rawHistory)
            put("confidence", confidence.coerceIn(0f, 1f).toDouble())
        }
        return writableDatabase.insertWithOnConflict(
            TABLE_ROUNDS,
            null,
            values,
            SQLiteDatabase.CONFLICT_IGNORE
        ) != -1L
    }

    fun summary(sessionId: String? = null): RoundAnalyticsSummary {
        val counts = linkedMapOf("DRAGON" to 0, "TIGER" to 0, "TIE" to 0)
        val selection = if (sessionId.isNullOrBlank()) null else "session_id = ?"
        val args = if (selection == null) null else arrayOf(sessionId)
        readableDatabase.query(
            TABLE_ROUNDS,
            arrayOf("winner", "COUNT(*) AS total"),
            selection,
            args,
            "winner",
            null,
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val winner = cursor.getString(0)
                if (counts.containsKey(winner)) counts[winner] = cursor.getInt(1)
            }
        }
        val total = counts.values.sum()
        val percentages = counts.mapValues { (_, count) ->
            if (total == 0) 0.0 else count * 100.0 / total
        }
        return RoundAnalyticsSummary(total, counts, percentages)
    }

    /** Writes all recorded rows as RFC-4180-style escaped CSV to the supplied file. */
    @Synchronized
    fun exportCsv(destination: File, sessionId: String? = null): File {
        destination.parentFile?.mkdirs()
        val selection = if (sessionId.isNullOrBlank()) null else "session_id = ?"
        val args = if (selection == null) null else arrayOf(sessionId)
        val columns = arrayOf(
            "timestamp_ms", "round_id", "session_id", "round_number",
            "left_card", "right_card", "winner", "raw_history", "confidence"
        )
        readableDatabase.query(
            TABLE_ROUNDS, columns, selection, args, null, null, "timestamp_ms ASC"
        ).use { cursor ->
            FileOutputStream(destination).bufferedWriter(Charsets.UTF_8).use { writer ->
                writer.appendLine(columns.joinToString(","))
                while (cursor.moveToNext()) {
                    val row = columns.indices.map { index ->
                        if (cursor.isNull(index)) "" else cursor.getString(index)
                    }
                    writer.appendLine(row.joinToString(",") { csv(it) })
                }
            }
        }
        return destination
    }

    private fun csv(value: String): String =
        "\"" + value.replace("\"", "\"\"").replace("\r", " ").replace("\n", " ") + "\""

    companion object {
        private const val DATABASE_NAME = "screen_round_analytics.db"
        private const val DATABASE_VERSION = 1
        private const val TABLE_ROUNDS = "observed_rounds"
    }
}

data class RoundAnalyticsSummary(
    val totalRounds: Int,
    val outcomeCounts: Map<String, Int>,
    val outcomePercentages: Map<String, Double>
)
