-- Additive: per-user token version.
--
-- Refresh tokens are stateless JWTs carrying the user's tokenVersion. Bumping
-- the column (logout, password change) invalidates every refresh token issued
-- before it, so a signed-out device cannot trade its refresh token for a new
-- access token. Existing rows start at 0, which is what old tokens carry when
-- the claim is absent (treated as 0), so no one is logged out by this deploy.

ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
