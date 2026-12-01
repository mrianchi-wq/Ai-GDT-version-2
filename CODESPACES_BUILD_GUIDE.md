# AI GDT — Android APK Build Guide for GitHub Codespaces

This guide provides simple, step-by-step instructions to build the installable **AI GDT Android Companion APK** (`app-debug.apk`) using **GitHub Codespaces**.

---

## Prerequisites
* A GitHub account (free).
* No local installation of Android Studio or Java is required on your personal computer; everything compiles in GitHub's cloud environment.

---

## Step 1: Push Your Project to a GitHub Repository

If you haven't yet connected this project to GitHub:

1. Create a new empty repository on [GitHub.com](https://github.com/new) named `ai-gdt`.
2. In your terminal / workspace, initialize Git and push the code:
   ```bash
   git init
   git add .
   git commit -m "feat: AI GDT core analysis engine and native Android companion"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/ai-gdt.git
   git push -u origin main
   ```

---

## Step 2: Open in GitHub Codespaces

1. Navigate to your repository on GitHub (`https://github.com/<YOUR-USERNAME>/ai-gdt`).
2. Click the green **Code** button at the top right of the file list.
3. Select the **Codespaces** tab.
4. Click **Create codespace on main**.
5. GitHub will automatically detect the `.devcontainer` configuration, launch an Ubuntu cloud container, and configure:
   * **OpenJDK 17**
   * **Android SDK 34 & Build-Tools 34.0.0**
   * **Node.js 20 & Dependencies**

*(The first time Codespaces sets up this environment, it will take 2–3 minutes to pull the container and configure the Android SDK).*

---

## Step 3: Build the Android Debug APK

Once the Codespaces terminal is open:

1. Run the one-click build script:
   ```bash
   ./android/build-apk.sh
   ```
   *(Or navigate into `/android` and run `./gradlew :app:assembleDebug`)*

2. Gradle will download the dependencies, compile the Kotlin source code, package the Android resources, and assemble the debug APK.

3. When compilation finishes, the build script will report:
   ```
   BUILD COMPLETED SUCCESSFULLY!
   Installable APK created at:
   android/app/build/outputs/apk/debug/app-debug.apk
   ```

---

## Step 4: Download the APK File

1. In the VS Code file explorer on the left side of Codespaces, navigate to:
   `android` → `app` → `build` → `outputs` → `apk` → `debug`
2. Right-click on **`app-debug.apk`** and select **Download...**.
3. Transfer the downloaded `.apk` file to your Android phone or tablet (running Android 8.0+ / API 26+) via USB, Google Drive, or email.

---

## Step 5: Install & Permissions on Android

1. Open the `.apk` on your Android device and tap **Install** (allow "Install unknown apps" from your browser/file manager if prompted).
2. Launch **AI GDT Companion**.
3. Follow the transparent in-app prompts:
   * **Overlay Permission**: Allows the compact 20% floating analysis panel to display over your game.
   * **Observation Permission**: Standard Android MediaProjection dialog to observe screen outcomes without interfering with or automating game controls.
