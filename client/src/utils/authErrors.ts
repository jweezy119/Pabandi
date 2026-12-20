/**
 * Hints for login errors that are really configuration mistakes.
 *
 * GitHub returns its own generic message when the OAuth app's registered
 * callback does not match the redirect_uri the server sends. The user sees
 * that message on the login page but has no way to know which URL to fix, so
 * append the exact callback the Pabandi API expects.
 */
export const GITHUB_CALLBACK_HINT =
  'GitHub rejected the redirect URI. In GitHub → Settings → Developer settings → OAuth Apps → Pabandi (or the organization’s settings), update the callback URL to https://api.pabandi.com/api/v1/auth/social/github/callback (or add it if the app allows multiple callbacks).';

export function withAuthErrorHint(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes('redirect_uri') || normalized.includes('registered callback')) {
    return `${message} ${GITHUB_CALLBACK_HINT}`;
  }
  return message;
}