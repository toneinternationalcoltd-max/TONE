# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Verified Auth & Ownership**: All workspace and record mutations require an authenticated user (`request.auth != null`) with `request.auth.token.email_verified == true`.
2. **Master Gate Relational Sync**: Every subcollection document at `/workspaces/{workspaceId}/records/{recordId}` must reference an existing parent `/workspaces/{workspaceId}` owned by `request.auth.uid` (or accessed by a verified Admin).
3. **Self-Assigned Privilege Lock**: Operators creating `/users/{userId}` can only self-register as `Viewer` unless `isAdmin()`. Modifying `role` or writing to `/admins/{userId}` requires `isAdmin()`.
4. **PII Isolation**: Email addresses in `/users/{userId}/private/{docId}` are readable and writable strictly by the owner (`request.auth.uid == userId`) or `isAdmin()`.
5. **Immutable Ownership & Temporal Integrity**: `ownerId`, `workspaceId`, and `createdAt` cannot change after creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
6. **Strict Schema & Bounds**: Every string, map, and list has explicit type checks, `.size()` upper bounds, and regex ID guards (`^[a-zA-Z0-9_\-]+$`).
7. **System Settings Isolation**: Admin customization settings in `/userSettings/{userId}` are readable/writable solely by the verified owner (`request.auth.uid == userId`) or `isAdmin()`, bounded by strict keys (`ownerId`, `settings`, `createdAt`, `updatedAt`) and `settings.keys().size() <= 15`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Identity Spoofing on Workspace Create**: Authenticated user `uid_attacker` submits `{ "ownerId": "uid_victim", ... }` -> Rejected (`ownerId == request.auth.uid` fails).
2. **Shadow / Ghost Field Injection**: Owner submits `{ "ownerId": "uid_a", ..., "isVerified": true }` -> Rejected (`keys().hasOnly(...)` fails).
3. **Unverified Admin Email Spoof**: Request carries `email: "ToneInternationalcoltd@gmail.com"` with `email_verified: false` -> Rejected (`email_verified == true` check fails).
4. **ID Poisoning**: Client writes to `/workspaces/${'a'.repeat(500)}` -> Rejected (`isValidId(workspaceId)` length/regex fails).
5. **Fake Timestamp Injection**: Client submits `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> Rejected (`createdAt == request.time` fails).
6. **PII Cross-User Read**: Non-owner user `uid_b` calls `get(/users/uid_a/private/info)` -> Rejected (`isOwner || isAdmin` fails).
7. **Orphaned Subcollection Write**: Attacker writes to `/workspaces/missing_ws/records/rec1` -> Rejected (`exists(...)` parent check fails).
8. **Owner Hijack on Update**: Owner attempts `updateDoc` with `affectedKeys` including `ownerId` -> Rejected (`affectedKeys().hasOnly(...)` & immutability check fails).
9. **Blanket Collection Scrape**: Non-admin executes unfiltered `getDocs(collection(db, 'workspaces'))` without `where('ownerId', '==', uid)` -> Rejected (`allow list` requires `resource.data.ownerId == request.auth.uid`).
10. **Self-Assigned Admin Escalation**: Regular user writes `/users/uid_b` with `{ "role": "Admin" }` or `/admins/uid_b` -> Rejected.
11. **Terminal State Bypass on Completed Production Order**: Non-admin tries to mutate an `ErpRecord` whose existing `status == 'Completed'` -> Rejected by terminal lock.
12. **Array / Map Flood (Denial of Wallet)**: Client submits `warehouses` array with > 30 entries or string > 500 chars -> Rejected by `.size()` bounds.
