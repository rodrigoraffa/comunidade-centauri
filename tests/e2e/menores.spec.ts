import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, latestEmailLink, sql } from "./helpers";

async function expectNoSeriousA11yIssues(page: Page) {
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

/**
 * D-045: cadastro de menor com aprovação do responsável (chave ligada só neste teste).
 */
const stamp = Date.now();
const minorEmail = `menor-${stamp}@exemplo.test`;
const guardianEmail = `responsavel-${stamp}@exemplo.test`;
const password = "SenhaForte123";

function yearsAgo(years: number): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

const setFlag = (on: boolean) =>
  sql(`update public.platform_flags set enabled = ${on ? "true" : "false"}, min_age = 16 where key = 'minors_signup'`);

test.describe.configure({ mode: "serial" });
test.afterAll(() => setFlag(false));

test("com a chave desligada, o cadastro continua só para maiores", async ({ page }) => {
  await setFlag(false);
  await page.goto("/cadastrar/menor");
  await expect(page.getByText("ainda não está aberto")).toBeVisible();
  await page.goto("/cadastrar");
  await expect(page.getByText("aberto apenas para maiores de 18 anos.")).toBeVisible();
  await expect(page.getByRole("link", { name: /aprovação do seu responsável/ })).toHaveCount(0);
});

test("menor se cadastra, responsável aprova e depois retira a aprovação", async ({ page, browser }) => {
  await setFlag(true);
  await page.goto("/cadastrar");
  await page.getByRole("link", { name: /aprovação do seu responsável/ }).click();
  await expect(page).toHaveURL(/\/cadastrar\/menor$/);
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel("Apelido ou primeiro nome").fill("Lua");
  await page.getByLabel("Seu e-mail").fill(minorEmail);
  await page.getByLabel("Senha").fill(password);
  await page.getByLabel("Data de nascimento").fill(yearsAgo(16));
  await page.getByLabel(/E-mail do seu pai/).fill(guardianEmail);
  await page.getByLabel(/Li com meu responsável/).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("Enviamos um link de confirmação")).toBeVisible();

  // Confirmado o e-mail, a conta está parada: só a tela de espera.
  await page.goto(await latestEmailLink(minorEmail));
  await expect(page).toHaveURL(/\/conta\/aguardando-responsavel$/);
  await page.goto("/conta");
  await expect(page).toHaveURL(/\/conta\/aguardando-responsavel$/);
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Gerar link para o responsável" }).click();
  const link = (await page.locator("p.font-mono").textContent())!.trim();
  expect(link).toMatch(/\/responsavel\/[A-Za-z0-9_-]+$/);

  // Responsável: sem conta vê o pedido e é mandado entrar; entra com o e-mail informado e aprova.
  await createConfirmedUser(guardianEmail, password, "Maria Responsável");
  const ctx = await browser.newContext();
  const guardian = await ctx.newPage();
  await guardian.goto(link);
  await expect(guardian.getByRole("heading", { name: /Autorização para a conta de Lua/ })).toBeVisible();
  await expectNoSeriousA11yIssues(guardian);
  await guardian.locator('main a[href^="/entrar?next="]').click();
  await guardian.getByLabel("E-mail").fill(guardianEmail);
  await guardian.getByLabel("Senha").fill(password);
  await guardian.getByRole("button", { name: "Entrar" }).click();
  await expect(guardian).toHaveURL(/\/responsavel\//);
  await guardian.getByLabel("Seu nome completo").fill("Maria Responsável");
  await guardian.getByLabel("Parentesco").selectOption("mother");
  await guardian.getByLabel(/A data de nascimento de Lua/).check();
  await guardian.getByLabel(/Declaro que sou mãe/).check();
  await guardian.getByLabel(/autorizo, de forma específica/).check();
  await guardian.getByRole("button", { name: "Aprovar a conta" }).click();
  await expect(guardian).toHaveURL(/\/conta\/responsavel\?decisao=aprovada$/);
  await expect(guardian.getByText("Conta aprovada.")).toBeVisible();

  // Menor: conta funcionando, perfil sempre oculto, sem pedido de assinatura.
  await page.goto("/conta");
  await expect(page.getByRole("heading", { name: "Meu perfil" })).toBeVisible();
  await expect(page.getByText("Seu perfil fica sempre oculto")).toBeVisible();
  await expect(page.getByLabel(/Mostrar minha apresentação/)).toHaveCount(0);

  // Responsável: painel mostra a conta e permite retirar a aprovação.
  await guardian.goto("/conta");
  await guardian.getByRole("link", { name: "Painel do responsável" }).click();
  await expect(guardian.getByText("Lua", { exact: true })).toBeVisible();
  await expect(guardian.getByText("Adolescente (12 a 17 anos)")).toBeVisible();
  await expectNoSeriousA11yIssues(guardian);
  await guardian.getByRole("button", { name: "Retirar aprovação" }).click();
  await expect(guardian.getByText("Aprovação retirada.")).toBeVisible();
  await ctx.close();

  await page.goto("/conta");
  await expect(page).toHaveURL(/\/conta\/aguardando-responsavel$/);
  await expect(page.getByText("retirou a aprovação")).toBeVisible();
});
