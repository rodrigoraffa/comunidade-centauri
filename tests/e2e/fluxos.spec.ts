import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { latestEmailLink, sql, totp } from "./helpers";

const stamp = Date.now();
const email = `e2e-${stamp}@exemplo.test`;
const password = "Senha1234segura";
const newPassword = "Outra5678segura";
let mfaSecret = "";

async function expectNoSeriousA11yIssues(page: Page) {
  // Next 16 envia o <title> por streaming: esperar por ele antes de analisar.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test.describe.configure({ mode: "serial" });

test("página inicial é acessível", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Conectado com o cosmos");
  await expectNoSeriousA11yIssues(page);
});

test("cadastro valida campos e exige declaração de maioridade", async ({ page }) => {
  await page.goto("/cadastrar");
  await expectNoSeriousA11yIssues(page);
  await page.getByLabel("Nome").fill("Pessoa E2E");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("curta");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("A senha precisa de pelo menos 8 caracteres.")).toBeVisible();
  await expect(page.getByText("apenas para maiores de 18 anos nesta fase")).toBeVisible();
});

test("cadastro, confirmação por e-mail e perfil", async ({ page }) => {
  await page.goto("/cadastrar");
  await page.getByLabel("Nome").fill("Pessoa E2E");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("Enviamos um link de confirmação")).toBeVisible();

  await page.goto(await latestEmailLink(email));
  await expect(page).toHaveURL(/\/conta$/);
  await expect(page.getByRole("heading", { name: "Meu perfil" })).toBeVisible();

  await page.getByLabel("Município (código IBGE)").fill("3550308");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Perfil atualizado.")).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("login com senha errada falha e usuário comum não entra no painel", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("errada123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("E-mail ou senha incorretos");

  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/conta$/);

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/acesso-negado$/);
});

test("administrador precisa de 2FA para o painel e vê usuários e auditoria", async ({ page }) => {
  const [user] = await sql<{ id: string }[]>("select id from auth.users where email = $1", [email]);
  await sql("delete from public.platform_roles where role = 'super_admin'");
  await sql("insert into public.platform_roles (user_id, role) values ($1, 'super_admin')", [user!.id]);

  await page.goto("/entrar?next=/admin");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/conta\/seguranca\?motivo=admin/);

  await page.getByRole("button", { name: "Ativar verificação em duas etapas" }).click();
  const secret = (await page.locator("code").innerText()).trim();
  mfaSecret = secret;
  await page.getByLabel("Código do aplicativo").fill(totp(secret));
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Ativada.")).toBeVisible();

  await page.getByRole("link", { name: "Ir para o painel" }).click();
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto(`/admin/usuarios?q=${encodeURIComponent(email)}`);
  await expect(page.getByText(email)).toBeVisible();

  await page.goto("/admin/auditoria");
  await expect(page.getByText("auth.mfa_enroll").first()).toBeVisible();

  // Fase 5: planos, financeiro e chamados.
  for (const [path, heading] of [
    ["/admin/planos", "Planos de filiação"],
    ["/admin/financeiro", "Financeiro"],
    ["/admin/suporte", "Chamados"],
    // Fase 6: cursos, Selo e critérios.
    ["/admin/cursos", "Cursos e eventos"],
    ["/admin/selo", "Selo Centauri"],
    ["/admin/selo/criterios", "Critérios do Selo"],
    // Membro Apoiador (D-039).
    ["/admin/apoiadores", "Membros Apoiadores"],
    // D-043: solicitações de organizações.
    ["/admin/organizacoes/solicitacoes", "Solicitações de organizações"],
    ["/admin/paginas", "Páginas públicas"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoSeriousA11yIssues(page);
  }

  // Novo login pede o código do autenticador.
  const menu = page.getByRole("navigation", { name: "Principal", exact: true });
  await menu.getByText("Conta", { exact: true }).click();
  await menu.getByRole("button", { name: "Sair" }).click();
  await page.goto("/entrar?next=/admin");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  await page.getByLabel("Código").fill(totp(secret));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();

  await sql("delete from public.platform_roles where user_id = $1", [user!.id]);
});

test("recuperação de senha por e-mail (com 2FA)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/recuperar-senha");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se houver uma conta com esse e-mail")).toBeVisible();

  await page.goto(await latestEmailLink(email, "Reset"));
  // A conta tem 2FA (teste anterior): o código é pedido antes de trocar a senha.
  await expect(page).toHaveURL(/\/entrar\/verificacao/);
  // Espera a próxima janela de 30 s para não reaproveitar o código já usado.
  await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
  await page.getByLabel("Código").fill(totp(mfaSecret));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/redefinir-senha$/);
  await page.getByRole("textbox", { name: "Nova senha", exact: true }).fill(newPassword);
  await page.getByLabel("Repita a nova senha").fill(newPassword);
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByText("Senha alterada com sucesso.")).toBeVisible();
});

test("link de e-mail inválido volta ao login com aviso", async ({ page }) => {
  await page.goto("/auth/confirmar?token_hash=invalido&type=email");
  await expect(page).toHaveURL(/\/entrar\?erro=link/);
  await expect(page.locator("main").getByRole("alert")).toContainText("inválido ou expirou");
});

test("redirecionamento externo após login é bloqueado", async ({ page }) => {
  await page.goto("/entrar?next=//mal.example");
  await expect(page.locator('input[name="next"]')).toHaveValue("/conta");
});
