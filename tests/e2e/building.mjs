import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
const base = process.env.PREVIEW_URL ?? "http://localhost:8765/";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
page.setDefaultTimeout(8000);
const errors = [],
  results = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (
    r.url().startsWith("http") &&
    (new URL(r.url()).origin !== new URL(base).origin || r.method() !== "GET")
  )
    errors.push(r.method() + " " + r.url());
});
const button = (name) =>
  page.getByRole("button", { name, exact: true }).click();
const title = (name) => page.getByTitle(name, { exact: true }).click();
const floorButton = page.locator(".floors>button").first();
const read = () =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("forma.prototype.v1")).find((p) =>
        location.pathname.endsWith(p.id),
      ).floors,
  );
async function ask(q, expected, apply = true) {
  const before = await read();
  const field = page.getByLabel("Describe a change");
  await field.fill(q);
  await field.press("Enter");
  await page
    .locator(".proposal,.assistant .hint:not([role=status])")
    .first()
    .waitFor({ timeout: 60000 });
  const result = await page.evaluate(() => ({
    text: document.querySelector(".proposal p")?.textContent,
    notice: document.querySelector(".assistant .hint")?.textContent,
    raw: document.querySelector(".prediction code")?.textContent,
    info: document.querySelector(".prediction summary")?.textContent,
  }));
  const pass =
    !!result.raw &&
    (expected
      ? !!result.text?.includes(expected)
      : !result.text &&
        !!result.notice &&
        !result.notice.includes("unavailable"));
  results.push({ q, expected, ...result, pass });
  console.log(pass ? "pass" : "FAIL", q, "↦", result.text ?? result.notice);
  assert.deepEqual(await read(), before, "preview modified storage");
  if (result.text) await button(apply && pass ? "Apply" : "Cancel");
  if (!apply || !result.text) assert.deepEqual(await read(), before);
  if (apply) assert.ok(pass, JSON.stringify(result));
}
mkdirSync("tests/output", { recursive: true });
try {
  await page.goto(new URL("?variant=detail", base).href);
  const detail = page.locator("article h3");
  const first = await detail.textContent();
  await button("Next");
  assert.notEqual(await detail.textContent(), first);
  await button("Previous");
  assert.equal(await detail.textContent(), first);
  await page.goto(base);
  await page.getByTitle("Add to favorites", { exact: true }).first().click();
  await button("Favorites");
  assert.equal(await page.locator("article").count(), 3);
  await page
    .getByTitle("Remove from favorites", { exact: true })
    .first()
    .click();
  assert.equal(await page.locator("article").count(), 2);
  await button("All projects");
  await title("Help");
  await button("Close");
  await title("Guest profile");
  await button("Close");
  await title("List view");
  await title("Sort projects");
  await button("Name");
  assert.equal(
    await page.locator("article h3").first().textContent(),
    "Brooklyn Studio",
  );
  await title("Sort projects");
  await button("Largest area");
  assert.equal(
    await page.locator("article h3").first().textContent(),
    "Willow House",
  );
  await title("Grid view");
  const options = async (name, choice) => {
    await title("Options for " + name);
    await button(choice);
  };
  await options("Willow House", "Use plan cover");
  await options("Willow House", "Use 3D cover");
  await options("Willow House", "Duplicate");
  await options("Willow House copy", "Rename");
  await page.locator("input[name=name]").fill("Sandbox");
  await button("Save");
  await options("Sandbox", "Move to trash");
  await button("Trash");
  await button("Restore Sandbox");
  await button("All projects");
  await page.getByRole("button", { name: "Open Sandbox" }).waitFor();
  await button("Templates");
  await button("Use Cedar Loft");
  await title("Back to projects");
  await button("New project");
  const project = page.getByLabel("Project name");
  await project.fill("Connected home");
  await project.press("Enter");
  await ask("Add a 6 m by 6 m office", "Office");
  const view = () => page.locator("svg.plan").getAttribute("viewBox");
  const original = await view();
  await title("Zoom in");
  assert.notEqual(await view(), original);
  await title("Zoom out");
  await title("Fit plan");
  assert.equal(await view(), original);
  await title("Pan");
  await page.mouse.move(660, 420);
  await page.mouse.down();
  await page.mouse.move(810, 500, { steps: 8 });
  await page.mouse.up();
  assert.notEqual(await view(), original);
  await title("Fit plan");
  await title("Select");
  await title("Plan style");
  await button("Presentation");
  assert.equal(await page.locator(".roomname").count(), 0);
  await title("Plan style");
  await button("Furnished");
  await ask("Add a floor with an office and stairs", "Stairs", false);
  await ask("Add a floor with an elevator", "Elevator", false);
  await ask("Add a plant to the office", "Plant", false);
  await ask("Add a plant to the bedroom", null, false);
  await page.locator(".roomname").click();
  await page.locator(".swatches button").nth(1).click();
  assert.equal((await read())[0].rooms[0].finish, "#849e84");
  await title("Undo");
  await page.locator(".roomname").click();
  await ask("Furnish this room", "Desk");
  assert.deepEqual((await read())[0].items.map((i) => i.kind).sort(), [
    "Chair",
    "Desk",
    "Plant",
  ]);
  await title("Undo");
  await page.locator(".roomname").click();
  for (const kind of [
    "Sofa",
    "Armchair",
    "Coffee table",
    "Rug",
    "Plant",
    "Bed",
    "Nightstand",
    "Wardrobe",
    "Dining table",
    "Chair",
    "Counter",
    "Stove",
    "Sink",
    "Bathtub",
    "Toilet",
    "TV unit",
    "Desk",
  ]) {
    const noun = (kind === "Armchair" ? "an " : "a ") + kind.toLowerCase();
    await ask("Add " + noun, kind, false);
    await ask("Add a new room with " + noun, "Room · " + kind, false);
  }
  for (const [q, expected] of [
    ["Adicione uma planta", "Plant"],
    ["Pon una silla", "Chair"],
    ["Add a coffee table and two plants", "Coffee table"],
    ["Add a plant and a sofa", "Sofa · Plant"],
    ["Add two armchairs", "Armchair"],
    ["Add a door", "Door"],
    ["Add a window", "Window"],
    ["Add a window 1.5 m wide", "Window"],
    ["Add a door 90 cm wide", "Door"],
    ["Add an office with a desk, a window and a door", "Office"],
    ["Crie um escritório com uma mesa, duas cadeiras e uma planta", "Office"],
    [
      "Crea una oficina con un escritorio, una silla y una planta en portugués",
      "Escritório",
    ],
    ["Crie uma janela", "Window"],
    ["Añade una puerta", "Door"],
    ["Add a 2 m by 2 m office with 4 desks and 8 chairs", null],
    ["do not add a sofa", null],
    ["Add an office with a bed and a spaceship", null],
    ["Add a 3 m x 3 m x 28 m bedroom with a bed", null],
  ])
    await ask(q, expected, false);
  // A rotation crossing the wall in Willow House must work with enough clearance.
  await ask("Add a sofa", "Sofa");
  await title("Close");
  await page.locator("[data-item=Sofa]").click();
  await ask("Move it down 220 cm", "Move");
  for (const [q, angle] of [
    ["rotate it 90 degrees", 90],
    ["rotate it 270 degrees", 270],
    ["rotate it 37 degrees", 37],
    ["Rotate the sofa 45 degrees counterclockwise", 315],
  ]) {
    await ask(q, "Rotate");
    assert.equal((await read())[0].items[0].angle, angle);
    await title("Undo");
    await page.locator("[data-item=Sofa]").click();
  }
  const x = (await read())[0].items[0].x;
  await ask("Move the sofa half a meter to the left", "Move");
  assert.equal((await read())[0].items[0].x, x - 50);
  await button("Delete");
  await page.locator(".roomname").click();
  await ask("Add a desk", "Desk");
  await ask("Add a chair", "Chair");
  let floors = await read();
  const [desk, chair] = floors[0].items;
  assert.equal(desk.x, chair.x);
  assert.ok(chair.y - desk.y > 60);
  await title("Close");
  await page.locator("[data-item=Desk]").click();
  await ask("make this 17 m wide", null);
  await ask("Move it 2 m up", null);
  await title("Close");
  await ask("Create a floor with an office", "Floor");
  await ask("Adicione um andar com um escritório", "Floor");
  assert.equal((await read()).length, 3);
  await floorButton.click();
  await button("Hide floor below");
  assert.equal(await page.locator(".underlay").count(), 0);
  await floorButton.click();
  await button("Show floor below");
  assert.equal(await page.locator(".underlay").count(), 1);
  for (const q of [
    "Add an elevator with stops at 0 and 2",
    "Adicione um elevador",
    "Añade un ascensor",
    "Adicione uma escada",
    "Crea una escalera",
  ]) {
    await ask(q, /escada|escalera/.test(q) ? "Stairs" : "Elevator", false);
  }
  await ask("Add stairs between floors 0 and 2", null, false);
  await ask("Add an elevator with stops at 0 and 20", null, false);
  await ask("Add an elevator", "Elevator");
  const lift = (await read())[2].items.find((i) => i.kind === "Elevator");
  assert.equal(lift.stops.length, 3);
  await page.locator(".Furnished [data-item=Elevator]").click();
  await page.locator(".stops input").nth(1).uncheck();
  floors = await read();
  for (const f of floors)
    assert.deepEqual(f.items.find((i) => i.id === lift.id).stops, [
      floors[0].id,
      floors[2].id,
    ]);
  await title("Undo");
  assert.equal((await read())[0].items.at(-1).stops.length, 3);
  await title("Redo");
  await ask("Add stairs", "Stairs");
  floors = await read();
  assert.equal(floors[1].items.filter((i) => i.kind === "Stairs").length, 1);
  assert.ok(!floors[0].items.some((i) => i.kind === "Stairs"));
  await button("3D");
  const canvas = page.locator(".scene canvas");
  await canvas.waitFor();
  const pressed = async (name) =>
    assert.equal(
      await page
        .getByRole("button", { name, exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
  await pressed("Building");
  const stacked = await canvas.screenshot();
  await pressed("Translucent walls");
  await button("Translucent walls");
  assert.ok(!stacked.equals(await canvas.screenshot()));
  await button("Translucent walls");
  await button("Separated");
  assert.equal(await page.locator(".seeThrough").count(), 0);
  await pressed("Separated");
  assert.ok(!stacked.equals(await canvas.screenshot()));
  await title("Fit building");
  await button("Current floor");
  await pressed("Current floor");
  assert.ok(!stacked.equals(await canvas.screenshot()));
  await button("Building");
  await floorButton.click();
  await page
    .locator(".floors .menu")
    .getByRole("button", { name: "Floor 2", exact: true })
    .click();
  await pressed("Current floor");
  await button("Walk");
  await canvas.waitFor();
  const originalCanvas = await canvas.elementHandle();

  await button("Stairs → Floor 1");
  await page.locator(".floors").getByText("Floor 1", { exact: true }).waitFor();
  assert.equal(await page.locator(".journeys button").count(), 1);
  await button("Stairs → Floor 2");
  await button("Elevator → Ground floor");
  await page
    .locator(".floors")
    .getByText("Ground floor", { exact: true })
    .waitFor();
  await button("Elevator → Floor 2");
  await page.locator(".floors").getByText("Floor 2", { exact: true }).waitFor();
  await button("Go outside");
  await page
    .locator(".floors")
    .getByText("Ground floor", { exact: true })
    .waitFor();
  const exterior = await canvas.screenshot();
  await button("Go inside");
  assert.ok(!exterior.equals(await canvas.screenshot()));
  assert.ok(
    await originalCanvas.evaluate((el) => el.isConnected),
    "floor travel replaced the scene",
  );
  assert.deepEqual(await read(), floors);
  await button("Elevator → Floor 2");
  await page.locator(".floors").getByText("Floor 2", { exact: true }).waitFor();
  await button("2D");
  await page.locator(".Furnished [data-item=Elevator]").click();
  await button("Delete");
  assert.ok(
    (await read()).every((f) => !f.items.some((i) => i.id === lift.id)),
  );
  await title("Undo");
  assert.deepEqual(await read(), floors);
  await page.reload();
  assert.deepEqual(await read(), floors);
  await floorButton.click();
  await button("Copy layout");
  assert.equal((await read()).at(-1).items.length, 0);
  await title("Undo");
  await floorButton.click();
  await button("Duplicate floor");
  assert.equal((await read()).at(-1).items.length, 2);
  await title("Undo");
  await title("Add floor");
  await title("Furniture");
  await button("Elevator");
  await page.getByText("No clear space across these floors.").waitFor();
  assert.equal((await read()).at(-1).items.length, 0);
  await title("Back to projects");
  await button("New project");
  await title("Add floor");
  await title("Furniture");
  await button("Elevator");
  assert.equal((await read()).at(-1).items.at(-1).kind, "Elevator");
  await title("Close");
  await title("Furniture");
  await button("Stairs");
  assert.equal((await read()).at(-1).items.at(-1).kind, "Stairs");
  await title("Close");
  await button("Print");
  const pdf = await page.pdf({ printBackground: true });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  // A deterministic landing beside the starting point lets us walk directly
  // onto each end of the staircase, without using the destination buttons.
  const stairs = {
    id: "flight",
    kind: "Stairs",
    x: 100,
    y: 380,
    w: 112,
    h: 300,
    angle: 0,
    color: "#ceab86",
    stops: ["down", "up"],
  };
  const levels = stairs.stops.map((id, n) => ({
    id,
    name: n ? "Upstairs" : "Downstairs",
    items: [stairs],
    openings: [],
    rooms: [
      {
        id: "room" + n,
        name: "Hall",
        x: 0,
        y: 0,
        w: 600,
        h: 600,
        height: n ? 255 : 315,
        finish: "#d5c6b7",
      },
    ],
  }));
  async function loadLevels() {
    await page.evaluate((levels) => {
      const key = "forma.prototype.v1";
      const projects = JSON.parse(localStorage.getItem(key));
      projects.find((p) => location.pathname.endsWith(p.id)).floors = levels;
      localStorage.setItem(key, JSON.stringify(projects));
    }, levels);
    await page.reload();
  }
  await loadLevels();
  await button("Walk");
  await canvas.waitFor();
  const follow = await canvas.screenshot();
  await title("First person");
  assert.equal(
    await page.getByTitle("First person").getAttribute("aria-pressed"),
    "true",
  );
  assert.ok(!follow.equals(await canvas.screenshot()));
  await title("Third person");
  assert.equal(
    await page.getByTitle("Third person").getAttribute("aria-pressed"),
    "true",
  );
  await canvas.hover();
  await page.mouse.wheel(0, -220);
  await page.waitForTimeout(150);
  assert.ok(!follow.equals(await canvas.screenshot()));
  // Step past the solid side of the flight before approaching the low treads.
  for (let i = 0; i < 3; i++) await page.keyboard.press("s");
  await page.keyboard.down("a");
  await page
    .locator(".floors")
    .getByText("Upstairs", { exact: true })
    .waitFor();
  await page.keyboard.up("a");
  const upstairsView = await canvas.screenshot();
  await page.getByTitle("Backward", { exact: true }).hover();
  await page.mouse.down();
  await page
    .locator(".floors")
    .getByText("Downstairs", { exact: true })
    .waitFor();
  await page.mouse.up();
  assert.ok(
    !upstairsView.equals(await canvas.screenshot()),
    "camera should follow the character between floors",
  );
  assert.deepEqual(await read(), levels);
  // A legacy room leaves just 30 cm between the first tread and the wall.
  // One short step from the lower landing must let us climb back up.
  levels[0].rooms[0].h = 560;
  await loadLevels();
  await button("Walk");
  await button("Stairs → Upstairs");
  await floorButton.getByText("Upstairs", { exact: true }).waitFor();
  await button("Stairs → Downstairs");
  await floorButton.getByText("Downstairs", { exact: true }).waitFor();
  await page.keyboard.press("w");
  await floorButton.getByText("Upstairs", { exact: true }).waitFor();
  assert.deepEqual(await read(), levels);
  levels[0].rooms[0].h = 600;
  levels[0].openings.push({
    id: "swing",
    x: 0,
    y: 420,
    vertical: true,
    flip: true,
    w: 90,
    kind: "door",
  });
  await loadLevels();
  await page.locator("[data-clearance-warning]").waitFor();
  await page.locator("svg.plan [data-item=Stairs]").click();
  await button("Find clear space");
  await page
    .locator(".proposal")
    .getByText(/Downstairs .*Upstairs/)
    .waitFor();
  assert.deepEqual(await read(), levels);
  await button("Cancel");
  assert.deepEqual(await read(), levels);
  await button("Find clear space");
  await button("Apply");
  const fixed = await read();
  assert.notDeepEqual(fixed[0].items[0], stairs);
  assert.deepEqual(fixed[0].items[0], fixed[1].items[0]);
  assert.equal(await page.locator("[data-clearance-warning]").count(), 0);
  await title("Undo");
  assert.deepEqual(await read(), levels);
  // Enter the car on foot, using the on-screen button, then Space.
  for (const f of levels) {
    f.openings = [];
    f.items = [
      {
        ...stairs,
        kind: "Elevator",
        id: "car",
        x: 300,
        y: 100,
        w: 160,
        h: 160,
      },
    ];
  }
  await loadLevels();
  await button("Walk");
  await canvas.waitFor();
  await page.getByTitle("Forward", { exact: true }).hover();
  await page.mouse.down();
  const cabin = page.locator(".cabin");
  await cabin.waitFor();
  await page.mouse.up();
  await cabin.getByText("Space").waitFor();
  await page.keyboard.press("Space");
  await floorButton.getByText("Upstairs", { exact: true }).waitFor();
  await cabin.getByRole("button", { name: /Downstairs/ }).click();
  await floorButton.getByText("Downstairs", { exact: true }).waitFor();
  await title("First person");
  await page.keyboard.down("w");
  await cabin.waitFor({ state: "hidden" });
  await page.keyboard.up("w");
  await page.keyboard.down("s");
  await cabin.waitFor();
  await page.keyboard.up("s");
  await page.keyboard.press("Space");
  await floorButton.getByText("Upstairs", { exact: true }).waitFor();
  assert.deepEqual(await read(), levels);
  for (const f of levels) f.items = [];
  await loadLevels();
  await button("Walk");
  await canvas.waitFor();
  await title("First person");
  await page.mouse.move(600, 700);
  await page.mouse.down();
  await page.mouse.move(600, 300, { steps: 5 });
  await page.mouse.up();
  const ceiling = () =>
    page.screenshot({ clip: { x: 655, y: 425, width: 130, height: 130 } });
  const finish = await ceiling();
  for (let n = 0; n < 4; n++) {
    await page.keyboard.press("q");
    assert.ok(
      finish.equals(await ceiling()),
      "ceiling finish flickered while turning",
    );
  }
  await button("2D");
  await title("Furniture");
  await button("L-shaped stairs");
  const turns = page.getByRole("group", { name: "Turn on ascent" });
  await turns.getByRole("button", { name: "Left" }).click();
  await title("Rotate");
  const turned = await read();
  assert.equal(turned[0].items[0].turn, "left");
  assert.equal(turned[0].items[0].angle, 90);
  assert.deepEqual(turned[0].items[0], turned[1].items[0]);
  await title("Undo");
  assert.equal((await read())[0].items[0].angle, 0);
  await title("Redo");
  await page.reload();
  assert.deepEqual(await read(), turned);
  await button("Walk");
  await canvas.waitFor();
  await button("Stairs → Upstairs");
  await floorButton.getByText("Upstairs", { exact: true }).waitFor();
  await title("First person");
  await page.keyboard.down("s");
  await floorButton.getByText("Downstairs", { exact: true }).waitFor();
  await page.keyboard.up("s");
  await page.keyboard.down("w");
  await floorButton.getByText("Upstairs", { exact: true }).waitFor();
  await page.keyboard.up("w");
  assert.deepEqual(await read(), turned);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    results.filter((r) => !r.pass),
    [],
  );
  console.log(
    "Gallery, catalog, connections, walk, history and persistence passed",
  );
} finally {
  writeFileSync("tests/output/building.json", JSON.stringify(results, null, 2));
  await page.screenshot({ path: "tests/output/building.png" });
  await browser.close();
}
