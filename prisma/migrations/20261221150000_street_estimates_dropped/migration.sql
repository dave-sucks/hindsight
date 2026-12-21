-- Nasdaq's EPS estimates and revisions: the feed refuses us and no other source fills them.
ALTER TABLE "StreetConsensus"
  DROP COLUMN "epsNextQuarter",
  DROP COLUMN "epsNextQuarterEstimates",
  DROP COLUMN "epsNextQuarterUp",
  DROP COLUMN "epsNextQuarterDown",
  DROP COLUMN "epsNextQuarterFiscalEnd",
  DROP COLUMN "epsFiscalYear",
  DROP COLUMN "epsFiscalYearUp",
  DROP COLUMN "epsFiscalYearDown",
  DROP COLUMN "epsNextQuarter1wAgo",
  DROP COLUMN "epsNextQuarter1mAgo";
