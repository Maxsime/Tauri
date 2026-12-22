import { beforeEach, describe, expect, it } from "vitest";
import { baseName, dirName, kindOf, resolveRelative, samePath } from "../../src/io/paths";
import { localImageUrl } from "../../src/io/fs";
import { useTabs } from "../../src/store/tabs";

describe("paths", () => {
  it("splits Windows paths", () => {
    expect(baseName("C:\\docs\\Été.md")).toBe("Été.md");
    expect(dirName("C:\\docs\\Été.md")).toBe("C:\\docs");
  });
  it("detects document kinds", () => {
    expect(kindOf("a.MD")).toBe("markdown");
    expect(kindOf("a.markdown")).toBe("markdown");
    expect(kindOf("a.pdf")).toBe("pdf");
    expect(kindOf("a.docx")).toBe("unsupported");
  });
  it("compares case-insensitively", () => {
    expect(samePath("C:\\A\\b.md", "c:/a/B.md")).toBe(true);
  });
  it("resolves relative links", () => {
    expect(resolveRelative("C:\\docs\\sub", "../img/a%20b.png")).toBe("C:\\docs\\img\\a b.png");
    expect(resolveRelative("C:\\docs", "./annexe.md")).toBe("C:\\docs\\annexe.md");
    expect(resolveRelative("C:\\docs", "https://x.org/a.png")).toBeNull();
    expect(resolveRelative("C:\\docs", "//x.org/a.png")).toBeNull();
    expect(resolveRelative("C:\\docs", "/top.md")).toBe("C:\\top.md");
  });
});

describe("Linux paths", () => {
  it("resolves links and compares exactly", () => {
    expect(resolveRelative("/home/max/docs", "../img/a%20b.png")).toBe("/home/max/img/a b.png");
    expect(resolveRelative("/home/max", "/top.md")).toBe("/top.md");
    expect(resolveRelative("/home/max", "//x.org/a.png")).toBeNull();
    expect(samePath("/home/a.md", "/home/A.md")).toBe(false);
    expect(samePath("/home/a.md", "/home/a.md")).toBe(true);
    expect(localImageUrl("/home/a.png")).toBe("liseuse-img://localhost/%2Fhome%2Fa.png");
    expect(localImageUrl("C:\\a.png")).toBe("http://liseuse-img.localhost/C%3A%5Ca.png");
  });
});

describe("tabs store", () => {
  beforeEach(() => useTabs.setState({ tabs: [], activeId: null }));

  it("opens once per path and activates", () => {
    const { open } = useTabs.getState();
    const a = open("C:\\a.md");
    const b = open("C:\\b.pdf");
    expect(useTabs.getState().activeId).toBe(b);
    expect(open("c:\\A.md")).toBe(a);
    expect(useTabs.getState().tabs).toHaveLength(2);
    expect(useTabs.getState().activeId).toBe(a);
  });

  it("cycles and closes", () => {
    const { open, cycle, remove } = useTabs.getState();
    const a = open("C:\\a.md");
    const b = open("C:\\b.md");
    const c = open("C:\\c.md");
    cycle(1);
    expect(useTabs.getState().activeId).toBe(a);
    cycle(-1);
    expect(useTabs.getState().activeId).toBe(c);
    remove(c);
    expect(useTabs.getState().activeId).toBe(b);
    remove(a);
    remove(b);
    expect(useTabs.getState().activeId).toBeNull();
  });
});
