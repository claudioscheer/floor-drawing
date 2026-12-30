import { useCallback, useState } from "react";
import {
  Download,
  Upload,
  RefreshCw,
  LogOut,
  Cloud,
  HardDrive,
} from "lucide-react";
import type { Project } from "@fp/types";
import { googleButton, signOut, versions, loadVersion } from "./account";
import { loadDrafts } from "./drafts";
import { backup, importProjects } from "./documents";
import { useWorkspace, sessionChanged } from "./store";
import { useLanguage } from "./language";

/** Select specific guest drafts to copy. Originals stay in the guest workspace. */
function GuestCopies({ close }: { close: () => void }) {
  const { t, projectLabel } = useLanguage();
  const [choices, setChoices] = useState<Project[]>();
  const [error, fail] = useState(false);
  const { importCopies } = useWorkspace();
  if (!choices)
    return (
      <button
        onClick={async () => {
          try {
            const { records } = await loadDrafts("");
            setChoices(
              records
                .map((d) => d.project)
                .filter((p) => p.status === "active"),
            );
          } catch {
            fail(true);
          }
        }}
      >
        <HardDrive />
        {t(error ? "Try again" : "Copy guest projects")}
      </button>
    );
  return (
    <form
      className="guestCopies"
      onSubmit={(e) => {
        e.preventDefault();
        const ids = new FormData(e.currentTarget).getAll("copy");
        if (ids.length) {
          importCopies(choices.filter((p) => ids.includes(p.id)));
          close();
        }
      }}
    >
      <strong>{t("Copy guest projects")}</strong>
      <small>
        {t(
          "Choose which projects to copy to this account. Originals stay on this device.",
        )}
      </small>
      {choices.length === 0 ? (
        <p>{t("No matching projects")}</p>
      ) : (
        <>
          {choices.map((p) => (
            <label key={p.id}>
              <input type="checkbox" name="copy" value={p.id} />
              {projectLabel(p.name)}
            </label>
          ))}
          <button className="primary" type="submit">
            {t("Copy selected")}
          </button>
        </>
      )}
    </form>
  );
}
/** Load the Google library only when the guest explicitly chooses to sign in. */
function Login({ clientId }: { clientId: string }) {
  const { t } = useLanguage();
  const [step, set] = useState<"initial" | "error" | "loading">("initial");
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      let active = true;
      const failed = () => {
        if (active) set("error");
      };
      const timeout = window.setTimeout(failed, 20000);
      const expiry = window.setTimeout(
        () => {
          if (active) set("initial");
        },
        9 * 60 * 1000,
      );
      void googleButton(node, clientId, failed, sessionChanged)
        .catch(failed)
        .finally(() => clearTimeout(timeout));
      return () => {
        active = false;
        clearTimeout(timeout);
        clearTimeout(expiry);
      };
    },
    [clientId],
  );
  if (!clientId)
    return (
      <p>{t("Sign-in is unavailable. You can still work on this device.")}</p>
    );
  if (step === "loading")
    return (
      <div className="googleButton" data-loading={t("Loading…")} ref={attach} />
    );
  return (
    <>
      {step === "error" && (
        <p role="alert">{t("Sign-in failed. Try again.")}</p>
      )}
      <button className="primary" onClick={() => set("loading")}>
        <Cloud />
        {t("Sign in with Google")}
      </button>
    </>
  );
}
/** Manage the active identity, backups and explicit guest transfer. */
export function AccountPanel({ close }: { close: () => void }) {
  const { t } = useLanguage();
  const { projects, account, clientId, saved, syncing, cloudPending, retry } =
    useWorkspace();
  const [error, fail] = useState(false);
  return (
    <div className="accountPanel">
      {account ? (
        <>
          <p>{account.email}</p>
          <button disabled={syncing} onClick={retry}>
            <RefreshCw />
            {t(syncing ? "Syncing…" : cloudPending ? "Retry sync" : "Sync now")}
          </button>
          <GuestCopies close={close} />
        </>
      ) : (
        <>
          <p>{t("Projects are saved in this browser.")}</p>
          {saved && <Login clientId={clientId} />}
        </>
      )}
      <button disabled={!projects.length} onClick={() => backup(projects)}>
        <Download />
        {t("Back up all projects")}
      </button>
      {account ? (
        <button
          disabled={!saved || syncing}
          onClick={async () => {
            try {
              await signOut(account.id);
              sessionChanged();
            } catch {
              fail(true);
            }
          }}
        >
          <LogOut />
          {t("Sign out")}
        </button>
      ) : (
        <button onClick={close}>{t("Continue as guest")}</button>
      )}
      {error && (
        <small role="alert">
          {t("Could not sign out. Check your connection and retry.")}
        </small>
      )}
    </div>
  );
}
/** Import editable projects with new IDs instead of overwriting a current draft. */
export function ImportButton() {
  const { t } = useLanguage();
  const [failed, set] = useState(false);
  const add = useWorkspace((s) => s.importCopies);
  return (
    <div className="importProject">
      <label title={t("Import project")}>
        <Upload />
        <span>{t("Import project")}</span>
        <input
          type="file"
          aria-label={t("Import project")}
          accept="application/json,.json"
          onChange={async (e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (!file) return;
            try {
              add(importProjects(await file.text()));
              set(false);
            } catch {
              set(true);
            }
          }}
        />
      </label>
      {failed && (
        <button role="alert" onClick={() => set(false)}>
          {t("Invalid project file.")}
        </button>
      )}
    </div>
  );
}
/** Keep failures visible even where compact headers hide the normal save status. */
export function SafetyNotice() {
  const {
    failed,
    retry,
    damaged,
    warning,
    projects,
    syncFailed,
    syncing,
    accountUnavailable,
    saved,
  } = useWorkspace();
  const { t } = useLanguage();
  if (
    !accountUnavailable &&
    !failed &&
    !warning &&
    damaged === undefined &&
    (!syncFailed || syncing)
  )
    return null;
  return (
    <div className="safety" role="alert">
      {accountUnavailable && !failed && (
        <>
          <span>
            {t("Account unavailable. Showing guest projects on this device.")}
          </span>
          <button disabled={!saved} onClick={() => location.reload()}>
            {t("Retry connection")}
          </button>
          <button
            onClick={() => useWorkspace.setState({ accountUnavailable: false })}
          >
            {t("Continue as guest")}
          </button>
        </>
      )}
      {failed && (
        <>
          <span>{t("Unsaved changes. Download a backup before leaving.")}</span>
          <button onClick={retry}>{t("Try again")}</button>
          <button onClick={() => backup(projects)}>
            <Download />
            {t("Back up all projects")}
          </button>
        </>
      )}
      {damaged !== undefined && (
        <>
          <span>
            {t(
              "Some drafts could not be read. The original data is preserved.",
            )}
          </span>
          <button onClick={() => backup(damaged)}>
            {t("Download original")}
          </button>
        </>
      )}
      {warning && (
        <>
          <span>{t(warning)}</span>
          <button onClick={() => useWorkspace.setState({ warning: "" })}>
            {t("Close")}
          </button>
        </>
      )}
      {syncFailed && !syncing && !failed && (
        <>
          <span>{t("Saved on this device. Cloud sync pending.")}</span>
          <button onClick={retry}>{t("Retry sync")}</button>
        </>
      )}
    </div>
  );
}

/** Browse saved revisions and open a copy, keeping the current project intact. */
export function VersionHistory({
  owner,
  id,
  close,
}: {
  owner: string;
  id: string;
  close: () => void;
}) {
  const { t, locale } = useLanguage();
  const add = useWorkspace((s) => s.importCopies);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof versions>>>([]);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, fail] = useState(false);
  async function fetchPage(before?: number) {
    setLoading(true);
    fail(false);
    try {
      const page = await versions(owner, id, before);
      setRows((r) => (before ? [...r, ...page] : page));
      setMore(page.length === 25);
    } catch {
      fail(true);
    } finally {
      setLoading(false);
    }
  }
  const start = useCallback(
    (node: HTMLDivElement | null) => {
      if (node) void fetchPage();
    },
    [owner, id],
  );
  return (
    <div ref={start} className="history">
      {rows.map((row) => (
        <div className="revision" key={row.revision}>
          <div>
            <strong>
              {row.name} · #{row.revision}
            </strong>
            <small>{new Date(row.saved).toLocaleString(locale)}</small>
          </div>
          <button
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              fail(false);
              try {
                const project = await loadVersion(owner, id, row.revision);
                add([
                  {
                    ...project,
                    name: project.name.slice(0, 4070) + " · #" + row.revision,
                  },
                ]);
                close();
              } catch {
                fail(true);
              } finally {
                setLoading(false);
              }
            }}
          >
            {t("Restore as copy")}
          </button>
        </div>
      ))}
      {error && <p role="alert">{t("Could not load version history.")}</p>}
      {more && (
        <button
          disabled={loading}
          onClick={() => void fetchPage(rows.at(-1)?.revision)}
        >
          {t(loading ? "Loading…" : error ? "Try again" : "Load more")}
        </button>
      )}
      {!more && !rows.length && <p>{t("No synced versions yet.")}</p>}
    </div>
  );
}
