-- Expert review 1.13: a trade card waits a number of trading days the owner sets, and keeps the line its trigger fired at.
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "cardWaitDays" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "firedLine" JSONB;
