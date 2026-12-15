// Dev-only page (npm run vite:dev, then /bench.html): measures Q-03 in Chromium.
import { benchDocument } from "./bench";
import { prepareMarkdown } from "./render";

const out = document.getElementById("out");
const target = document.getElementById("target");
const src = benchDocument(1_000_000);
const lines: string[] = [];

async function run(i: number): Promise<void> {
  const t0 = performance.now();
  const doc = prepareMarkdown(src, { baseDir: "C:\\bench", allowRemoteImages: false });
  if (target) target.innerHTML = doc.part(0);
  void document.body.offsetHeight;
  const first = performance.now() - t0;
  for (let p = 1; p < doc.parts; p++) {
    await new Promise((r) => setTimeout(r, 0));
    target?.insertAdjacentHTML("beforeend", doc.part(p));
  }
  void document.body.offsetHeight;
  const total = performance.now() - t0;
  lines.push(
    `run ${i}: first screen ${Math.round(first)} ms, complete ${Math.round(total)} ms (${doc.parts} parts)`,
  );
}

void (async () => {
  for (let i = 1; i <= 3; i++) await run(i);
  if (out) out.textContent = `${src.length} octets\n${lines.join("\n")}`;
})();
