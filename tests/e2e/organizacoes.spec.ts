import { createHash, randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

const stamp = Date.now();
const password = "Senha1234segura";
const leader = { email: `lider-${stamp}@exemplo.test`, name: `Líder ${stamp}` };
const other = { email: `outra-${stamp}@exemplo.test`, name: `Outra ${stamp}` };
const token = randomBytes(24).toString("base64url");
const orgName = `Equipe Foguetes ${stamp}`;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4XmOUt6plYGBgYgADAAnUANoE5ejmAAAAAElFTkSuQmCC",
  "base64",
);

async function expectNoSeriousA11yIssues(page: Page) {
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
  await createConfirmedUser(leader.email, password, leader.name);
  await createConfirmedUser(other.email, password, other.name);
  // Link gerado pela administração (o painel exige 2FA; aqui direto no banco, só o hash).
  await sql(
    "insert into public.organization_requests (org_name, form_token_hash, form_token_expires_at) values ($1, $2, now() + interval '30 days')",
    [orgName, createHash("sha256").update(token).digest("hex")],
  );
});

test("visitante conhece o processo e pede o cadastro sem conta (D-043)", async ({ page }) => {
  await page.goto("/planos");
  await page.getByRole("link", { name: "Conhecer o processo de cadastro" }).click();
  await expect(page).toHaveURL(/\/cadastrar-organizacao$/);
  await expect(page.getByRole("heading", { level: 1, name: /Cadastre sua organização/ })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel("Nome da organização").fill(`Clube Contato ${stamp}`);
  await page.getByLabel("Seu nome").fill("Ana Contato");
  await page.getByLabel("Seu e-mail").fill(`contato-${stamp}@exemplo.test`);
  await page.getByLabel("Cidade").fill("Santos");
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(page.getByRole("status")).toContainText("Pedido recebido");
  const rows = await sql<{ status: string }[]>("select status from public.organization_requests where org_name = $1", [
    `Clube Contato ${stamp}`,
  ]);
  expect(rows[0]?.status).toBe("awaiting_form");
});

test("formulário exige conta; responsável cumpre a missão em etapas, com logo, e envia (D-044)", async ({ page }) => {
  const path = `/cadastrar-organizacao/formulario/${token}`;
  await page.context().clearCookies();
  await page.goto(path);
  await expect(page).toHaveURL(/\/entrar\?next=/);

  await login(page, leader.email, path);
  await expect(page).toHaveURL(/\/cadastrar-organizacao\/solicitacao\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: /Missão: colocar/ })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  const next = page.getByRole("button", { name: "Próxima etapa" });

  // Etapa 1: não avança sem os obrigatórios.
  await next.click();
  await expect(page.getByText("Preencha os campos obrigatórios desta etapa")).toBeVisible();
  await page.getByLabel("Categoria").selectOption("rocket_team");
  await page.getByLabel("Cidade").fill("Campinas");
  await page.getByLabel("Estado").selectOption("SP");
  await page.getByLabel("Data de fundação").fill("2022-03-01");
  await page.getByLabel("Site oficial").fill("https://exemplo.org");
  await page.getByLabel("Redes sociais").fill("@equipefoguete");
  await next.click();
  await expect(page.getByRole("heading", { name: /Etapa 2 de 5: Responsável/ })).toBeVisible();

  await page.getByLabel("Nome completo").fill("Maria da Silva Souza");
  await page.getByLabel("E-mail").fill(leader.email);
  await page.getByLabel("Telefone com DDD").fill("(19) 99999-0000");
  await page.getByLabel("Cargo ou função").fill("Professora de física");
  await next.click();

  await page.getByLabel("Astronáutica e foguetes").check();
  await page
    .getByLabel("Descrição das atividades")
    .fill("Construímos foguetes de garrafa PET e participamos de mostras de foguetes.");
  await next.click();

  // Etapa 4: logo (vai para a página pública depois da aprovação).
  await expect(page.getByRole("heading", { name: /Etapa 4 de 5: Logo e materiais/ })).toBeVisible();
  await page.getByLabel("Imagem do logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Enviar logo" }).click();
  await expect(page.getByRole("img", { name: "Logo enviado" }).first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await next.click();

  // Etapa 5: prévia da página com o que foi digitado.
  await expect(page.getByText("Equipe de foguetes · Campinas/SP")).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel(/Confirmo que as informações/).check();
  await page.getByRole("button", { name: "Enviar para aprovação" }).click();
  await expect(page.getByRole("heading", { name: "Missão enviada!" })).toBeVisible();

  await page.goto("/organizacoes/minhas");
  await expect(page.getByRole("heading", { name: "Minhas solicitações de cadastro" })).toBeVisible();
  await expect(page.getByText(orgName)).toBeVisible();
  await expect(page.getByText("Recebida")).toBeVisible();
});

test("outra conta não abre o formulário já ligado ao responsável; painel é só da administração", async ({ page }) => {
  await login(page, other.email, `/cadastrar-organizacao/formulario/${token}`);
  await expect(page.getByText("já foi preenchido por outra conta")).toBeVisible();
  await page.goto("/admin/organizacoes/solicitacoes");
  await expect(page).toHaveURL(/\/acesso-negado/);
});
