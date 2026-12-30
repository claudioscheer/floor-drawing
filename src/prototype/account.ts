import { z } from "zod";
import type { Draft } from "@fp/types";
import { documentSchema } from "./documents";

const session = z.object({
  clientId: z.string(),
  account: z
    .object({ id: z.string().min(1), email: z.string().min(1) })
    .nullable(),
});
const remote = z.object({
  project: documentSchema,
  revision: z.int().positive(),
  mutation: z.string().min(1),
});

async function request(
  path: string,
  method = "GET",
  body?: unknown,
  owner?: string,
) {
  return fetch("/api/" + path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(path === "session" ? 4000 : 20000),
    headers: {
      Accept: "application/json",
      ...(owner ? { "X-Forma-Account": owner } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
/** Probe the optional same-origin account service. A static preview still works offline. */
export async function sessionInfo() {
  const res = await request("session");
  // A standalone static host serves the app shell or a 404 for /api/session.
  if (
    res.status === 404 ||
    (res.ok && res.headers.get("Content-Type")?.includes("text/html"))
  )
    return { account: null, clientId: "" };
  if (!res.ok || !res.headers.get("Content-Type")?.includes("application/json"))
    throw Error("No account service");
  return session.parse(await res.json());
}
/** Render Google's official button after the user opens the sign-in dialog. */
export async function googleButton(
  node: HTMLDivElement,
  clientId: string,
  onError: () => void,
  onSuccess: () => void,
) {
  const challenge = await request("challenge", "POST", {});
  if (!challenge.ok) throw Error("Login unavailable");
  const { nonce } = z
    .object({ nonce: z.string().min(1) })
    .parse(await challenge.json());
  if (!node.isConnected) return;
  type GoogleIdentity = {
    initialize: (config: {
      client_id: string;
      nonce: string;
      callback: (r: { credential: string }) => void;
    }) => void;
    renderButton: (
      element: HTMLElement,
      options: { theme: string; size: string },
    ) => void;
  };
  const sdk = () =>
    (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } })
      .google?.accounts?.id;
  if (!sdk())
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(Error("Sign-in unavailable"));
      };
      document.head.appendChild(script);
    });
  if (!node.isConnected) return;
  const google = sdk();
  if (!google) throw Error("Sign-in unavailable");
  google.initialize({
    client_id: clientId,
    nonce,
    callback: ({ credential }) => {
      if (!node.isConnected) return;
      void request("login", "POST", { credential }).then(
        (r) => (r.ok ? onSuccess() : onError()),
        onError,
      );
    },
  });
  google.renderButton(node, { theme: "outline", size: "large" });
}
/** Revoke the session for the displayed account. */
export async function signOut(owner: string) {
  const res = await request("logout", "POST", {}, owner);
  if (!res.ok && res.status !== 401) throw Error("Sign-out failed");
}
/** Require fresh authentication before displaying another account. */
export class SessionEnded extends Error {}
function check(res: Response) {
  if (res.status === 401 || res.status === 403) throw new SessionEnded();
  if (!res.ok) throw Error("Cloud unavailable");
}
/** Fetch the signed-in owner's latest projects. */
export async function listPrivate(owner: string) {
  const res = await request("projects", "GET", undefined, owner);
  check(res);
  const records: z.infer<typeof remote>[] = [];
  const invalid: unknown[] = [];
  for (const row of z.array(z.unknown()).parse(await res.json())) {
    const parsed = remote.safeParse(row);
    if (parsed.success) records.push(parsed.data);
    else invalid.push(row);
  }
  return { records, invalid };
}
/** Upload one revision. A conflict includes the current remote document. */
export async function upload(draft: Draft) {
  const res = await request(
    "projects/" + draft.project.id,
    "PUT",
    { base: draft.base, mutation: draft.version, project: draft.project },
    draft.owner,
  );
  if (res.status === 409) return { conflict: remote.parse(await res.json()) };
  check(res);
  return {
    revision: z.object({ revision: z.int().positive() }).parse(await res.json())
      .revision,
  };
}
const version = z.object({
  revision: z.int().positive(),
  name: z.string(),
  saved: z.iso.datetime({ offset: true }),
});
/** List up to 25 saved revisions, newest first, without transferring the designs. */
export async function versions(owner: string, id: string, before?: number) {
  const res = await request(
    "projects/" + id + "/versions" + (before ? "?before=" + before : ""),
    "GET",
    undefined,
    owner,
  );
  check(res);
  return z.array(version).parse(await res.json());
}
/** Retrieve a validated historical project for restoration as an independent copy. */
export async function loadVersion(owner: string, id: string, revision: number) {
  const res = await request(
    "projects/" + id + "/versions/" + revision,
    "GET",
    undefined,
    owner,
  );
  check(res);
  return documentSchema.parse(await res.json());
}
