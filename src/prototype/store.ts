import { linkedFloors } from "./connections";
import { create } from "zustand";
import { empty, samples, uid } from "./plan";
import type { Floor, Project } from "@fp/types";
const key = "forma.prototype.v1";
function load(): Project[] {
  try {
    const data = localStorage.getItem(key);
    if (data) return JSON.parse(data);
  } catch {
    return samples();
  }
  return samples();
}
interface Workspace {
  projects: Project[];
  past: Project[];
  future: Project[];
  id: string;
  saved: boolean;
  save: (projects: Project[]) => void;
  open: (id: string) => void;
  change: (p: Project) => void;
  add: (p?: Project, duplicate?: boolean) => void;
  edit: (floor: Floor, add?: boolean) => boolean;
  history: (redo: boolean) => void;
}
/** Local project store. Only committed edits reach history and browser storage. */
export const useWorkspace = create<Workspace>((set, get) => ({
  projects: load(),
  past: [],
  future: [],
  id: location.pathname.split("/")[2] ?? "",
  saved: true,
  save(projects) {
    let saved = true;
    try {
      localStorage.setItem(key, JSON.stringify(projects));
    } catch {
      saved = false;
    }
    set({ projects, saved });
  },
  open(id) {
    history.pushState(null, "", id ? "/projects/" + id : "/");
    set({ id, past: [], future: [] });
  },
  change(p) {
    get().save(get().projects.map((q) => (p.id === q.id ? p : q)));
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
    get().save([project, ...get().projects]);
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
useWorkspace.getState().save(useWorkspace.getState().projects);
window.addEventListener("popstate", () =>
  useWorkspace.setState({
    id: location.pathname.split("/")[2] ?? "",
    past: [],
    future: [],
  }),
);
