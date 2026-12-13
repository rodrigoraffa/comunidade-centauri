import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

/**
 * Membro Apoiador (D-039): quem chega do Instagram vê a página e cria a conta;
 * com conta, pede a vinculação e recebe o código; aprovado, vê o selo.
 * As ações da administração (aprovar, recusar, suspender) têm testes de integração.
 */
const stamp = Date.now();
const password = "Senha1234segura";
const person = { email: `apoiador-${stamp}@exemplo.test`, name: `Apoiador ${stamp}` };
const handle = `apoiador.${stamp}`.slice(0, 30);

async function expectNoSeriousA11yIssues(page: Page) {
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await createConfirmedUser(person.email, password, person.name);
});

test("visitante vindo do Instagram vê a página do apoiador e a entrada de cadastro", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/apoiador");
  await expect(page.getByRole("heading", { level: 1, name: /^Membro Apoiador/ })).toBeVisible();
  await expect(
    page.getByText("Nunca pedimos sua senha do Instagram nem códigos de acesso.", { exact: true }),
  ).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("link", { name: "Já assinei: criar minha conta" }).click();
  await expect(page).toHaveURL(/\/apoiador\/entrar/);
  await expect(page.getByLabel("Seu @ do Instagram")).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("D-042: /assinar leva ao apoiador; /planos mostra só Explorador e Membro Apoiador", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/assinar");
  await expect(page).toHaveURL(/\/apoiador$/);
  await expect(page.getByRole("heading", { name: "Perguntas frequentes" })).toBeVisible();
  await expect(page.getByText("O pagamento é feito no site?")).toBeVisible();

  await page.goto("/planos");
  await expect(page.getByRole("heading", { level: 1, name: "Planos da Comunidade Centauri" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Explorador" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Membro Apoiador" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tem um clube científico ou equipe de foguetes?" })).toBeVisible();
  await expect(page.getByText(/Clube Filiado|Escola Parceira/)).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);
});

test("com conta, pede a vinculação, recebe o código e, aprovado, vira Membro Apoiador", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/entrar?next=/apoiador");
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/apoiador$/);

  await page.getByLabel("Seu @ do Instagram").fill(`@${handle}`);
  await page.getByRole("button", { name: "Pedir vinculação" }).click();
  await expect(page.getByRole("heading", { name: "Pedido em análise" })).toBeVisible();
  await expect(page.getByText(/^CENT-[A-Z0-9]{4}$/)).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  // Antes da aprovação, o painel do membro fica bloqueado.
  await page.goto("/painel");
  await expect(page.getByRole("heading", { name: "Exclusivo para Membros Apoiadores" })).toBeVisible();
  await expect(page.getByText("Seu pedido de vinculação está em análise")).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  // Aprovação como a administração faria (o painel é coberto nos testes de integração).
  const [user] = await sql<{ id: string }[]>("select id from auth.users where email = $1", [person.email]);
  const [admin] = await sql<{ id: string }[]>(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
     values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1,
             '{"display_name":"Adm","age_18_plus_declaration":true,"terms_version":"teste"}', now(), now())
     returning id`,
    [`adm-apoiador-${stamp}@exemplo.test`],
  );
  await sql("insert into public.platform_roles (user_id, role) values ($1, 'centauri_admin')", [admin!.id]);
  const [plan] = await sql<{ id: string }[]>(
    `insert into public.plans (modality, name, price_cents, duration_months, channel, grants_supporter_area,
       grants_exclusive_materials, status, approved_at)
     values ('individual', $1, 0, 1, 'instagram', true, true, 'active', now()) returning id`,
    [`Apoiador e2e ${stamp}`],
  );
  const [aff] = await sql<{ id: string }[]>(
    `insert into public.affiliations (plan_id, modality, holder_user_id, source, status, starts_at, review_due_at,
       ends_at, approved_by, validated_at)
     values ($1, 'individual', $2, 'instagram', 'active', now() - interval '1 minute', now() + interval '1 month',
       now() + interval '1 month 7 days', $3, now()) returning id`,
    [plan!.id, user!.id, admin!.id],
  );
  await sql(
    `update public.instagram_link_requests set status = 'approved', reviewed_by = $1, reviewed_at = now(),
       affiliation_id = $2 where user_id = $3 and status = 'pending'`,
    [admin!.id, aff!.id, user!.id],
  );

  await page.goto("/apoiador");
  await expect(page.getByRole("heading", { name: "Você é Membro Apoiador da Comunidade Centauri" })).toBeVisible();
  await page.goto("/conta/carteirinha");
  await expect(page.getByText("Membro Apoiador da Comunidade Centauri")).toBeVisible();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Área do apoiador" }).click();
  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.getByRole("heading", { name: "Sua assinatura" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Centauri Makers" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});
