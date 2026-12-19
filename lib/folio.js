import prisma from "./db";

/** The user's active folio, falling back to their oldest one. Null if they have none. */
export async function getActiveFolio(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeFolioId: true },
  });
  const active = user?.activeFolioId
    ? await prisma.chartFolio.findFirst({ where: { id: user.activeFolioId, userId } })
    : null;
  return (
    active ||
    prisma.chartFolio.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } })
  );
}
