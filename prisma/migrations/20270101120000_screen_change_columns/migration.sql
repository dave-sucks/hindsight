-- The screen table's two change columns: revenue growth against the quarter before's, and the latest quarter's operating margin against the year-ago quarter's, in percentage points.
ALTER TABLE "ScreenRow" ADD COLUMN "growthChange" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "operatingMarginChange" DOUBLE PRECISION;
