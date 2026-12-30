import { linkedFloors } from "./connections";
import { create } from "zustand";
import { empty, samples, uid } from "./plan";
import type { Floor, Project, Account, Draft, Remote } from "@fp/types";
import {
  saveInterrupted,
  loadDrafts,
  writeDraft,
  acknowledge,
  receive,
} from "./drafts";
import { listPrivate, sessionInfo, upload, SessionEnded } from "./account";
import { recover } from "./documents";

interface Workspace {
  projects: Project[];
  past: Project[];
  future: Project[];
  id: string;
  saved: boolean;
  ready: boolean;
  account: Account | null;
  clientId: string;
  accountUnavailable: boolean;
  syncing: boolean;
  cloudPending: boolean;
  syncFailed: boolean;
  warning: string;
  damaged?: string;
  failed: boolean;
  retry: () => void;
  importCopies: (projects: Project[]) => void;
  open: (id: string) => void;
  change: (p: Project) => void;
  add: (p?: Project, duplicate?: boolean) => void;
  edit: (floor: Floor, add?: boolean) => boolean;
  history: (redo: boolean) => void;
}
/** Local project store. Only committed edits reach history and browser storage. */
export const useWorkspace = create<Workspace>((set, get) => ({
  projects: [],
  ready: false,
  account: null,
  clientId: "",
  accountUnavailable: false,
  syncing: false,
  cloudPending: false,
  syncFailed: false,
  warning: "",
  failed: false,
  past: [],
  future: [],
  id: location.pathname.split("/")[2] ?? "",
  saved: true,
  retry() {
    if (pending.size) void flush();
    else if (get().failed) void refresh();
    else void sync();
  },
  importCopies(projects) {
    for (const p of projects) {
      const copy = {
        ...p,
        id: uid(),
        modified: Date.now(),
        status: projects.length === 1 ? ("active" as const) : p.status,
      };
      get().change(copy);
      if (projects.length === 1) get().open(copy.id);
    }
  },
  open(id) {
    history.pushState(null, "", id ? "/projects/" + id : "/");
    set({ id, past: [], future: [] });
    if (!id) void refresh();
  },
  change(p) {
    const projects = get().projects;
    set({
      projects: projects.some((q) => q.id === p.id)
        ? projects.map((q) => (q.id === p.id ? p : q))
        : [p, ...projects],
      saved: false,
    });
    pending.set(p.id, p);
    void flush();
  },
  add(p, duplicate = false) {
    const project: Project = {
      ...(p ?? { cover: -1, floors: [empty()] }),
      name: p ? p.name + (duplicate ? " copy" : "") : "Untitled project",
      id: uid(),
      favorite: false,
      status: "active",
      modified: Date.now(),
    };
    get().change(project);
    if (!duplicate) get().open(project.id);
  },
  edit(floor, add = false) {
    const { projects, id, past, change } = get();
    const p = projects.find((p) => p.id === id);
    if (!p) return false;
    const floors = linkedFloors(p.floors, floor, add);
    if (!floors) return false;
    set({ past: [...past.slice(-39), p], future: [] });
    change({
      ...p,
      edited: true,
      modified: Date.now(),
      floors,
    });
    return true;
  },
  history(redo) {
    const { id, projects, past, future, change } = get();
    const current = projects.find((p) => p.id === id),
      next = (redo ? future : past).at(-1);
    if (!current || !next) return;
    set(
      redo
        ? { past: [...past, current], future: future.slice(0, -1) }
        : { past: past.slice(0, -1), future: [...future, current] },
    );
    change({
      ...current,
      floors: next.floors,
      edited: next.edited,
      modified: Date.now(),
    });
  },
}));
window.addEventListener("popstate", () =>
  useWorkspace.setState({
    id: location.pathname.split("/")[2] ?? "",
    past: [],
    future: [],
  }),
);

const state = useWorkspace.getState,
  update = useWorkspace.setState;
const channel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("forma-workspace")
    : undefined;
const owner = () => state().account?.id ?? "";
const versions = new Map<string, string>();
const pending = new Map<string, Project>();
const conflictMessage =
  "Both versions were kept. Review the conflict copy in Projects.";
let writing = false,
  timer = 0,
  epoch = 0;
function schedule(delay: number) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void sync(), delay);
}
async function refresh() {
  const ticket = ++epoch;
  try {
    const { records, damaged } = await loadDrafts(owner());
    if (ticket !== epoch) return;
    const { id, projects, warning } = state();
    const byID = new Map(projects.map((p) => [p.id, p]));
    let stale = false;
    const merged = records.map((r) => {
      const old = byID.get(r.project.id);
      if (old && (pending.has(old.id) || old.id === id)) {
        if (!pending.has(old.id) && versions.get(old.id) !== r.version)
          stale = true;
        return old;
      }
      const unchanged = versions.get(r.project.id) === r.version;
      versions.set(r.project.id, r.version);
      return old && unchanged ? old : r.project;
    });
    for (const p of pending.values())
      if (!merged.some((m) => m.id === p.id)) merged.push(p);
    update({
      projects: merged,
      damaged,
      ...(!pending.size ? { failed: false, saved: true } : {}),
      cloudPending: records.some((r) => r.dirty),
      ready: true,
      warning: stale
        ? "Another tab or device changed this project. Your next edit will save a separate copy."
        : warning,
    });
  } catch {
    if (!state().ready) {
      let recovered: Project[] = [];
      try {
        const raw = localStorage.getItem("forma.prototype.v1");
        if (!owner())
          recovered = raw === null ? samples() : recover(raw).projects;
      } catch {
        /* Storage is blocked. */
      }
      update({ projects: recovered, ready: true });
    }
    update({ failed: true, saved: false });
  }
}

// Serialize this tab's edits. IndexedDB performs the cross-tab compare and write.
async function flush() {
  if (writing) return;
  writing = true;
  try {
    while (pending.size) {
      const p = pending.values().next().value;
      if (!p) break;
      const { next, conflict } = await writeDraft(
        owner(),
        p,
        versions.get(p.id),
      );
      ++epoch;
      const latest = pending.get(p.id);
      if (p === latest || conflict) pending.delete(p.id);
      versions.set(next.project.id, next.version);
      if (conflict) {
        const copy =
          latest && latest !== p
            ? { ...latest, id: next.project.id, name: next.project.name }
            : next.project;
        if (copy !== next.project) pending.set(copy.id, copy);
        const id = state().id === p.id ? copy.id : state().id;
        if (id === copy.id) history.replaceState(null, "", "/projects/" + id);
        update({
          id,
          projects: state().projects.map((old) =>
            old.id === p.id ? copy : old,
          ),
          warning: conflictMessage,
          past: [],
          future: [],
        });
      }
      channel?.postMessage({ owner: owner() });
    }
    update({ saved: true, failed: false });
    if (owner()) {
      update({ cloudPending: true });
      schedule(350);
    }
  } catch {
    update({ failed: true, saved: false });
  } finally {
    writing = false;
  }
  if (!state().failed && state().warning) await refresh();
}
async function merge(user: string, changes: Remote[]) {
  const copies = await receive(user, changes);
  if (!copies.size) return;
  const { id } = state();
  const active = copies.get(id);
  if (active && !pending.has(id) && versions.get(id) === active.old.version) {
    // Continue editing the preserved local revision, with the server version in the gallery.
    const project = active.copy.project;
    versions.set(project.id, active.copy.version);
    history.replaceState(null, "", "/projects/" + project.id);
    update({ id: project.id, projects: [project, ...state().projects] });
  }
  update({ warning: conflictMessage });
}
async function push(draft: Draft) {
  const result = await upload(draft);
  if (result.conflict) {
    await merge(draft.owner, [result.conflict]);
  } else await acknowledge(draft, result.revision);
}
async function sync() {
  const user = owner();
  if (!user || state().syncing) return;
  update({ syncing: true });
  try {
    const { records } = await loadDrafts(user);
    for (const draft of records) if (draft.dirty) await push(draft);
    const { records: remote, invalid } = await listPrivate(user);
    await merge(user, remote);
    await refresh();
    update({ syncFailed: false });
    if (invalid.length)
      update({ damaged: JSON.stringify({ invalid, local: state().damaged }) });
    channel?.postMessage({ owner: user });
    schedule(state().cloudPending ? 1000 : 60000);
  } catch (e) {
    if (e instanceof SessionEnded) {
      resetSession();
      return;
    }
    update({ cloudPending: true, syncFailed: true });
    schedule(15000);
  } finally {
    update({ syncing: false });
  }
}
function resetSession() {
  if (state().saved) location.reload();
  else
    update({
      warning: "Your session changed. Download your work before reloading.",
    });
}
/** Tell other account tabs to recheck the server cookie after login or logout. */
export function sessionChanged() {
  channel?.postMessage({ session: true });
  resetSession();
}
if (channel)
  channel.onmessage = ({ data }) => {
    if (data?.session) {
      if (owner()) resetSession();
    } else if (data?.owner === owner()) void refresh();
  };
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) saveInterrupted(owner(), pending, versions);
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && owner()) resetSession();
});
window.addEventListener("beforeunload", (event) => {
  if (!state().saved) {
    event.preventDefault();
    event.returnValue = true;
  }
});
window.addEventListener("online", () => void sync());
window.addEventListener("focus", () => {
  if (state().ready) {
    void refresh();
    if (owner()) schedule(300);
  }
});
async function start() {
  try {
    const { account, clientId } = await sessionInfo();
    update({ account, clientId });
  } catch {
    update({ accountUnavailable: true });
  }
  await refresh();
  if (owner()) void sync();
}
void start();
