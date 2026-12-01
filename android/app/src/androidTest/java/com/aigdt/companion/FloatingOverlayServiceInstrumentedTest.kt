package com.aigdt.companion

import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class FloatingOverlayServiceInstrumentedTest {

    @Test
    fun triggerButtonKeepsTwentyPercentOverlayVisibleAfterSwitchingApps() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val device = UiDevice.getInstance(instrumentation)

        // Test-only permission grant; a real user grants this through Android Settings.
        device.executeShellCommand(
            "appops set ${context.packageName} SYSTEM_ALERT_WINDOW allow"
        )

        ActivityScenario.launch(MainActivity::class.java).use {
            val trigger = device.findObject(By.textContains("Launch Movable Floating Overlay"))
            assertTrue(
                "The AI GDT floating-overlay trigger button is not visible.",
                trigger.waitForExists(8_000L)
            )
            trigger.click()

            val overlayHeader = device.findObject(By.text("AI GDT COMPANION"))
            assertTrue(
                "Tapping the AI GDT trigger did not display the floating panel.",
                overlayHeader.waitForExists(8_000L)
            )

            assertTrue(
                "Overlay service did not mark the panel as visible.",
                com.aigdt.companion.service.ObservationForegroundService
                    .observationState.value.isOverlayShowing
            )

            // Switch away from AI GDT as a player would when opening the game.
            device.pressHome()
            SystemClock.sleep(1_000L)

            assertTrue(
                "The 20% floating panel disappeared after switching to another app.",
                overlayHeader.waitForExists(5_000L)
            )
            assertTrue(
                "Overlay service stopped when AI GDT moved to the background.",
                com.aigdt.companion.service.ObservationForegroundService
                    .observationState.value.isOverlayShowing
            )
        }
    }
}
