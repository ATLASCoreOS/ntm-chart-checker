import { auth } from "@/lib/auth";
import { validateCharts, DEFAULT_CHARTS } from "@/lib/charts";
import { getWeekData } from "@/lib/weekData";
import { getActiveFolio } from "@/lib/folio";
import { matchFolio, parseInForce, findTPInForce } from "@/lib/parser";
import { identifyPDFs } from "@/lib/scraper";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Debug endpoint — visit in browser to see what the parser made of a week.
 * GET /api/debug-check            current week
 * GET /api/debug-check?year=&week=
 */
export async function GET(request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return new Response("Unauthorized", { status: 401 });
    }

    // Diagnostics endpoint — restrict to allow-listed admin emails
    const admins = (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (!admins.includes((session.user.email || "").toLowerCase())) {
      return new Response("Not found", { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const year = parseInt(searchParams.get("year"), 10);
    const week = parseInt(searchParams.get("week"), 10);

    const folio = await getActiveFolio(session.user.id);
    const charts = validateCharts(folio?.charts || DEFAULT_CHARTS);
    const data = await getWeekData(year && week ? { year, week } : {});
    const { parsed, links, weekInfo, failures, fromCache } = data;
    const { weeklyNtm, sectionII, allChartBlocks } = identifyPDFs(links, charts);

    const lines = [
      `Week: ${weekInfo.week}/${weekInfo.year}${fromCache ? " (cached)" : ""}`,
      `Charts: ${charts.join(", ")}`,
      `Weekly NtM: ${weeklyNtm?.filename || "NOT FOUND"}`,
      `Section II: ${sectionII?.filename || "NOT FOUND"}`,
      `Files: ${links.length}, of which chart blocks: ${allChartBlocks.length}`,
      "",
      "=== AUDIT ===",
    ];
    if (parsed) {
      const { audit } = parsed;
      lines.push(
        `Notices on cover: ${audit.range ? `${audit.range.first}-${audit.range.last}` : "NOT READ"}`,
        `Notices read: ${audit.found} of ${audit.expected ?? "?"}`,
        `Missing: ${audit.missing.join(", ") || "none"}`,
        `Charts in index: ${audit.indexedCharts}`,
        `In the index but not matched in a notice: ${
          audit.unconfirmed.map((u) => `${u.chart}:${u.nm}`).join(", ") || "none"
        }`
      );
    }
    lines.push(`Warnings: ${failures.join(" | ") || "none"}`);
    lines.push(`T&P in-force entries in this bulletin: ${parseInForce(data.sectionIAText).length}`);

    const section = (title, byChart) => {
      lines.push("", `=== ${title} ===`);
      let total = 0;
      for (const chart of charts) {
        for (const item of byChart[chart] || []) {
          total++;
          lines.push(`  ${chart}  ${item.nmNumber}  ${item.subject}${item.unconfirmed ? "  [UNCONFIRMED]" : ""}`);
        }
      }
      lines.push(`Total: ${total}`);
    };
    if (parsed) {
      const { corrections, tpNotices } = matchFolio(parsed, charts);
      section("CORRECTIONS", corrections);
      section("NEW T&P NOTICES", tpNotices);
    }
    section("T&P IN FORCE", findTPInForce(data.sectionIAText, charts));

    return new Response(lines.join("\n"), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("debug-check error:", error);
    return new Response("Error running diagnostics", {
      status: 500,
      headers: { "Content-Type": "text/plain" },
    });
  }
}
