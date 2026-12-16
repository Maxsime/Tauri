import { describe, expect, it } from "vitest";
import { checkExternal } from "../../src/io/external";

describe("Links leaving the app", () => {
  it("lets web and mail links through and shows the real host", () => {
    expect(checkExternal("https://example.org/a?b=1")).toEqual({
      url: "https://example.org/a?b=1",
      shown: "example.org",
    });
    expect(checkExternal("http://example.org")?.shown).toBe("example.org");
    expect(checkExternal("mailto:moi@example.org")?.shown).toBe("moi@example.org");
  });

  it("blocks every other scheme", () => {
    for (const href of [
      "javascript:alert(1)",
      " JavaScript:alert(1)",
      "file:///C:/Windows/System32/calc.exe",
      "ms-msdt:/id PCWDiagnostic",
      "search-ms:query=x",
      "vbscript:msgbox",
      "data:text/html,<script>alert(1)</script>",
      "smb://evil.example/share",
      "not a url",
    ]) {
      expect(checkExternal(href), href).toBeNull();
    }
  });

  it("refuses links that hide their host behind credentials", () => {
    expect(checkExternal("https://ma-banque.fr@evil.example/login")).toBeNull();
  });
});
