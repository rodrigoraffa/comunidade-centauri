import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, newNonce, storageOriginFrom } from "@/lib/csp";
import { isPublicPath } from "@/modules/permissions";

/**
 * Renova a sessão do Supabase a cada navegação e grava os cookies atualizados.
 * Também aplica a regra de login obrigatório (D-035): quem não entrou só vê as
 * páginas listadas em src/modules/permissions/public-paths.ts e é levado a
 * /entrar nas demais. As permissões finas continuam no servidor, em cada
 * página e ação (src/modules/permissions).
 *
 * Por fim, monta a política de conteúdo (CSP) com um nonce novo por requisição
 * (D-038). O Next.js lê o cabeçalho da requisição e marca os próprios scripts.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const csp = buildCsp({
    nonce: newNonce(),
    isDev: process.env.NODE_ENV !== "production",
    storageOrigin: storageOriginFrom(url),
  });
  // Cria a resposta repassando os cabeçalhos atuais da requisição (inclusive cookies renovados) mais a CSP.
  const next = () => {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("content-security-policy", csp);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", csp);
    return res;
  };
  if (!url || !key) return next();

  let response = next();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = next();
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname, search } = request.nextUrl;
  if (!signedIn && !isPublicPath(pathname)) {
    const target = request.nextUrl.clone();
    target.pathname = "/entrar";
    target.search = "";
    target.searchParams.set("next", pathname + search);
    const redirect = NextResponse.redirect(target);
    redirect.headers.set("Content-Security-Policy", csp);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
