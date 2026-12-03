# Firestore Security Specification

## 1. Data Invariants
1. **Catalog Integrity**: Only verified administrators (`isAdmin()`) may create, update, or delete `/movies/{movieId}` documents. Public and member reads only return documents where `isPublished == true`.
2. **PII Isolation**: User profiles at `/users/{userId}` (containing `email`) are strictly readable only by the owning authenticated user (`request.auth.uid == userId`) or an administrator, with `list` explicitly disabled.
3. **Self-Assigned Role Prevention**: User profile creation enforces `role == 'member'` and forbids changing `role` or `uid` on update. Admin privileges come solely from the bootstrapped verified email or `/admins/{userId}` records writable only by the primary administrator.
4. **Owner-Scoped Subcollections**: `/users/{userId}/watchlist/{movieId}` and `/users/{userId}/history/{movieId}` require `request.auth.uid == userId`, `email_verified == true`, valid path IDs, and matching `userId`/`movieId` fields.
5. **Temporal Integrity**: `createdAt`, `updatedAt`, `addedAt`, and `watchedAt` are enforced to equal `request.time`.
6. **Community Ratings & Comments**: `/movies/{movieId}/ratings/{userId}` restricts writes to the verified owner (`request.auth.uid == userId`) with `stars` in `1..5` and verifies parent movie existence. `/movies/{movieId}/comments/{commentId}` enforces non-PII `authorName` (`1..80`), bounded `text` (`1..1000`), `rating` in `0..5`, and restricts updates/deletes to the comment author or an admin.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated Movie Create**: `{ title: "Rogue", isPublished: true, ... }` by unauthenticated user -> `PERMISSION_DENIED`.
2. **Member Attempting Movie Upload**: Authenticated non-admin attempting `setDoc('/movies/hack-1', ...)` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Movie**: Admin payload including extra key `shadowFlag: true` -> `PERMISSION_DENIED` (`hasOnly` blocks unknown fields).
4. **Oversized Movie ID**: Admin creating `/movies/${'a'.repeat(200)}` -> `PERMISSION_DENIED` (`isValidId` rejects > 128 chars).
5. **Client-Spoofed Timestamp on Movie**: Admin sending `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
6. **Self-Assigned Admin Role on Profile**: User creating `/users/{uid}` with `role: 'admin'` -> `PERMISSION_DENIED`.
7. **PII Cross-User Read**: User A attempting `getDoc('/users/userB')` -> `PERMISSION_DENIED`.
8. **User Collection Scraping**: Any non-admin attempting `getDocs('/users')` -> `PERMISSION_DENIED` (`allow list: if false`).
9. **Spoofed Email Admin Bypass**: Unverified account with `email_verified: false` claiming admin email -> `PERMISSION_DENIED`.
10. **Cross-User Rating Spoofing**: User A writing to `/movies/mov1/ratings/userB` or sending `stars: 99` -> `PERMISSION_DENIED`.
11. **Comment Author Impersonation & Oversized Text**: User A creating a comment with `userId: 'userB'` or `text` > 1000 chars -> `PERMISSION_DENIED`.
12. **History Negative Progress**: User A writing `progressSeconds: -50` to `/users/userA/history/mov1` -> `PERMISSION_DENIED`.
