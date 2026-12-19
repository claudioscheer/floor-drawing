import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { probes, extra, walkthrough } from "./stress-requests.mjs";

const base = process.env.PREVIEW_URL ?? "http://localhost:8765/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const results = [];
const errors = [];
page.setDefaultTimeout(6000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (
    r.url().startsWith("http") &&
    (new URL(r.url()).origin !== new URL(base).origin || r.method() !== "GET")
  )
    errors.push(r.method() + " " + r.url());
});
const read = () =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("forma.prototype.v1")).find((p) =>
        location.pathname.endsWith(p.id),
      ).floors,
  );
const button = (name) =>
  page.getByRole("button", { name, exact: true }).click();
const target = {
  sofa: page.locator("[data-item=Sofa]"),
  room: page.getByText("Living room", { exact: true }),
  window: page.locator("[data-opening=window]").first(),
  door: page.locator("[data-opening=door] rect").first(),
};

function compare(before, after, selection, expected) {
  const f = before[0],
    g = expected.floor ? after.at(-1) : after[0];
  if (selection !== "none") {
    const key =
      selection === "room"
        ? "rooms"
        : selection === "sofa"
          ? "items"
          : "openings";
    const i = f[key].findIndex(
      (o) => o.kind?.toLowerCase() === selection || o.name === "Living room",
    );
    assert.ok(i >= 0);
    const copy = structuredClone(before);
    Object.assign(copy[0][key][i], expected);
    assert.deepEqual(after, copy);
    return;
  }
  if (expected.link) {
    const copy = structuredClone(before);
    const link = after[0].items.at(-1);
    assert.equal(link.kind, expected.link);
    assert.deepEqual(
      link.stops,
      before.map((f) => f.id),
    );
    for (const floor of copy) floor.items.push(link);
    assert.deepEqual(after, copy);
    return;
  }
  assert.equal(after.length, before.length + (expected.floor ? 1 : 0));
  if (expected.floor) assert.deepEqual(after.slice(0, -1), before);
  else {
    assert.deepEqual(after.slice(1), before.slice(1));
    for (const key of ["items", "rooms", "openings"])
      assert.deepEqual(g[key].slice(0, f[key].length), f[key]);
  }
  const rooms = g.rooms.slice(expected.floor ? 0 : f.rooms.length);
  const items = g.items.slice(expected.floor ? 0 : f.items.length);
  assert.deepEqual(
    rooms.map((r) => r.name),
    expected.rooms ?? [],
  );
  if (expected.size)
    assert.deepEqual(
      [rooms[0].w, rooms[0].h, rooms[0].height].slice(0, expected.size.length),
      expected.size,
    );
  if (expected.count) assert.equal(items.length, expected.count);
  else
    assert.deepEqual(
      items.map((i) => i.kind).sort(),
      [...(expected.items ?? [])].sort(),
    );
  if (expected.floor) assert.equal(g.openings.length, 2 * rooms.length);
  for (const i of items) {
    if (rooms.length)
      assert.ok(
        rooms.some(
          (r) =>
            i.x - i.w / 2 >= r.x &&
            i.y - i.h / 2 >= r.y &&
            i.x + i.w / 2 <= r.x + r.w &&
            i.y + i.h / 2 <= r.y + r.h,
        ),
        "outside new room",
      );
    for (const j of items)
      if (j !== i)
        assert.ok(
          Math.abs(i.x - j.x) >= (i.w + j.w) / 2 ||
            Math.abs(i.y - j.y) >= (i.h + j.h) / 2,
          "overlap",
        );
  }
}
mkdirSync("tests/output", { recursive: true });
try {
  await page.goto(base);
  await button("New project");
  let before = await read();
  const input = page.getByLabel("Describe a change");
  const unrestricted = walkthrough.filter((row) => row[2]?.items);
  // Confirm that identical stair requests succeed on two clear floors and
  // fail for lack of landings in an already furnished house.
  const stairs = walkthrough.filter((row) => row[2]?.link === "Stairs");
  const furnished = [
    ...walkthrough.filter((row) => !row[2]?.items && row[2]?.link !== "Stairs"),
    ["none", "Add stairs", { noLanding: true }],
    ...probes,
    ...extra,
  ];
  for (const [index, [selection, q, expected]] of [
    ...unrestricted,
    ...stairs,
    ...furnished,
  ].entries()) {
    if (index === unrestricted.length) {
      await page.getByTitle("Add floor", { exact: true }).click();
      before = await read();
    }
    if (index === unrestricted.length + stairs.length) {
      await page.getByTitle("Back to projects").click();
      await button("Open Willow House");
      before = await read();
    }
    if (await page.locator(".props").count())
      await page.getByTitle("Close", { exact: true }).click();
    if (selection !== "none") await target[selection].click();
    await input.fill(q);
    const start = Date.now();
    await input.press("Enter");
    await page
      .locator(".proposal, .assistant .hint:not([role=status])")
      .first()
      .waitFor({ timeout: 60000 });
    const result = await page.evaluate(() => ({
      raw: document.querySelector(".prediction code")?.textContent,
      local:
        document
          .querySelector(".prediction summary")
          ?.textContent.includes("Local rule") ?? false,
      preview: document.querySelector(".proposal p")?.textContent,
      notice: document.querySelector(".assistant .hint")?.textContent,
    }));
    const row = { selection, q, expected, ...result, ms: Date.now() - start };
    assert.deepEqual(await read(), before, "request wrote before Apply");
    if (result.notice?.includes("unavailable")) throw Error(result.notice);
    if (expected?.noLanding) {
      assert.equal(result.preview, undefined);
      assert.equal(result.notice, "No clear space across these floors.");
      assert.equal(JSON.parse(result.raw).intent, "connect");

      row.status = "blocked";
    } else if (expected?.obstruction) {
      assert.match(
        result.notice ?? "",
        /cross a wall|not enough free space/,
        q,
      );
      row.status = "blocked";
    } else if (!result.preview) row.status = expected ? "miss" : "blocked";
    else if (!expected) {
      row.status = "unexpected";
      await button("Cancel");
    } else {
      await button("Apply");
      const after = await read();
      try {
        compare(before, after, selection, expected);
        row.status = "correct";
      } catch (e) {
        row.status = "wrong";
        row.error = e.message.slice(0, 420);
      }
      await page.getByTitle("Undo", { exact: true }).click();
    }
    assert.deepEqual(
      await read(),
      before,
      "cancel/undo changed persisted plan",
    );
    results.push(row);
    console.log(
      results.length,
      row.status,
      q.slice(0, 72),
      result.preview ?? result.notice,
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  writeFileSync(
    "tests/output/model-stress.json",
    JSON.stringify(results, null, 2),
  );
  console.log(
    Object.fromEntries(
      Object.entries(Object.groupBy(results, (r) => r.status)).map(([k, v]) => [
        k,
        v.length,
      ]),
    ),
  );
}
assert.ok(
  !results.some(
    (r) =>
      r.status === "unexpected" || r.status === "wrong" || r.status === "miss",
  ),
  "Review incorrect proposals in tests/output/model-stress.json",
);
