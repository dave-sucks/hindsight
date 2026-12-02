-- When an order was staged as a proposal for the owner. A proposal has no
-- deadline since 2026-12-01, so an expiry no longer marks one: this does.
-- Older proposals carry an expiry or the triggers they answer, and readers
-- still accept those.
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "proposedAt" TIMESTAMPTZ(6);
