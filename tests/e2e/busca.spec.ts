import { expect, test } from "@playwright/test";
import { createConfirmedUser, sql } from "./helpers";

/** Busca do site com autocompletar (D-049). */
test("visitante abre a busca pelo atalho, vê sugestões e abre um resultado", async ({ page }) => {
  const tag = `nebulosa${Date.now().toString(36)}`;
  await sql(
    `insert into materials (kind, slug, title, summary, author_credit, license, status, published_at)
     values ('library', $1, $2, 'Material para o teste da busca', 'Clube', 'CC BY 4.0', 'published', now())`,
    [tag, `Guia da ${tag}`],
  );
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "O que você procura?" });
  // O atalho só funciona depois que a página carrega o JavaScript.
  await expect(async () => {
    await page.keyboard.press("/");
    await expect(box).toBeFocused({ timeout: 1000 });
  }).toPass();
  await box.fill(tag);
  const option = page.getByRole("option", { name: new RegExp(`Guia da ${tag}`) });
  await expect(option).toBeVisible();
  await box.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/biblioteca/${tag}$`));
});

test("Enter sem escolher leva à página de resultados; fórum só aparece para quem entrou", async ({ page }) => {
  const tag = `quasar${Date.now().toString(36)}`;
  const [forum] = await sql<{ id: string }[]>(
    `insert into forums (name, access, audience) values ($1, 'organization', 'registered') returning id`,
    [`Fórum ${tag}`],
  );
  await sql(`insert into topics (forum_id, title) values ($1, $2)`, [forum!.id, `Tópico ${tag}`]);

  await page.goto(`/busca?q=${tag}`);
  await expect(page.getByText(`Nada encontrado para “${tag}”.`)).toBeVisible();

  const email = `busca-${Date.now()}@exemplo.test`;
  await createConfirmedUser(email, "senha-forte-123", "Pessoa da Busca");
  await page.goto(`/entrar?next=${encodeURIComponent("/")}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/entrar/);

  await page.getByRole("link", { name: "Buscar no site" }).click();
  const box = page.getByRole("combobox", { name: "O que você procura?" });
  await box.fill(tag);
  await expect(page.getByRole("option", { name: new RegExp(`Tópico ${tag}`) })).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/busca\\?q=${tag}`));
  await expect(page.getByRole("link", { name: new RegExp(`Tópico ${tag}`) })).toBeVisible();
});
