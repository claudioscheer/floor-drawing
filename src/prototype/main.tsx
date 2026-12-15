// Forma prototype. Compare project browsing in grid, list and detail views.
import { createRoot } from "react-dom/client";
import { useState, type ReactNode } from "react";
import {
  Plus,
  Search,
  LayoutGrid,
  List,
  ArrowDownWideNarrow,
  ChevronDown,
  CircleHelp,
  Star,
  Archive,
  Trash2,
  Ellipsis,
  Copy,
  PenLine,
  Undo2,
  FolderOpen,
  Layers,
  Maximize,
  ArrowLeft,
  ArrowRight,
  X,
  Image,
  LogIn,
} from "lucide-react";
import { area, samples } from "./plan";
import { Drawing } from "./Drawing";
import { useWorkspace } from "./store";
import { Editor } from "./Editor";
import type { Project } from "@fp/types";
import "@fontsource-variable/dm-sans";
import "./style.css";

const examples = samples();
const tabs = ["All projects", "Favorites", "Archived", "Trash"];
const choices = ["Last edited", "Name", "Largest area"];
function since(p: Project) {
  const n = Math.floor((Date.now() - p.modified) / 60000);
  return n < 1
    ? "Just now"
    : n < 60
      ? n + " min ago"
      : n < 1440
        ? Math.floor(n / 60) + " hr ago"
        : n < 2880
          ? "Yesterday"
          : Math.floor(n / 1440) + " days ago";
}
function Cover({ p }: { p: Project }) {
  const floor = p.floors[0];
  return (
    <div className={"cover c" + p.cover}>
      {p.planCover || p.edited || p.cover < 0 ? (
        p.floors.some((f) => f.rooms.length + f.items.length) ? (
          <Drawing
            floor={
              floor.rooms.length + floor.items.length
                ? floor
                : (p.floors.find((f) => f.rooms.length + f.items.length) ??
                  floor)
            }
          />
        ) : (
          <img className="emptylogo" src="/forma.svg" alt="" />
        )
      ) : (
        <img src={"/covers/" + p.cover + ".webp"} alt="" />
      )}
    </div>
  );
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      aria-label={title}
      ref={(node) => {
        node?.showModal();
      }}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function Gallery() {
  const { projects, change, add, open, saved } = useWorkspace();
  const [tab, T] = useState(0),
    [templates, A] = useState(false),
    [query, Q] = useState(""),
    [sort, S] = useState(0),
    [menu, M] = useState(""),
    [modal, D] = useState(""),
    [layout, L] = useState(
      new URLSearchParams(location.search).get("variant") ?? "grid",
    );
  const [detail, B] = useState(0);
  const rename = projects.find((p) => p.id === modal);
  const list = (
    templates
      ? [...examples]
      : projects.filter((p) =>
          tab < 2
            ? p.status === "active" && (!tab || p.favorite)
            : p.status === (tab === 2 ? "archived" : "trash"),
        )
  )
    .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
    .sort((p, q) =>
      sort === 0
        ? q.modified - p.modified
        : sort === 1
          ? p.name.localeCompare(q.name)
          : area(q) - area(p),
    );
  const shown =
    layout === "detail" ? [list[detail % list.length]].filter(Boolean) : list;
  const switchPage = (isTemplate: boolean) => {
    A(isTemplate);
    T(0);
    Q("");
    B(0);
  };
  const layouts = ["grid", "list", "detail"];
  function setLayout(key: string) {
    L(key);
    history.replaceState(null, "", "/?variant=" + key);
  }
  const toggle = (id: string) => M(id === menu ? "" : id);

  return (
    <div
      className="gallery"
      onClick={(e) => {
        if (!(e.target as Element).closest(".pop")) M("");
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") M("");
      }}
    >
      <header>
        <div className="wrap nav">
          <button className="brand" onClick={() => switchPage(false)}>
            <img src="/forma.svg" alt="" />
            Forma
          </button>
          <nav>
            {["Projects", "Templates"].map((n, i) => (
              <button
                className={templates === !!i ? "on" : ""}
                key={n}
                onClick={() => switchPage(!!i)}
              >
                {n}
              </button>
            ))}
          </nav>
          <div className="grow" />
          <button title="Help" onClick={() => D("help")}>
            <CircleHelp size={21} />
          </button>
          <span className="divider" />
          <button
            className="avatar"
            title="Guest profile"
            onClick={() => D("account")}
          >
            JD
          </button>
        </div>
      </header>
      <main className="wrap">
        <div className="row heading">
          <h1>{templates ? "Templates" : "My projects"}</h1>
          <button className="primary" onClick={() => add()}>
            <Plus size={19} />
            New project
          </button>
        </div>
        {!saved && (
          <p>
            Browser storage is unavailable. Changes will only last for this
            session.
          </p>
        )}
        <div className="actions">
          {!templates && (
            <div className="tabs">
              {tabs.map((name, i) => {
                const Icon = [FolderOpen, Star, Archive, Trash2][i];
                return (
                  <button
                    key={name}
                    className={tab === i ? "active" : ""}
                    onClick={() => {
                      T(i);
                      Q("");
                      B(0);
                    }}
                  >
                    <Icon />
                    {name}
                  </button>
                );
              })}
            </div>
          )}
          <div className="grow" />
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="Search"
              placeholder={templates ? "Search templates" : "Search projects"}
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
          </label>
          <div className="pop">
            <button
              className="control sort"
              title="Sort projects"
              onClick={() => toggle("sort")}
            >
              <ArrowDownWideNarrow />
              <span>{choices[sort]}</span>
              <ChevronDown size={14} />
            </button>
            {menu === "sort" && (
              <div className="menu">
                {choices.map((c, i) => (
                  <button
                    key={c}
                    onClick={() => {
                      S(i);
                      M("");
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="segment">
            {[LayoutGrid, List].map((Icon, i) => (
              <button
                title={i ? "List view" : "Grid view"}
                className={layout === layouts[i] ? "active" : ""}
                key={i}
                onClick={() => setLayout(layouts[i])}
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>
        {layout === "detail" && list.length > 1 && (
          <div className="row">
            <button onClick={() => B((detail + list.length - 1) % list.length)}>
              <ArrowLeft />
              Previous
            </button>
            <button onClick={() => B(detail + 1)}>
              Next
              <ArrowRight />
            </button>
          </div>
        )}
        <div className={"cards " + layout}>
          {shown.map((p) => {
            const update = (patch: Partial<Project>) => {
              change({ ...p, ...patch });
              M("");
            };
            return (
              <article key={p.id} className={menu === p.id ? "raised" : ""}>
                <button
                  className="open"
                  aria-label={
                    (templates ? "Use " : tab === 3 ? "Restore " : "Open ") +
                    p.name
                  }
                  onClick={() =>
                    templates
                      ? add(p)
                      : tab === 3
                        ? update({ status: "active" })
                        : open(p.id)
                  }
                >
                  <Cover p={p} />
                  <div className="caption">
                    <h3>{p.name}</h3>
                    <div className="facts">
                      <Maximize />
                      {area(p)} m² <i />
                      <Layers />
                      {p.floors.length} floor{p.floors.length !== 1 ? "s" : ""}
                      {!templates && (
                        <>
                          <i />
                          {since(p)}
                        </>
                      )}
                    </div>
                  </div>
                </button>
                {!templates && (
                  <>
                    <button
                      title={
                        p.favorite
                          ? "Remove from favorites"
                          : "Add to favorites"
                      }
                      className={"star " + (p.favorite ? "gold" : "")}
                      onClick={() => update({ favorite: !p.favorite })}
                    >
                      <Star fill={p.favorite ? "currentColor" : "none"} />
                    </button>
                    <div className="pop more">
                      <button
                        title={"Options for " + p.name}
                        onClick={() => toggle(p.id)}
                      >
                        <Ellipsis size={20} />
                      </button>
                      {p.id === menu && (
                        <div className="menu">
                          {p.status !== "trash" && (
                            <>
                              <button
                                onClick={() => {
                                  D(p.id);
                                  M("");
                                }}
                              >
                                <PenLine />
                                Rename
                              </button>
                              <button
                                onClick={() => {
                                  add(p, true);
                                  M("");
                                }}
                              >
                                <Copy />
                                Duplicate
                              </button>
                              {p.cover >= 0 && !p.edited && (
                                <button
                                  onClick={() =>
                                    update({ planCover: !p.planCover })
                                  }
                                >
                                  <Image />
                                  Use {p.planCover ? "3D" : "plan"} cover
                                </button>
                              )}
                            </>
                          )}
                          {p.status === "active" ? (
                            <button
                              onClick={() => update({ status: "archived" })}
                            >
                              <Archive />
                              Archive
                            </button>
                          ) : (
                            <button
                              onClick={() => update({ status: "active" })}
                            >
                              <Undo2 />
                              Restore
                            </button>
                          )}
                          {p.status !== "trash" && (
                            <button onClick={() => update({ status: "trash" })}>
                              <Trash2 />
                              Move to trash
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
        {!shown.length && (
          <div className="empty">
            <FolderOpen size={38} />
            <h2>
              {query
                ? "No matching projects"
                : tab === 1
                  ? "No favorites yet"
                  : tab === 2
                    ? "No archived projects"
                    : tab === 3
                      ? "Trash is empty"
                      : "No projects yet"}
            </h2>
            <button
              onClick={() => {
                T(0);
                Q("");
                A(false);
              }}
            >
              View all projects
            </button>
          </div>
        )}
      </main>
      {rename && (
        <Dialog title="Rename project" close={() => D("")}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name"),
              ).trim();
              if (name) {
                change({ ...rename, name });
                D("");
              }
            }}
          >
            <input name="name" autoFocus required defaultValue={rename.name} />
            <button className="primary">Save</button>
          </form>
        </Dialog>
      )}
      {modal === "help" && (
        <Dialog title="Getting started" close={() => D("")}>
          <p>
            Open a sample home or start a new project. Use Room to drag a
            rectangle, then choose Door or Window and click a wall.
          </p>
          <p>
            Select a room to edit its dimensions. Drag furniture to move it.
            Switch to 3D to orbit the model.
          </p>
          <p>
            This prototype stores projects on this device. The assistant
            demonstrates a few commands locally.
          </p>
        </Dialog>
      )}
      {modal === "account" && (
        <Dialog title="Guest workspace" close={() => D("")}>
          <p>
            These sample projects and your changes are stored in this browser.
            Google sign-in and cloud sync are planned for a later release.
          </p>
          <button onClick={() => D("")}>
            <LogIn />
            Continue as guest
          </button>
        </Dialog>
      )}
      {import.meta.env.DEV && (
        <div
          className="variants"
          ref={(node) => {
            if (!node) return;
            const cycle = (n: number) =>
              setLayout(layouts[(layouts.indexOf(layout) + n + 3) % 3]);
            const key = (e: KeyboardEvent) => {
              if (
                (e.target as HTMLElement).closest(
                  "input,textarea,[contenteditable]",
                )
              )
                return;
              if (e.key === "ArrowLeft") cycle(-1);
              if (e.key === "ArrowRight") cycle(1);
            };
            window.addEventListener("keydown", key);
            return () => window.removeEventListener("keydown", key);
          }}
        >
          <button
            onClick={() =>
              setLayout(layouts[(layouts.indexOf(layout) + 2) % 3])
            }
          >
            <ArrowLeft />
          </button>
          {layout} view
          <button
            onClick={() =>
              setLayout(layouts[(layouts.indexOf(layout) + 1) % 3])
            }
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </div>
  );
}
function App() {
  const p = useWorkspace((s) => s.projects.find((p) => p.id === s.id));
  return (
    <>
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          <pattern
            id="boards"
            width="128"
            height="36"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 0H128M0 18H128M32 0v18M96 18v18"
              stroke="#76522b"
              opacity=".17"
              fill="none"
            />
          </pattern>
        </defs>
      </svg>
      {p ? <Editor key={p.id} p={p} /> : <Gallery />}
    </>
  );
}
const root = document.getElementById("app");
if (root) createRoot(root).render(<App />);
