# Forma prototype

Forma is an interactive home design prototype on the `rewrite` branch. Run it with Node.js 24 and npm.

```sh
npm install
npm run prototype
```

Open [Forma](http://localhost:8765/). Projects save in this browser for this origin. Clearing site data removes local changes. The original application and database migrations remain on `main`.

## Try the editor

1. Open **Willow House**. Select the Living room label. Change the width from 5.1 m to 5.4 m and press Enter. Check the affected strip and the new kitchen width before you accept or cancel.
2. Select the sofa. Type "Move it 30 cm left" in the demo box. Preview the position, apply it and undo the change.
3. Choose **3D** and drag to orbit. In **Walk**, drag to look around and use WASD or the arrow keys. Use the floor menu to switch stories.
4. Start a new project, choose **Room** and drag a rectangle. Place doors and windows by clicking a wall. Choose an item in **Furniture**, then drag it into position.

The gallery supports [grid](http://localhost:8765/?variant=grid), [list](http://localhost:8765/?variant=list) and [detail](http://localhost:8765/?variant=detail) views. The development build includes a comparison switcher. The sample covers are rendered from their initial layouts. Edited projects use live plan previews.

## Prototype boundaries

Rooms are rectangles. Shared-wall previews change the right or bottom edge. The walkthrough shows one floor at a time with free movement. Stairs are illustrative. The assistant uses local rules for selected furniture. It supports direction and distance, width and quarter turns. The training pipeline remains in `nlu/` and `corpus/`.

The [design brief](docs/redesign.md) covers later work including Google sign-in, cloud storage, connected staircases and elevators, export formats, localization and browser inference. Print opens the browser's print dialog for the current view.

## Verification

```sh
npm run typecheck
npm run test
npm run build
npm run preview
```

In a second terminal, run `npx playwright install chromium` once and `npm run test:e2e`. Stop the development server before starting preview because they share port 8765.
