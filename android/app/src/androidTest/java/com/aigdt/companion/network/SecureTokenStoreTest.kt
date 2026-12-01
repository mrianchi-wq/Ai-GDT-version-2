package com.aigdt.companion.network

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SecureTokenStoreTest {

    @Test
    fun migratesLegacyCredentialsIntoKeystoreEncryptedStorage() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.getSharedPreferences("ai_gdt_backend_auth_secure", Context.MODE_PRIVATE)
            .edit().clear().commit()
        context.getSharedPreferences("ai_gdt_backend_auth", Context.MODE_PRIVATE)
            .edit()
            .putString("backend_session_token", "test-only-legacy-bearer-token")
            .putString("backend_session_id", "test-only-session-id")
            .commit()

        val store = SecureTokenStore(context)

        assertEquals("test-only-legacy-bearer-token", store.readToken())
        assertEquals("test-only-session-id", store.readSessionId())

        val encrypted = context.getSharedPreferences(
            "ai_gdt_backend_auth_secure",
            Context.MODE_PRIVATE
        )
        assertNotEquals("test-only-legacy-bearer-token", encrypted.getString("backend_session_token", null))
        assertNotEquals("test-only-session-id", encrypted.getString("backend_session_id", null))

        val legacy = context.getSharedPreferences("ai_gdt_backend_auth", Context.MODE_PRIVATE)
        assertFalse(legacy.contains("backend_session_token"))
        assertFalse(legacy.contains("backend_session_id"))

        val reopenedStore = SecureTokenStore(context)
        assertEquals("test-only-legacy-bearer-token", reopenedStore.readToken())
        assertEquals("test-only-session-id", reopenedStore.readSessionId())

        reopenedStore.clearAll()
        assertEquals(null, reopenedStore.readToken())
        assertEquals(null, reopenedStore.readSessionId())
    }
}
