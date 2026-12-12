import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

const stamp = Date.now();
const password = "Senha1234segura";
const teacher = { email: `prof-${stamp}@exemplo.test`, name: `Professora ${stamp}` };
const title = `Roteiro de observação da Lua ${stamp}`;
let materialSlug = "";

// PDF mínimo válido (assinatura %PDF-) para o envio de arquivo.
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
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
  const userId = await createConfirmedUser(teacher.email, password, teacher.name);
  const [org] = await sql<{ id: string }[]>(
    "insert into public.organizations (type, slug, name) values ('independent_group', $1, $2) returning id",
    [`grupo-prof-${stamp}`, `Grupo da professora ${stamp}`],
  );
  await sql(
    "insert into public.memberships (organization_id, user_id, role, status) values ($1, $2, 'teacher', 'active')",
    [org!.id, userId],
  );
});

test("visitante abre calendário, Biblioteca e blog; Makers e podcast pedem login (D-040)", async ({ page }) => {
  for (const [path, heading] of [
    ["/calendario", "Calendário astronômico"],
    ["/biblioteca", "Biblioteca Centauri"],
    ["/blog", "Blog do Clube Centauri"],
    ["/sobre", "Sobre a Comunidade Centauri"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSeriousA11yIssues(page);
  }
  // Fora da prévia de dois meses, o calendário mostra o aviso do Membro Apoiador.
  await page.goto("/calendario?ano=2020&mes=1");
  await expect(page.getByRole("heading", { name: "Calendário completo para Membros Apoiadores" })).toBeVisible();
  for (const path of ["/makers", "/podcast", "/conteudos", "/biblioteca/novo", "/biblioteca/meus"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/entrar\\?next=${encodeURIComponent(path)}`));
  }

  await login(page, teacher.email, "/biblioteca");
  for (const [path, heading] of [
    ["/biblioteca", "Biblioteca Centauri"],
    ["/makers", "Centauri Makers"],
    // Com conta, blog e CentauriCast completos ficam em "Conteúdos do Clube".
    ["/blog", "Conteúdos do Clube"],
    ["/podcast", "Conteúdos do Clube"],
    ["/conteudos", "Conteúdos do Clube"],
    ["/conteudos?tipo=cursos", "Conteúdos do Clube"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSeriousA11yIssues(page);
  }
});

test("calendário troca de cidade e mostra o céu de hoje", async ({ page }) => {
  await page.goto("/calendario");
  await page.getByLabel("Cidade de referência").selectOption({ label: "Manaus (AM)" });
  await page.getByRole("button", { name: "Atualizar" }).click();
  await expect(page).toHaveURL(/cidade=1302603/);
  await expect(page.getByRole("heading", { name: /Céu de hoje/ })).toBeVisible();
});

test("professora envia material com arquivo e manda para revisão", async ({ page }) => {
  await login(page, teacher.email, "/biblioteca/novo");
  await expect(page.getByRole("heading", { name: "Enviar material para a Biblioteca" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Resumo").fill("Passo a passo para observar as fases da Lua com estudantes.");
  await page.getByLabel("Área").selectOption({ index: 1 });
  await page.getByLabel("Autoria").fill(teacher.name);
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  await expect(page).toHaveURL(/\/biblioteca\/.+\/editar/);
  materialSlug = new URL(page.url()).pathname.split("/")[2]!;

  // Arquivo com extensão de PDF mas conteúdo diferente é recusado.
  await page.getByLabel("Adicionar arquivo").setInputFiles({
    name: "falso.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("isto não é um PDF"),
  });
  await expect(page.getByText(/conteúdo do arquivo não corresponde/)).toBeVisible();

  await page
    .getByLabel("Adicionar arquivo")
    .setInputFiles({ name: "roteiro.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(page.getByText("roteiro.pdf enviado.")).toBeVisible();
  await expect(page.getByText("roteiro.pdf (125 B)")).toBeVisible();
  await page.getByRole("button", { name: "Enviar para revisão" }).click();
  await expect(page.getByText(/Em revisão/i).first()).toBeVisible();

  // Ainda não aparece no catálogo.
  await page.goto(`/biblioteca?q=${encodeURIComponent(String(stamp))}`);
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("material publicado pode ser baixado por quem entrou, com link temporário", async ({ page }) => {
  // A revisão com a conta administrativa (MFA) é coberta nos testes de integração.
  await sql(
    "update public.materials set status = 'published', published_at = now(), access = 'public' where slug = $1",
    [materialSlug],
  );
  await login(page, teacher.email, `/biblioteca?q=${encodeURIComponent(String(stamp))}`);
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  const href = await page.getByRole("link", { name: "roteiro.pdf" }).getAttribute("href");
  const res = await page.request.get(href!, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  const signed = res.headers()["location"]!;
  expect(signed).toContain("token=");
  const file = await page.request.get(signed);
  expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // Sem sessão, nem material público baixa: visitante é mandado para entrar (D-035).
  await page.context().clearCookies();
  const denied = await page.request.get(href!, { maxRedirects: 0 });
  expect([303, 307]).toContain(denied.status());
  expect(denied.headers()["location"]).toContain("/entrar");
});
