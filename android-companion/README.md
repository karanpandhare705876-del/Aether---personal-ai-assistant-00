# AETHER Android Companion & APK Integration Guide

This directory contains the native Android overlay companion (`AetherOverlayService.kt`, `OverlayPermissionActivity.kt`, `AndroidManifest.xml`), and AETHER's web frontend also supports standalone Android APK bundling via **Capacitor** or **Android WebView**.

## Option 1: Standalone Android APK (Capacitor / WebView Wrapper)
Because the Universal Web Search & Research Engine runs safely on the Express/Node backend (protecting against CORS limits and SSRF on target devices), point your APK build to your deployed AETHER backend URL:

1. Deploy the Node backend (`npm run build && npm start`) to HTTPS (Render, Railway, Fly.io, Cloud Run, or VPS).
2. Add your Capacitor/APK origins to backend `.env` if custom (Capacitor defaults `capacitor://localhost` and `http://localhost` are pre-enabled):
   ```env
   ALLOWED_ORIGINS=https://your-aether-host.example.com
   ```
3. Build the frontend bundle pointing at your backend URL:
   ```bash
   VITE_API_BASE_URL=https://your-aether-host.example.com npm run build
   ```
4. Initialize or sync Capacitor (`webDir: "dist"`), then build your APK in Android Studio (`Build > Build APK(s)`).

## Option 2: Native System Overlay Companion (Kotlin)
Web browsers and PWAs cannot natively render floating windows on top of other Android apps for OS security reasons. To run AETHER / AERIS as a floating window over other Android apps:

1. Create an Android Studio Kotlin project with `minSdk = 26`.
2. Copy `AndroidManifest.xml`, `OverlayPermissionActivity.kt`, and `AetherOverlayService.kt` into your Android module.
3. Replace `https://YOUR_AETHER_APP_URL` in `AetherOverlayService.kt` with your deployed AETHER HTTPS URL.
4. Build and install the APK on Android, then approve **Display over other apps** (`SYSTEM_ALERT_WINDOW`) inside `OverlayPermissionActivity`.
