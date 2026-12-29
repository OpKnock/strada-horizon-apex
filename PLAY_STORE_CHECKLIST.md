# Google Play Android Release Checklist — Strada Horizon: Apex Edition

## 1. Install Capacitor & Add Android Platform
```bash
npm install @capacitor/core @capacitor/app @capacitor/status-bar @capacitor/haptics
npm install -D @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
```

## 2. Configure `android/variables.gradle` (Android 16 / 16 KB Page Compliance)
```gradle
ext {
    minSdkVersion = 26
    compileSdkVersion = 36
    targetSdkVersion = 36
    androidxActivityVersion = '1.10.1'
    androidxAppCompatVersion = '1.7.0'
    androidxWebkitVersion = '1.12.1'
}
```
Verify **Android Gradle Plugin (AGP) `>= 8.5.1`** in `android/build.gradle`:
```gradle
classpath 'com.android.tools.build:gradle:8.5.2'
```
*(AGP 8.5.1+ automatically aligns native `.so` libraries to 16 KB ELF page boundaries required by Google Play.)*

## 3. Configure `android/app/src/main/AndroidManifest.xml`
Inside `<activity android:name=".MainActivity" ...>`:
```xml
android:screenOrientation="sensorLandscape"
android:hardwareAccelerated="true"
android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
android:exported="true"
```
Ensure WebGL2 hardware rendering is declared in `<manifest>`:
```xml
<uses-feature android:glEsVersion="0x00030000" android:required="true" />
```

## 4. Configure Release Signing in `android/app/build.gradle`
Generate an upload keystore (keep out of git!):
```bash
keytool -genkey -v -keystore strada-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias strada-apex
```
Reference via `key.properties` or environment variables inside `signingConfigs { release { ... } }` and set `minifyEnabled true` + `shrinkResources true` for release builds.

## 5. Build Signed `.aab` Bundle for Play Console
```bash
cd android
./gradlew clean bundleRelease
```
Output bundle: `android/app/build/outputs/bundle/release/app-release.aab`

## 6. Pre-Upload Verification Checklist
- [ ] Tested landscape edge-to-edge safe areas (`env(safe-area-inset-*)`) on punch-hole & gesture-bar devices
- [ ] Verified portrait **Rotate Device to Landscape** gate pauses audio & physics
- [ ] Verified home button / lock screen suspends `AudioContext` and stops all input immediately
- [ ] Verified hardware **Back** button toggles Pause / closes Setup / prompts exit confirmation on start screen
- [ ] Verified **Touch / Keyboard / Gamepad** selector works cleanly on device
- [ ] Verified `allowMixedContent: false` & zero cleartext HTTP traffic in `capacitor.config.ts`
- [ ] Replaced placeholder app icon & splash screen via `@capacitor/assets` (`1024x1024` master icon + adaptive foreground/background)
- [ ] Completed Google Play **Data Safety** form (no personal data transmitted; local save only via `localStorage`)
