-- A stock a discovery run looked at and didn't send, saved beside its picks. Every row so far is a pick.
ALTER TABLE "DiscoveryPick" ADD COLUMN "turnedDown" BOOLEAN NOT NULL DEFAULT false;
