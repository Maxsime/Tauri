import { describe, expect, it } from "vitest";
import { PdfSession, type SessionController, type SessionState } from "../../src/pdf/session";

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const bytes = (s: string) => new TextEncoder().encode(s);

/**
 * Stands for PDF.js: pending edits live outside `bytes`, and serialising them
 * reports "not modified", as `PDFDocumentProxy.saveDocument` does.
 */
class FakeViewer implements SessionController {
  bytes: Uint8Array | null = bytes("doc");
  password = undefined;
  editorMode = 0;
  pending = "";
  typing = "";
  failReload = false;
  session!: PdfSession;

  edit(s: string) {
    this.pending += s;
    this.session.setPdfjsModified(true);
  }
  commitEditors = () => {
    if (this.editorMode > 0) {
      this.editorMode = 0;
      if (this.typing) this.edit(this.typing);
      this.typing = "";
    }
    return Promise.resolve();
  };
  setEditorMode = (m: number) => {
    this.editorMode = m;
  };
  serialize = () => {
    const out = bytes(text(this.bytes ?? bytes("")) + this.pending);
    this.session.setPdfjsModified(false);
    return Promise.resolve(out);
  };
  reload = (b: Uint8Array) => {
    if (this.failReload) return Promise.reject(new Error("broken"));
    this.bytes = b;
    this.pending = "";
    return Promise.resolve();
  };
  editingAction = () => undefined;
}

function setup() {
  const viewer = new FakeViewer();
  let state: SessionState | undefined;
  const session = new PdfSession(viewer, (s) => (state = s));
  viewer.session = session;
  const disk: string[] = [];
  const write = (b: Uint8Array) => {
    disk.push(text(b));
    return Promise.resolve();
  };
  const append = (s: string) => (b: Uint8Array) => Promise.resolve(bytes(text(b) + s));
  return { viewer, session, disk, write, append, state: () => state };
}

describe("PdfSession", () => {
  it("keeps saved PDF.js edits in the next MuPDF operation", async () => {
    const t = setup();
    t.viewer.edit("+ink");
    await t.session.save(t.write);
    expect(t.state()?.dirty).toBe(false);
    await t.session.run(t.append("+stamp"));
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+ink", "doc+ink+stamp"]);
  });

  it("stays modified when writing fails", async () => {
    const t = setup();
    t.viewer.edit("+ink");
    await expect(t.session.save(() => Promise.reject(new Error("disk full")))).rejects.toThrow();
    expect(t.session.state.dirty).toBe(true);
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+ink"]);
  });

  it("stays modified when a MuPDF operation fails", async () => {
    const t = setup();
    t.viewer.edit("+ink");
    await expect(t.session.run(() => Promise.reject(new Error("mupdf")))).rejects.toThrow();
    expect(t.session.state).toMatchObject({ dirty: true, canUndo: false });
  });

  it("keeps an edit made while the file is being written", async () => {
    const t = setup();
    t.viewer.edit("+a");
    await t.session.save((b) => {
      t.viewer.edit("+b");
      return t.write(b);
    });
    expect(t.session.state.dirty).toBe(true);
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+a", "doc+a+b"]);
  });

  it("saves the text being typed and keeps the tool", async () => {
    const t = setup();
    t.viewer.editorMode = 3;
    t.viewer.typing = "+note";
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+note"]);
    expect(t.viewer.editorMode).toBe(3);
  });

  it("undoes, redoes, and keeps its history when a reload fails", async () => {
    const t = setup();
    await t.session.run(t.append("+1"));
    t.viewer.failReload = true;
    await expect(t.session.undo()).rejects.toThrow();
    expect(t.session.state).toMatchObject({ canUndo: true, canRedo: false });
    t.viewer.failReload = false;
    await t.session.undo();
    expect(text(t.viewer.bytes!)).toBe("doc");
    await t.session.redo();
    expect(text(t.viewer.bytes!)).toBe("doc+1");
  });
});
