import { Tokenizer } from "@huggingface/tokenizers";
import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

env.wasm.numThreads = 1;
env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
async function load() {
  async function file(path: string) {
    const response = await fetch("/model/" + path);
    if (
      !response.ok ||
      response.headers.get("content-type")?.includes("text/html")
    )
      throw Error("Missing " + path);
    return response;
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
  const session = async (name: string) =>
    InferenceSession.create(await (await file(name)).arrayBuffer(), {
      executionProviders: ["wasm"],
    });
  const encoder = await session("encoder.onnx");
  const decoder = await session("step.onnx");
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
    const { memory } = await encoder.run({
      embeddings: embed(ids, [1, ids.length, 512]),
    });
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
