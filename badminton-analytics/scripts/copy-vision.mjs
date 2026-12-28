import { copyFile, mkdir } from "node:fs/promises";

const from = "node_modules/@mediapipe/tasks-vision/wasm";
const to = "public/vision";
await mkdir(to, { recursive: true });
for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  await copyFile(`${from}/${file}`, `${to}/${file}`);
}
