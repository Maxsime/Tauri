import { createHighlighterCoreSync, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import githubLight from "shiki/themes/github-light.mjs";
import githubDark from "shiki/themes/github-dark.mjs";
import c from "shiki/langs/c.mjs";
import cpp from "shiki/langs/cpp.mjs";
import python from "shiki/langs/python.mjs";
import rust from "shiki/langs/rust.mjs";
import typescript from "shiki/langs/typescript.mjs";
import javascript from "shiki/langs/javascript.mjs";
import vhdl from "shiki/langs/vhdl.mjs";
import verilog from "shiki/langs/verilog.mjs";
import systemVerilog from "shiki/langs/system-verilog.mjs";
import latex from "shiki/langs/latex.mjs";
import bash from "shiki/langs/bash.mjs";
import powershell from "shiki/langs/powershell.mjs";
import json from "shiki/langs/json.mjs";
import yaml from "shiki/langs/yaml.mjs";
import toml from "shiki/langs/toml.mjs";
import matlab from "shiki/langs/matlab.mjs";
import diff from "shiki/langs/diff.mjs";

// MD-05: only these grammars are bundled. The JavaScript regex engine avoids
// loading oniguruma's wasm.

const ALIASES: Record<string, string> = {
  h: "c",
  "c++": "cpp",
  cc: "cpp",
  hpp: "cpp",
  cxx: "cpp",
  py: "python",
  rs: "rust",
  ts: "typescript",
  js: "javascript",
  mjs: "javascript",
  vhd: "vhdl",
  v: "verilog",
  sv: "system-verilog",
  systemverilog: "system-verilog",
  svh: "system-verilog",
  tex: "latex",
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  zsh: "bash",
  ps1: "powershell",
  ps: "powershell",
  pwsh: "powershell",
  yml: "yaml",
  m: "matlab",
  patch: "diff",
  jsonc: "json",
};

let instance: HighlighterCore | null = null;

function highlighter(): HighlighterCore {
  instance ??= createHighlighterCoreSync({
    engine: createJavaScriptRegexEngine(),
    themes: [githubLight, githubDark],
    langs: [
      c,
      cpp,
      python,
      rust,
      typescript,
      javascript,
      vhdl,
      verilog,
      systemVerilog,
      latex,
      bash,
      powershell,
      json,
      yaml,
      toml,
      matlab,
      diff,
    ],
  });
  return instance;
}

export function resolveLang(info: string): string | null {
  const name = info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!name) return null;
  const id = ALIASES[name] ?? name;
  return highlighter().getLoadedLanguages().includes(id) ? id : null;
}

/** Returns highlighted <pre> HTML, or null for unknown languages. */
export function highlight(code: string, info: string): string | null {
  const lang = resolveLang(info);
  if (!lang) return null;
  // Both themes are emitted as CSS variables; the stylesheet picks one.
  return highlighter().codeToHtml(code, {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });
}
