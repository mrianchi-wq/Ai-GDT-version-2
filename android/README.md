# AI GDT — Native Android Observation Companion

The AI GDT Native Android Companion is an independent observation application built for Android 8.0+ (minimum API 26; target API 36). It seamlessly bridges screen observation with the AI GDT statistical and mathematical analysis engine.

## Core Architecture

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

## Production Connection and Release

- Release builds reject cleartext HTTP. Configure the deployed AI GDT backend using the Settings screen with an HTTPS URL.
- Emulator HTTP access to `10.0.2.2:3000` is enabled only in debug builds.
- Backend URL and session selection are saved in private app preferences on the device.
- Screen observation requests the Android notification permission before opening the MediaProjection consent screen. The system capture prompt remains mandatory.
- The app does not place bets, click game controls, read passwords, or bypass Android permissions.
- See [RELEASE_SIGNING.md](RELEASE_SIGNING.md) for owner-controlled keystore creation and signed APK/AAB generation. No signing keys are stored in this repository.
