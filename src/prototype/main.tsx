import { Language, useLanguage } from "./language";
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
  History,
  FolderOpen,
  Layers,
  Maximize,
  ArrowLeft,
  ArrowRight,
  X,
  Image,
  UserRound,
  Download,
} from "lucide-react";
import { area, samples } from "./plan";
import { Drawing } from "./Drawing";
import { useWorkspace } from "./store";
import { Editor } from "./Editor";
import type { Project } from "@fp/types";
import "@fontsource-variable/dm-sans";
import "./style.css";

import {
  AccountPanel,
  ImportButton,
  SafetyNotice,
  VersionHistory,
} from "./AccountPanel";
import { backup } from "./documents";
const examples = samples();
const tabs = ["All projects", "Favorites", "Archived", "Trash"];
const choices = ["Last edited", "Name", "Largest area"];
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
  const { t } = useLanguage();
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
          <button aria-label={t("Close")} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function Gallery() {
  const { locale, t, projectLabel } = useLanguage();
  function since(p: Project) {
    const n = Math.floor((Date.now() - p.modified) / 60000);
    if (n < 1) return t("Just now");
    if (n >= 1440 && n < 2880) return t("Yesterday");
    const fmt = new Intl.RelativeTimeFormat(locale, { style: "short" });
    return n < 60
      ? fmt.format(-n, "minute")
      : n < 1440
        ? fmt.format(-Math.floor(n / 60), "hour")
        : fmt.format(-Math.floor(n / 1440), "day");
  }
  const { projects, change, add, open, account, clientId } = useWorkspace();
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
    .filter((p) =>
      projectLabel(p.name).toLowerCase().includes(query.toLowerCase()),
    )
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
                key={t(n)}
                onClick={() => switchPage(!!i)}
              >
                {t(n)}
              </button>
            ))}
          </nav>
          <div className="grow" />
          <Language />
          <button className="help" title={t("Help")} onClick={() => D("help")}>
            <CircleHelp size={21} />
          </button>
          <span className="divider" />
          <button
            className={account || !clientId ? "avatar" : "signIn"}
            title={t(account ? "Account" : "Guest profile")}
            onClick={() => D("account")}
          >
            {account ? (
              account.email.slice(0, 2).toUpperCase()
            ) : (
              <>
                <UserRound />
                {clientId && <span>{t("Sign in")}</span>}
              </>
            )}
          </button>
        </div>
      </header>
      <main className="wrap">
        <div className="row heading">
          <h1>{t(templates ? "Templates" : "My projects")}</h1>
          <ImportButton />
          <button className="primary" onClick={() => add()}>
            <Plus size={19} />
            {t("New project")}
          </button>
        </div>

        <div className="actions">
          {!templates && (
            <div className="tabs">
              {tabs.map((name, i) => {
                const Icon = [FolderOpen, Star, Archive, Trash2][i];
                return (
                  <button
                    key={t(name)}
                    className={tab === i ? "active" : ""}
                    onClick={() => {
                      T(i);
                      Q("");
                      B(0);
                    }}
                  >
                    <Icon />
                    {t(name)}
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
              aria-label={t("Search")}
              placeholder={t(
                templates ? "Search templates" : "Search projects",
              )}
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
          </label>
          <div className="pop">
            <button
              className="control sort"
              title={t("Sort projects")}
              onClick={() => toggle("sort")}
            >
              <ArrowDownWideNarrow />
              <span>{t(choices[sort])}</span>
              <ChevronDown size={14} />
            </button>
            {menu === "sort" && (
              <div className="menu">
                {choices.map((c, i) => (
                  <button
                    key={t(c)}
                    onClick={() => {
                      S(i);
                      M("");
                    }}
                  >
                    {t(c)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="segment">
            {[LayoutGrid, List].map((Icon, i) => (
              <button
                title={t(i ? "List view" : "Grid view")}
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
              {t("Previous")}
            </button>
            <button onClick={() => B(detail + 1)}>
              {t("Next")}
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
                <div className="open">
                  <Cover p={p} />
                  <div className="caption">
                    <h2>
                      <button
                        className="openProject"
                        aria-label={
                          t(
                            templates ? "Use" : tab === 3 ? "Restore" : "Open",
                          ) +
                          " " +
                          projectLabel(p.name)
                        }
                        onClick={() =>
                          templates
                            ? add(p)
                            : tab === 3
                              ? update({ status: "active" })
                              : open(p.id)
                        }
                      >
                        {projectLabel(p.name)}
                      </button>
                    </h2>
                    <div className="facts">
                      <Maximize />
                      {area(p)} m² <i />
                      <Layers />
                      {p.floors.length}{" "}
                      {t(p.floors.length === 1 ? "floor" : "floors")}
                      {!templates && (
                        <>
                          <i />
                          {since(p)}
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {!templates && (
                  <>
                    <button
                      title={t(
                        p.favorite
                          ? "Remove from favorites"
                          : "Add to favorites",
                      )}
                      className={"star " + (p.favorite ? "gold" : "")}
                      onClick={() => update({ favorite: !p.favorite })}
                    >
                      <Star fill={p.favorite ? "currentColor" : "none"} />
                    </button>
                    <div className="pop more">
                      <button
                        title={t("Options for") + " " + projectLabel(p.name)}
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
                                {t("Rename")}
                              </button>
                              <button
                                onClick={() => {
                                  add(p, true);
                                  M("");
                                }}
                              >
                                <Copy />
                                {t("Duplicate")}
                              </button>
                              <button
                                onClick={() => {
                                  backup([p]);
                                  M("");
                                }}
                              >
                                <Download />
                                {t("Download project")}
                              </button>
                              {account && (
                                <button
                                  onClick={() => {
                                    D("versions/" + p.id);
                                    M("");
                                  }}
                                >
                                  <History />
                                  {t("Version history")}
                                </button>
                              )}
                              {p.cover >= 0 && !p.edited && (
                                <button
                                  onClick={() =>
                                    update({ planCover: !p.planCover })
                                  }
                                >
                                  <Image />
                                  {t(
                                    p.planCover
                                      ? "Use 3D cover"
                                      : "Use plan cover",
                                  )}
                                </button>
                              )}
                            </>
                          )}
                          {p.status === "active" ? (
                            <button
                              onClick={() => update({ status: "archived" })}
                            >
                              <Archive />
                              {t("Archive")}
                            </button>
                          ) : (
                            <button
                              onClick={() => update({ status: "active" })}
                            >
                              <Undo2 />
                              {t("Restore")}
                            </button>
                          )}
                          {p.status !== "trash" && (
                            <button onClick={() => update({ status: "trash" })}>
                              <Trash2 />
                              {t("Move to trash")}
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
              {t(
                query
                  ? "No matching projects"
                  : tab === 1
                    ? "No favorites yet"
                    : tab === 2
                      ? "No archived projects"
                      : tab === 3
                        ? "Trash is empty"
                        : "No projects yet",
              )}
            </h2>
            {account && !tab && !query && !templates ? (
              <button onClick={() => D("account")}>
                {t("Copy guest projects")}
              </button>
            ) : (
              <button
                onClick={() => {
                  T(0);
                  Q("");
                  A(false);
                }}
              >
                {t("View all projects")}
              </button>
            )}
          </div>
        )}
      </main>
      {rename && (
        <Dialog title={t("Rename project")} close={() => D("")}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name"),
              ).trim();
              if (name) {
                if (name !== projectLabel(rename.name))
                  change({ ...rename, name });
                D("");
              }
            }}
          >
            <input
              name="name"
              autoFocus
              required
              maxLength={4096}
              defaultValue={projectLabel(rename.name)}
            />
            <button className="primary">{t("Save")}</button>
          </form>
        </Dialog>
      )}
      {modal === "help" && (
        <Dialog title={t("Getting started")} close={() => D("")}>
          <p>{t("Open a sample home or start a new project.")}</p>
          <p>
            {t(
              "Drag a border to resize. Choose Door or Window and click a wall.",
            )}
          </p>
          <p>{t("Projects are saved in this browser.")}</p>
        </Dialog>
      )}
      {account && modal.startsWith("versions/") && (
        <Dialog title={t("Version history")} close={() => D("")}>
          <VersionHistory
            owner={account.id}
            id={modal.slice(9)}
            close={() => D("")}
          />
        </Dialog>
      )}
      {modal === "account" && (
        <Dialog
          title={t(account ? "Account" : "Guest workspace")}
          close={() => D("")}
        >
          <AccountPanel close={() => D("")} />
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
  const ready = useWorkspace((s) => s.ready);
  const writing = useWorkspace((s) => !s.saved && !s.failed);
  const p = useWorkspace((s) => s.projects.find((p) => p.id === s.id));
  if (!ready)
    return (
      <div className="start" role="status">
        Forma
      </div>
    );
  return (
    <>
      {writing && <span hidden data-writing />}
      <SafetyNotice />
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
