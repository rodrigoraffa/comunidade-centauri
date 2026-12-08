import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { serverEnv } from "@/lib/env";

/**
 * Cliente Supabase do servidor, ligado aos cookies da requisição. Usado só para
 * autenticação (sessão, cadastro, 2FA). Dados da aplicação vão pelo Drizzle
 * (src/lib/db), sempre depois da camada de permissões.
 */
export async function createSupabaseServerClient() {
  // Ler os cookies antes das variáveis marca a página como dinâmica; assim o
  // `next build` não tenta pré-renderizá-la (nem exige segredos no build).
  const cookieStore = await cookies();
  const env = serverEnv();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Em Server Components não é possível gravar cookies; o proxy renova a sessão.
        }
      },
    },
  });
}
