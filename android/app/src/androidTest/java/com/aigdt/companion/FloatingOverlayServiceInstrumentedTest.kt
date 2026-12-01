package com.aigdt.companion

import android.content.Intent
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import com.aigdt.companion.overlay.FloatingOverlayService
import com.aigdt.companion.service.ObservationForegroundService
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class FloatingOverlayServiceInstrumentedTest {

    @Test
    fun overlayWindowRemainsAttachedAfterSwitchingToAnotherApp() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val serviceIntent = Intent(context, FloatingOverlayService::class.java)

        ActivityScenario.launch(MainActivity::class.java).use {
            try {
                ContextCompat.startForegroundService(context, serviceIntent)

                val attachDeadline = SystemClock.uptimeMillis() + 8_000L
                while (
                    !ObservationForegroundService.observationState.value.isOverlayShowing &&
                    SystemClock.uptimeMillis() < attachDeadline
                ) {
                    SystemClock.sleep(100L)
                }

                assertTrue(
                    "Floating overlay service did not attach its window.",
                    ObservationForegroundService.observationState.value.isOverlayShowing
                )

                // Leave AI GDT in the background and verify the system still owns
                // an APPLICATION_OVERLAY window for this package.
                UiDevice.getInstance(instrumentation).pressHome()
                SystemClock.sleep(1_000L)

                val windowDump = UiDevice.getInstance(instrumentation)
                    .executeShellCommand("dumpsys window windows")
                assertTrue(
                    "No application overlay window was found after switching apps.",
                    windowDump.contains("com.aigdt.companion") &&
                        windowDump.contains("APPLICATION_OVERLAY")
                )
                assertTrue(
                    "Overlay service stopped when AI GDT left the foreground.",
                    ObservationForegroundService.observationState.value.isOverlayShowing
                )
            } finally {
                context.stopService(serviceIntent)
            }
        }
    }
}
