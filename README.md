# My Finance™ (Hesabat-apk)

Cash book, customer credit ledger and debts for small shops and repair technicians.
Android app (WebView + a little Java) and a Windows build (Electron). Data is stored on the device;
optional sync goes through a hidden app folder in the user's own Google Drive.

## Layout
| Path | What it is |
| --- | --- |
| `emin/assets/` | The app itself: `index.html`, `app.js` (UI), `calc.js` (all money logic and sync merge), `i18n.js` (az/ru/tr/en) |
| `emin/src/com/emin/myfinance/` | Android side: `MainActivity` (WebView bridge), Google Drive sync, reminders, widget, updater |
| `emin/tests/calc.test.js` | Tests for `calc.js`. CI refuses to build if one fails |
| `pc/` | Windows bridge (Electron). Reuses `emin/assets` |
| `tools/Sign.java` | APK signer used by CI |
| `privacy.html`, `docs/index.html` | Privacy policy (the two files are identical copies) |

## Run the tests
```
node emin/tests/calc.test.js
```

## Releasing
1. Raise `versionCode` and `versionName` in `emin/AndroidManifest.xml` (and `APP_VERSION` in `emin/assets/app.js`).
2. Start the commit message with `My Finance™ <version>` and list changes as `- ...` lines (shown in the in-app update dialog).
3. Push to `main`. GitHub Actions runs the tests, builds and signs the APK, and publishes release `r<versionCode>`.

If `versionCode` was not raised, CI skips the build and prints a warning annotation instead of failing.

Secrets (`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `GOOGLE_DESKTOP_ID`, `GOOGLE_DESKTOP_SECRET`) live only in GitHub Actions secrets.
