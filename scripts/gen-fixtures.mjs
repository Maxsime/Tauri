// Generates test fixtures into tests/fixtures/generated/ (ignored by git).
// Usage: node scripts/gen-fixtures.mjs
import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "tests", "fixtures", "markdown");
const out = join(root, "tests", "fixtures", "generated");
mkdirSync(join(out, "img"), { recursive: true });
copyFileSync(join(src, "img", "test-image.png"), join(out, "img", "test-image.png"));
copyFileSync(join(src, "annexe.md"), join(out, "annexe.md"));

const demo = readFileSync(join(src, "demo.md"), "utf8").replace(/\r\n/g, "\n");
const crlf = demo.replace(/\n/g, "\r\n");

function utf16(text, bigEndian) {
  const buf = Buffer.alloc(2 + text.length * 2);
  buf.writeUInt16LE(0xfeff, 0);
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (bigEndian) buf.writeUInt16BE(unit, 2 + i * 2);
    else buf.writeUInt16LE(unit, 2 + i * 2);
  }
  if (bigEndian) buf.writeUInt16BE(0xfeff, 0);
  return buf;
}

writeFileSync(join(out, "demo-crlf.md"), crlf, "utf8");
writeFileSync(
  join(out, "demo-utf8-bom.md"),
  Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(demo, "utf8")]),
);
writeFileSync(join(out, "demo-utf16le.md"), utf16(crlf, false));
writeFileSync(join(out, "demo-utf16be.md"), utf16(demo, true));

const evil = [
  "# Fichier piégé (MD-11)",
  "",
  "<script>document.body.innerHTML = 'PIRATÉ'</script>",
  "",
  '<img src="inexistant.png" onerror="document.body.innerHTML = \'PIRATÉ\'">',
  "",
  '[Lien javascript](javascript:alert("PIRATÉ"))',
  "",
  '<a href="javascript:alert(1)">Lien HTML javascript</a>',
  "",
  '<svg width="80" height="20"><a xlink:href="javascript:alert(2)"><text y="15">SVG piégé</text></a></svg>',
  "",
  '<div style="background:url(https://example.org/espion.png)">Fond distant interdit</div>',
  "",
  '<iframe src="https://example.org"></iframe>',
  "",
  "Si tu lis ce texte sans alerte ni « PIRATÉ », le test est réussi.",
  "",
].join("\n");
writeFileSync(join(out, "piege.md"), evil, "utf8");

const big = demo.replace(/^---[\s\S]*?---\n/, "").replace(/```mermaid[\s\S]*?```/g, "");
writeFileSync(join(out, "gros-1mo.md"), big.repeat(Math.ceil(1_000_000 / big.length)), "utf8");

console.log(`Markdown fixtures written to ${out}`);

// PDF fixtures need mupdf; added when the PDF phases land.
try {
  const { generatePdfFixtures } = await import("./gen-pdf-fixtures.mjs");
  await generatePdfFixtures(out);
} catch (e) {
  if (e && e.code === "ERR_MODULE_NOT_FOUND")
    console.log("PDF fixtures skipped (gen-pdf-fixtures.mjs absent).");
  else throw e;
}
