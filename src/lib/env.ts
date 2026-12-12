import "server-only";
import { z } from "zod";

/**
 * Variáveis de ambiente do servidor, validadas na primeira leitura (não no build,
 * para o `next build` funcionar sem segredos). Ver `.env.example`.
 */
const serverSchema = z.object({
  DATABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10),
  NEXT_PUBLIC_SITE_URL: z.string().url(),
  /** Chave secreta do Supabase (sb_secret_...), só no servidor: armazenamento de arquivos. Opcional. */
  SUPABASE_SECRET_KEY: z.string().min(10).optional(),
  /** Segredo das rotinas agendadas (importação do blog e do podcast). Opcional. */
  CRON_SECRET: z.string().min(16).optional(),
  /** Feeds importados (endereços são configuração). Sem valor, a fonte fica desligada. */
  BLOG_FEED_URL: z.string().url().startsWith("https://").optional(),
  PODCAST_FEED_URL: z.string().url().startsWith("https://").optional(),
  /** Mapa de artigos do blog (arquivo completo). Sem valor, usa /blog-posts-sitemap.xml do site do BLOG_FEED_URL. */
  BLOG_SITEMAP_URL: z.string().url().startsWith("https://").optional(),
  /**
   * Provedor de pagamento. Só "simulated" existe por enquanto (D-022): nenhum
   * dinheiro real circula. Sem valor, a contratação de filiações fica desligada.
   */
  PAYMENTS_PROVIDER: z.enum(["simulated"]).optional(),
  /** Perfil do Clube no Instagram, onde se assina (Membro Apoiador, D-039). Sem valor, o botão some. */
  INSTAGRAM_PROFILE_URL: z.string().url().startsWith("https://").optional(),
  /** Exige 2FA (TOTP) para entrar no painel administrativo. Desligar só em desenvolvimento. */
  ADMIN_REQUIRE_MFA: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Variáveis de ambiente inválidas ou ausentes: ${missing}. Veja .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

/** URL absoluta do site (domínio vem de configuração, nunca fixo no código). */
export function siteUrl(path = "/"): string {
  return new URL(path, serverEnv().NEXT_PUBLIC_SITE_URL).toString();
}
