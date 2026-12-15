import type { PDFDocumentProxy } from "pdfjs-dist";
import { pdfjsLib } from "./pdfjs";

// PDF-05: pages are rendered to images at print resolution, with the form
// values and editor annotations of the annotation storage, then printed.

const PRINT_DPI = 150;

export async function printPdf(
  pdf: PDFDocumentProxy,
  rotation: number,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const root = document.createElement("div");
  root.id = "pdf-print";
  document.body.append(root);
  const urls: string[] = [];
  const storage = pdf.annotationStorage.print;
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({
        scale: PRINT_DPI / 72,
        rotation: page.rotate + rotation,
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas 2d context unavailable");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        intent: "print",
        annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE,
        printAnnotationStorage: storage,
      }).promise;
      page.cleanup();
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("page image encoding failed");
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const img = document.createElement("img");
      img.src = url;
      root.append(img);
      onProgress(n, pdf.numPages);
    }
    await Promise.all(Array.from(root.querySelectorAll("img"), (i) => i.decode()));
    document.documentElement.classList.add("pdf-printing");
    window.print();
  } finally {
    document.documentElement.classList.remove("pdf-printing");
    root.remove();
    for (const u of urls) URL.revokeObjectURL(u);
  }
}
