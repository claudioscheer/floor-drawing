import { floors } from "./database.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base = process.env.PREVIEW_URL ?? "http://localhost:8765/";
const browser = await chromium.launch();
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const rename = async (p, name) => {
  const field = p.getByLabel("Project name");
  await field.fill(name);
  await field.press("Enter");
  await p.locator("[data-writing]").waitFor({ state: "detached" });
};
const key = "forma.prototype.v1";
try {
  const c = await browser.newContext();
  const a = await c.newPage(),
    b = await c.newPage();
  for (const p of [a, b]) {
    p.setDefaultTimeout(4500);
    await p.goto(base);
    await p.locator("article").first().waitFor();
  }
  await click(a, "New project");
  await rename(a, "Draft A");
  await click(b, "New project");
  await rename(b, "Draft B");
  await b.goto(base);
  await b.locator("article").first().waitFor();
  assert.equal(
    await b.getByText("Draft A", { exact: true }).count(),
    1,
    "tab B erased Draft A",
  );
  await click(b, "Open Draft A");
  await rename(a, "Mine");
  await rename(b, "Theirs");
  await b.goto(base);
  await b.getByText("Mine", { exact: true }).waitFor();
  await b.getByText(/Theirs/).waitFor();
  await click(b, "Open Mine");
  const download = b.waitForEvent("download");
  await b.getByTitle("Download project").click();
  const file = await (await download).path();
  await b.getByTitle("Back to projects").click();
  await b.locator("input[type=file]").setInputFiles(file);
  await b.getByLabel("Project name").waitFor();
  await b.getByTitle("Back to projects").click();
  assert.equal(await b.getByText("Mine", { exact: true }).count(), 2);
  await c.close();
  for (const bad of ['[{"name":', '{"version":4}', '[{"floors":[]}]']) {
    const p = await browser.newPage();
    await p.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, bad]);
    await p.goto(base);
    await p
      .getByText(/could not be read/i)
      .first()
      .waitFor({ timeout: 5000 });
    await click(p, "New project");
    await rename(p, "Safe");
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), bad);
    await p.close();
  }
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(base);
  await click(p, "Open Willow House");
  const original = await floors(p);
  const sofa = p.locator("[data-item=Sofa]");
  await sofa.click();
  await p.getByTitle("Rotate", { exact: true }).click();
  await p.getByText(/That would cross a wall/).waitFor();
  assert.deepEqual(await floors(p), original);
  const box = await sofa.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, box.y - 120, { steps: 10 });
  await p.mouse.up();
  assert.deepEqual(await floors(p), original);
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put;
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await rename(p, "Backup before leaving");
  await p.getByText(/Unsaved changes/).waitFor();
  const rescue = p.waitForEvent("download");
  await click(p, "Back up all projects");
  const backup = await (await rescue).path();
  await click(p, "Try again");
  await p.getByText("Saved locally", { exact: true }).waitFor();
  await p.reload();
  await p.getByLabel("Project name").waitFor();
  assert.equal(
    await p.getByLabel("Project name").inputValue(),
    "Backup before leaving",
  );
  const restore = await browser.newPage();
  await restore.goto(base);
  await restore.locator("input[type=file]").setInputFiles(backup);
  await restore.getByText("Backup before leaving", { exact: true }).waitFor();
  console.log("Full storage, backup, retry and placement safeguards passed");
  console.log(
    "Independent tabs, concurrent edits, project file round trip and recovery passed",
  );
} finally {
  await browser.close();
}
