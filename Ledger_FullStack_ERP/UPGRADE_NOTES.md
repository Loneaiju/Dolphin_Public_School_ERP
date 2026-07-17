# Version 2 upgrade notes

## Major changes

- Multi-school tenant model (`schools`, `school_id`, and `tenant_state`)
- Role-based accounts and permissions
- Student/parent record filtering when accounts are linked to students
- Transport and notification modules
- Class 1–12 dropdown and section dropdown
- Logout always returns to the Sign In form
- GitHub APK workflow Gradle-cache failure fixed

## Existing database migration

Older users are automatically assigned to a `Legacy School` workspace. Existing global `app_state` records are not automatically copied into the new tenant store. Export important old records before replacing a production database.
