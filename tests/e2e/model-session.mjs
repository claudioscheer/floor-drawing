import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const base = process.env.PREVIEW_URL ?? "http://localhost:8765/";
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const input = page.getByLabel("Describe a change");
const sofa = page.locator("[data-item=Sofa]");
const button = (name) =>
  page.getByRole("button", { name, exact: true }).click();
async function ask(q) {
  await input.fill(q);
  await input.press("Enter");
}
const snapshot = () =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("forma.prototype.v1")).find(
        (p) => p.name === "Willow House",
      ).floors,
  );
try {
  await page.goto(base);
  await button("Open Willow House");
  const before = await snapshot();
  await sofa.click();

  // Interrupt only the first model download. Retry with the real file.
  await page.route("**/model/task.json", (route) => route.abort(), {
    times: 1,
  });
  await ask("move 16 cm left");
  await page.getByText("Model unavailable. Try again.").waitFor();
  assert.deepEqual(await snapshot(), before);

  // Change target while a request is pending. Release the actual checkpoint
  // after the second request has been sent to the same worker.
  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/model/edits.onnx",
    async (route) => {
      await hold;
      await route.continue();
    },
    { times: 1 },
  );
  const download = page.waitForRequest("**/model/edits.onnx");
  await ask("move 40 cm left");
  await download;
  await page.locator("[data-opening=window]").first().click();
  await ask("set the height to 95 cm");
  release();
  await page.locator(".proposal").waitFor({ timeout: 60000 });
  await button("Apply");
  const changed = structuredClone(before);
  changed[0].openings[0].height = 95;
  assert.deepEqual(await snapshot(), changed);
  await page.getByTitle("Undo", { exact: true }).click();
  assert.deepEqual(await snapshot(), before);

  await sofa.click();
  await ask("make it 2.4 m wide");
  await page.locator(".proposal").waitFor({ timeout: 60000 });
  await button("Cancel");
  assert.deepEqual(await snapshot(), before);
  // No file fetch should be necessary for either graph once loaded.
  await page.context().setOffline(true);
  await ask("make it 2.4 m wide");
  await button("Apply");
  await page.getByTitle("Undo", { exact: true }).click();
  assert.deepEqual(await snapshot(), before);
  await sofa.click();
  const expected = structuredClone(before);
  const item = expected[0].items.find((i) => i.kind === "Sofa");
  for (let step = 0; step < 12; step++) {
    await ask(
      [
        "move 7 cm right",
        "mova 3 cm para a esquerda",
        "mueve 1 cm hacia abajo",
      ][step % 3],
    );
    await button("Apply");
    if (step % 3 === 2) item.y += 1;
    else item.x += step % 3 === 0 ? 7 : -3;
    assert.deepEqual(await snapshot(), expected);
  }
  for (let i = 0; i < 12; i++)
    await page.getByTitle("Undo", { exact: true }).click();
  assert.deepEqual(await snapshot(), before);
  for (let i = 0; i < 12; i++)
    await page.getByTitle("Redo", { exact: true }).click();
  assert.deepEqual(await snapshot(), expected);
  await page.context().setOffline(false);
  await page.reload();
  await sofa.waitFor();
  assert.deepEqual(await snapshot(), expected);
  assert.deepEqual(errors, []);
  console.log(
    "Passed model retry, stale selection, offline editing, 12 cumulative edits, undo/redo and reload.",
  );
} finally {
  await browser.close();
}
