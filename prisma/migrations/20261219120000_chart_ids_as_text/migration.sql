-- Chart identifiers are text, not integers: 2182C, 5614_1, DE 50, Aus 143.
ALTER TABLE "chart_folios" ALTER COLUMN "charts" DROP DEFAULT;
ALTER TABLE "chart_folios" ALTER COLUMN "charts" TYPE TEXT[] USING "charts"::TEXT[];
ALTER TABLE "chart_folios" ALTER COLUMN "charts" SET DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "checks" ALTER COLUMN "charts" TYPE TEXT[] USING "charts"::TEXT[];

ALTER TABLE "applied_corrections" ALTER COLUMN "chart" TYPE TEXT USING "chart"::TEXT;

-- Applied marks belong to one vessel's folio, not to the user across all vessels.
ALTER TABLE "applied_corrections" ADD COLUMN "folio_id" TEXT;

-- Carry existing marks over only where it is certain which vessel they were for:
-- exactly one of the user's folios holds that chart. Any other mark keeps a NULL
-- folio and shows as outstanding again, which is the safe way to be wrong.
UPDATE "applied_corrections" a
SET "folio_id" = m."folio_id"
FROM (
  SELECT ac."id" AS "applied_id", MIN(f."id") AS "folio_id"
  FROM "applied_corrections" ac
  JOIN "chart_folios" f ON f."user_id" = ac."user_id" AND ac."chart" = ANY (f."charts")
  GROUP BY ac."id"
  HAVING COUNT(*) = 1
) m
WHERE a."id" = m."applied_id";

DROP INDEX "uniq_applied";
CREATE UNIQUE INDEX "uniq_applied" ON "applied_corrections"("folio_id", "week_year", "week_number", "chart", "nm_number");
CREATE INDEX "idx_applied_folio" ON "applied_corrections"("folio_id");
ALTER TABLE "applied_corrections" ADD CONSTRAINT "applied_corrections_folio_id_fkey" FOREIGN KEY ("folio_id") REFERENCES "chart_folios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cached bulletin text written by the old extractor is ignored and re-read.
ALTER TABLE "week_cache" ADD COLUMN "text_version" INTEGER NOT NULL DEFAULT 1;
