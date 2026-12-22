import type { PdfController } from "./viewer/controller";

/** What the session needs from the viewer. */
export type SessionController = Pick<
  PdfController,
  | "bytes"
  | "password"
  | "editorMode"
  | "serialize"
  | "reload"
  | "commitEditors"
  | "setEditorMode"
  | "editingAction"
>;

// Coordinates the two engines on one document (PDF-24, PDF-25):
//  - before a MuPDF operation, pending PDF.js changes are serialised;
//  - after it, PDF.js reloads the new bytes in place;
//  - undo goes to PDF.js while it has editor history since the last MuPDF
//    operation, then to a bounded stack of byte snapshots.

const MAX_SNAPSHOTS = 30;

export interface SessionState {
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** Bumped after each reload: listeners refresh annotation lists, thumbnails. */
  revision: number;
}

export class PdfSession {
  private undoStack: Uint8Array[] = [];
  private redoStack: Uint8Array[] = [];
  private pdfjsModified = false;
  private pdfjsUndo = false;
  private pdfjsRedo = false;
  /** Bytes differ from the file on disk (MuPDF changes not saved yet). */
  private bytesModified = false;
  private revision = 0;
  /** Changes signalled by PDF.js so far: detects edits made while a save is running. */
  private edits = 0;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    private ctrl: SessionController,
    private onChange: (s: SessionState) => void,
  ) {}

  get state(): SessionState {
    return {
      dirty: this.pdfjsModified || this.bytesModified,
      canUndo: this.pdfjsUndo || this.undoStack.length > 0,
      canRedo: this.pdfjsRedo || this.redoStack.length > 0,
      revision: this.revision,
    };
  }

  private emit() {
    this.onChange(this.state);
  }

  // Controller callbacks -----------------------------------------------------

  setPdfjsModified(v: boolean) {
    if (v) this.edits++;
    this.pdfjsModified = v;
    this.emit();
  }

  setPdfjsHistory(canUndo: boolean, canRedo: boolean) {
    this.pdfjsUndo = canUndo;
    this.pdfjsRedo = canRedo;
    this.emit();
  }

  // Operations ---------------------------------------------------------------

  /** Serialises one operation at a time so snapshots stay consistent. */
  private queue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.busy.then(fn, fn);
    this.busy = next.catch(() => undefined);
    return next;
  }

  /** Current bytes including pending PDF.js changes. */
  async currentBytes(): Promise<Uint8Array> {
    if (this.pdfjsModified) {
      try {
        return await this.ctrl.serialize();
      } finally {
        // PDF.js reports "not modified" as soon as it has serialised, whatever
        // happens to the bytes next. The changes stay pending until the document
        // is reloaded, otherwise a failed save or the next MuPDF operation
        // would silently drop them.
        this.pdfjsModified = true;
        this.emit();
      }
    }
    if (!this.ctrl.bytes) throw new Error("no document");
    return this.ctrl.bytes;
  }

  private async load(bytes: Uint8Array) {
    await this.ctrl.reload(bytes);
    this.pdfjsModified = false;
    this.pdfjsUndo = false;
    this.pdfjsRedo = false;
    this.revision++;
  }

  /** Runs a MuPDF transformation of the document bytes. */
  run(op: (bytes: Uint8Array, password: string | undefined) => Promise<Uint8Array>): Promise<void> {
    return this.queue(async () => {
      const before = await this.currentBytes();
      const after = await op(before, this.ctrl.password);
      await this.load(after);
      this.undoStack.push(before);
      if (this.undoStack.length > MAX_SNAPSHOTS) this.undoStack.shift();
      this.redoStack = [];
      this.bytesModified = true;
      this.emit();
    });
  }

  /** Read-only MuPDF query on the current bytes (no snapshot). */
  query<T>(fn: (bytes: Uint8Array, password: string | undefined) => Promise<T>): Promise<T> {
    return this.queue(async () => fn(await this.currentBytes(), this.ctrl.password));
  }

  undo(): Promise<void> {
    return this.queue(async () => {
      if (this.pdfjsUndo) {
        this.ctrl.editingAction("undo");
        return;
      }
      const prev = this.undoStack.at(-1);
      if (!prev) return;
      const current = await this.currentBytes();
      await this.load(prev);
      this.undoStack.pop();
      this.redoStack.push(current);
      this.bytesModified = true;
      this.emit();
    });
  }

  redo(): Promise<void> {
    return this.queue(async () => {
      if (this.pdfjsRedo) {
        this.ctrl.editingAction("redo");
        return;
      }
      const next = this.redoStack.at(-1);
      if (!next) return;
      const current = await this.currentBytes();
      await this.load(next);
      this.redoStack.pop();
      this.undoStack.push(current);
      this.bytesModified = true;
      this.emit();
    });
  }

  /**
   * Produces the bytes to write (optionally transformed, e.g. flattened),
   * writes them with `write`, then reloads them as the new clean state. An edit
   * made while the file is being written keeps the document modified.
   */
  save(
    write: (bytes: Uint8Array) => Promise<void>,
    transform?: (bytes: Uint8Array, password: string | undefined) => Promise<Uint8Array>,
  ): Promise<void> {
    return this.queue(async () => {
      const tool = this.ctrl.editorMode;
      // Text being typed only reaches the annotation storage once committed.
      await this.ctrl.commitEditors();
      let bytes = await this.currentBytes();
      const edits = this.edits;
      if (transform) bytes = await transform(bytes, this.ctrl.password);
      await write(bytes);
      if (this.edits === edits) {
        if (this.pdfjsModified || transform) await this.load(bytes);
        if (tool > 0) this.ctrl.setEditorMode(tool);
      }
      this.bytesModified = false;
      this.emit();
    });
  }

  /** Replaces the document after an external change on disk. */
  replace(bytes: Uint8Array): Promise<void> {
    return this.queue(async () => {
      this.undoStack = [];
      this.redoStack = [];
      await this.load(bytes);
      this.bytesModified = false;
      this.emit();
    });
  }
}
