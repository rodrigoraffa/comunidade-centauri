import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { getDb } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { purgeSignInFailures } from "@/modules/accounts";
import { runDailyAffiliationJobs } from "@/modules/affiliations";
import { recomputeOrganizationScores } from "@/modules/gamification";
import { expireSealAwards } from "@/modules/seal";

/**
 * Rotina diária das filiações: vencimentos, avisos (30, 7 e 1 dia antes),
 * cobranças atrasadas e renovação automática. Também vence Selos passados da
 * validade, recalcula as categorias dos clubes (D-037) e limpa os registros
 * de login errado com mais de 1 dia (D-038); o plano gratuito da
 * Vercel limita o número de rotinas. Exige CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const result = await runDailyAffiliationJobs(getDb(), getPaymentProvider());
  const seal = await expireSealAwards(getDb());
  const scores = await recomputeOrganizationScores(getDb());
  const signInFailuresPurged = await purgeSignInFailures(getDb());
  return NextResponse.json(
    { ...result, sealExpired: seal.expired, categories: scores.organizations, signInFailuresPurged },
    { headers: { "Cache-Control": "no-store" } },
  );
}
