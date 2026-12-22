import type { PdfController } from "./viewer/controller";

/** What the session needs from the viewer. */
export type SessionController = Pick<
  PdfController,
  | "bytes"
  | "password"
  | "editorMode"
  | "hasEditors"
  | "hasChanges"
  | "serialize"
  | "reload"
  | "commitEditors"
  | "setEditorMode"
  | "editingAction"
>;

// Coordinates the two engines on one document (PDF-24, PDF-25):
//  - before a MuPDF operation, pending PDF.js changes are serialised;
//  - after it, PDF.js reloads the new bytes in place;
//  - undo goes to PDF.js while it has editor history since the last reload,
//    then to a bounded stack of byte snapshots.

const MAX_SNAPSHOTS = 30;
/** Snapshots are whole documents: a large one must not exhaust the memory. */
const MAX_SNAPSHOT_BYTES = 512 * 1024 * 1024;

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
  /** PDF.js holds changes that are not on disk. */
  private pdfjsModified = false;
  private pdfjsUndo = false;
  private pdfjsRedo = false;
  /** Bytes differ from the file on disk (MuPDF changes not saved yet). */
  private bytesModified = false;
  private revision = 0;
  /** Changes seen so far: detects those made while a save is running. */
  private edits = 0;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    private ctrl: SessionController,
    private onChange: (s: SessionState) => void,
  ) {}

  get state(): SessionState {
    return {
      dirty: this.pdfjsModified || this.bytesModified || this.pdfjsUndo,
      canUndo: this.pdfjsUndo || this.undoStack.length > 0,
      canRedo: this.pdfjsRedo || this.redoStack.length > 0,
      revision: this.revision,
    };
  }

  /**
   * PDF.js holds changes that `ctrl.bytes` lacks: form values stay so once saved.
   * A drawing in progress only shows in the undo history, empty after a reload.
   */
  private get pending(): boolean {
    return this.ctrl.hasChanges || this.pdfjsUndo;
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

  noteInput() {
    this.edits++;
  }

  setPdfjsHistory(canUndo: boolean, canRedo: boolean) {
    if (canUndo === this.pdfjsUndo && canRedo === this.pdfjsRedo) return;
    this.edits++;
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

  /**
   * Runs `fn` with no editing tool active, then restores the tool. Text being
   * typed only reaches the annotation storage once its tool is left.
   */
  private async withoutTool(fn: () => Promise<void>): Promise<void> {
    const tool = this.ctrl.editorMode;
    await this.ctrl.commitEditors();
    try {
      await fn();
    } finally {
      if (tool > 0 && this.ctrl.editorMode <= 0) this.ctrl.setEditorMode(tool);
    }
  }

  /** Current bytes including pending PDF.js changes. */
  async currentBytes(): Promise<Uint8Array> {
    if (!this.pending) {
      if (!this.ctrl.bytes) throw new Error("no document");
      return this.ctrl.bytes;
    }
    const { pdfjsModified, edits } = this;
    try {
      return await this.ctrl.serialize();
    } finally {
      // PDF.js reports "not modified" as soon as it has serialised, whatever
      // happens to the bytes next: a failed save, or an edit it did not include.
      this.pdfjsModified = pdfjsModified || this.edits !== edits;
      this.emit();
    }
  }

  private async load(bytes: Uint8Array) {
    await this.ctrl.reload(bytes);
    this.pdfjsModified = false;
    this.pdfjsUndo = false;
    this.pdfjsRedo = false;
    this.revision++;
  }

  /**
   * Loads `after`, made from `before`, and records how to go back. PDF.js edits
   * folded into `before` get a step of their own: its history is lost with the
   * reload, and undoing must not remove them along with an older operation.
   */
  private async advance(before: Uint8Array, after: Uint8Array) {
    const base = this.ctrl.bytes;
    await this.load(after);
    if (base && base !== before) this.undoStack.push(base);
    if (after !== before) this.undoStack.push(before);
    let size = this.undoStack.reduce((sum, b) => sum + b.length, 0);
    while (
      this.undoStack.length > MAX_SNAPSHOTS ||
      (size > MAX_SNAPSHOT_BYTES && this.undoStack.length > 1)
    ) {
      size -= this.undoStack.shift()?.length ?? 0;
    }
    this.redoStack = [];
  }

  /** Runs a MuPDF transformation of the document bytes. */
  run(op: (bytes: Uint8Array, password: string | undefined) => Promise<Uint8Array>): Promise<void> {
    return this.queue(() =>
      this.withoutTool(async () => {
        const before = await this.currentBytes();
        await this.advance(before, await op(before, this.ctrl.password));
        this.bytesModified = true;
        this.emit();
      }),
    );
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
   * Produces the bytes to write (optionally transformed, e.g. flattened) and
   * writes them with `write`. An edit made meanwhile keeps the document modified.
   */
  save(
    write: (bytes: Uint8Array) => Promise<void>,
    transform?: (bytes: Uint8Array, password: string | undefined) => Promise<Uint8Array>,
  ): Promise<void> {
    return this.queue(() =>
      this.withoutTool(async () => {
        const edits = this.edits;
        const current = await this.currentBytes();
        const bytes = transform ? await transform(current, this.ctrl.password) : current;
        await write(bytes);
        const unchanged = this.edits === edits;
        // PDF.js does not signal the undoing of a drawing already saved: drawings
        // become part of the document. Form values can stay in PDF.js, and must:
        // a reload would take the focus from the field being filled.
        if (transform || (unchanged && this.pending && this.ctrl.hasEditors)) {
          await this.advance(current, bytes);
        }
        this.pdfjsModified = !transform && !unchanged;
        this.bytesModified = false;
        this.emit();
      }),
    );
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
