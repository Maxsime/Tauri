import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";

// PDF-06: every runtime asset is served by the app itself, never a CDN.
// Absolute URLs because the worker resolves them against its own location.
const asset = (p: string) => new URL(`/pdfjs/${p}`, window.location.href).href;

export const PDF_ASSETS = {
  cMapUrl: asset("cmaps/"),
  standardFontDataUrl: asset("standard_fonts/"),
  wasmUrl: asset("wasm/"),
  iccUrl: asset("iccs/"),
  imageResourcesPath: asset("images/"),
};

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

declare global {
  var pdfjsLib: typeof import("pdfjs-dist") | undefined;
}

type ViewerModule = typeof import("pdfjs-dist/web/pdf_viewer.mjs");
let viewerModule: Promise<ViewerModule> | null = null;

/** pdf_viewer.mjs reads the core library from `globalThis.pdfjsLib`. */
export function loadViewer(): Promise<ViewerModule> {
  globalThis.pdfjsLib = pdfjsLib;
  viewerModule ??= import("pdfjs-dist/web/pdf_viewer.mjs");
  return viewerModule;
}

export { pdfjsLib };
