package com.aigdt.companion.network

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Stores backend bearer credentials encrypted with an AES-256 key held by
 * Android Keystore. Plaintext legacy preferences are migrated and cleared.
 *
 * This protects credentials at rest; it does not protect a compromised,
 * rooted device while the application process is actively using a token.
 */
internal class SecureTokenStore(context: Context) {
    private val appContext = context.applicationContext
    private val encryptedPreferences = appContext.getSharedPreferences(SECURE_PREFS, Context.MODE_PRIVATE)

    init {
        migrateLegacyPreferences()
    }

    @Synchronized
    fun readToken(): String? = readEncrypted(KEY_TOKEN)

    @Synchronized
    fun readSessionId(): String? = readEncrypted(KEY_SESSION_ID)

    @Synchronized
    fun readRole(): String? = readEncrypted(KEY_ROLE)

    @Synchronized
    fun writeToken(value: String) = writeEncrypted(KEY_TOKEN, value)

    @Synchronized
    fun writeSessionId(value: String) = writeEncrypted(KEY_SESSION_ID, value)

    @Synchronized
    fun writeRole(value: String) = writeEncrypted(KEY_ROLE, value)

    @Synchronized
    fun clearSessionId() {
        encryptedPreferences.edit().remove(KEY_SESSION_ID).commit()
    }

    @Synchronized
    fun clearAll() {
        encryptedPreferences.edit().clear().commit()
    }

    private fun migrateLegacyPreferences() {
        val legacy = appContext.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
        try {
            val legacyToken = legacy.getString(KEY_TOKEN, null)
            val legacySessionId = legacy.getString(KEY_SESSION_ID, null)

            if (!legacyToken.isNullOrBlank() && readToken().isNullOrBlank()) {
                writeToken(legacyToken)
            }
            if (!legacySessionId.isNullOrBlank() && readSessionId().isNullOrBlank()) {
                writeSessionId(legacySessionId)
            }
        } catch (_: Exception) {
            // Fail closed: an unreadable legacy credential is not retained.
            clearAll()
        } finally {
            legacy.edit().clear().commit()
        }
    }

    private fun readEncrypted(key: String): String? {
        val encoded = encryptedPreferences.getString(key, null) ?: return null
        return try {
            decrypt(encoded)
        } catch (_: Exception) {
            // Corrupt ciphertext or an invalidated Keystore key must never
            // fall back to plaintext or be treated as an authenticated token.
            clearAll()
            deleteKeystoreKey()
            null
        }
    }

    private fun writeEncrypted(key: String, value: String) {
        val encoded = encrypt(value)
        check(encryptedPreferences.edit().putString(key, encoded).commit()) {
            "Unable to persist encrypted authentication data"
        }
    }

    private fun encrypt(value: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val ciphertext = cipher.doFinal(value.toByteArray(StandardCharsets.UTF_8))
        val combined = cipher.iv + ciphertext
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decrypt(encoded: String): String {
        val combined = Base64.decode(encoded, Base64.NO_WRAP)
        require(combined.size > GCM_IV_LENGTH + GCM_TAG_LENGTH_BYTES) { "Invalid encrypted credential" }
        val iv = combined.copyOfRange(0, GCM_IV_LENGTH)
        val ciphertext = combined.copyOfRange(GCM_IV_LENGTH, combined.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        return String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8)
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    private fun deleteKeystoreKey() {
        try {
            KeyStore.getInstance(ANDROID_KEYSTORE).apply {
                load(null)
                deleteEntry(KEY_ALIAS)
            }
        } catch (_: Exception) {
            // A subsequent read remains unauthenticated and can fetch a new guest token.
        }
    }

    private companion object {
        const val SECURE_PREFS = "ai_gdt_backend_auth_secure"
        const val LEGACY_PREFS = "ai_gdt_backend_auth"
        const val KEY_TOKEN = "backend_session_token"
        const val KEY_SESSION_ID = "backend_session_id"
        const val KEY_ROLE = "backend_user_role"
        const val KEY_ALIAS = "ai_gdt_backend_auth_aes_v1"
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val GCM_IV_LENGTH = 12
        const val GCM_TAG_LENGTH_BITS = 128
        const val GCM_TAG_LENGTH_BYTES = GCM_TAG_LENGTH_BITS / 8
    }
}
