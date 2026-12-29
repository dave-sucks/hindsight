-- The outside apps (ChatGPT, Claude) a member connected over MCP (lib/mcp/context.ts). A new, empty table.
-- CreateTable
CREATE TABLE "McpConnection" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'PAPER',
    "readOnly" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "disconnectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "McpConnection_accountId_idx" ON "McpConnection"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "McpConnection_userId_clientId_key" ON "McpConnection"("userId", "clientId");

-- AddForeignKey
ALTER TABLE "McpConnection" ADD CONSTRAINT "McpConnection_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnection" ADD CONSTRAINT "McpConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every public table is RLS-locked (2026-06-10 lockdown): only the server reads it.
ALTER TABLE "McpConnection" ENABLE ROW LEVEL SECURITY;
