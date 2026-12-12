import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

const stamp = Date.now();
const password = "Senha1234segura";
const owner = { email: `dono-${stamp}@exemplo.test`, name: `Dona ${stamp}` };
const member = { email: `membro-${stamp}@exemplo.test`, name: `Membro ${stamp}` };
const moderator = { email: `mod-${stamp}@exemplo.test`, name: `Moderadora ${stamp}` };
const groupName = `Grupo Órion ${stamp}`;
const forumName = `Observação do céu ${stamp}`;
let forumId = "";
let inviteLink = "";
let topicUrl = "";
const phone = `11 9${String(stamp).slice(-4)}-${String(stamp).slice(-8, -4)}`;

async function expectNoSeriousA11yIssues(page: Page) {
  // Next 16 envia o <title> por streaming: esperar por ele antes de analisar.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

async function login(page: Page, email: string, next = "/conta") {
  await page.context().clearCookies();
  await page.goto(`/entrar?next=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await createConfirmedUser(owner.email, password, owner.name);
  await createConfirmedUser(member.email, password, member.name);
  const modId = await createConfirmedUser(moderator.email, password, moderator.name);
  await sql("insert into public.platform_roles (user_id, role) values ($1, 'moderator')", [modId]);
  const [forum] = await sql<{ id: string }[]>(
    "insert into public.forums (name, category_id) select $1, id from public.forum_categories where slug = 'astronomia' returning id",
    [forumName],
  );
  forumId = forum!.id;
});

test("visitante vê as organizações, mas entra antes de ver os fóruns (D-040)", async ({ page }) => {
  await page.goto("/organizacoes");
  await expect(page).toHaveURL(/\/organizacoes$/);
  await expectNoSeriousA11yIssues(page);
  for (const path of ["/forum", `/forum/${forumId}`, "/organizacoes/minhas"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/entrar\?next=/);
  }
  // Depois do login, volta para a página pedida.
  await page.goto("/forum");
  await page.getByLabel("E-mail").fill(member.email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/forum$/);
  await expect(page.getByRole("link", { name: forumName })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.goto("/organizacoes");
  await expectNoSeriousA11yIssues(page);
});

test("organização nova entra por solicitação; responsável aprovado convida participante (D-043)", async ({ page }) => {
  // Criação livre fechada: quem não é da administração vai para o processo de cadastro.
  await login(page, owner.email, "/organizacoes/nova");
  await expect(page).toHaveURL(/\/cadastrar-organizacao$/);
  // Organização aprovada pela administração (o painel exige 2FA; aqui direto no banco).
  const [org] = await sql<{ id: string; slug: string }[]>(
    "insert into public.organizations (type, name, slug, area, status) values ('independent_group', $1, $2, 'Astronomia', 'active') returning id, slug",
    [groupName, `grupo-orion-${stamp}`],
  );
  await sql(
    "insert into public.memberships (organization_id, user_id, role, status) select $1, id, 'group_admin', 'active' from auth.users where email = $2",
    [org!.id, owner.email],
  );
  await page.goto(`/o/${org!.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: groupName })).toBeVisible();
  await expect(page.getByText("Você participa como Administrador do grupo")).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.getByRole("link", { name: "Gerenciar" }).click();
  await page.getByLabel("E-mail da pessoa convidada").fill(member.email);
  await page.getByRole("button", { name: "Criar convite" }).click();
  const linkInput = page.getByLabel("Link do convite");
  await expect(linkInput).toBeVisible();
  inviteLink = new URL(await linkInput.inputValue()).pathname;
  expect(inviteLink).toMatch(/^\/convites\//);
  await expectNoSeriousA11yIssues(page);
});

test("convidado aceita o convite; outra conta não consegue", async ({ page }) => {
  await login(page, moderator.email, inviteLink);
  await page.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("outro e-mail");

  await login(page, member.email, inviteLink);
  await expect(page.getByRole("heading", { name: `Convite para ${groupName}` })).toBeVisible();
  await page.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(page.getByText("Você participa como Participante")).toBeVisible();
});

test("participante abre tópico e recebe notificação de resposta", async ({ page }) => {
  await login(page, member.email, `/forum/${forumId}`);
  await page.getByLabel("Título").fill("Como fotografar a Lua?");
  await page.getByLabel("Mensagem").fill("Tenho um celular e um tripé. Dicas?");
  await page.getByRole("button", { name: "Publicar tópico" }).click();
  await expect(page.getByRole("heading", { name: "Como fotografar a Lua?" })).toBeVisible();
  topicUrl = new URL(page.url()).pathname;
  await expectNoSeriousA11yIssues(page);

  await login(page, owner.email, topicUrl);
  await page.getByLabel("Sua resposta").fill(`Use o modo manual e baixe a exposição. Meu telefone é ${phone}.`);
  await page.getByRole("button", { name: "Publicar resposta" }).click();
  await expect(page.getByText("Resposta publicada.")).toBeVisible();

  await login(page, member.email, "/notificacoes");
  await expect(page.getByRole("link", { name: 'Nova resposta em "Como fotografar a Lua?"' })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("denúncia de dado pessoal oculta na hora; moderação decide", async ({ page }) => {
  await login(page, member.email, topicUrl);
  const reply = page.getByRole("listitem", { name: new RegExp(`Mensagem 2 de ${owner.name}`) });
  await reply.getByText("Denunciar", { exact: true }).click();
  await reply.getByLabel("Motivo").selectOption("personal_data");
  await reply.getByRole("button", { name: "Enviar denúncia" }).click();
  await expect(page.getByText("O conteúdo foi ocultado enquanto a moderação analisa.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(phone)).toHaveCount(0);
  await expect(page.getByText("Conteúdo ocultado pela moderação.")).toBeVisible();

  // Usuário comum não acessa a moderação.
  await page.goto("/moderacao");
  await expect(page).toHaveURL(/\/acesso-negado$/);

  await login(page, moderator.email, "/moderacao");
  await expect(page.getByText("Urgente").first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  const item = page.getByRole("listitem").filter({ hasText: phone });
  await item.getByLabel("Justificativa para ocultar").fill("Telefone pessoal exposto.");
  await item.getByRole("button", { name: "Ocultar" }).click();
  // Decidido, o caso sai da fila.
  await expect(item).toHaveCount(0);

  await login(page, owner.email, "/notificacoes");
  await expect(page.getByText("Uma mensagem sua foi ocultada pela moderação")).toBeVisible();
  await expect(page.getByText(/Telefone pessoal exposto/)).toBeVisible();
});

test("membro informa o nome completo e vê a carteirinha com o seu grupo e a categoria (D-036, D-037)", async ({
  page,
}) => {
  await login(page, owner.email, "/conta");
  await page.getByLabel("Nome completo").fill(`Dona Completa ${stamp}`);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Perfil atualizado.")).toBeVisible();

  await page.getByRole("link", { name: "Meus dados de membro e carteirinha" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Meus dados de membro" })).toBeVisible();
  const card = page.getByRole("article", { name: `Carteirinha de membro de Dona Completa ${stamp}` });
  await expect(card.getByText(groupName)).toBeVisible();
  await expect(card.getByText("Nebulosa")).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("página do grupo mostra a categoria e como ganhar pontos (D-037)", async ({ page }) => {
  await login(page, owner.email, "/organizacoes/minhas");
  await page.getByRole("link", { name: groupName }).click();
  const box = page.locator("section", { has: page.getByRole("heading", { name: "Categoria" }) });
  await expect(box.getByText("Nebulosa")).toBeVisible();
  await expect(box.getByText(/Faltam \d+ para Protoestrela/)).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});
