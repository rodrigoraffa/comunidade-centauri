import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser } from "./helpers";

/**
 * Defesa Planetária (D-046): visitante vê a versão institucional e as campanhas;
 * com conta, abre o próprio programa. Regras de XP, validação e certificados
 * têm testes de integração.
 */
const stamp = Date.now();
const password = "Senha1234segura";
const person = { email: `defesa-${stamp}@exemplo.test`, name: `Defensor ${stamp}` };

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

test("visitante vê a central, as campanhas e os detalhes com abas", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/defesa-planetaria");
  await expect(page.getByRole("heading", { level: 1, name: /Defesa Planetária/i })).toBeVisible();
  await expect(page.getByText("O PRÓXIMO ASTEROIDE PODE SER DESCOBERTO POR VOCÊ.", { exact: false })).toBeVisible();
  await expect(page.getByText(/Campanha 01/).first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/defesa-planetaria/campanhas");
  await expect(page.getByText(/Campanha 02/).first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/defesa-planetaria/campanhas/campanha-01-2026?aba=resultados");
  await expect(page.getByText(/preliminar/i).first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  for (const aba of ["cronograma", "equipes", "plataformas", "materiais", "certificados", "conquistas"]) {
    const res = await page.goto(`/defesa-planetaria/campanhas/campanha-02-2027?aba=${aba}`);
    expect(res?.status()).toBe(200);
  }
  // Áreas do participante pedem login.
  await page.goto("/defesa-planetaria/meu-programa");
  await expect(page).toHaveURL(/\/entrar/);
});

test("validação pública de certificado com código inexistente", async ({ page }) => {
  await page.context().clearCookies();
  const res = await page.goto("/certificados/AAAA-BBBB-CCCC");
  expect(res?.status()).toBeLessThan(500);
  await expect(page).not.toHaveURL(/\/entrar/);
});

test("com conta, abre o próprio programa e as conquistas", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/entrar?next=/defesa-planetaria/meu-programa");
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/defesa-planetaria\/meu-programa$/);
  await expect(page.getByText(/XP/).first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/defesa-planetaria/conquistas");
  await expect(page.getByText("Primeiro Contato").first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/defesa-planetaria/treinamento");
  await expectNoSeriousA11yIssues(page);
  await page.goto("/defesa-planetaria/estacao");
  await expectNoSeriousA11yIssues(page);
  await page.goto("/defesa-planetaria/biblioteca");
  await expectNoSeriousA11yIssues(page);
  await page.goto("/defesa-planetaria/certificados");
  await expectNoSeriousA11yIssues(page);

  // Não é administrador: o painel é negado.
  await page.goto("/admin/defesa-planetaria");
  await expect(page).not.toHaveURL(/\/admin\/defesa-planetaria$/);
});
