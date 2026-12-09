import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

const stamp = Date.now();
const password = "Senha1234segura";
const person = { email: `filiada-${stamp}@exemplo.test`, name: `Filiada ${stamp}` };
const planName = `Individual teste ${stamp}`;

// PNG mínimo (assinatura + cabeçalho) para o anexo do chamado.
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ae0000000049454e44ae426082",
  "hex",
);

async function expectNoSeriousA11yIssues(page: Page) {
  // Next 16 envia o <title> por streaming: esperar por ele antes de analisar.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

async function login(page: Page, email: string, next: string) {
  await page.context().clearCookies();
  await page.goto(`/entrar?next=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await createConfirmedUser(person.email, password, person.name);
  // Plano aprovado (o fluxo de aprovação no painel é coberto nos testes de integração).
  await sql(
    `insert into public.plans (modality, name, price_cents, duration_months, benefits, grants_exclusive_materials, status, approved_at)
     values ('individual', $1, 9000, 12, '{"Materiais exclusivos"}', true, 'active', now())`,
    [planName],
  );
});

test.afterAll(async () => {
  // Não deixa o plano de teste à venda para outras execuções.
  await sql("update public.plans set status = 'retired' where name = $1", [planName]);
});

test("visitante vê os planos e precisa entrar para contratar", async ({ page }) => {
  await page.goto("/filiacao");
  await expect(page.getByRole("heading", { level: 1, name: "Filiação à Comunidade Centauri" })).toBeVisible();
  await expect(page.getByText("Ambiente de testes")).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: planName });
  await expect(card.getByText("R$ 90,00")).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await card.getByRole("link", { name: "Entrar para contratar" }).click();
  await expect(page).toHaveURL(/\/entrar/);
});

test("contrata com PIX simulado, filiação fica ativa e gera comprovante", async ({ page }) => {
  await login(page, person.email, "/filiacao");
  await page.getByRole("listitem").filter({ hasText: planName }).getByRole("link", { name: "Contratar" }).click();
  await expect(page.getByRole("heading", { name: `Contratar: ${planName}` })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel("Forma de pagamento").selectOption("pix");
  await page.getByRole("button", { name: "Gerar pagamento" }).click();

  await expect(page).toHaveURL(/\/filiacao\/pagamento\//);
  await expect(page.getByLabel("Código PIX")).toHaveValue(/^PIX-SIMULADO-/);
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Simular pagamento aprovado" }).click();
  // A página é atualizada: o simulador some e a situação passa a "Pago".
  await expect(page.getByText("Pago", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Simular pagamento aprovado" })).toHaveCount(0);

  await page.getByRole("link", { name: /Ver comprovante CC-/ }).click();
  await expect(page.getByRole("heading", { name: /Comprovante de pagamento CC-/ })).toBeVisible();
  await expect(page.getByText("Pagamento simulado em ambiente de testes")).toBeVisible();

  await page.goto("/conta/filiacoes");
  await expect(page.getByText(/Ativa/).first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("outra pessoa não vê o pagamento de ninguém", async ({ page }) => {
  const [pay] = await sql<{ id: string }[]>(
    `select p.id from public.payments p join public.affiliations a on a.id = p.affiliation_id
     join public.plans pl on pl.id = a.plan_id where pl.name = $1 limit 1`,
    [planName],
  );
  const otherEmail = `outra-${stamp}@exemplo.test`;
  await createConfirmedUser(otherEmail, password, `Outra ${stamp}`);
  await login(page, otherEmail, "/conta");
  const res = await page.goto(`/filiacao/pagamento/${pay!.id}`);
  expect(res?.status()).toBe(404);
});

test("abre chamado, anexa imagem e responde", async ({ page }) => {
  await login(page, person.email, "/suporte/novo?categoria=affiliation");
  await expect(page.getByLabel("Categoria")).toHaveValue("affiliation");
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel("Assunto").fill(`Dúvida sobre renovação ${stamp}`);
  await page.getByLabel("Descrição").fill("Como funciona a renovação automática da filiação?");
  await page.getByRole("button", { name: "Abrir chamado" }).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(`CC-\\d{5} · Dúvida sobre renovação ${stamp}`) }),
  ).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.getByLabel("Anexar arquivo").setInputFiles({ name: "tela.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("tela.png anexado.")).toBeVisible();
  await expect(page.getByRole("link", { name: "tela.png" })).toBeVisible();

  await page.getByLabel("Mensagem").fill("Complementando: pago com cartão.");
  await page.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(page.getByText("Mensagem enviada.")).toBeVisible();

  await page.goto("/suporte");
  await expect(page.getByRole("link", { name: new RegExp(`Dúvida sobre renovação ${stamp}`) })).toBeVisible();
});
