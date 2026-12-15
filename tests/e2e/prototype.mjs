import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const title = (name) => page.getByTitle(name, { exact: true }).click();
  const base = process.env.PREVIEW_URL ?? "http://localhost:8765/";
  await page.goto(base);
  await page.getByRole("heading", { name: "My projects" }).waitFor();
  assert.equal(await page.locator("article").count(), 6);
  await button("Favorites");
  assert.equal(await page.locator("article").count(), 2);
  await button("All projects");
  await page.getByLabel("Search").fill("Willow");
  assert.equal(await page.locator("article").count(), 1);
  await button("Open Willow House");
  const width = page.getByLabel("Width", { exact: true });
  async function resize(edge, dx, dy) {
    const box = await page
      .locator('[data-resize="' + edge + '"] .hit')
      .boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  }
  await page.locator("[data-opening=window]").first().click();
  const request = page.getByLabel("Describe a change");
  await request.fill("reduce the size of the window to 1m");
  await request.press("Enter");
  await page.locator(".prediction").waitFor({ timeout: 30000 });
  const actual = JSON.parse(
    await page.locator(".prediction code").textContent(),
  );
  assert.equal(actual.command.action, "resize");
  assert.deepEqual(actual.command.width, { value: 1, unit: "m" });
  assert.doesNotMatch(
    await page.locator(".prediction").textContent(),
    /Local rule/,
  );
  await button("Apply");
  assert.equal(await width.inputValue(), "1 m");
  await resize("e", 25, 0);
  assert.ok(parseFloat(await width.inputValue()) > 1);
  await title("Undo");
  await title("Undo");
  const language = page.getByLabel("Language");
  await language.selectOption("pt-BR");
  await page.reload();
  await page.getByText("Térreo", { exact: true }).waitFor();
  await page.locator("[data-item=Sofa]").click();
  assert.equal(
    await page.getByLabel("Largura", { exact: true }).inputValue(),
    "2,35 m",
  );
  await resize("se", 30, 20);
  assert.notEqual(
    await page.getByLabel("Largura", { exact: true }).inputValue(),
    "2,35 m",
  );
  assert.notEqual(
    await page.getByLabel("Profundidade", { exact: true }).inputValue(),
    "0,94 m",
  );
  await title("Desfazer");
  await language.selectOption("es");
  await page.getByText("Planta baja", { exact: true }).waitFor();
  await language.selectOption("en");
  await page.getByText("Living room", { exact: true }).click();
  await resize("e", 15, 0);
  await page.getByText(/Kitchen changes/).waitFor();
  await button("Cancel");
  await width.fill("5,4 m");
  await width.press("Enter");
  await page.getByText(/Kitchen changes/).waitFor();
  await button("Cancel");
  assert.equal(await width.inputValue(), "5.1 m");
  await width.fill("540 cm");
  await width.press("Enter");
  await button("Move shared wall");
  assert.equal(await width.inputValue(), "5.4 m");
  await title("Undo");
  await page.locator("[data-item=Sofa]").click();
  const input = page.getByLabel("Describe a change");
  await input.fill("Move it 30 cm left");
  await input.press("Enter");
  await page.locator(".prediction").waitFor({ timeout: 30000 });
  await page.getByText(/Local rule/).waitFor();
  await button("Apply");
  await title("Close");
  await button("3D");
  await page.locator("canvas").waitFor();
  await button("Walk");
  await page.keyboard.press("w");
  await button("2D");
  await page.getByText("Ground floor", { exact: true }).click();
  await button("First floor");
  await title("Back to projects");
  await button("New project");
  await button("Draw a room");
  await page.mouse.move(394, 336);
  await page.mouse.down();
  await page.mouse.move(771, 630, { steps: 10 });
  await page.mouse.up();
  await width.waitFor();
  const bounds = await page.locator(".highlight").boundingBox();
  await title("Door");
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y);
  await button("Flip swing");
  await title("Window");
  await page.mouse.click(bounds.x, bounds.y + bounds.height / 2);
  await title("Furniture");
  await page.getByPlaceholder("Search furniture").fill("Sofa");
  await button("Sofa");
  await title("Rotate");
  await page.reload();
  assert.equal(await page.locator("[data-item=Sofa]").count(), 1);
  await title("Back to projects");
  await title("Options for Untitled project");
  await button("Archive");
  await button("Archived");
  await title("Options for Untitled project");
  await button("Restore");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("All projects");
  await button("Open Willow House");
  await title("Furniture");
  await button("Plant");
  assert.deepEqual(errors, []);
  console.log(
    "Passed gallery, resizing, preview, undo, assistant, 3D, floors, placement, persistence and mobile checks.",
  );
} finally {
  await browser.close();
}
