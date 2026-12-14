-- Idempotent boot DDL for MCP OAuth 2.1 (RFC 7591 DCR + PKCE + scoped AgentApiKey tokens)

CREATE TABLE IF NOT EXISTS "McpOAuthClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecretHash" TEXT,
    "clientName" TEXT NOT NULL,
    "redirectUris" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "grantTypes" TEXT[] DEFAULT ARRAY['authorization_code', 'refresh_token']::TEXT[],
    "tokenEndpointAuthMethod" TEXT NOT NULL DEFAULT 'none',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpOAuthClient_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthClient_clientId_key" ON "McpOAuthClient"("clientId");
CREATE INDEX IF NOT EXISTS "McpOAuthClient_createdAt_idx" ON "McpOAuthClient"("createdAt");

CREATE TABLE IF NOT EXISTS "McpOAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "codeChallengeMethod" TEXT NOT NULL DEFAULT 'S256',
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spendLimitUsd" DOUBLE PRECISION,
    "resource" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpOAuthCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthCode_codeHash_key" ON "McpOAuthCode"("codeHash");
CREATE INDEX IF NOT EXISTS "McpOAuthCode_clientId_idx" ON "McpOAuthCode"("clientId");
CREATE INDEX IF NOT EXISTS "McpOAuthCode_userId_idx" ON "McpOAuthCode"("userId");
CREATE INDEX IF NOT EXISTS "McpOAuthCode_expiresAt_idx" ON "McpOAuthCode"("expiresAt");

CREATE TABLE IF NOT EXISTS "McpOAuthToken" (
    "id" TEXT NOT NULL,
    "accessTokenHash" TEXT NOT NULL,
    "refreshTokenHash" TEXT,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agentKeyId" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "McpOAuthToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthToken_accessTokenHash_key" ON "McpOAuthToken"("accessTokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthToken_refreshTokenHash_key" ON "McpOAuthToken"("refreshTokenHash");
CREATE INDEX IF NOT EXISTS "McpOAuthToken_clientId_idx" ON "McpOAuthToken"("clientId");
CREATE INDEX IF NOT EXISTS "McpOAuthToken_userId_idx" ON "McpOAuthToken"("userId");
CREATE INDEX IF NOT EXISTS "McpOAuthToken_agentKeyId_idx" ON "McpOAuthToken"("agentKeyId");
