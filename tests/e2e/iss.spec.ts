import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Os dados orbitais vêm do CelesTrak: se o serviço estiver fora, a página mostra um aviso.
test("passagens da ISS: escolher capital calcula no navegador", async ({ page }) => {
  await page.goto("/iss");
  await expect(page.getByRole("heading", { name: "Observe a ISS" })).toBeVisible();
  const unavailable = page.getByText("Não conseguimos obter os dados orbitais da ISS agora.");
  if (await unavailable.isVisible()) return;

  await expect(page.getByText("sua localização é usada só neste aparelho")).toBeVisible();
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.getByLabel("Ou escolha uma capital").selectOption({ label: "São Paulo (SP)" });
  await expect(page.getByRole("heading", { name: /Próximas passagens visíveis — São Paulo/ })).toBeVisible();
  await expect(page.getByText("Calculando…")).toHaveCount(0);
  // O cálculo é local: nada sai do navegador com a localização.
  expect(requests.filter((u) => /lat|lon|-23\.5/.test(u))).toEqual([]);

  // Mapa da trajetória (D-051): só carrega ao abrir. Blocos do OpenStreetMap bloqueados no teste.
  await page.route(/tile\.openstreetmap\.org/, (r) => r.abort());
  const mapButton = page.getByRole("button", { name: "Ver mapa da trajetória" }).first();
  if (await mapButton.isVisible()) {
    await expect(page.locator(".leaflet-container")).toHaveCount(0);
    await mapButton.click();
    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect(page.locator(".leaflet-tooltip").filter({ hasText: "São Paulo (SP)" })).toBeVisible();
    await expect(page.getByText("colaboradores do OpenStreetMap")).toBeVisible();
  }

  // Next 16 envia o <title> por streaming: esperar por ele antes de analisar.
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("passagens da ISS: localização do aparelho", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -22.9, longitude: -47.06 });
  await page.goto("/iss");
  const button = page.getByRole("button", { name: "Usar minha localização" });
  if (!(await button.isVisible())) return; // dados orbitais indisponíveis
  await button.click();
  await expect(page.getByRole("heading", { name: /sua localização atual/ })).toBeVisible();
});
