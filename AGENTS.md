# AGENTS.md · Forma

The `rewrite` branch is a browser-first design prototype. Keep `main` as the reference for the original application. Read [the redesign brief](docs/redesign.md), [glossary](GLOSSARY.md) and [decisions](docs/adr/) before changing behavior.

## Engineering

- Keep TypeScript strict. Never use `any`, suppression directives or undocumented non-null assertions. Narrow unknown input at boundaries.
- Use React, Zustand, Vite, CSS variables, SVG and Three.js. Use ESM imports. Put shared domain shapes in `src/types`. Reuse them through `@fp/types`.
- Document public exports with TSDoc, including units and parameters where relevant. Avoid speculative exports and app globals.
- Use centimeters in plan space. One world unit is one centimeter. Separate plan depth from vertical height. Format lengths and areas at the presentation boundary.
- Keep plan geometry, validation, edits and scene descriptions pure. They must work without React, a DOM, a network or the store. Views read from the project model. Route user and assistant changes through the same checks and history.
- Derive state in selectors or during render. Put user actions in event handlers. Avoid `useEffect` unless synchronizing an external system. Clean up listeners, animation frames and rendering resources. Follow [React's guidance](https://react.dev/learn/you-might-not-need-an-effect).
- Prefer local computation and recoverable drafts. Preserve both versions when edits conflict. Never silently resize neighboring rooms or apply assistant proposals. Require explicit consent before sending an assistant request off the device.
- The planned Go API owns identity, sessions, access control, storage, synchronization and sharing. Keep editing in the browser. No backend is required to run the prototype.
- Preserve the corpus, training scripts and ignored local checkpoints. Keep model evaluation independent of training.
- Keep keyboard navigation, focus indicators, accessible names, contrast and touch targets usable on desktop, tablet and mobile.
- Stay within the requested scope. No attribution in commits, code comments or documentation.

## Verification

Use Prettier on changed source files. Run `npm run typecheck`, `npm run test` and `npm run build`. For interaction changes, start `npm run preview` on port 8765 and run `npm run test:e2e`. Test through the actual UI. Keep pure behavior tests under `tests/unit`.
