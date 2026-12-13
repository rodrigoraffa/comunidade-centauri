import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

const stamp = Date.now();
const password = "Senha1234segura";
const person = { email: `formacao-${stamp}@exemplo.test`, name: `Professora ${stamp}` };
const slug = `oficina-e2e-${stamp}`;
const title = `Oficina de planisférios ${stamp}`;

async function expectNoSeriousA11yIssues(page: Page) {
  // Next 16 envia o <title> por streaming: esperar por ele antes de analisar.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

async function login(page: Page, next: string) {
  await page.context().clearCookies();
  await page.goto(`/entrar?next=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(person.email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await createConfirmedUser(person.email, password, person.name);
  // Oferta gratuita publicada (o cadastro pelo painel é coberto nos testes de integração).
  await sql(
    `insert into public.offerings (kind, slug, title, summary, format, starts_at, ends_at, workload_hours, seats, certificate, status, published_at)
     values ('event', $1, $2, 'Oficina para montar e usar planisférios.', 'online', now() + interval '5 days',
             now() + interval '5 days 2 hours', 2, 30, true, 'published', now())`,
    [slug, title],
  );
});

test.afterAll(async () => {
  await sql("update public.offerings set status = 'finished' where slug = $1", [slug]);
});

test("visitante vê os cursos e entra para o resto; com conta, Selo e validação de certificado abrem", async ({
  page,
}) => {
  await page.goto("/cursos");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  for (const path of ["/assistente", "/selo"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/entrar\?next=/);
  }
  // D-046: a validação de certificados é pública (mostra só o necessário).
  await page.goto("/certificados/AAAA-BBBB-CCCC");
  await expect(page.getByText("Nenhum certificado encontrado")).toBeVisible();

  await login(page, "/cursos");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/selo");
  await expect(page.getByRole("heading", { level: 1, name: "Selo Centauri de Qualidade" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/certificados");
  await page.getByLabel("Código de validação").fill("abc");
  await page.getByRole("button", { name: "Validar" }).click();
  await expect(page.getByText("Código em formato inválido")).toBeVisible();
  await page.goto("/certificados/AAAA-BBBB-CCCC");
  await expect(page.getByText("Nenhum certificado encontrado")).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("assistente: questionário gera plano personalizado e PDF", async ({ page }) => {
  await login(page, "/assistente");
  await page.getByLabel("Nome do clube ou projeto").fill("Clube Órion");
  await page.getByLabel("Tipo de instituição ou grupo").selectOption("public_school");
  await page.getByLabel("Faixa etária dos participantes").selectOption("15_17");
  await page.getByLabel("Nível escolar").selectOption("medio");
  await page.getByRole("checkbox", { name: "Astronomia" }).check();
  await page.getByLabel("Quantidade estimada de participantes").selectOption("11_25");
  await page.getByRole("checkbox", { name: "Binóculos" }).check();
  await page.getByRole("checkbox", { name: "Pátio ou quadra a céu aberto" }).check();
  await page.getByLabel("Disponibilidade de professores ou adulto responsável").selectOption("2_4h");
  await page.getByRole("checkbox", { name: "Divulgar ciência para a comunidade" }).check();
  await page.getByLabel("Interesse em olimpíadas científicas").selectOption("high");
  await page.getByLabel("Interesse em atividades práticas").selectOption("high");
  await page.getByLabel("Experiência anterior").selectOption("none");
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Gerar meu plano" }).click();

  await expect(page).toHaveURL(/\/assistente\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Plano do clube: Clube Órion" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sessão de observação com telescópio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Grupo de estudo para olimpíadas" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  const href = await page.getByRole("link", { name: "Baixar relatório em PDF" }).getAttribute("href");
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect((await res.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Formulário incompleto mostra erros sem perder o que foi marcado.
  await page.goto("/assistente");
  await page.getByRole("checkbox", { name: "Química" }).check();
  await page.getByRole("button", { name: "Gerar meu plano" }).click();
  await expect(page.getByText("Escolha o tipo de instituição ou grupo.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Química" })).toBeChecked();
});

test("inscrição gratuita, histórico, certificado com validação e PDF", async ({ page }) => {
  await login(page, `/cursos/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  // O título da aba chega junto com os metadados (transmitidos depois do conteúdo).
  await expect(page).toHaveTitle(new RegExp(title));
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Confirmar inscrição" }).click();
  await expect(page.getByText("Confirmada", { exact: false }).first()).toBeVisible();

  await page.goto("/conta/cursos");
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // Certificado emitido (a emissão pelo painel é coberta nos testes de integração).
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = () => Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join("");
  const code = `${part()}-${part()}-${part()}`;
  await sql(
    `insert into public.certificates (code, registration_id, holder_name, offering_title, offering_kind, workload_hours, starts_at, ends_at)
     select $1, r.id, $2, o.title, o.kind, o.workload_hours, o.starts_at, o.ends_at
     from public.registrations r join public.offerings o on o.id = r.offering_id where o.slug = $3`,
    [code, person.name, slug],
  );
  await page.goto("/conta/cursos");
  await expect(page.getByText(`Certificado ${code}`)).toBeVisible();
  const res = await page.request.get(`/certificados/${code}/pdf`);
  expect(res.status()).toBe(200);
  expect((await res.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Validação com conta.
  await page.goto(`/certificados/${code}`);
  await expect(page.getByRole("heading", { name: "Certificado válido" })).toBeVisible();
  await expect(page.getByText(person.name)).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.context().clearCookies();
  // D-046: sem conta, a validação é pública e mostra só o necessário.
  await page.goto(`/certificados/${code}`);
  await expect(page).toHaveURL(new RegExp(`/certificados/${code}$`));
  await expect(page.getByRole("heading", { name: "Certificado válido" })).toBeVisible();
  // Sem login, o PDF não é entregue.
  const anon = await page.request.get(`/certificados/${code}/pdf`, { maxRedirects: 0 });
  expect([303, 307]).toContain(anon.status());
});
