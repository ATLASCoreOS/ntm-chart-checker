import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { normalizeChartId } from "@/lib/chartId";

export const dynamic = "force-dynamic";

const keyOf = (a) => `${a.weekYear}-${a.weekNumber}-${a.chart}-${a.nmNumber}`;

// Applied marks belong to a vessel's folio: the same chart on another ship is a
// different sheet of paper.
async function ownedFolio(userId, folioId) {
  if (typeof folioId !== "string" || !folioId) return null;
  return prisma.chartFolio.findFirst({ where: { id: folioId, userId }, select: { id: true } });
}

// GET /api/applied?folioId= — compact list of keys marked applied for that folio
export async function GET(request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const folio = await ownedFolio(
    session.user.id,
    new URL(request.url).searchParams.get("folioId")
  );
  if (!folio) {
    return NextResponse.json({ error: "Folio not found" }, { status: 404 });
  }
  const rows = await prisma.appliedCorrection.findMany({
    where: { folioId: folio.id },
    select: { chart: true, nmNumber: true, weekYear: true, weekNumber: true },
  });
  return NextResponse.json({ applied: rows.map(keyOf) });
}

// POST /api/applied — toggle one correction's applied state
// body: { folioId, chart, nmNumber, weekYear, weekNumber, applied: boolean }
export async function POST(request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const chart = normalizeChartId(body?.chart);
  const weekYear = parseInt(body?.weekYear, 10);
  const weekNumber = parseInt(body?.weekNumber, 10);
  const nmNumber = typeof body?.nmNumber === "string" ? body.nmNumber : null;
  const applied = !!body?.applied;

  if (!chart || !weekYear || !weekNumber || !nmNumber) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const folio = await ownedFolio(session.user.id, body.folioId);
  if (!folio) {
    return NextResponse.json({ error: "Folio not found" }, { status: 404 });
  }

  const key = { folioId: folio.id, weekYear, weekNumber, chart, nmNumber };
  if (applied) {
    await prisma.appliedCorrection.upsert({
      where: { appliedKey: key },
      update: {},
      create: { userId: session.user.id, ...key },
    });
  } else {
    await prisma.appliedCorrection.deleteMany({ where: key }); // already absent is fine
  }

  return NextResponse.json({ ok: true, applied });
}
