import type { ModelResult } from "@fp/types";
let worker: Worker | undefined;
let counter = 0;

/** Lazily run the local checkpoint off the UI thread. No user text leaves the browser. */
export function predict(
  source: string,
  onRunning: (progress?: string) => void,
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
      if (worker === engine) worker = undefined;
      reject(Error("Model unavailable"));
    }
    function receive({
      data,
    }: MessageEvent<
      ModelResult & {
        id: number;
        error?: string;
        status?: string;
        bytes?: number;
        total?: number;
      }
    >) {
      // All queued requests share the worker's downloads. Time out stalls,
      // while allowing a slow connection to finish transferring the files.
      if (data.status === "progress" && data.bytes && data.total) {
        clearTimeout(timer);
        timer = setTimeout(failed, 120000);
        onRunning(
          Math.floor(data.bytes / 1048576) +
            " / " +
            Math.ceil(data.total / 1048576) +
            " MiB",
        );
        return;
      }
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
    let timer = setTimeout(failed, 120000);
    engine.addEventListener("error", failed);
    engine.addEventListener("message", receive);
    engine.postMessage({ id, source });
  });
}
