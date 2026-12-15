# AETHER Android Native System Overlay Companion

Web browsers and PWAs cannot natively render floating windows on top of other Android apps for OS security reasons. To run AETHER Floating AI Core (ATLAS) and AERIS Hologram (AIRA) over other Android apps:

1. Create a new Android Studio (API 29+) Kotlin project with `minSdk = 26`.
2. Copy `AndroidManifest.xml`, `OverlayPermissionActivity.kt`, and `AetherOverlayService.kt` from this directory into your Android module.
3. Replace `https://YOUR_AETHER_APP_URL` in `AetherOverlayService.kt` with your deployed AETHER application URL.
4. Build and install on Android; approve **Display over other apps** (`SYSTEM_ALERT_WINDOW`) inside `OverlayPermissionActivity`.
