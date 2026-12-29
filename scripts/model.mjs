import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const target = process.argv[2] ?? "public/model";
const lock = "src/prototype/model-files.json";
const files = [
  "task.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "tokens.bin",
  "scale.bin",
  "edits.onnx",
  "encoder.onnx",
  "step.onnx",
];
const hashes = {};
for (const file of files) {
  const path = join(target, file);
  try {
    const bytes = statSync(path).size;
    const digest = createHash("sha256")
      .update(readFileSync(path))
      .digest("hex");
    hashes[file] = { bytes, digest };
  } catch {
    throw Error(
      "Missing " +
        path +
        ". Install the approved forma-browser.zip under public/ before building a release.",
    );
  }
}
if (process.argv.includes("--pin")) {
  writeFileSync(lock, JSON.stringify(hashes, null, 2) + "\n");
} else {
  const pinned = JSON.parse(readFileSync(lock, "utf8"));
  for (const file of files)
    if (
      hashes[file].digest !== pinned[file]?.digest ||
      hashes[file].bytes !== pinned[file]?.bytes
    )
      throw Error("Unexpected model file " + file);
  for (const file of readdirSync(target))
    if (!files.includes(file)) throw Error("Unexpected model asset " + file);
  console.log("Verified " + files.length + " model files in " + target);
}
