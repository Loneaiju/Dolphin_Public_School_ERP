# Build the Android APK with GitHub Actions

This project includes `.github/workflows/build-android-apk.yml`.

## Before the first build

1. Push this project to GitHub.
2. Open the repository on GitHub.
3. Go to **Settings → Secrets and variables → Actions → Variables**.
4. Create a repository variable named `APP_URL`.
5. Set its value to your live HTTPS Render URL, for example:
   `https://ledger-school-erp.onrender.com`

## Run the build

1. Open the repository's **Actions** tab.
2. Select **Build Android APK**.
3. Click **Run workflow**, select `main`, and confirm.
4. Wait for the workflow to finish with a green check.
5. Open the finished workflow run.
6. Under **Artifacts**, download `ledger-school-erp-debug-apk`.
7. Unzip it to get `app-debug.apk`.

The debug APK is for testing and direct installation. It cannot be published to Google Play. For Play Store publishing, create a signed release Android App Bundle (`.aab`) and keep the signing key private.
