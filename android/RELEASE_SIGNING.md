# AI GDT Android release signing

The repository intentionally contains **no signing keystore or passwords**. The release signing key must be created and controlled by the app owner, backed up securely offline, and never committed to Git or shared in chat.

## Create the upload/release keystore

On a trusted computer with JDK 17 installed, run:

```bash
keytool -genkeypair -v \
  -keystore ai-gdt-upload-key.jks \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -alias ai-gdt-upload
```

Keep the keystore and its passwords in a secure password manager and encrypted offline backup. Do not email or commit them. Losing the key may prevent future updates, depending on the Play App Signing setup.

## Build signed APK and Play App Bundle

Set these environment variables in your local build environment (never in source files):

- `AI_GDT_RELEASE_STORE_FILE`: absolute path to the keystore file
- `AI_GDT_RELEASE_STORE_PASSWORD`: keystore password
- `AI_GDT_RELEASE_KEY_ALIAS`: alias selected during key creation
- `AI_GDT_RELEASE_KEY_PASSWORD`: key password

Then run:

```bash
cd android
bash build-release.sh
```

Outputs:
- `app/build/outputs/apk/release/app-release.apk`
- `app/build/outputs/bundle/release/app-release.aab`

A build without the four signing variables is not a launch-ready release. Do not distribute an unsigned release artifact or a debug APK as the production build.

## Google Play

New Google Play apps and updates must target Android 16 (API 36) or higher from 31 August 2026. The current project targets API 36. Play distribution uses the signed Android App Bundle; direct APK distribution still requires a signed release APK. Complete Play Console declarations, privacy policy, Data safety form, app access instructions, content rating, and policy review before submission.
