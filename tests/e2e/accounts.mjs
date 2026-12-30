import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.argv[2];
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch();
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const back = (p) => p.getByTitle("Back to projects").click();
const title = (p, name) => p.getByText(name, { exact: true }).first().waitFor();
const rename = async (p, name) => {
  const input = p.getByLabel("Project name");
  await input.fill(name);
  await input.press("Enter");
  await p.locator("[data-writing]").waitFor({ state: "detached" });
};
async function device() {
  const p = await browser.newPage();
  p.setDefaultTimeout(6500);
  await p.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 let config
 window.google={accounts:{id:{
 initialize(c){config=c},
 renderButton(node){
 const button=document.createElement("button")
 button.textContent="Test identity"
 button.onclick=()=>config.callback({credential:config.nonce})
 node.appendChild(button)
 }
 }}}`,
    }),
  );
  await p.goto(base);
  await click(p, "Sign in");
  await click(p, "Sign in with Google");
  await click(p, "Test identity");
  await p.getByTitle("Account", { exact: true }).waitFor();
  return p;
}
try {
  const a = await device();
  assert.equal(await a.locator("article").count(), 0);
  await a.getByTitle("Account", { exact: true }).click();
  await click(a.getByRole("dialog"), "Copy guest projects");
  await a.getByLabel("Willow House").check();
  await click(a, "Copy selected");
  await title(a, "Synced");
  await back(a);
  assert.equal(await a.locator("article").count(), 1);
  await a.route("**/api/session", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await a.reload();
  await title(a, "Account unavailable. Showing guest projects on this device.");
  await a.getByTitle("Guest profile").waitFor();
  await click(a, "Retry connection");
  await a.getByTitle("Account", { exact: true }).waitFor();
  await title(a, "Willow House");
  assert.equal(await a.locator("article").count(), 1);
  const b = await device();
  await click(b, "Open Willow House");
  await b.context().setOffline(true);
  await rename(b, "Offline");
  await title(b, "Saved on this device. Cloud sync pending.");
  await click(a, "Open Willow House");
  await rename(a, "First device");
  await title(a, "Synced");
  await b.context().setOffline(false);
  await b.getByText(/Both versions|Another tab/).waitFor();
  await back(b);
  await title(b, "Offline (conflict)");
  await title(b, "First device");
  await b.getByTitle("Account", { exact: true }).click();
  await click(b, "Sync now");
  await click(b, "Sign out");
  await b.getByTitle("Guest profile").waitFor();
  assert.equal(await b.locator("article").count(), 6);
  assert.equal(await b.getByText(/Offline|First device/).count(), 0);
  await a.goto(base);
  await title(a, "Offline (conflict)");
  await title(a, "First device");
  await a.getByTitle("Options for First device").click();
  await click(a, "Version history");
  await click(
    a.locator(".revision").filter({ hasText: "Willow House" }),
    "Restore as copy",
  );
  await title(a, "Synced");
  assert.equal(
    await a.getByLabel("Project name").inputValue(),
    "Willow House · #1",
  );
  await back(a);
  await title(a, "First device");
} finally {
  await browser.close();
}
