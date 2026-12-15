# Music Stream Pro — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **PII Isolation**: `/users/{userId}` contains `email`. Only the authenticated owner (`request.auth.uid == userId`) may `get`, `create`, `update`, or `delete` their profile. Blanket `list` on `/users` is strictly denied (`allow list: if false`).
2. **Verified Identity for Writes**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Relational Integrity**: Subcollection writes under `/users/{userId}/{subcollection}/{docId}` (`playlists`, `folders`, `likedSongs`, `history`, `searchHistory`) require the parent `/users/{userId}` document to exist via `exists(/databases/$(database)/documents/users/$(userId))`, ensuring no orphaned records.
4. **Immutable Ownership & Timestamps**: `uid` / `ownerId` and `createdAt` / `likedAt` / `playedAt` / `searchedAt` are strictly immutable after creation and validated against `request.auth.uid` and `request.time`.
5. **Path ID Hardening**: All single-document operations validate path IDs with `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
6. **Bounded Arrays & String Lengths**: Every string enforces `.size()` bounds matching `firebase-blueprint.json`; every array enforces `.size() <= MAX` and first-element type validation when non-empty.
7. **Action-Based Updates & Strict Keys**: Every `create` verifies `hasAll` + `hasOnly`; every `update` begins with `isValid[Entity](incoming())` and uses `incoming().diff(existing()).affectedKeys().hasOnly([...])` for explicit allowed actions.
8. **Secure List Queries**: Every `allow list` on subcollections verifies `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Cross-Tenant PII Read**: Authenticated User B performs `get` on `/users/userA`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/users/userA`.
3. **Shadow / Ghost Field Injection**: User A creates `/users/userA/playlists/pl1` with extra field `isAdmin: true`.
4. **Identity Spoofing on Create**: User A creates `/users/userA/playlists/pl1` with `ownerId: "userB"`.
5. **Orphaned Subcollection Write**: User A creates `/users/userA/likedSongs/t1` before `/users/userA` exists.
6. **ID Poisoning**: User A attempts to create `/users/userA/playlists/invalid..id/with$chars` or a 200-char ID.
7. **Immutable Timestamp Forgery**: User A creates `/users/userA/history/h1` with a backdated client timestamp instead of `request.time`.
8. **Immutable Field Tampering on Update**: User A updates `/users/userA/playlists/pl1` attempting to mutate `ownerId` or `createdAt`.
9. **Value Poisoning on Update**: User A updates `name` on `/users/userA/playlists/pl1` with a 500-character string or integer.
10. **Array Exhaustion (Denial of Wallet)**: User A updates `followedArtists` on `/users/userA` with 150 items (> 100 cap).
11. **Array Type Poisoning**: User A writes `hiddenTrackIds: [12345]` (non-string first element) on `/users/userA`.
12. **Blanket Collection Scrape**: Authenticated User A executes `list` on `/users` or `list` on `/users/userB/playlists`.

## 3. Relationship Map

- Master Source of Truth: `/users/{userId}`
  - Owned subcollections:
    - `/users/{userId}/playlists/{playlistId}`
    - `/users/{userId}/folders/{folderId}`
    - `/users/{userId}/likedSongs/{trackId}`
    - `/users/{userId}/history/{entryId}`
    - `/users/{userId}/searchHistory/{searchId}`
