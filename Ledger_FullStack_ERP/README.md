# Ledger School ERP — Professional Multi-Role Starter

This upgraded project is a practical Phase 1 foundation for a commercial school ERP. It includes tenant-separated school workspaces, role-based accounts, Android packaging with Capacitor, and an automatic GitHub Actions APK build.

## Included modules

- School administrator, teacher, accountant, librarian, student, and parent accounts
- Role-aware navigation and server-side write permissions
- Separate school data using `school_id` tenant isolation
- Student admissions with Class 1–12 and Sections A–D
- Attendance, fees, exams/results, teachers, timetable, and library
- Transport routes and vehicles
- School notifications
- User account management with optional student linking
- Audit log storage for important changes
- JWT login, bcrypt password hashing, rate limiting, and Helmet headers
- Capacitor Android configuration
- GitHub Actions debug APK workflow

## Run locally

1. Install Node.js 22 LTS.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set a long random `JWT_SECRET`.
5. Run `npm start`.
6. Open `http://localhost:3000`.

## First account

Use **Sign up** to create a school and its first administrator. After login, open **User Accounts** to create teachers, accountants, librarians, students, parents, or more administrators. Student and parent accounts can be linked to an existing student record.

## Android APK through GitHub

The workflow is stored at `.github/workflows/build-android-apk.yml`. Push to `main`, open GitHub **Actions**, run **Build Android APK**, then download the `ledger-school-erp-debug-apk` artifact.

Set the repository variable `APP_URL` to your deployed HTTPS Render URL.

## Production limitations

This is a strong working MVP, not yet a finished production SaaS. Before storing real school data or charging customers:

- Migrate SQLite state blobs to normalized PostgreSQL tables
- Replace the demo password reset with emailed expiring tokens
- Add automatic backups, monitoring, privacy policy, terms, and data-retention rules
- Add secure file storage, payment provider integration, and push-notification delivery
- Add automated tests and independent security review
- Build and sign a release Android App Bundle (`.aab`) for Google Play
