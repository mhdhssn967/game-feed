import { createAuthClient } from 'better-auth/react';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4000');

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
});

export async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.message || `Request failed (${res.status})`);
  }

  return res.json();
}

export const DEFAULT_AVATAR =
  'https://firebasestorage.googleapis.com/v0/b/gamefaktory-1b0b8.firebasestorage.app/o/profile_pictures%2F1f065674-1cf8-43f6-b2e1-6432e24702d0%20(12).webp?alt=media';

export async function fetchFeedGames() {
  const data = await apiFetch('/api/games');
  return data.games || [];
}

/**
 * Normalizes a Better Auth user object so legacy components expecting
 * Firebase-style fields (uid, displayName, photoURL) continue to work.
 */
export function normalizeUser(user) {
  if (!user) return null;
  return {
    ...user,
    uid: user.id,
    displayName: user.name || 'Anonymous Player',
    photoURL: user.image || null,
  };
}
