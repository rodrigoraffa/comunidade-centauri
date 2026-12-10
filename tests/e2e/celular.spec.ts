import { expect, test } from "@playwright/test";
import { createConfirmedUser } from "./helpers";

const stamp = Date.now();
const password = "Senha1234segura";
const email = `celular-${stamp}@exemplo.test`;

test("no celular, o menu abre e leva ao cadastro", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Principal", exact: true })).toBeHidden();
  await page.getByText("Menu").click();
  const nav = page.getByRole("navigation", { name: "Principal (celular)" });
  await nav.getByRole("link", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/cadastrar$/);
  // Sem rolagem horizontal.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("no celular, as páginas cabem na tela", async ({ page }) => {
  // Páginas abertas a visitantes (D-035).
  for (const path of ["/calendario", "/iss", "/moderacao/politica"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  }

  // As demais exigem conta.
  await createConfirmedUser(email, password, `Celular ${stamp}`);
  await page.goto("/entrar?next=/forum");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/forum$/);
  for (const path of [
    "/forum",
    "/organizacoes",
    "/biblioteca",
    "/makers",
    "/filiacao",
    "/blog",
    "/podcast",
    "/cursos",
    "/assistente",
    "/selo",
    "/certificados",
    "/conta/carteirinha",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  }
});
