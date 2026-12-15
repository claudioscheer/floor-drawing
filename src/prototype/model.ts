import type { ModelResult } from "@fp/types";
let worker: Worker | undefined;
let counter = 0;

/** Lazily run the local checkpoint off the UI thread. No user text leaves the browser. */
export function predict(
  source: string,
  onRunning: () => void,
): Promise<ModelResult> {
  const engine = (worker ??= new Worker(
    new URL("./model.worker.ts", import.meta.url),
    { type: "module" },
  ));
  const id = ++counter;
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      engine.removeEventListener("error", failed);
      engine.removeEventListener("message", receive);
      clearTimeout(timer);
    };
    function failed() {
      cleanup();
      engine.terminate();
      worker = undefined;
      reject(Error("Model unavailable"));
    }
    function receive({
      data,
    }: MessageEvent<
      ModelResult & { id: number; error?: string; status?: string }
    >) {
      if (data.id !== id) return;
      if (data.status === "running") {
        onRunning();
        return;
      }
      if (data.error) {
        if (data.error.includes("Too long")) {
          cleanup();
          reject(Error("Too long"));
        } else failed();
        return;
      }
      cleanup();
      resolve({ raw: data.raw, ms: data.ms });
    }
    const timer = setTimeout(failed, 120000);
    engine.addEventListener("error", failed);
    engine.addEventListener("message", receive);
    engine.postMessage({ id, source });
  });
}
