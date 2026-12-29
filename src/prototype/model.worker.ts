import files from "./model-files.json";
import { layoutTarget, normalizeRequest } from "./layout";
import { Tokenizer } from "@huggingface/tokenizers";
import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

env.wasm.numThreads = 1;
env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
type FileName = keyof typeof files;
let bytes = 0;
let total =
  Object.values(files).reduce((sum, f) => sum + f.bytes, 0) -
  files["encoder.onnx"].bytes -
  files["step.onnx"].bytes;
let last = 0;
async function load() {
  async function file(path: FileName) {
    const response = await fetch(
      "/model/" + path + "?v=" + files[path].digest.slice(0, 16),
    );
    if (
      !response.ok ||
      response.headers.get("content-type")?.includes("text/html")
    )
      throw Error("Missing " + path);
    if (!response.body) throw Error("Empty " + path);
    return new Response(
      response.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            bytes += chunk.byteLength;
            if (performance.now() - last > 250 || bytes === total) {
              last = performance.now();
              self.postMessage({ status: "progress", bytes, total });
            }
            controller.enqueue(chunk);
          },
        }),
      ),
    );
  }
  const task = await (await file("task.json")).json();
  const tokenizer = new Tokenizer(
    await (await file("tokenizer.json")).json(),
    await (await file("tokenizer_config.json")).json(),
  );
  const tokens = new Int8Array(await (await file("tokens.bin")).arrayBuffer());
  const scales = new Float32Array(
    await (await file("scale.bin")).arrayBuffer(),
  );
  const session = async (name: FileName) =>
    InferenceSession.create(await (await file(name)).arrayBuffer(), {
      executionProviders: ["wasm"],
    });
  const router = Array.isArray(task.intents)
    ? await session("edits.onnx")
    : undefined;
  let original: Promise<InferenceSession[]> | undefined;
  function embed(ids: number[], shape: number[]) {
    const data = new Float32Array(ids.length * 512);
    ids.forEach((id, index) => {
      for (let j = 0; j < 512; j++)
        data[index * 512 + j] = tokens[id * 512 + j] * scales[id];
    });
    return new Tensor("float32", data, shape);
  }
  return async (source: string) => {
    const ids = tokenizer.encode(source).ids;
    if (ids.length > task.max_source_length) throw Error("Too long");
    const embeddings = embed(ids, [1, ids.length, 512]);
    if (router) {
      const { scores } = await router.run({ embeddings });
      const logits = Array.from(scores.data, Number);
      const peak = Math.max(...logits);
      const confidence =
        1 / logits.reduce((sum, value) => sum + Math.exp(value - peak), 0);
      const intent: unknown = task.intents[logits.indexOf(peak)];
      const q = normalizeRequest(source.slice(source.indexOf("\n") + 1));
      const compatible =
        intent === "addRoom" || intent === "addFloor"
          ? layoutTarget(q) !== undefined
          : intent === "decline" ||
            intent === "connect" ||
            intent === "addItem" ||
            intent === "addOpening" ||
            intent === "rotate" ||
            /\d|\b(half a met(?:er|re)|meio metro|medio metro)\b/.test(q);
      if (
        compatible &&
        typeof intent === "string" &&
        intent !== "other" &&
        confidence >= 0.7
      )
        return JSON.stringify({ intent, confidence });
    }
    if (!original)
      total += files["encoder.onnx"].bytes + files["step.onnx"].bytes;
    original ??= Promise.all([session("encoder.onnx"), session("step.onnx")]);
    const [encoder, decoder] = await original;
    const { memory } = await encoder.run({ embeddings });
    let past: Tensor = new Tensor(
      "float32",
      new Float32Array(0),
      [16, 6, 0, 64],
    );
    const output: number[] = [];
    for (let i = 0; i < task.max_target_length; i++) {
      const result = await decoder.run({
        token: embed([output.at(-1) ?? 0], [1, 512]),
        memory,
        past,
      });
      past = result.present;
      const token = Number(result.id.data[0]);
      if (token === 1) break;
      output.push(token);
    }
    return tokenizer.decode(output);
  };
}
let ready: ReturnType<typeof load> | undefined;
self.onmessage = async ({ data }: { data: { source: string; id: number } }) => {
  try {
    ready ??= load();
    const generate = await ready;
    self.postMessage({ id: data.id, status: "running" });
    const start = performance.now();
    const raw = await generate(data.source);
    self.postMessage({
      id: data.id,
      raw,
      ms: Math.round(performance.now() - start),
    });
  } catch (error) {
    console.error(error);
    self.postMessage({ id: data.id, error: String(error) });
  }
};
