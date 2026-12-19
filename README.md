# NtM Chart Checker

Checks a vessel's chart folio against the UKHO weekly Notices to Mariners, lists
the corrections and T&P notices for each chart, and tracks what has been applied.

**It is an aid, not a substitute for the bulletin.** The official weekly NtM is
always the authority.

## How a check works

1. `lib/scraper.js` finds the week's files on msi.admiralty.co.uk.
2. `lib/pdfText.js` extracts the text using the position of each item, so columns
   stay apart and depths keep their subscript (11₂ is 11 metres 2, not 112 or 1.1).
3. `lib/parser.js` reads every notice in Section II, then checks itself against
   the notice range on the cover and the Index of Charts Affected.
4. Anything it can't account for is reported by notice number. A chart is only
   shown as "Clear" when the whole bulletin was read.

The Corrections Log follows each correction's "previous update" number back to the
chart's current edition, and reports any number missing from the chain.

Parsed weeks are cached in Postgres. If you change what `lib/pdfText.js` outputs,
raise `TEXT_VERSION` there so old cached text is re-read.

## Chart numbers

`1534`, `2182C` (lettered), `5614_1` (one sheet of a Small Craft folio), `5614`
(every sheet of it), `DE 50`, `Aus 143`, `JP 1172` (national charts).

## Running it

```
cp .env.example .env      # fill in
npm install
npx prisma migrate deploy
npm run dev
npm test
```

## Deploying

Vercel deploys `master`. A production build runs the database migrations first
(`scripts/vercel-build.mjs`); if they fail, the previous version stays online.

The Vercel project needs:

- A Postgres database. Vercel's Neon integration sets `DATABASE_URL` and
  `DATABASE_URL_UNPOOLED` by itself. For any other host, set `DATABASE_URL` and
  `DIRECT_DATABASE_URL` (a direct, unpooled connection).
- `NEXTAUTH_SECRET`: a long random string. Changing it signs everyone out.
- `ADMIN_EMAILS` (optional): who may open `/api/debug-check`.
