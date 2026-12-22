import { apiClient } from '../services/api';
import { useAuthStore } from '../store/authStore';

/**
 * Sign out end to end: kill the local session first (so the UI cannot flap
 * back in), then ask the server to revoke the refresh token. The revocation
 * is best effort — if it fails the user is still signed out locally; the token
 * just remains valid server-side until it expires.
 */
export async function logoutUser(): Promise<void> {
  const refreshToken = useAuthStore.getState().refreshToken;
  useAuthStore.getState().logout();
  if (!refreshToken) return;
  try {
    await apiClient.post('/auth/logout', { refreshToken });
  } catch {
    // Best effort; local state is already cleared.
  }
}
