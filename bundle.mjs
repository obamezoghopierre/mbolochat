// bundle.mjs — usage : node bundle.mjs <nom> <fichier-ou-dossier> [...]
import { readFileSync, writeFileSync, statSync, readdirSync } from "node:fs";
import { join, relative, extname, basename } from "node:path";

const [name, ...targets] = process.argv.slice(2);
if (!name || targets.length === 0) {
  console.error("usage: node bundle.mjs <nom> <chemins...>");
  process.exit(1);
}

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".expo", "target", "jniLibs", "assets"]);
const SKIP_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".ttf", ".wav", ".mp3", ".so", ".keystore", ".jks"]);

function skipFile(p) {
  const b = basename(p);
  if (b === "package-lock.json" || b === "google-services.json") return true;
  if (b.startsWith(".env") && b !== ".env.example") return true; // jamais les vrais secrets
  return SKIP_EXT.has(extname(p).toLowerCase());
}

function walk(p, out) {
  if (statSync(p).isDirectory()) {
    if (SKIP_DIRS.has(basename(p))) return;
    for (const e of readdirSync(p)) walk(join(p, e), out);
  } else if (!skipFile(p)) out.push(p);
}

const files = [];
for (const t of targets) walk(t, files);

const MAX = 30 * 1024;
let part = 1, buf = "";
const flush = () => {
  if (!buf) return;
  const out = `bundle-${name}-${String(part).padStart(2, "0")}.txt`;
  writeFileSync(out, buf);
  console.log(out);
  part++; buf = "";
};

for (const f of files) {
  const rel = relative(".", f).replace(/\\/g, "/");
  const content = readFileSync(f, "utf8");
  const block = `\n\n===== FILE: ${rel} =====\n${content}\n===== END: ${rel} =====\n`;

  if (block.length <= MAX) {
    if (buf.length + block.length > MAX) flush();
    buf += block;
    continue;
  }

  // Fichier trop gros : découpé par lignes, un morceau par bundle.
  flush();
  const lines = content.split("\n");
  let chunk = [], size = 0, n = 1, start = 1;
  const emit = (end) => {
    buf = `\n\n===== FILE: ${rel} (morceau ${n}, lignes ${start}-${end}) =====\n${chunk.join("\n")}\n===== END: ${rel} (morceau ${n}) =====\n`;
    flush();
    n++; chunk = []; size = 0; start = end + 1;
  };
  lines.forEach((line, i) => {
    if (chunk.length && size + line.length + 1 > MAX - 300) emit(i);
    chunk.push(line);
    size += line.length + 1;
  });
  if (chunk.length) emit(lines.length);
}
flush();
console.log(`${files.length} fichiers regroupés`);
