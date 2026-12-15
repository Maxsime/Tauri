// Synthetic, realistic Markdown for the Q-03 budget: prose, tables, some code
// and maths. Shared by the unit test and bench.html.
export function benchDocument(minBytes: number): string {
  const para =
    "Le **convertisseur** abaisseur fonctionne à 500 kHz ; voir la [note](#ref) et `VDD`. ".repeat(
      6,
    ) + "\n\n";
  const table = "| a | b | c |\n|---|---|---|\n" + "| 1 | deux | 3,5 |\n".repeat(20) + "\n";
  const code = "```c\nint main(void) { return 0; }\n```\n\n";
  const block = "## Titre\n\n" + para.repeat(8) + table + code + "$x^2$ et $y$\n\n";
  return block.repeat(Math.ceil(minBytes / block.length));
}
