import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { validateCharts, DEFAULT_CHARTS } from "@/lib/charts";
import { getChartName } from "@/lib/chartNames";
import { COOLDOWN_SECONDS } from "@/lib/constants";
import { identifyPDFs, attachBlocks } from "@/lib/scraper";
import { matchFolio, findTPInForce, auditWarnings } from "@/lib/parser";
import { getWeekData, getInForceList } from "@/lib/weekData";
import { getActiveFolio } from "@/lib/folio";
import { log, perf } from "@/lib/logger";

export const maxDuration = 60;

// Stop looking back for an in-force list after this long, to finish inside maxDuration
const IN_FORCE_BUDGET_MS = 30000;

export async function POST(request) {
  const checkedAt = new Date().toISOString();

  try {
    // 1. Authenticate
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Enforce a per-user cooldown server-side (the client timer is advisory).
    // Protects UKHO from rapid scraping and limits function abuse.
    const lastCheck = await prisma.check.findFirst({
      where: { userId: session.user.id },
      orderBy: { checkedAt: "desc" },
      select: { checkedAt: true },
    });
    if (lastCheck) {
      const elapsedSec = (Date.now() - lastCheck.checkedAt.getTime()) / 1000;
      if (elapsedSec < COOLDOWN_SECONDS) {
        const retryAfter = Math.ceil(COOLDOWN_SECONDS - elapsedSec);
        return NextResponse.json(
          {
            error: `Please wait ${retryAfter}s before checking again`,
            retryAfter,
          },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        );
      }
    }

    // Parse optional year/week from request body (validated)
    let requested = {};
    try {
      const body = await request.json();
      const year = parseInt(body?.year, 10);
      const week = parseInt(body?.week, 10);
      if (year >= 2023 && year <= 2100 && week >= 1 && week <= 53) {
        requested = { year, week };
      }
    } catch {
      // No body or invalid JSON — check current week
    }

    // 2. Read the active chart folio
    const folio = await getActiveFolio(session.user.id);
    const charts = validateCharts(folio?.charts || DEFAULT_CHARTS);
    if (charts.length === 0) {
      return NextResponse.json(
        { error: "No valid chart numbers in folio" },
        { status: 400 }
      );
    }

    // 3. Resolve the week (cached in WeekCache; see lib/weekData)
    const startTime = Date.now();
    const data = await getWeekData(requested);
    const { parsed, links, weekInfo, fromCache } = data;
    const failures = [...data.failures];

    // 4. Corrections and new T&P notices from Section II
    const empty = () => Object.fromEntries(charts.map((c) => [c, []]));
    const { corrections, tpNotices } = parsed
      ? matchFolio(parsed, charts)
      : { corrections: empty(), tpNotices: empty() };

    // 5. Colour blocks
    const { weeklyNtm, sectionII, chartBlocks, allChartBlocks } = identifyPDFs(links, charts);
    attachBlocks(corrections, chartBlocks);

    // 6. T&P notices in force: this week's list, or the latest one before it
    let tpInForce = empty();
    let tpInForceWeek = null;
    const inForce = await getInForceList(data, startTime + IN_FORCE_BUDGET_MS);
    if (inForce) {
      tpInForce = findTPInForce(inForce.sectionIAText, charts);
      tpInForceWeek = { year: inForce.weekInfo.year, week: inForce.weekInfo.week };
    } else {
      failures.push("No T&P in-force list was found in this bulletin or the ones just before it");
    }

    // 7. Build response
    const count = (byChart) => charts.reduce((n, c) => n + byChart[c].length, 0);
    const durationMs = Date.now() - startTime;
    perf("totalCheck", durationMs);

    const result = {
      weekInfo,
      charts,
      chartNames: Object.fromEntries(charts.map((c) => [c, getChartName(c)])),
      vesselName: folio?.vesselName || null,
      corrections,
      tpNotices,
      tpInForce,
      totalCorrections: count(corrections),
      totalTP: count(tpNotices),
      totalTPInForce: count(tpInForce),
      tpInForceWeek,
      failures: failures.length > 0 ? failures : undefined,
      // False means a chart with no findings must not be read as "clear"
      sectionIIComplete: !!parsed && auditWarnings(parsed.audit).length === 0,
      noticesRead: parsed
        ? { found: parsed.audit.found, expected: parsed.audit.expected }
        : null,
      allBlockChartNums: allChartBlocks.map((b) => b.chart),
      matchingBlocks: chartBlocks.map((b) => b.filename),
      pdfCount: links.length,
      weeklyNtmFile: weeklyNtm?.filename || null,
      sectionIIFile: sectionII?.filename || null,
      sectionIIUrl: sectionII?.url || null,
      checkedAt,
      durationMs,
      fromCache,
      sourceUrl: "https://msi.admiralty.co.uk/NoticesToMariners/Weekly",
    };

    // 8. Save to DB
    await prisma.check.create({
      data: {
        userId: session.user.id,
        folioId: folio?.id || null,
        vesselName: folio?.vesselName || null,
        weekYear: weekInfo.year,
        weekNumber: weekInfo.week,
        charts,
        results: result,
        checkedAt: new Date(checkedAt),
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    log("error", "Check failed", error.message);
    return NextResponse.json(
      { error: "Check failed. Please try again.", checkedAt },
      { status: 500 }
    );
  }
}
