# Developer Summary - TrACE.AI Build Process

This file documents the specific steps taken to successfully generate the standalone debug APK, including environment choices and code modifications.

> **See also:** Section 5 onward documents the July 2026 work: the camera
> "Saving failed" fix, the silent submit-button fix, and the full
> Firebase → Supabase backend migration (mobile + web).

---

## 1. What was Done

### A. Standalone Asset Bundling
The project was bundled so it can run without being connected to a development server. 
*   **Action**: Executed the `react-native bundle` command to bake the JavaScript code into the Android assets folder.
*   **Result**: The APK is now fully self-contained and shareable.

### B. Dependency Fix: `android-image-cropper`
The library `com.theartofdev.edmodo:android-image-cropper:2.8.0` was missing because JCenter is offline.
*   **Fix**: Created a local Maven repository in `android/app/libs` and manually downloaded the necessary `.aar` and `.pom` files.
*   **Result**: The build can now resolve this dependency locally.

### C. Patching `react-native-gesture-handler`
A Kotlin compilation error was occurring in the library due to stricter nullability checks.
*   **Fix**: Added a non-null assertion (`!!`) to the `context` variable in `PanGestureHandler.kt`.

### D. Fix: "Invalid Package" (Duplicate Resources)
The initial APK was failing to install on some devices because of resource conflicts.
*   **Cause**: Manual bundling into `src/main/res` overlapped with Gradle's build process.
*   **Fix**: Cleaned out manually generated drawable and raw resource folders and rerouted the bundle to the build directory.
*   **Result**: The APK package is now clean and verifiable by the Android installer.

---

## 2. What was Removed & Why

### `ReactNativeFlipper.java`
*   **Why**: Your `build.gradle` had Flipper dependencies commented out, but this Java file was still in the source code. It was causing **26 compilation errors** because it could not find its required libraries.
*   **Impact**: Flipper is only a specialized debugging tool. Removing it allows the app to build successfully without affecting any user-facing features or standard console debugging.

---

## 3. Environment Choice: JDK 11 vs JDK 8

While the task instructions suggested JDK 8, I used **JDK 11** for this build. Here is why:
1.  **Build Tool Compatibility**: The project uses **Android Build Tools 33.0.2**. Modern Android build tools often crash on JDK 8 with "Unsupported class file major version" errors.
2.  **SDK Support**: JDK 11 is the recommended "sweet spot" for React Native 0.64.3 when using newer Android SDKs (API 33). It provides better stability for the internal compilation tools (AAPT2 and Dexing).
3.  **Stability**: JDK 11 resolved several environment crashes that occurred when I initially attempted to build with the system's default Java version.

---

## 4. Final APK
The verified APK is located at:
`android/app/build/outputs/apk/debug/app-debug.apk`

---

# July 2026 Update — Bug Fixes & Supabase Migration

Everything below was done on 2026-07-14 (with groundwork from 2026-07-13 builds).

## 5. Fix: "Saving failed. Something went wrong while processing the photo."

**Symptom:** After taking a photo, the app no longer got stuck on "Saving..."
(fixed earlier), but always showed the "Saving failed" alert and never reached
the catch data input screen.

**Root cause:** The project ships two ONNX models in `assets/onnxmodel/`:

| Model | Input tensor | Output tensor |
|---|---|---|
| `fish_yolov5s_320.onnx` (old) | `Input` | `Output` |
| `fish_yolov5s_320_new.onnx` (current) | `images` | `output0` |

`TakePicture.screen.js` hardcoded the **old** names (`feeds = { Input: ... }`,
`pred.Output.data`) while loading the **new** model. `session.run()` threw at
inference time (the model itself loaded fine, which is why there was no
"Model not ready" alert), and the generic catch block turned that into the
"Saving failed" message.

**Fix (`src/features/CatchDataInput/screens/TakePicture.screen.js`):** resolve
tensor names from the loaded session instead of hardcoding:
```js
const inputName = session.inputNames[0];   // works with both models
const outputName = session.outputNames[0];
```
The new model's output shape `[1, 6300, 10]` matches what `post_process()`
expects (stride 10: 4 bbox + 1 confidence + 5 class scores), so no other
changes were needed.

## 6. Fix: SUBMIT button did nothing / "catchData.json not found!"

**Symptom:** On the catch data input screen, pressing SUBMIT gave no feedback,
and the View Catch Data tab said `catchData.json not found!`.

**Root cause:** In `CatchDataInput.screen.js`, an old commented-out line had
been split mid-word, leaving live code:
```js
// const asset = await MediaLibrary.createA
ssetAsync(imageURI);   // <-- this half was LIVE and threw ReferenceError
```
`handleSubmit` crashed on its first line — before writing `catchData.json` —
and the catch block only logged to console, so the button appeared dead.

**Fixes:**
- Restored the comment, removing the stray `ssetAsync(imageURI);` line.
- Replaced `<TextInputByCatch>` (a component that does not exist anywhere)
  with `<CatchDataTextInput>` in both `CatchDataInput.screen.js` and
  `CatchDataEdit.screen.js` — it crashed the screen when "Others" was selected
  as species.
- Added a "Saving failed" toast to the submit catch block so future errors are
  visible instead of silent.

## 7. Firebase → Supabase Backend Migration

**Why:** Uploads failed with *"Upload Error: Firebase Storage: Quota for
bucket 'fishappproj.appspot.com' exceeded"*. The Firebase free plan was
exhausted; the team decided to migrate both the mobile and web apps to
Supabase instead of paying for Firebase.

**New backend:** Supabase project `https://ttezmftwqozzotjrnkee.supabase.co`
(account hi.info@cawilai.co). Postgres tables `profiles`, `fishers`,
`catches`, `email_access`, `contact_us`; public storage bucket `catch-photos`;
row-level security = authenticated-only (an improvement — the old Firebase
Realtime Database was fully public read/write).

### Mobile app changes (this repo)

No new npm dependencies — the old Expo 44 / RN 0.64 dependency tree is too
fragile for the Supabase SDK, and the app only needs three network calls,
done with plain `fetch` + `expo-file-system`:

| File | Change |
|---|---|
| `src/config/supabase.config.js` (new) | Project URL + anon key + bucket name. Replaces the deleted `firebase.config.js`. |
| `src/services/authentication/FirebaseAuthentication.service.js` | `loginRequest` now POSTs to Supabase Auth (`/auth/v1/token?grant_type=password`). Same QR-provided email/password. |
| `src/services/authentication/FirebaseAuthentication.context.js` | Holds the Supabase session; removed a render-time `onAuthStateChanged` listener-leak bug. Exported API unchanged, so login screen & navigation needed zero changes. |
| `src/features/CatchDataUpload/screens/CatchDataUpload.screen.js` | Photo upload via `FileSystem.uploadAsync` straight from the `file://` URI (avoids RN 0.64 Blob bugs) to `catch-photos/latestCatch/{id}.jpg`; catch record inserted into the `catches` table and **awaited before deleting the local copy** (old code fire-and-forgot the DB write — a data-loss risk). HTTP 409s are treated as "already uploaded" so retries after partial failures are safe. |

**Critical design point:** `casaUid` is taken from the **login session**
(`firebaseUser.user.id`), *not* from the QR code. Old printed QR codes embed
pre-migration Firebase UIDs which no longer exist; the credentials inside them
still work, so old QRs keep working. Verified with a real pre-migration QR.

### Issues hit during migration (and their resolutions)

1. **Web build: `'PostgrestClient' is not exported`** — the latest
   @supabase/supabase-js is incompatible with the web app's webpack 4.
   → pinned to `@supabase/supabase-js@2.39.8`. Do not upgrade without
   upgrading the bundler.
2. **Photo upload failed (400 / "violates row-level security")** — Supabase's
   storage *overwrite* mode (`x-upsert: true`) is rejected under the standard
   insert/update policies. → removed the flag; plain uploads work, and 409
   (already exists) is treated as success on retry.
3. **Old photo migration blocked** — Firebase returns HTTP **402** on every
   download; the bucket is fully quota-locked. The 2,248 migrated catch
   records keep their old Firebase URLs (currently broken images).
   `migrate-photos.js` is re-runnable if the quota resets or the plan is
   temporarily upgraded.
4. **2 of 31 users could not be migrated** (see
   `OJT/supabase-migration/migration-report.json`): one has no valid password
   stored, one is a duplicate email registered twice in Firebase. They need
   manual recreation; 21 fishers / 3 catches belong to them.

### Data migration results (2026-07-14)

| Item | Migrated |
|---|---|
| User accounts (same email + password) | 29 / 31 |
| Fishers (push keys preserved → old QRs valid) | 421 / 442 |
| Catch records (ids preserved) | 2,248 / 2,251 |
| Email access grants | 3 / 3 valid |
| Catch photos | 0 (Firebase quota-locked, see above) |

Migration tooling lives in `C:\Users\Administrator\Desktop\OJT\supabase-migration\`
(`setup.sql`, `export-rtdb.js`, `migrate.js`, `migrate-photos.js`, reports).

## 8. Build Notes (current)

- **Release build** requires the OpenSSL legacy provider on modern Node:
  ```powershell
  $env:NODE_OPTIONS = "--openssl-legacy-provider"
  cd android; .\gradlew.bat assembleRelease
  ```
  Without it, Metro dies with `ERR_OSSL_EVP_UNSUPPORTED`.
- Release APK: `android/app/build/outputs/apk/release/app-release.apk`
  (~196 MB; includes the bundled JS + ONNX model, no Metro needed).
- The `firebase` npm package is still in `package.json` but unused — removing
  it requires a risky reinstall of the old dependency tree, deferred on purpose.

## 9. Security Debt (future work, known + accepted for now)

- User passwords are stored in **plaintext** in the `profiles` table and
  inside fisher QR codes (inherited from the Firebase design; required for
  the current QR login flow).
- Row-level security is permissive (any authenticated user can read all rows).
- The web app license key is hardcoded client-side (`License.js`).
- The Supabase account password was shared in plaintext during development —
  rotate it.

## 10. End-to-End Verification (2026-07-14, all passed)

1. Migrated user logs into the web app with their old Firebase password ✔
2. Old pre-migration fisher QR logs into the mobile app ✔
3. Catch captured on emulator → uploaded photo in `catch-photos` bucket,
   record in `catches` table ✔ ("Catch item uploaded!")
4. Catch appears in web New Seafood Catch + Seafood Catch history ✔
5. Anonymous API access is blocked by RLS ✔
