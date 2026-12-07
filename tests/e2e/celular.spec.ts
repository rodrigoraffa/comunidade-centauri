import { expect, test } from "@playwright/test";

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
