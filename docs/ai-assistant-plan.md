# AI-assisted plan editing: implementation plan

## Current command rules

English, Portuguese, and Spanish follow the same rules. The closed list is in
`corpus/actions.ts`. Which add each selection can take is in
`corpus/selection-rules.ts`.

Sizes are centimetres. 1 cm is 1 world pixel. 100 cm is 1 m.

The model proposes one JSON command. The JSON keeps the number and the unit
written in the sentence. Editor rules still decide whether that command runs,
and they convert the size to centimetres.

A floor is a building story. A room is a slab.

### Commands

| Action | Needs a selection | What it does |
| --- | --- | --- |
| addObject | No | Add a terrain, room, wall, door, window, or piece of furniture |
| addFloor | No | Add a building story |
| renameFloor | No | Rename the current story |
| deleteFloor | No | Delete the current story |
| resize | Yes | Change the width or depth of the selection |
| rename | Yes | Rename the selection |
| rotate | Yes | Rotate the selection |
| delete | Yes | Delete the selection |
| duplicate | Yes | Duplicate the selection |

Resize, rename, rotate, delete, and duplicate change the selected object.
They need a selection. A positive angle is clockwise. A left turn is negative.
Rename with a selection and no new name asks for the name. With nothing
selected, the reply asks which object.

"Delete this" deletes the selection. "Delete this floor" deletes the story.
"Rename the floor to Ground" renames the story. A selected object does not
change those two floor commands.

### What each selection can take

| Selection | Can add | Cannot add |
| --- | --- | --- |
| Nothing | Terrain, room, wall, door, window, furniture, or a floor | Resize, rename, rotate, delete, or duplicate. Ask which object. |
| Terrain | A floor. A room or a piece of furniture, if it fits. | A wall, a door, a window, or another terrain. |
| Room | Furniture, a wall, a door, or a window, if it fits. | A terrain or another room. A floor, unless the sentence says it is a new story. |
| Wall | A door or a window, if it fits. | Furniture, a room, a floor, or a terrain. |
| Door | Nothing | Any new object, including a sofa, a room, a floor, a wall, a window, a terrain, or another door. |
| Window | Nothing | The same list as a door. |
| Furniture | Another piece of furniture, if it fits. The new piece is a separate object. | A floor, a room, a wall, a door, a window, or a terrain. |

Every selection can still resize, rename, rotate, delete, or duplicate itself
when the sentence asks for that edit and the size or angle is clear.

A host size does not make a forbidden pair legal. "Add a sofa" with a door
selected is rejected because the selection is a door.

### Size

Compare the request with the host when the sentence or the host fields give a
host size.

The request fits when its width and its depth are each less than or equal to
the host. One larger side is enough to reject it. A 10 m by 10 m sofa fits in
a 10 m by 10 m room. A 24 m by 9 m sofa does not.

"Add a sofa" names no request size. The host size alone does not mean the sofa
is too big. A missing size on a new object is allowed. The editor uses the
catalog default.

Bare numbers below 10 are metres. Bare numbers of 10 or more are centimetres.
`2,4 m`, `2.4 m`, `240 cm`, `2m40`, and `2 m 40 cm` are the same length when
the unit is clear.

Feet are not a unit we apply. We suggest the centimetre value and wait. 6 ft
by 3 ft is 183 cm by 91 cm.

### Vertical size

`width` and `depth` are the plan. `height` is the vertical size, in the unit
the sentence wrote.

A terrain is a flat area, so it has width and depth. A height on a terrain
is unsupported.

A room, a piece of furniture, and a wall have width, depth, and height.
A door and a window have a width and a height. The wall supplies the thickness.
A building story can name a height when the sentence gives one.

"4 m by 3 m by 2.7 m", "2.7 m high", and "2,7 m de altura" are that vertical size.

### How we answer

| Answer | When |
| --- | --- |
| Do it | The operation is allowed for that selection, and the size and object are clear. |
| Ask first | The guess is close. A short typo. A size in feet. |
| Ask for the missing piece | No selection, no object, no size, no angle, or no new name. |
| Ask, and do not guess | The words can mean two operations. A floor on a room, unless the sentence says it is a new story. |
| Reject the pair | The operation is in the Cannot column for that selection. |
| Reject the size | The request is larger than the host on either side. |
| Refuse | The operation is outside the command list. "What can you do?" lists the commands above. |

### Outside this command list

Stairs, elevators, ramps, curved or L-shaped walls, pipes, outlets, paint,
materials, cost, zoom, undo, redo, and export.

Greetings, nonsense, and requests that are not plan edits get a refusal.

Group, ungroup, move, and a door or window that is structurally hosted on a
wall are later editor work. They are described below. They are not commands
in the current corpus.

### Still open

- The parser does not yet read a spoken length such as "two point four meters". On that sentence the JSON model wrote the width as 240 cm.
- The parser does not yet read a single side such as "3 m wide" or "4 m long". The JSON model read "make this 3 m wide" and "please set the chosen piece to 3.5 m wide" as a resize of that one side.
- `addFloor` does not store a size when the sentence includes one. The JSON proposal for "add a floor with 12 m by 10 m" includes those two sizes.

## Later architecture

The sections below are later work. They are not the current command list.

## Goal

Let people request plan edits in natural language while keeping every change
bounded, inspectable, reversible, and geometrically valid. The assistant
proposes editor actions. It has no permission to write arbitrary project JSON
or to mutate the live Alpine state directly.

Later requests, after the editor can support them:

- "Group the selected layers as Kitchen"
- "Move the selected sofa 50 cm to the right"
- "Make this room 4 by 3 metres"
- "Add a 1.2 m window to the selected wall"
- "Create a 4 by 3 metre bedroom here"

The last three are already in the current command list when the selection and
the size allow them.

## Product boundary

Users may ask in free text. The application applies only actions in the
command list above. An unsupported request receives a refusal and, where a
near supported object exists, a suggestion. Stairs need their own object type,
geometry, floor connections, and 3D rendering.

### Later capabilities

| Capability | Action(s) | Notes |
| --- | --- | --- |
| Layer organization | group, ungroup, renameGroup | Groups keep the current layer-group semantics. They are not compound objects. |
| Object edits | move, plus the current resize, rotate, rename, duplicate, and delete | Respect the active floor, locks, and catalog minimum sizes. |
| Openings | createOpening, moveOpening, resizeOpening | Enable only after host-wall and overlap validation exist. |

### Still unsupported when that work starts

- Stairs and vertical circulation
- Curved, angled, or non-rectangular room boundaries
- A complete architectural room generator
- Electrical, plumbing, structural, or code-compliance claims
- Direct arbitrary document patches

## Architecture

### 1. Introduce a pure command library

Add `src/commands/` with a `@fp/commands` alias. It may depend on `@fp/types`,
`@fp/catalog`, `@fp/geometry`, `@fp/snap`, and `@fp/units`, but it must not use
Alpine, the DOM, `window`, or server code.

Its public API should:

1. Parse unknown model output into a discriminated `PlanAction` union.
2. Validate action arguments against the current document and editor context.
3. Apply valid actions to a cloned document.
4. Return the resulting document, a structured change set, diagnostics, and a
   selection suggestion.

Actions must carry explicit IDs and world units. Use centimetres externally,
matching the plan's world-pixel scale (`1 world px = 1 cm`). Do not make the
model infer browser pixels, zoom, or pan values.

Illustrative action shape:

```ts
type PlanAction =
  | { type: "group"; objectIds: string[]; name?: string }
  | { type: "move"; objectIds: string[]; dxCm: number; dyCm: number; snap: boolean }
  | { type: "resize"; objectId: string; widthCm: number; heightCm: number }
  | { type: "createRoom"; floorId: string; name: string; xCm: number; yCm: number; widthCm: number; heightCm: number }
  | { type: "createOpening"; kind: "door" | "window"; wallId: string; offsetCm: number; widthCm: number };
```

The action parser is the security boundary. Unknown properties, unsupported
action types, non-finite numbers, duplicate IDs, and references outside the
current document must be rejected. Do not ask the LLM to return a `PlanDocument`
or execute arbitrary code.

### 2. Add a layout-validation library

Add a pure `src/validation/` library with a `@fp/validation` alias. It validates
a candidate document after command execution and is reusable by both the AI
flow and manual editor warnings.

It returns structured diagnostics rather than model prose:

```ts
type LayoutDiagnostic = {
  severity: "error" | "warning" | "info";
  code: string;
  objectIds: string[];
  message: string;
  suggestedFix?: PlanAction;
};
```

Validation policy:

- **Error:** do not apply the transaction.
- **Warning:** allow review, but require the user to apply the proposed change.
- **Info/fix:** present deterministic adjustments, such as an edge snap, in the
  preview. Never make an undisclosed design decision.

Initial hard rules:

- All IDs are unique; every object has a valid floor and group reference.
- Coordinates, dimensions, rotation, and opacity are finite and within catalog
  constraints.
- Locked objects cannot be changed.
- A door or window is on the same floor as its host wall.
- An opening is aligned with its host wall, lies within its usable span, and
  does not overlap another opening on that wall.
- A door's swing/clearance does not collide with incompatible openings or
  walls.

Initial warnings:

- Furniture outside a room or overlapping another object.
- A new room overlapping another room.
- Likely blocked door clearance or weak circulation.

### 3. Model openings structurally

Doors and windows are currently independent rectangles. Before the assistant
is allowed to create or edit them, extend the domain type so an opening has a
stable wall relationship, for example `hostWallId`, `offsetOnWallCm`, and
`openingWidthCm`.

Derive visual position and rotation from the host wall where possible. This is
more reliable than trying to infer ownership only from rectangle overlap after
each edit. Updating or deleting a wall must either update its openings or be
blocked with a clear diagnostic.

### 4. Keep AI application transactional

The application flow is:

```text
User request + editor context
  -> model returns one or more structured PlanAction values
  -> parse and execute against a cloned document
  -> run layout validation
  -> render a proposed-change preview and diagnostics
  -> user chooses Apply or Cancel
  -> commit one history entry, update selection, autosave
```

The command layer should calculate a `ChangeSet` describing added, changed,
and removed objects. The UI uses it to highlight affected elements and present
a concise summary. Applying the full proposal must create exactly one undo
entry; Cancel must leave no live-plan mutation.

### 5. Add server-side AI orchestration

Add a server endpoint such as `POST /api/ai/plan-action`. Provider credentials
stay on the server and are never sent to Vite/browser code.

The request sends a compact, explicit context:

- current document revision and project ID
- active floor ID
- selected IDs and concise object summaries
- relevant nearby objects and wall/opening relationships
- supported actions and unit conventions
- user message

Do not send the entire plan by default. Resolve names and nearby-object context
locally where possible, and ask a clarification when a reference is ambiguous.

The endpoint must request structured output/tool calls, parse the response as
unknown data, and pass it through the same command parser and validator used
in the browser. The model has no direct persistence capability.

### 6. Prevent stale proposals from overwriting edits

Add a monotonically changing document revision to projects and require it when
an AI proposal is applied. If the plan changes while the model is responding,
discard or rebase the proposal after displaying an appropriate message. The
existing whole-document `PUT` behavior should not overwrite newer work with an
old AI result.

## Model strategy

Use a small or mid-sized model for ordinary bounded edits. Structured output,
the capability catalog, and validation are more important than model size for
these tasks. Route only genuinely ambiguous, multi-step layout-planning
requests to a larger model, and still constrain its output to `PlanAction`.

No model size can make a missing domain capability safe. A request for a real
staircase remains unsupported until the editor has a stair type, dimensional
rules, floor-to-floor semantics, validation, and renderer support.

## Phased delivery

### Phase 0 — prepare the editor boundary

1. Remove domain-edit duplication from Alpine by extracting pure commands.
2. Define centralized command, change-set, diagnostic, and AI-context types in
   `@fp/types`.
3. Ensure the new command and validation libraries are strict TypeScript with
   no DOM dependencies.
4. Address the existing `// @ts-nocheck` in `src/app/create-app.ts` as part of
   the extraction work; do not add new AI logic there.

Exit condition: current UI operations use tested command functions where
practical, without behavior changes.

### Phase 1 — safe local proposal engine

1. Implement group, ungroup, move, rename, resize, create rectangular room,
   and delete actions.
2. Implement snapshot execution, structured changes, and basic invariants.
3. Add a temporary local proposal source for development; no provider or secret
   is needed yet.
4. Add a preview panel with Apply, Cancel, and diagnostics.

Exit condition: every proposed edit is atomic, reviewable, undoable in one
step, and has focused unit tests.

### Phase 2 — LLM endpoint

1. Implement the server endpoint and provider adapter.
2. Send compact plan context and require structured action output.
3. Add request-size limits, timeouts, error handling, and clear unsupported /
   clarification responses.
4. Add document revision checking.

Exit condition: a model cannot mutate a project without the same parser,
validator, preview, user approval, and revision check as a local proposal.

### Phase 3 — wall/opening correctness

1. Add opening-to-wall ownership to domain types and migration/normalization.
2. Implement host-wall, overlap, span, alignment, and door-clearance rules.
3. Enable opening actions only once diagnostics are reliable.

Exit condition: invalid AI window/door placement is blocked before it reaches
the live plan.

### Phase 4 — assisted layout planning

1. Add richer relational intents such as "next to the window" and "against the
   north wall" with ambiguity handling.
2. Add optional larger-model routing for multi-step requests.
3. Introduce templates only where the underlying geometric model supports
   their promises.

## Test and evaluation plan

- Unit-test action parsing, execution, IDs, invariants, and each diagnostic.
- Add property-style tests for malformed model actions and arbitrary numeric
  inputs; they must never corrupt a document or throw unexpectedly.
- Test golden request fixtures: valid action, invalid action, ambiguous target,
  locked selection, stale revision, and unsupported capability.
- Add e2e coverage for preview, Apply, Cancel, one-step undo, autosave, and
  diagnostic presentation through Alpine component state.
- Maintain a small evaluation set of anonymized user requests. Measure action
  validity, clarification accuracy, blocked-invalid-layout rate, and user
  corrections after Apply—not only whether the model's wording sounds good.

## Decisions required before implementation

1. Which LLM provider and model-routing policy to use.
2. Whether every AI change requires Apply, or whether a future low-risk subset
   may auto-apply.
3. The first supported object-name vocabulary for furniture placement.
4. Whether manual invalid layouts should only warn or eventually be blocked.
5. The precise definition of a room template once walls and openings are
   structurally modeled.
