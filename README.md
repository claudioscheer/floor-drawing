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
3. Choose **3D** and drag to orbit. In **Walk**, drag to look around and use WASD or the arrow keys. Use the floor menu to switch stories.
4. Start a new project, choose **Room** and drag a rectangle. Place doors and windows by clicking a wall. Choose an item in **Furniture**, then drag it into position.

The gallery supports [grid](http://localhost:8765/?variant=grid), [list](http://localhost:8765/?variant=list) and [detail](http://localhost:8765/?variant=detail) views. The development build includes a comparison switcher. The sample covers are rendered from their initial layouts. Edited projects use live plan previews.

Use the globe menu to switch between English, Brazilian Portuguese and Spanish. Select a room or piece of furniture and drag its edges or corners. Enter an exact dimension with a unit in the properties panel and press Enter.

## Browser model

The first request loads about 305 MiB of model assets plus the WebAssembly runtime. A worker runs the quantized local mT5 checkpoint with ONNX Runtime Web. The editor validates predictions and shows a preview. **Local rule** indicates a correction for an explicit movement or width request. Expand the result to compare it with the raw prediction.

The original checkpoint and generated browser files are ignored by Git. With the trained files in `nlu/output/structure/` and the existing training environment, regenerate the assets before building or running model tests.

```sh
uv pip install --python nlu/.venv/bin/python -r nlu/requirements.txt
npm run model:export
```

This writes the tokenizer, embeddings and ONNX graphs to `public/model/`. The browser needs no Python server. A checkout without the checkpoint can still run the manual editor.

## Prototype boundaries

Rooms are rectangles. The walkthrough shows one floor at a time with free movement. Stairs are illustrative. The assistant supports selected dimensions, furniture movement and rotation, and simple furniture placement. It cannot edit vertical height or generate layouts. The training pipeline remains in `nlu/` and `corpus/`.

The [design brief](docs/redesign.md) covers later work including Google sign-in, cloud storage, connected staircases and elevators, and export formats. Print opens the browser's print dialog for the current view.

## Verification

```sh
npm run typecheck
npm run test
npm run build
npm run preview
```

In a second terminal, run `npx playwright install chromium` once and `npm run test:e2e`. Stop the development server before starting preview because they share port 8765.
