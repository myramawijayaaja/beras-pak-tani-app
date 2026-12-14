# Security Specification — Beras Pak Tani

## 1. Data Invariants
1. **User Role Integrity**: Only the bootstrapped owner (`myramawijaya@gmail.com` with `email_verified == true`) can hold or create a `pemilik` role directly; other authenticated users can only register with `role: "sopir"` and `uid == request.auth.uid`.
2. **PII Isolation**: User documents in `/users/{userId}` contain `email` and are strictly readable only by the document owner (`userId == request.auth.uid`) or `isOwnerRole()`.
3. **Store Referential Integrity & Atomic Stock Sync**: Every `/visits/{visitId}` creation MUST reference an existing `/stores/{storeId}` document and atomically update that store's `updatedAt` timestamp in the same batch (`getAfter(...)`).
4. **Arithmetic & Discrepancy Invariant**: On every visit, `sold10kg == initialStock10kg - remainingStock10kg`, `sold5kg == initialStock5kg - remainingStock5kg`, `totalSacksSold == sold10kg + sold5kg`, `expectedAmount == sold10kg * price10kg + sold5kg * price5kg`, `discrepancyAmount == receivedAmount - expectedAmount`, and if `discrepancyAmount != 0`, `note.size() > 0` is strictly enforced.
5. **Terminal Reconciliation Lock**: Once a visit has `reconciled == true`, it enters a terminal state and cannot be modified further by drivers or unverified writers.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation, `createdAt` and `driverUid` / `createdBy` / `uid` are immutable after creation, and `updatedAt == request.time` on updates.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Owner Escalation**: Non-owner user creates `/users/{uid}` with `role: "pemilik"` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Creating a `/stores/{storeId}` or `/visits/{visitId}` with an extra ghost field (`isVerified: true`) -> `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: Request with matching owner email string but `email_verified: false` -> `PERMISSION_DENIED`.
4. **PII Blanket Read**: Driver attempts `get` or `list` on another user's `/users/{otherUid}` -> `PERMISSION_DENIED`.
5. **Client-Delegated List Scrape**: Driver attempts `list` on `/visits` without scoping `driverUid == request.auth.uid` -> `PERMISSION_DENIED`.
6. **Driver Spoofing**: Driver A creates a `/visits/{visitId}` with `driverUid: "driver-B"` -> `PERMISSION_DENIED`.
7. **Orphaned Visit**: Driver creates a `/visits/{visitId}` pointing to non-existent `storeId: "fake_store"` -> `PERMISSION_DENIED`.
8. **Non-Atomic Visit (Desynced Store Stock)**: Driver creates `/visits/{visitId}` without updating `/stores/{storeId}` in the same `writeBatch` -> `PERMISSION_DENIED`.
9. **Missing Discrepancy Note**: Driver submits `receivedAmount < expectedAmount` with `note: ""` -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Request uses a 200-char or invalid-character document ID (`../admin` or 1.5KB string) -> `PERMISSION_DENIED`.
11. **Driver Tampering with Store Price**: Driver attempts to update `price10kg` or `name` on `/stores/{storeId}` -> `PERMISSION_DENIED`.
12. **Mutating Reconciled Visit**: Attempting to update a `/visits/{visitId}` where `existing().reconciled == true` -> `PERMISSION_DENIED`.
