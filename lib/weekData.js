import prisma from "./db";
import { fetchWeeklyPage, fetchAvailableWeeks, parsePageLinks, identifyPDFs } from "./scraper";
import { downloadAndParsePDF, TEXT_VERSION } from "./pdfText";
import { parseSectionII, auditWarnings, extractSectionIA, hasTpInForceList } from "./parser";
import { log, perf } from "./logger";

const cacheKey = (y, w) => ({ weekYear_weekNumber: { weekYear: y, weekNumber: w } });

// The in-force list is monthly, so one should turn up within five weeks
const IN_FORCE_LOOKBACK = 5;

async function readCache(year, week) {
  const row = await prisma.weekCache.findUnique({ where: cacheKey(year, week) });
  return row && row.textVersion === TEXT_VERSION ? row : null;
}

function settle(promise) {
  return promise.then((data) => ({ data })).catch((err) => ({ error: err.message }));
}

function result({ pageTexts, sectionIAText, hasInForce, links, weekInfo }, fromCache, failures = []) {
  const parsed = pageTexts ? parseSectionII(pageTexts) : null;
  return {
    parsed,
    sectionIAText,
    hasInForce,
    links,
    weekInfo,
    fromCache,
    failures: [...failures, ...(parsed ? auditWarnings(parsed.audit) : [])],
  };
}

/**
 * Resolve a UKHO week — shared by /api/check and the corrections log. The page
 * text is identical for every user, so it's cached in WeekCache: only the first
 * request for a week pays for the download.
 *
 * Pass { year, week } for a specific week, or {} for the current one.
 * Returns { parsed, sectionIAText, hasInForce, links, weekInfo, fromCache, failures }.
 * `parsed` is null when Section II could not be read; `failures` says why, and
 * also carries anything the parser could not account for.
 */
export async function getWeekData({ year, week } = {}) {
  const start = Date.now();
  if (year && week) {
    const cached = await readCache(year, week);
    if (cached) return result(cached, true);
  }

  const html = await fetchWeeklyPage(year && week ? { year, week } : {});
  const { links, weekInfo } = parsePageLinks(html);
  if (!weekInfo.week) {
    throw new Error("Could not tell which week the UKHO page is showing");
  }
  // If the week form is ignored the UKHO serves the latest week instead. Never
  // present one week's corrections as another's.
  if (year && week && (weekInfo.year !== year || weekInfo.week !== week)) {
    throw new Error(`Asked the UKHO for Wk ${week}/${year} but got Wk ${weekInfo.week}/${weekInfo.year}`);
  }

  const cached = await readCache(weekInfo.year, weekInfo.week);
  if (cached) return result(cached, true);

  const { weeklyNtm, sectionII } = identifyPDFs(links);
  const [snii, wknm] = await Promise.all([
    sectionII ? settle(downloadAndParsePDF(sectionII.url)) : { error: "not listed on the UKHO page" },
    weeklyNtm ? settle(downloadAndParsePDF(weeklyNtm.url)) : { error: "not listed on the UKHO page" },
  ]);

  const failures = [];
  if (snii.error) {
    log("error", "Section II PDF failed", snii.error);
    failures.push("The Section II (corrections) PDF could not be read — no chart has been checked");
  }
  if (wknm.error) {
    log("error", "Weekly NtM PDF failed", wknm.error);
    failures.push("The full weekly bulletin could not be read, so any new T&P in-force list was missed");
  }

  const sectionIAText = wknm.data ? extractSectionIA(wknm.data.pageTexts) : "";
  const data = {
    sniiText: snii.data?.text || "",
    pageTexts: snii.data?.pageTexts || null,
    sectionIAText,
    hasInForce: hasTpInForceList(sectionIAText),
    links,
    weekInfo,
    textVersion: TEXT_VERSION,
  };

  // Cache only a complete week. Caching a half-read one would hide the failure
  // from everyone who checks that week afterwards.
  if (snii.data && wknm.data) {
    await prisma.weekCache.upsert({
      where: cacheKey(weekInfo.year, weekInfo.week),
      update: data,
      create: { weekYear: weekInfo.year, weekNumber: weekInfo.week, ...data },
    });
  }

  perf("resolveWeek", Date.now() - start);
  log("info", `WeekCache MISS for Wk ${weekInfo.week}/${weekInfo.year}`);
  return result(data, false, failures);
}

/**
 * Newest T&P in-force list published at or before the given week.
 * Returns { sectionIAText, weekInfo } or null. Looks in the cache first, then
 * reads back through earlier bulletins until `deadline` (ms timestamp).
 */
export async function getInForceList(current, deadline) {
  const { weekInfo } = current;
  if (current.hasInForce) return { sectionIAText: current.sectionIAText, weekInfo };

  const weeks = (await fetchAvailableWeeks().catch(() => []))
    .filter((w) => w.year < weekInfo.year || (w.year === weekInfo.year && w.week < weekInfo.week))
    .slice(0, IN_FORCE_LOOKBACK);

  for (const w of weeks) {
    if (Date.now() > deadline) break;
    try {
      const data = await getWeekData(w);
      if (data.hasInForce) return { sectionIAText: data.sectionIAText, weekInfo: data.weekInfo };
    } catch (err) {
      log("warn", `In-force lookback failed for Wk ${w.week}/${w.year}`, err.message);
    }
  }
  return null;
}
