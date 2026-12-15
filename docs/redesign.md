# Home design editor

We want someone with no drafting experience to draw a home, furnish it and walk through it. We'll test that experience in an interactive prototype before we commit to the rewrite.

## Agreed direction

- Guests can draw immediately. Google sign-in lets them save to their account and reopen their work on another device. Returning users see their projects as cards with previews.
- Start with a room. Show its measurements while drawing and let people edit them directly. Keep individual wall drawing available. See [shared walls](adr/0002-shared-walls.md).
- Support apartments, outdoor areas and [several buildings on one lot](adr/0001-buildings-own-floors.md).
- Give the canvas most of the screen. Use warm neutrals, readable type, contextual controls, illustrated furniture previews and a persistent place to type a request. Make windows, door positions and swing directions easy to read.
- Let people switch between the plan, a furnished dollhouse and a walkthrough. They should be able to open doors, climb stairs and ride elevators between stops. Prioritize clear materials, lighting and smooth movement.
- Build the replacement from scratch on the `rewrite` branch. Keep the current app on `main` as a reference. Preserve existing projects through migration or import. Retain the training scripts, corpus and local checkpoints.

## Projects and sharing

Show the most recently edited projects first, with an automatic preview and a choice of plan or 3D cover. Include search, sorting, favorites, rename, duplicate, archive and a trash area for recovery.

Make Create project easy to find. Offer a blank canvas alongside editable templates for a studio, a two-bedroom apartment, a single-story house, a two-story house, a small residential building and a lot with custom dimensions.

Autosave edits and support undo and redo. Let owners name and restore versions so they can compare alternatives. Keep projects private until the owner creates a revocable link. Anyone with that link can explore the plans and 3D walkthrough without an account. Defer simultaneous editing.

Keep guest drafts on the device and recover them after refresh. When someone signs in, transfer the draft to their account without losing local work if the save fails. Allow offline edits and retry synchronization after reconnecting. If another device changed the project in the meantime, preserve both versions for review. Keep legacy projects private until ownership is established.

## Editor layout and language

Keep project navigation, the view switcher, save status and sharing along the top. Put tools along the side and the floor selector near the drawing. Open the catalog on demand. Show properties and common actions when someone selects an object. Keep the assistant input near the bottom of the canvas.

Support English, Brazilian Portuguese and Spanish from the first release. Localize controls, measurements, number formatting, catalog names and assistant replies.

## Drawing and measurements

Draw a rectangle, click corners for an irregular room or choose a room with typical dimensions from the library. Each produces the same editable room. Invisible boundaries let a kitchen and living room share an open space while keeping separate names, areas and finishes.

Show interior dimensions by default and exterior dimensions on request. Let people click a measurement and enter `3.5 m`, `350 cm` or `3,5 m`. Show room areas and distances from selected objects to nearby walls. Support changes to wall thickness and ceiling height.

Preview changes that affect adjacent rooms. If widening a bedroom from 4 m to 4.5 m would narrow the bathroom from 3 m to 2.5 m, highlight the 50 cm strip and show both proposed widths. Offer Move shared wall, Adjust manually and Cancel. Keep the existing measurements until the user commits the change. Never silently move surrounding rooms or furniture.

Highlight overlaps, gaps and fit problems near the affected object during interaction. Show the gap or missing space in the current unit. Keep a discreet indicator for unresolved issues.

[Attach doors and windows to walls](adr/0003-wall-openings.md). Show each opening in the plan and in 3D. Allow several openings per wall, with exact offsets from either end. Support single, double, sliding and folding doors, hinge side and swing direction. Include sill height for windows.

Block impossible placements, such as a door wider than its wall. Warn about a door swinging into furniture or a staircase with limited clearance so the user can review and adjust the design.

## Floors and movement

When adding a floor, offer an empty plan, exterior walls only, the layout with openings, or a full copy including furniture and finishes. Allow basements below ground. Show the floor below faintly with alignment guides.

For straight, L-shaped, U-shaped and spiral stairs, let the user choose the destination, width, direction and landing position. Calculate the steps and upper opening. Highlight fit problems and let people climb the stairs in the walkthrough.

An elevator has one shaft across all affected floors. Moving it updates the entire shaft. Let people choose stops and an entrance direction at each stop. In the walkthrough, they can enter, choose a destination and exit only at a stop.

## Catalog and devices

Offer multiple variants of each item, such as two-seat, three-seat, corner, sectional and modular sofas. Give each a recognizable plan illustration, a corresponding 3D model, realistic dimensions and finishes where applicable. Cover living rooms, bedrooms, kitchens, bathrooms, offices, outdoor spaces, garages, construction and decoration.

Update the 3D view as people change wall colors, wallpaper, flooring, furniture finishes, exterior materials, grass and paving. Offer daylight and evening views.

Support full editing on desktop and tablet. Start phones with project management, viewing, walkthroughs, measurements, assistant requests and simple edits.

## Export

For the first release, export PDF plans, PNG images of plans and rendered views, and an editable project file that can be reopened. PDF options include paper size, scale, dimensions, room names, areas and multiple floors.

Follow with SVG for vector editing, DXF for CAD exchange and GLB for furnished 3D scenes. Explore IFC later for structured building data.

## Architecture for the rewrite

Use [one project model and editing workflow](adr/0005-project-model.md) for all views and inputs. Keep the geometry engine independent of React. Support points, segments, intersections, irregular polygons, angled walls, wall thickness, distances and openings through walls and floors. Defer curves.

Use strict TypeScript, React, Vite, Zustand, CSS variables and reusable UI components. Start with SVG for 2D and benchmark alternatives if needed. Use Three.js for 3D, Vitest for unit tests and Playwright for browser tests.

Follow [React's guidance on Effects](https://react.dev/learn/you-might-not-need-an-effect). Derive measurements, validation results and visible selections during rendering or through selectors. Dispatch edits from event handlers. Reserve `useEffect` for unavoidable synchronization with external systems, such as setting up and disposing a Three.js renderer. Avoid copying store values into component state or chaining Effects to process edits.

Generate walls, floors, ceilings, stairs, elevators and configurable openings from dimensions. Load optimized GLB models on demand for furniture, appliances and decorations. Track dimensions, variants, materials and licenses in the catalog.

Keep the [server small](adr/0006-local-editing.md). Use Go and PostgreSQL for the new API. The original Alpine and Node implementation remains on the reference branch.

## Delivery sequence

1. Validate an interactive project gallery and editor prototype. Test irregular geometry and browser inference early.
2. Build the geometry engine, rooms, walls, openings and measurements.
3. Connect floors, stairs and elevators within buildings.
4. Add the furniture library, materials and finishes.
5. Build the dollhouse and walkthrough.
6. Connect accounts, project storage, sharing and version history.
7. Integrate the browser assistant and improve the model where evaluation shows gaps.
8. Complete exports, accessibility, performance checks and release testing.

## Assistant priorities

Start with simple changes and [contextual edits](../GLOSSARY.md). Show the proposed change on the plan before applying it and let the user undo it. Evaluate the existing model in the browser before deciding how to adapt it.

Prefer [in-browser inference](adr/0004-browser-inference.md). Download the model on demand and cache it locally. Benchmark download size, memory, latency and accuracy with a compressed version of the current checkpoint. Make it clear when a request would leave the device.

Benchmark realistic requests in all three languages before another training run. Expand training coverage for multiple selections, spatial relationships, contextual changes and vertical measurements. Compare any retrained model with the original on independently written requests held out from training.

The [earlier assistant plan](ai-assistant-plan.md) describes command rules. The local Python demo can interpret a request using a selected object type and optional dimensions. The browser prototype now passes the selected type to the exported model and checks a subset of its commands before previewing them.

### Contextual editing goals

Support English, Portuguese and Spanish. The model interprets requests. The editor resolves selections, calculates placement, checks geometry and previews the result. Test these cases with single and multiple selections as appropriate.

- Center this window on the wall.
- Make these three windows the same size.
- Distribute these chairs evenly.
- Move this sofa 30 cm to the left.
- Add a door between these two rooms.
- Duplicate this floor without the furniture.

### Local checkpoint check

The saved mT5 run reported 98.96% command matches on 1,924 generated examples. On the 16 current probes in [train_structure.py](../nlu/train_structure.py), the local checkpoint matched 9 expected commands. All six height cases failed. The remaining mismatch preserved the physical measurement but changed the unit. These sets measure different things.

We also tried the following requests directly with the local Python predictor. These results describe predictions only.

| Selection | Request | Observed result |
| --- | --- | --- |
| Furniture | Make this 3 m wide | Proposed a width of 3 m |
| Room, 4 × 3 m | Add a sofa | Proposed a sofa |
| Door, 90 × 15 cm | Add a sofa | Asked for clarification because the selection was incompatible |
| Wall, 4 m × 15 cm | Add a door 90 cm wide | Proposed a 90 cm door without a position |
| Same wall | Add two evenly spaced windows | Reported an incompatible selection and lost the count and spacing |
| Room | Make this 2.7 m high | Proposed a width of 270 cm |

### Browser checkpoint check

We ran the same 16 probes in Chromium against the quantized export. All responses parsed as JSON, 15 had the expected outcome and nine matched the full expected command. The six height cases still failed. Another case changed the unit while preserving the length. The first request took 8.2 seconds including initialization from the local preview server. Median inference time was 1.3 seconds on this machine.

With a window selected, "reduce the size of the window to 1m" produced the correct width and the browser test verified the applied measurement. The model misread "Move it 30 cm left" as a resize. The editor labels its local correction and keeps the model prediction visible for inspection.

### Future work

- [ ] Explore layout generation after simple and contextual edits work reliably. Define how to represent multiple spaces, dimensions and relationships, then test placement and geometry checks. The current [action list](../corpus/actions.ts) expresses one command at a time.
- [ ] Build varied synthetic examples in English, Portuguese and Spanish covering different building types, room counts, adjacencies, mixed units, multi-floor requests, incomplete instructions and impossible combinations. Reserve unfamiliar layouts and independently written requests for evaluation.

## Prototype review

Use Forma as the working name. Start with a blank canvas or editable examples, without a required tutorial. Offer Furnished by default, Technical for measurement work and Presentation for a clean view. Keep the assistant compact, show its current selection and offer a history of previous requests. The prototype runs the exported model in a worker and labels any rule-based correction.

Check these targets with first-time users. We have yet to measure them.

| Task | Target |
| --- | --- |
| Create a blank project or enter a walkthrough | One click from the relevant page |
| Draw a first room or add a second floor | Under 15 seconds |
| Add a door | Under five seconds |
| Change room dimensions or add furniture | Under ten seconds |
| Request an edit | One selection and one sentence |
| Export PDF | At most three interactions |
