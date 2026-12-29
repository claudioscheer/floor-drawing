# Forma prototype

Forma is an interactive home design prototype on the `rewrite` branch. Run it with Node.js 24 and npm.

```sh
npm ci
npm run prototype
```

Open [Forma](http://localhost:8765/). Projects save in this browser for this origin. Clearing site data removes local changes. The original application and database migrations remain on `main`.

## Keeping projects safe

Guest projects stay in IndexedDB on the current browser origin. The first visit imports valid drafts from `forma.prototype.v1` and leaves the original record alone. If recovery is incomplete, use **Download original**. Use **Download project** or **Back up all projects** to save an editable file. **Import project** creates new copies. Back up before clearing site data.

Sign in from the gallery to open your private workspace. Choose **Account → Copy guest projects** to transfer selected projects from the same origin. Originals stay in the guest gallery. Edits save locally first. Keep the page open until you see **Synced** before switching devices. If two devices change the same project, look for the conflict copy in Projects. Under a project’s menu, **Version history → Restore as copy** creates a new project from an earlier server revision.

The account service is optional. Guest mode works without it. Sign-out revokes the server session. Local copies remain in the browser profile for synchronization. Use separate browser profiles on shared computers and clear site data after confirming all changes have synced. An offline editor can keep working while open. Reopening a private workspace requires an active server session.

## Running Google sign-in locally

Use Go 1.26.1 or later and PostgreSQL 16. Create a dedicated empty database with a user that can create tables. For a local Docker database, set a unique random password first.

```sh
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker run -d --name forma-db -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=forma -e POSTGRES_PASSWORD \
  -v forma-data:/var/lib/postgresql/data postgres:16-alpine
cp -n .env.example .env
chmod 600 .env
```

Set the database password in the ignored `.env`. Use a [Google Web client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) with the JavaScript origins `http://localhost:8765` and `http://127.0.0.1:8765`. Enter only its public client ID in `GOOGLE_CLIENT_ID`. The API validates the Google credential and issues a seven-day session. See [Google’s verification guide](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

```sh
set -a
. ./.env
set +a
(cd server && go run .)
```

Start or restart Vite in a second terminal. Vite forwards `/api/` to `FORMA_API`. Use the same origin each time. For deployment, register a separate production client, set `FORMA_ORIGIN` to the exact HTTPS origin, use a private database with TLS, and proxy `/api/` to the Go service on the same origin. Serve only `dist/` publicly. Configure database backups, retention, rate limits and monitoring before launch.

Run `cd server && go test ./...` for request checks. For integration tests, point `FORMA_TEST_DATABASE_URL` at a separate disposable PostgreSQL database. After building the frontend and installing Playwright Chromium, run `FORMA_BROWSER_TEST=1 go test -count=1 ./...` from `server/`. Only the tests substitute the Google identity provider. Verify a real sign-in separately in each deployment.

## Try the editor

1. Open **Willow House**. Select the Living room label. Change the width from 5.1 m to 5.4 m and press Enter. Check the affected strip and the new kitchen width before you accept or cancel.
2. Select a window. Ask "reduce the size of the window to 1m". Expand **Model output** to inspect the local prediction, then apply the preview or cancel. Drag either end of the window to resize it manually.
3. Choose **3D** and drag to orbit. On a multi-story project, choose **Building** for the assembled structure, **Separated** to inspect every furnished story, or **Current floor** for one level. **Fit building** resets the camera.
4. Start a new project, choose **Room** and drag a rectangle. Place doors and windows by clicking a wall. Choose an item in **Furniture**, then drag it into position.

The gallery supports [grid](http://localhost:8765/?variant=grid), [list](http://localhost:8765/?variant=list) and [detail](http://localhost:8765/?variant=detail) views. The development build includes a comparison switcher. The sample covers are rendered from their initial layouts. Edited projects use live plan previews.

Use the globe menu to switch between English, Brazilian Portuguese and Spanish. Select a room or piece of furniture and drag its edges or corners. Enter an exact dimension with a unit in the properties panel and press Enter.

## Browser model

The first edit downloads about 157 MiB of model files plus the WebAssembly runtime. Commands that need the original decoder bring the total to 324 MiB. The worker runs mT5 locally with ONNX Runtime Web. **Model output** shows the prediction. **Local rule** marks a fallback. The editor checks measurements, plans placements and waits for **Apply** before saving. Undo reverses the whole request.

| Selection | Try this |
| --- | --- |
| Sofa | Move it 30 cm left |
| Sofa | Deixe o sofá com 1,2 m de altura |
| Room | Set the ceiling height to 3.2 m |
| Window | Mueve la ventana 10 cm a la derecha |
| None | Add an office with a plant in Spanish |
| None | Add a 4 m by 5 m bedroom with a bed, two nightstands and a wardrobe |
| None | Adicione um andar com dois quartos e um banheiro |
| None | Crea un piso amueblado |
| Empty office | Furnish this room |
| Room | Add a door 90 cm wide |
| None, two floors | Add stairs |
| None, three floors | Add an elevator with stops at 0 and 2 |

The office request creates one room named **Oficina** with a plant. A language at the end of a layout request controls the new room labels. It leaves the interface language unchanged. You can also ask in Spanish, for example “Crea una oficina con una planta”.

### Rebuild or retrain

Git ignores checkpoints and browser assets. If you have the packaged `forma-browser.zip`, extract it into `public/` so that `public/model/task.json` exists, then restart Vite or rebuild. Run `npm run build:release` to verify the pinned SHA-256 digests of all eight source and packaged files. The regular build still supports a manual editor without model assets. After evaluating and approving a replacement checkpoint, use `npm run model:pin` and review the manifest change.

To reproduce the export from checkpoints, put the original checkpoint in `nlu/output/structure/` and the Colab result in `nlu/output/edits/forma-trained.zip`. With the existing Python environment and PyTorch installed, run the following before starting Vite or running the browser tests.

```sh
uv pip install --python nlu/.venv/bin/python -r nlu/requirements.txt
npm run model:export
npm run model:evaluate-edits
```

To train another version, run `npm run model:prepare-edits`. Open [the notebook](nlu/colab_edits.ipynb) in Google Colab, select a GPU and run both cells. Upload `nlu/output/edits/forma-edits.zip` when prompted. Save the returned archive as `nlu/output/edits/forma-trained.zip` and run `npm run model:install-edits` to update an existing browser export.

The notebook fine-tunes the last two encoder blocks, final normalization and a classifier for 15 intents. These include adding furniture, placing openings and connecting floors. The worker can load the original decoder for uncertain predictions and requests outside the classifier, including some size edits. The editor resolves the selection, measurements and placement before offering a preview.

Training used 135,000 synthetic requests, with 45,000 in each language and 9,000 for each intent. The generator produced 991 combinations of language, intent and sentence pattern. It pairs short commands with different selections and includes language suffixes, questions, negation, unsupported directions and fractional angles. It reserves separate sentence patterns for the 2,700 validation and 4,500 test examples and excludes the browser stress prompts from training.

The A100 checkpoint classified 98.20% of the held-out synthetic requests correctly before export. The quantized ONNX model classified 4,402 of 4,500 correctly (97.82%). It recognized 242 of 300 requests to decline. Run the browser suites as well, since raw intent accuracy does not measure the resulting project changes or the editor’s placement and safety checks.

## Prototype boundaries

Rooms are rectangular. A new room can include a door and a window when space allows. New floors can be empty, furnished or built from a list of rooms in a row. The assistant uses catalog furniture and a bounded search for clear space. It can decline a request if it cannot find a placement. Heights affect the 3D view. Openings slide along their wall.

Straight and L-shaped stairs link adjacent levels. Elevators share a shaft across floors. In the elevator properties, choose which levels it serves. Floor numbering starts at zero for the ground floor. The 3D view stacks each story above its tallest room with a 20 cm slab. The separated view adds space between stories for inspection only.

In **Walk**, drag to look around and move with WASD, the arrow keys or the on-screen arrows. Walk onto the low end of a staircase to go up or the high end to go down. The destination buttons also take you directly to a staircase or elevator and start the trip. Elevators pass through intermediate levels without opening at skipped stops. Use **Go outside** for a street-level view and **Go inside** to return to the ground floor. The floor menu lets you jump to any story, including one with no connection.

Print opens the browser’s print dialog for the current view. The [design brief](docs/redesign.md) covers later work including link sharing, irregular rooms and additional export formats.

## Verification

```sh
npm run typecheck
npm run test
npm run build
npm run preview
```

In a second terminal, run `npx playwright install chromium` once and `npm run test:e2e`. Run `npm run test:model` for the multilingual stress suite and offline tests. The suites write browser predictions and editor decisions to `tests/output/building.json` and `tests/output/model-stress.json`. Run `npm run test:all` with preview running to exercise both suites and the unit tests. Stop the development server before starting preview because they share port 8765.
