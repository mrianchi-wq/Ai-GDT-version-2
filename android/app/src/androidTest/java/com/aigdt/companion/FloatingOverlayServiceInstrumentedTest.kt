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

            val overlayRootSelector = By.res(context.packageName, "ll_overlay_root")
            assertTrue(
                "Tapping the AI GDT trigger did not display the floating panel.",
                device.wait(Until.hasObject(overlayRootSelector), 8_000L)
            )
            val overlayBounds = device.findObject(overlayRootSelector).visibleBounds
            val screenArea = device.displayWidth.toLong() * device.displayHeight.toLong()
            val overlayArea = overlayBounds.width().toLong() * overlayBounds.height().toLong()
            val screenCoverage = overlayArea.toDouble() / screenArea.toDouble()
            assertTrue(
                "Floating panel should occupy approximately 20% of the screen; measured ${(screenCoverage * 100).toInt()}%.",
                screenCoverage in 0.15..0.27
            )

            assertTrue(
                "Overlay service did not mark the panel as visible.",
                com.aigdt.companion.service.ObservationForegroundService
                    .observationState.value.isOverlayShowing
            )

            // Launch Android Settings as a second foreground app to verify that the
            // system overlay remains above an app other than AI GDT.
            device.executeShellCommand("am start -a android.settings.SETTINGS")
            SystemClock.sleep(1_500L)

            assertTrue(
                "The 20% floating panel disappeared after switching to another app.",
                device.wait(Until.hasObject(overlayRootSelector), 5_000L)
            )
            assertTrue(
                "Overlay service stopped when AI GDT moved to the background.",
                com.aigdt.companion.service.ObservationForegroundService
                    .observationState.value.isOverlayShowing
            )
        }
    }
}
