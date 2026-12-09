import { mkdir, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const source = join(process.cwd(), "node_modules", "stockfish", "bin");
const target = join(process.cwd(), "public", "engine");
const files = [
  ["stockfish-19-lite-single.js", "stockfish.js"],
  ["stockfish-19-lite-single.wasm", "stockfish.wasm"]
  ,["../Copying.txt", "COPYING.txt"]
];
await mkdir(target, { recursive: true });
for (const [from, to] of files) {
  const input = join(source, from);
  if (!existsSync(input)) throw new Error("Missing Stockfish engine asset: " + input);
  await copyFile(input, join(target, to));
}
console.log("Copied Stockfish 19 lite single-threaded engine.");
