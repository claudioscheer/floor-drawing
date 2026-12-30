import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(6000);
  await page.goto(process.env.PREVIEW_URL ?? "http://localhost:8765/");
  await page.getByRole("button", { name: "Open Willow House" }).click();
  const project = page.locator("input.projectName");
  const rename = async (field, value) => {
    await field.fill(value);
    await field.press("Enter");
    await page.locator("[data-writing]").waitFor({ state: "detached" });
  };
  await rename(project, "Home");
  await page.getByText("Living room", { exact: true }).click();
  const field = page.locator(".props label input").first();
  const language = page.locator(".language select");
  await language.selectOption("pt-BR");
  assert.equal(await field.inputValue(), "Sala de estar");
  await language.selectOption("en");
  await rename(project, "Kitchen");
  await rename(field, "Office");
  await language.selectOption("es");
  assert.equal(
    await field.inputValue(),
    "Office",
    "Changing languages translated a manually assigned room name",
  );
  assert.equal(
    await project.inputValue(),
    "Kitchen",
    "Changing languages translated the project name",
  );
  await page.getByText("Cocina", { exact: true }).waitFor();
  const badge = page.locator("svg.plan .roomname").first();
  await page.evaluate(() => document.fonts.ready);
  for (const name of ["WWW WWW WWW WWW", "Quarto de hóspedes e brinquedos"]) {
    await rename(field, name);
    assert.equal(await badge.getAttribute("aria-label"), name);
    const fits = await badge.evaluate((el) => {
      const rect = el.querySelector("rect").getBoundingClientRect();
      return [...el.querySelectorAll("text")].every((t) => {
        const b = t.getBoundingClientRect();
        return (
          b.left >= rect.left &&
          b.right <= rect.right &&
          b.top >= rect.top &&
          b.bottom <= rect.bottom
        );
      });
    });
    assert.ok(fits, "Label spills beyond its background");
  }
  await page.reload();
  await badge.waitFor();
  assert.equal(
    await badge.getAttribute("aria-label"),
    "Quarto de hóspedes e brinquedos",
  );
  await badge.click();
  assert.equal(await field.inputValue(), "Quarto de hóspedes e brinquedos");
  assert.match(await badge.locator("text").last().textContent(), /19,38 m²/);
  await language.selectOption("en");
  await page.getByTitle("Plan style").click();
  await page.getByRole("button", { name: "Presentation", exact: true }).click();
  assert.equal(await page.locator(".roomname").count(), 0);
  console.log(
    "Project and room names, localization, long labels, metric area, reload and presentation passed",
  );
} finally {
  await browser.close();
}
