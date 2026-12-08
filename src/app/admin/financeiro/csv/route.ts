import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { paymentsCsv } from "@/modules/affiliations";

/** Relatório de pagamentos em CSV (administração, com 2FA). */
export async function GET() {
  const actor = await requireAdmin("finance.view");
  const csv = await paymentsCsv(getDb(), actor);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pagamentos-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
