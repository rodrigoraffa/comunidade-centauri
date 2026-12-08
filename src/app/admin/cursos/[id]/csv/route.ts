import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { registrationsCsv } from "@/modules/courses";

export async function GET(_request: Request, ctx: RouteContext<"/admin/cursos/[id]/csv">) {
  const { id } = await ctx.params;
  const csv = await registrationsCsv(getDb(), await requireAdmin("courses.manage"), id);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="inscritos-${id.slice(0, 8)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
