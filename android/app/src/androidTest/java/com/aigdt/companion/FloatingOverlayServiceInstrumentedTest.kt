package com.aigdt.companion

import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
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
            val triggerSelector = By.textContains("Launch Movable Floating Overlay")
            assertTrue(
                "The AI GDT floating-overlay trigger button is not visible.",
                device.wait(Until.hasObject(triggerSelector), 8_000L)
            )
            device.findObject(triggerSelector).click()

            val overlayHeaderSelector = By.text("AI GDT COMPANION")
            assertTrue(
                "Tapping the AI GDT trigger did not display the floating panel.",
                device.wait(Until.hasObject(overlayHeaderSelector), 8_000L)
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
                device.wait(Until.hasObject(overlayHeaderSelector), 5_000L)
            )
            assertTrue(
                "Overlay service stopped when AI GDT moved to the background.",
                com.aigdt.companion.service.ObservationForegroundService
                    .observationState.value.isOverlayShowing
            )
        }
    }
}
