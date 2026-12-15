// PDF fixtures for P3 to P7, written by a small raw PDF writer (exact control
// over forms, outlines and signature fields), then passed through MuPDF when
// a feature needs it (encryption).
import { writeFileSync } from "node:fs";
import { join } from "node:path";

function pdfString(s) {
  return `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`;
}

/** objects: array of strings (object bodies), 1-based ids by position. */
function buildPdf(objects, rootId, extraTrailer = "") {
  let out = "%PDF-1.7\n%\xe2\xe3\xcf\xd3\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${rootId} 0 R ${extraTrailer}>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

function stream(content, dict = "") {
  return `<< /Length ${Buffer.byteLength(content, "latin1")} ${dict}>>\nstream\n${content}\nendstream`;
}

function textPage(lines, size = 12) {
  let y = 780;
  let s = "BT /F1 " + size + " Tf\n";
  for (const l of lines) {
    s += `1 0 0 1 56 ${y} Tm ${pdfString(l)} Tj\n`;
    y -= size * 1.6;
  }
  return s + "ET";
}

const LOREM =
  "Liseuse fixture text. The quick brown fox jumps over the lazy dog. Recherche : vecteur.";

/** Multi-page text document with outline, internal link and external link. */
function textDocument(pageCount) {
  // 1 catalog, 2 pages, 3 font, 4 outlines root, then per page: page + content.
  const objs = [];
  const pageIds = [];
  const first = 5;
  for (let i = 0; i < pageCount; i++) pageIds.push(first + i * 2);
  const outlineFirst = first + pageCount * 2;
  const chapters = Math.min(pageCount, 5);
  objs[0] = `<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R /PageMode /UseOutlines >>`;
  objs[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`;
  objs[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objs[3] = `<< /Type /Outlines /First ${outlineFirst} 0 R /Last ${outlineFirst + chapters - 1} 0 R /Count ${chapters} >>`;
  const linkId = outlineFirst + chapters;
  for (let i = 0; i < pageCount; i++) {
    const lines = [`Page ${i + 1} / ${pageCount}`, ""];
    for (let k = 0; k < 30; k++) lines.push(`${k + 1}. ${LOREM}`);
    if (i === 0) lines[1] = "Lien interne vers la page 3 ; lien externe : https://example.org";
    const annots = i === 0 ? `/Annots [${linkId} 0 R ${linkId + 1} 0 R]` : "";
    objs[pageIds[i] - 1] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R ${annots} >>`;
    objs[pageIds[i]] = stream(textPage(lines, 11));
  }
  for (let c = 0; c < chapters; c++) {
    const page = Math.floor((c * pageCount) / chapters);
    const id = outlineFirst + c;
    objs[id - 1] =
      `<< /Title ${pdfString(`Chapitre ${c + 1}`)} /Parent 4 0 R /Dest [${pageIds[page]} 0 R /XYZ 0 842 null] ` +
      (c > 0 ? `/Prev ${id - 1} 0 R ` : "") +
      (c < chapters - 1 ? `/Next ${id + 1} 0 R ` : "") +
      ">>";
  }
  const target = pageIds[Math.min(2, pageCount - 1)];
  objs[linkId - 1] =
    `<< /Type /Annot /Subtype /Link /Rect [56 755 200 770] /Border [0 0 0] /Dest [${target} 0 R /XYZ 0 842 null] >>`;
  objs[linkId] =
    `<< /Type /Annot /Subtype /Link /Rect [330 755 440 770] /Border [0 0 0] /A << /S /URI /URI (https://example.org) >> >>`;
  return buildPdf(objs, 1);
}

/** AcroForm: text field, checkbox, radio group, combo box. */
function formDocument() {
  const o = [];
  o[0] = `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R 6 0 R 7 0 R 10 0 R] /NeedAppearances true /DA (/Helv 0 Tf 0 g) /DR << /Font << /Helv 3 0 R >> >> >> >>`;
  o[1] = `<< /Type /Pages /Kids [4 0 R] /Count 1 >>`;
  o[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  o[3] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 11 0 R /Annots [5 0 R 6 0 R 8 0 R 9 0 R 10 0 R] >>`;
  o[4] = `<< /Type /Annot /Subtype /Widget /FT /Tx /T (nom) /Rect [150 740 400 762] /F 4 /P 4 0 R /DA (/Helv 12 Tf 0 g) /V () /MK << /BC [0 0 0] >> >>`;
  o[5] = `<< /Type /Annot /Subtype /Widget /FT /Btn /T (accord) /Rect [150 700 166 716] /F 4 /P 4 0 R /V /Off /AS /Off /MK << /BC [0 0 0] /CA (4) >> /DA (/ZaDb 0 Tf 0 g) >>`;
  o[6] = `<< /FT /Btn /Ff 49152 /T (choix) /V /Off /Kids [8 0 R 9 0 R] >>`;
  o[7] = `<< /Type /Annot /Subtype /Widget /Parent 7 0 R /Rect [150 660 166 676] /F 4 /P 4 0 R /AS /Off /MK << /BC [0 0 0] /CA (l) >> /AP << /N << /A 12 0 R /Off 13 0 R >> >> >>`;
  o[8] = `<< /Type /Annot /Subtype /Widget /Parent 7 0 R /Rect [250 660 266 676] /F 4 /P 4 0 R /AS /Off /MK << /BC [0 0 0] /CA (l) >> /AP << /N << /B 12 0 R /Off 13 0 R >> >> >>`;
  o[9] = `<< /Type /Annot /Subtype /Widget /FT /Ch /Ff 131072 /T (ville) /Rect [150 620 300 642] /F 4 /P 4 0 R /Opt [(Paris) (Lyon) (Toulouse)] /V (Paris) /DA (/Helv 12 Tf 0 g) /MK << /BC [0 0 0] >> >>`;
  o[10] = stream(
    textPage(
      [
        "Formulaire de test (PDF-11)",
        "",
        "Nom :",
        "",
        "J'accepte :",
        "",
        "Choix A / B :",
        "",
        "Ville :",
      ],
      12,
    ),
  );
  o[11] = stream("0 g 8 8 4 0 360 re f", "/Type /XObject /Subtype /Form /BBox [0 0 16 16]");
  o[12] = stream("", "/Type /XObject /Subtype /Form /BBox [0 0 16 16]");
  return buildPdf(o, 1);
}

/**
 * Carries a signed signature field (ByteRange + Contents). The signature is
 * not cryptographically valid: it only exercises the detection and warning
 * of PDF-23.
 */
function signedDocument() {
  const o = [];
  o[0] = `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R] /SigFlags 3 >> >>`;
  o[1] = `<< /Type /Pages /Kids [4 0 R] /Count 1 >>`;
  o[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  o[3] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 7 0 R /Annots [5 0 R] >>`;
  o[4] = `<< /Type /Annot /Subtype /Widget /FT /Sig /T (Signature1) /Rect [0 0 0 0] /F 132 /P 4 0 R /V 6 0 R >>`;
  o[5] = `<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 0 0 0] /Contents <${"0".repeat(64)}> /M (D:20260101000000Z) /Name (Fixture) >>`;
  o[6] = stream(textPage(["Document signé numériquement (signature factice, PDF-23)."]));
  return buildPdf(o, 1);
}

/** Text in several sizes and colours, for redaction and retouch (PDF-16/17). */
function redactDocument() {
  const o = [];
  o[0] = `<< /Type /Catalog /Pages 2 0 R >>`;
  o[1] = `<< /Type /Pages /Kids [4 0 R] /Count 1 >>`;
  o[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  o[3] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 6 0 R >> >> /Contents 5 0 R >>`;
  o[4] = stream(
    [
      "BT /F1 18 Tf 0 0 0 rg 56 780 Td (Contrat confidentiel) Tj ET",
      "BT /F1 12 Tf 0 0 0 rg 56 740 Td (Numero de compte : FR76 1234 5678 9012 3456 7890 123) Tj ET",
      "BT /F1 12 Tf 0.8 0 0 rg 56 710 Td (Montant : 12 345,67 EUR) Tj ET",
      "BT /F2 14 Tf 0 0 0.6 rg 56 680 Td (Texte en Times a retoucher.) Tj ET",
      "0.2 0.5 0.8 rg 56 600 200 50 re f",
      "BT /F1 10 Tf 1 1 1 rg 66 620 Td (Texte sur fond bleu) Tj ET",
    ].join("\n"),
  );
  o[5] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>`;
  return buildPdf(o, 1);
}

export async function generatePdfFixtures(out) {
  writeFileSync(join(out, "texte-12p.pdf"), textDocument(12));
  writeFileSync(join(out, "gros-300p.pdf"), textDocument(300));
  writeFileSync(join(out, "formulaire.pdf"), formDocument());
  writeFileSync(join(out, "signe.pdf"), signedDocument());
  writeFileSync(join(out, "caviardage.pdf"), redactDocument());
  writeFileSync(join(out, "fusion-3p.pdf"), textDocument(3));

  const mupdf = await import("mupdf");
  const doc = new mupdf.PDFDocument(textDocument(3));
  const buf = doc.saveToBuffer(
    "encrypt=aes-256,user-password=liseuse,owner-password=liseuse-owner,permissions=-1",
  );
  writeFileSync(join(out, "protege-mdp-liseuse.pdf"), buf.asUint8Array());
  buf.destroy();
  doc.destroy();
  console.log("PDF fixtures written (password of protege-mdp-liseuse.pdf: liseuse).");
}
