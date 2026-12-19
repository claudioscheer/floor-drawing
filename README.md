# Forma prototype

Forma is an interactive home design prototype on the `rewrite` branch. Run it with Node.js 24 and npm.

```sh
npm install
npm run prototype
```

Open [Forma](http://localhost:8765/). Projects save in this browser for this origin. Clearing site data removes local changes. The original application and database migrations remain on `main`.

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

Git ignores checkpoints and browser assets. If you have the packaged `forma-browser.zip`, extract it into `public/` so that `public/model/task.json` exists, then restart Vite or rebuild.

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

Straight stairs link adjacent levels. Elevators share a shaft across floors. In the elevator properties, choose which levels it serves. Floor numbering starts at zero for the ground floor. The 3D view stacks each story above its tallest room with a 20 cm slab. The separated view adds space between stories for inspection only.

In **Walk**, drag to look around and move with WASD, the arrow keys or the on-screen arrows. Walk onto the low end of a staircase to go up or the high end to go down. The destination buttons also take you directly to a staircase or elevator and start the trip. Elevators pass through intermediate levels without opening at skipped stops. Use **Go outside** for a street-level view and **Go inside** to return to the ground floor. The floor menu lets you jump to any story, including one with no connection.

Print opens the browser’s print dialog for the current view. The [design brief](docs/redesign.md) covers later work including Google sign-in, cloud storage, additional stair shapes and export formats.

## Verification

```sh
npm run typecheck
npm run test
npm run build
npm run preview
```

In a second terminal, run `npx playwright install chromium` once and `npm run test:e2e`. Run `npm run test:model` for the multilingual stress suite and offline tests. The suites write browser predictions and editor decisions to `tests/output/building.json` and `tests/output/model-stress.json`. Run `npm run test:all` with preview running to exercise both suites and the unit tests. Stop the development server before starting preview because they share port 8765.
