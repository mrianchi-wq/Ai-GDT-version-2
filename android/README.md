# AI GDT — Native Android Observation Companion

The AI GDT Native Android Companion is an independent observation application built for Android 8.0+ (API 26 and later; target SDK API 36). It seamlessly bridges screen observation with the AI GDT statistical and mathematical analysis engine.

## App identity and distribution\n\n- Launcher name: **AI GDT**.\n- Product subtitle: **Dragon vs Tiger Analysis**.\n- Launcher emblem: opposing blue Dragon and gold Tiger profiles on an obsidian background.\n- Package identity remains `com.aigdt.companion`; do not change it for updates.\n\n## Core Architecture

```
/android
├── app
│   ├── build.gradle.kts
│   └── src/main
│       ├── AndroidManifest.xml
│       ├── java/com/aigdt/companion
│       │   ├── AiGdtApplication.kt
│       │   ├── MainActivity.kt
│       │   ├── model/Models.kt
│       │   ├── network/AiGdtDataEngineClient.kt
│       │   ├── overlay/FloatingOverlayService.kt
│       │   ├── recognition/ResultRecognitionEngine.kt
│       │   └── service/ObservationForegroundService.kt
│       └── res
│           ├── layout/layout_floating_companion.xml
│           └── values
│               ├── strings.xml
│               └── themes.xml
├── build.gradle.kts
└── settings.gradle.kts
```

## Security & Ethics Constitution
1. **Explicit Permissions Only**: Relies strictly on standard Android `MediaProjection` and `SYSTEM_ALERT_WINDOW` permissions requested directly from the user.
2. **Visible Observation**: Screen capture requires an active foreground service notification (`Observation ON`).
3. **No Automation**: Never injects input events, taps, clicks, or automated bets.
4. **No Private Data Access**: Only examines user-designated visible screen pixels; never reads keystrokes, passwords, clipboard, or SMS.
5. **No 100% Guarantees**: Outputs purely neutral statistical observations to the analytical suite. If optical recognition confidence is low, outputs `INSUFFICIENT DATA` and allows manual entry.
