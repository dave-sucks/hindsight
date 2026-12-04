-- Use margin: the owner's switch in Settings, off by default, so every
-- account's buys and adds are paid from cash (lib/trading/margin.ts).
ALTER TABLE "Account" ADD COLUMN "useMargin" BOOLEAN NOT NULL DEFAULT false;
