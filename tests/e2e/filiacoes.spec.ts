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

test("filiação no site foi desligada: /filiacao leva aos planos e não há contratação (D-042)", async ({ page }) => {
  await page.goto("/filiacao");
  await expect(page).toHaveURL(/\/planos$/);
  await expect(page.getByRole("heading", { level: 1, name: "Planos da Comunidade Centauri" })).toBeVisible();
  // Plano à venda no site não aparece nem pode ser contratado.
  await expect(page.getByText(planName)).toHaveCount(0);
  const [plan] = await sql<{ id: string }[]>("select id from public.plans where name = $1", [planName]);
  await login(page, person.email, "/conta");
  await page.goto(`/filiacao/contratar/${plan!.id}`);
  await expect(page).toHaveURL(/\/planos$/);
  await expectNoSeriousA11yIssues(page);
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
