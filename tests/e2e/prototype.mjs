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
  await page.getByText("Living room", { exact: true }).click();
  const width = page.getByLabel("Width", { exact: true });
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
