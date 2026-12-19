import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { validateCharts, DEFAULT_CHARTS } from "@/lib/charts";
import { getWeekData } from "@/lib/weekData";
import { getActiveFolio } from "@/lib/folio";
import { listCorrections } from "@/lib/parser";
import { log } from "@/lib/logger";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// GET /api/corrections-log/week?year=&week=
// Permanent corrections affecting the active folio's charts for one week (cached).
export async function GET(request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const year = parseInt(searchParams.get("year"), 10);
  const week = parseInt(searchParams.get("week"), 10);
  if (!(year >= 2023 && year <= 2100 && week >= 1 && week <= 53)) {
    return NextResponse.json({ error: "Invalid year/week" }, { status: 400 });
  }

  const folio = await getActiveFolio(session.user.id);
  const charts = validateCharts(folio?.charts || DEFAULT_CHARTS);

  try {
    const { parsed, failures } = await getWeekData({ year, week });
    if (!parsed) throw new Error(failures[0] || "Section II could not be read");
    return NextResponse.json({
      weekYear: year,
      weekNumber: week,
      items: listCorrections(parsed, charts),
    });
  } catch (error) {
    // The page must know this week is missing, not see it as "no corrections"
    log("error", `Corrections log: Wk ${week}/${year} failed`, error.message);
    return NextResponse.json(
      { error: `Wk ${week}/${year} could not be read` },
      { status: 502 }
    );
  }
}
