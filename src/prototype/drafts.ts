import { openDB, type DBSchema } from "idb";
import { z } from "zod";
import type { Draft, Project, Remote } from "@fp/types";
import { documentSchema, recover } from "./documents";
import { samples, uid } from "./plan";

interface Storage extends DBSchema {
  drafts: { key: [string, string]; value: Draft; indexes: { owner: string } };
  meta: { key: string; value: string };
}
const schema = z.object({
  owner: z.string(),
  version: z.string().min(1),
  base: z.int().nonnegative(),
  dirty: z.boolean(),
  project: documentSchema,
});
const connect = () =>
  openDB<Storage>("forma", 1, {
    upgrade(db) {
      const docs = db.createObjectStore("drafts", {
        keyPath: ["owner", "project.id"],
      });
      docs.createIndex("owner", "owner");
      db.createObjectStore("meta");
    },
  });
let opening: ReturnType<typeof connect> | undefined;
function database() {
  return (opening ??= connect().catch((error) => {
    opening = undefined;
    throw error;
  }));
}
function fresh(owner: string, project: Project): Draft {
  return { owner, project, version: uid(), base: 0, dirty: owner !== "" };
}
const journal = z.array(
  z.object({ project: documentSchema, expected: z.string().optional() }),
);
const journalKey = (owner: string) => "forma.interrupted." + owner;
/** Retain this tab's in-flight edits across a reload that aborts IndexedDB. */
export function saveInterrupted(
  owner: string,
  projects: Map<string, Project>,
  versions: Map<string, string>,
) {
  if (!projects.size) return;
  try {
    sessionStorage.setItem(
      journalKey(owner),
      JSON.stringify(
        Array.from(projects.values(), (project) => ({
          project,
          expected: versions.get(project.id),
        })),
      ),
    );
  } catch {
    /* A blocked or full browser already has the unsaved-work warning. */
  }
}
function fork(project: Project) {
  return {
    ...project,
    id: uid(),
    name: project.name.slice(0, 4085) + " (conflict)",
    status: "active" as const,
  };
}
/** Load only this owner's records. Migrate guest data once in one transaction. */
export async function loadDrafts(owner: string) {
  const db = await database();
  const tx = db.transaction(["drafts", "meta"], "readwrite");
  const docs = tx.objectStore("drafts"),
    meta = tx.objectStore("meta");
  let damaged: string | undefined;
  if (!owner) {
    const done = await meta.get("legacy");
    if (!done) {
      const raw = localStorage.getItem("forma.prototype.v1");
      const source =
        raw === null ? { projects: samples(), damaged: false } : recover(raw);
      for (const p of source.projects) await docs.add(fresh("", p));
      await meta.put(source.damaged ? "damaged" : "ok", "legacy");
      if (source.damaged) damaged = raw ?? undefined;
    } else if (done === "damaged")
      damaged = localStorage.getItem("forma.prototype.v1") ?? undefined;
  }
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(journalKey(owner));
  } catch {
    /* Tab storage is optional. */
  }
  let consumed = false;
  if (raw) {
    let entries: unknown;
    try {
      entries = JSON.parse(raw);
    } catch {
      /* The original record remains downloadable. */
    }
    const parsed = journal.safeParse(entries);
    if (!parsed.success)
      damaged = JSON.stringify({ interrupted: raw, legacy: damaged });
    else {
      for (const { project, expected } of parsed.data) {
        const current = await docs.get([owner, project.id]);
        if (
          current &&
          JSON.stringify(documentSchema.safeParse(current.project).data) ===
            JSON.stringify(project)
        )
          continue;
        const conflict = current?.version !== expected;
        const next = fresh(owner, conflict ? fork(project) : project);
        if (current && !conflict) next.base = current.base;
        await docs.put(next);
      }
      consumed = true;
    }
  }
  const rows = await docs.index("owner").getAll(owner);
  await tx.done;
  if (consumed) sessionStorage.removeItem(journalKey(owner));
  const records: Draft[] = [];
  const invalid: unknown[] = [];
  for (const row of rows) {
    const parsed = schema.safeParse(row);
    if (parsed.success) records.push(parsed.data);
    else invalid.push(row);
  }
  if (invalid.length) damaged = JSON.stringify({ invalid, legacy: damaged });
  return { records, damaged };
}
/** Keep both edits on a revision mismatch, even across simultaneous browser tabs. */
export async function writeDraft(
  owner: string,
  project: Project,
  expected?: string,
) {
  documentSchema.parse(project);
  const db = await database();
  const tx = db.transaction("drafts", "readwrite");
  const current = await tx.store.get([owner, project.id]);
  const conflict = current?.version !== expected;
  const next = fresh(owner, conflict ? fork(project) : project);
  if (!conflict && current) next.base = current.base;
  await tx.store.put(next);
  await tx.done;
  return { next, conflict };
}
/** Reconcile an acknowledged upload without clearing newer pending edits. */
export async function acknowledge(sent: Draft, revision: number) {
  const db = await database();
  const tx = db.transaction("drafts", "readwrite");
  const current = await tx.store.get([sent.owner, sent.project.id]);
  if (current && current.base === sent.base) {
    await tx.store.put({
      ...current,
      base: revision,
      dirty: current.version !== sent.version,
    });
  }
  await tx.done;
}
/** Accept newer remote revisions atomically. Retain divergent offline work as a copy. */
export async function receive(owner: string, changes: Remote[]) {
  const db = await database();
  const tx = db.transaction("drafts", "readwrite");
  const copies = new Map<string, { old: Draft; copy: Draft }>();
  for (const { project, revision, mutation } of changes) {
    const old = await tx.store.get([owner, project.id]);
    if (old && old.base >= revision) continue;
    if (old?.dirty && old.version !== mutation) {
      const copy = fresh(owner, fork(old.project));
      await tx.store.add(copy);
      copies.set(project.id, { old, copy });
    }
    await tx.store.put({
      project,
      version: mutation,
      owner,
      base: revision,
      dirty: false,
    });
  }
  await tx.done;
  return copies;
}
