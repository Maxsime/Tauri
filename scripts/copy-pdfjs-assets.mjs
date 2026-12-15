// Copies the PDF.js runtime assets (cMaps, standard fonts, wasm decoders, ICC
// profiles) into public/pdfjs so they are bundled and served locally (PDF-06).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "pdfjs-dist");
const version = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version;
const out = join(root, "public", "pdfjs");
const stamp = join(out, ".version");

if (existsSync(stamp) && readFileSync(stamp, "utf8") === version) process.exit(0);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(join(pkgDir, dir), join(out, dir), { recursive: true });
}
cpSync(join(pkgDir, "web", "images"), join(out, "images"), { recursive: true });
writeFileSync(stamp, version);
console.log(`PDF.js ${version} assets copied to public/pdfjs`);
