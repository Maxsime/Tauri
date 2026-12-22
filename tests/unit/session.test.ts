import { describe, expect, it } from "vitest";
import { PdfSession, type SessionController, type SessionState } from "../../src/pdf/session";

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const bytes = (s: string) => new TextEncoder().encode(s);

/**
 * Stands for PDF.js: pending edits live outside `bytes`, only the first one is
 * signalled, and serialising reports "not modified", as `saveDocument` does.
 */
class FakeViewer implements SessionController {
  bytes: Uint8Array | null = bytes("doc");
  password = undefined;
  editorMode = 0;
  hasEditors = false;
  pending = "";
  typing = "";
  failReload = false;
  reloads = 0;
  whileSerialising = () => undefined as void;
  session!: PdfSession;
  private modified = false;

  get hasChanges() {
    return this.pending !== "";
  }
  private store(s: string) {
    this.pending += s;
    if (!this.modified) this.session.setPdfjsModified(true);
    this.modified = true;
  }
  edit(s: string) {
    this.hasEditors = true;
    this.store(s);
  }
  fill(s: string) {
    this.store(s);
    this.session.noteInput();
  }
  /** A stroke in progress, or an annotation of the document moved: only the history tells. */
  draw(s: string) {
    this.hasEditors = true;
    this.pending += s;
    this.session.setPdfjsHistory(true, false);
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
    this.whileSerialising();
    this.whileSerialising = () => undefined;
    this.modified = false;
    this.session.setPdfjsModified(false);
    return Promise.resolve(out);
  };
  reload = (b: Uint8Array) => {
    if (this.failReload) return Promise.reject(new Error("broken"));
    this.bytes = b;
    this.pending = "";
    this.modified = false;
    this.hasEditors = false;
    this.reloads++;
    return Promise.resolve();
  };
  editingAction = (name: string) => {
    this.pending = "";
    this.session.setPdfjsHistory(name === "redo", name === "undo");
  };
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

  it("saves the text being typed and keeps the tool, even when writing fails", async () => {
    const t = setup();
    t.viewer.editorMode = 3;
    t.viewer.typing = "+note";
    await expect(t.session.save(() => Promise.reject(new Error("disk full")))).rejects.toThrow();
    expect(t.viewer.editorMode).toBe(3);
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+note"]);
    expect(t.viewer.editorMode).toBe(3);
  });

  it("keeps the text being typed when a MuPDF operation starts", async () => {
    const t = setup();
    t.viewer.editorMode = 3;
    t.viewer.typing = "+note";
    await t.session.run(t.append("+rotated"));
    expect(text(t.viewer.bytes!)).toBe("doc+note+rotated");
    expect(t.viewer.editorMode).toBe(3);
  });

  it("does not reload a form being filled, and never forgets its values", async () => {
    const t = setup();
    t.viewer.fill("+name");
    await t.session.save(t.write);
    expect(t.viewer.reloads).toBe(0);
    expect(t.session.state.dirty).toBe(false);
    t.viewer.fill("+city");
    expect(t.session.state.dirty).toBe(true);
    await t.session.save(t.write);
    await t.session.run(t.append("+stamp"));
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+name", "doc+name+city", "doc+name+city+stamp"]);
  });

  it("stays modified when something is typed while PDF.js serialises", async () => {
    const t = setup();
    t.viewer.edit("+ink");
    t.viewer.whileSerialising = () => t.viewer.fill("+late");
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+ink"]);
    expect(t.session.state.dirty).toBe(true);
    await t.session.save(t.write);
    expect(t.disk[1]).toBe("doc+ink+late");
    expect(t.session.state.dirty).toBe(false);
  });

  it("undoes saved drawings and older operations one at a time", async () => {
    const t = setup();
    await t.session.run(t.append("+1"));
    t.viewer.edit("+ink");
    await t.session.save(t.write);
    t.viewer.edit("+ink2");
    await t.session.run(t.append("+2"));
    const seen = [];
    while (t.session.state.canUndo) {
      await t.session.undo();
      seen.push(text(t.viewer.bytes!));
    }
    expect(seen).toEqual(["doc+1+ink+ink2", "doc+1+ink", "doc+1", "doc"]);
    while (t.session.state.canRedo) await t.session.redo();
    expect(text(t.viewer.bytes!)).toBe("doc+1+ink+ink2+2");
  });

  it("counts a drawing in progress as a change, and saves it", async () => {
    const t = setup();
    t.viewer.draw("+stroke");
    expect(t.session.state).toMatchObject({ dirty: true, canUndo: true });
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+stroke"]);
    expect(t.session.state.dirty).toBe(false);
    t.viewer.draw("+again");
    await t.session.run(t.append("+stamp"));
    expect(text(t.viewer.bytes!)).toBe("doc+stroke+again+stamp");
  });

  it("saves a change that PDF.js has not signalled yet", async () => {
    const t = setup();
    // Moving an annotation with the arrow keys is only announced a second later.
    t.viewer.hasEditors = true;
    t.viewer.pending = "+moved";
    await t.session.save(t.write);
    expect(t.disk).toEqual(["doc+moved"]);
  });

  it("undoes a drawing in progress before older operations", async () => {
    const t = setup();
    await t.session.run(t.append("+1"));
    await t.session.save(t.write);
    t.viewer.draw("+stroke");
    await t.session.undo();
    expect(t.session.state).toMatchObject({ dirty: false, canUndo: true, canRedo: true });
    expect(text(t.viewer.bytes!)).toBe("doc+1");
    await t.session.undo();
    expect(text(t.viewer.bytes!)).toBe("doc");
  });

  it("stays modified when a drawing is undone while the file is being written", async () => {
    const t = setup();
    t.viewer.draw("+stroke");
    await t.session.save((b) => {
      t.viewer.editingAction("undo");
      return t.write(b);
    });
    expect(t.session.state.dirty).toBe(true);
  });

  it("can undo a flattened copy", async () => {
    const t = setup();
    t.viewer.edit("+ink");
    await t.session.save(t.write, (b) => Promise.resolve(bytes(`flat(${text(b)})`)));
    expect(t.disk).toEqual(["flat(doc+ink)"]);
    await t.session.undo();
    expect(text(t.viewer.bytes!)).toBe("doc+ink");
    expect(t.session.state.dirty).toBe(true);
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
