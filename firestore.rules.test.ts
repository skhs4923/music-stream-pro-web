/**
 * Phase 0 Security TDD Specification — Dirty Dozen Adversarial Verification Matrix
 * Maps each attack vector from security_spec.md to the exact rule gate in firestore.rules.
 */
export interface SecurityTestCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-Tenant PII Read',
    targetPath: '/users/userA',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isOwner(userId) fails when request.auth.uid != userId',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    targetPath: '/users/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isVerified() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Shadow / Ghost Field Injection',
    targetPath: '/users/userA/playlists/pl1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidPlaylist() enforces data.keys().hasOnly([...])',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Create',
    targetPath: '/users/userA/playlists/pl1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidPlaylist() requires data.ownerId == request.auth.uid && data.ownerId == userId',
  },
  {
    id: 5,
    name: 'Orphaned Subcollection Write',
    targetPath: '/users/userA/likedSongs/track_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'hasParentUser(userId) verifies exists(/databases/$(database)/documents/users/$(userId))',
  },
  {
    id: 6,
    name: 'ID Poisoning',
    targetPath: '/users/userA/playlists/invalid$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidId(playlistId) enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    id: 7,
    name: 'Immutable Timestamp Forgery',
    targetPath: '/users/userA/history/hist_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().playedAt == request.time rejects backdated client timestamps',
  },
  {
    id: 8,
    name: 'Immutable Field Tampering on Update',
    targetPath: '/users/userA/playlists/pl1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt',
  },
  {
    id: 9,
    name: 'Value Poisoning on Update',
    targetPath: '/users/userA/playlists/pl1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidPlaylist(incoming()) executes before affectedKeys().hasOnly(...)',
  },
  {
    id: 10,
    name: 'Array Exhaustion (Denial of Wallet)',
    targetPath: '/users/userA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isBoundedStringList(data.followedArtists, 100) caps size <= 100',
  },
  {
    id: 11,
    name: 'Array Type Poisoning',
    targetPath: '/users/userA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isBoundedStringList verifies arr.size() == 0 || (arr[0] is string && arr[0].size() <= 200)',
  },
  {
    id: 12,
    name: 'Blanket Collection Scrape',
    targetPath: '/users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'allow list: if false on /users and existing().ownerId == request.auth.uid on subcollections',
  },
];
