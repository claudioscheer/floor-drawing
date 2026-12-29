/** Read the persisted guest plan after the UI completes its local write. */
export async function floors(page, name, replace) {
  await page.locator("[data-writing]").waitFor({ state: "detached" });
  return page.evaluate(
    async ({ name, replace }) => {
      function request(req) {
        return new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      }
      const db = await request(indexedDB.open("forma"));
      try {
        const tx = db.transaction("drafts", replace ? "readwrite" : "readonly");
        const store = tx.objectStore("drafts");
        const rows = await request(store.index("owner").getAll(""));
        const draft = rows.find(({ project: p }) =>
          name ? p.name === name : location.pathname.endsWith(p.id),
        );
        if (!draft) throw Error("Missing draft " + (name ?? location.pathname));
        if (replace) {
          draft.project.floors = replace;
          draft.version = crypto.randomUUID();
          await request(store.put(draft));
        }
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
        return draft.project.floors;
      } finally {
        db.close();
      }
    },
    { name, replace },
  );
}
