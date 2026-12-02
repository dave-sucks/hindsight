-- The second half of the retired-columns cleanup: each left schema.prisma in
-- 20261201000000's PR, so no running build selects them.

-- A look's old one sentence beside its verdict; nothing has written it since
-- #1130 (the verdict is the note's last word).
ALTER TABLE "ThesisUpdate" DROP COLUMN IF EXISTS "verdictLine";

-- The Writer's old 0-10 score; nothing has written or read it since #924.
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "scoring";
