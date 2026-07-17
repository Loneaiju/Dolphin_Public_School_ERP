# Run Dolphin Public School Magam ERP

## Local web app
1. Install Node.js 22.
2. Open PowerShell in this folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Run `npm start`.
6. Open `http://localhost:3000`.

## Android APK with GitHub
1. Push this folder to GitHub.
2. In repository Settings → Secrets and variables → Actions → Variables, add `APP_URL` with your live Render URL.
3. Open Actions → Build Android APK → Run workflow.
4. Download the `dolphin-public-school-magam-debug-apk` artifact.

## Parent login
Create a Parent account from User Accounts. Enter a phone number, password, and linked student. The parent can sign in with the phone number and view only the linked student’s attendance, fees, results, and achievements.
