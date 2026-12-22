-- What each review decided, on the review's own Activity line, and the run that made each order.
ALTER TABLE "ThesisUpdate" ADD COLUMN "decision" TEXT;
ALTER TABLE "ThesisUpdate" ADD COLUMN "decisionRefused" TEXT;
ALTER TABLE "Order" ADD COLUMN "runId" TEXT;
CREATE INDEX "Order_runId_idx" ON "Order"("runId");
