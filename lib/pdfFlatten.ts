import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFFont,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  StandardFonts,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState
} from "pdf-lib";

/**
 * Flattens a PDF in memory: form fields, comments and stamps that are shown on
 * the page are drawn into the page itself, and the annotations are removed. The
 * result looks the same but can no longer be edited as a form, and fields cannot
 * be lifted out or changed by the receiver. Also removes the form, XFA and any
 * JavaScript that runs when the file is opened. Links are kept.
 */

const HIDDEN = 2;
const NO_VIEW = 32;

type Box = [number, number, number, number];

function numbers(arr: PDFArray | undefined, len: number): number[] | null {
  if (!arr || arr.size() < len) return null;
  const out: number[] = [];
  for (let i = 0; i < len; i++) {
    const v = arr.lookup(i);
    if (!(v instanceof PDFNumber)) return null;
    out.push(v.asNumber());
  }
  return out;
}

function normBox(b: number[]): Box {
  return [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
}

/** The bounding box of `box` after transforming it with the matrix [a b c d e f]. */
export function transformBox(box: Box, m: number[]): Box {
  const [a, b, c, d, e, f] = m;
  const pts = [
    [box[0], box[1]],
    [box[0], box[3]],
    [box[2], box[1]],
    [box[2], box[3]]
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * The matrix that places an appearance stream in its annotation rectangle
 * (PDF 32000 12.5.5): the stream's BBox, transformed by its own Matrix, is
 * scaled and moved to fill Rect.
 */
export function placementMatrix(rect: Box, bbox: Box, matrix: number[]): number[] | null {
  const t = transformBox(bbox, matrix);
  const w = t[2] - t[0];
  const h = t[3] - t[1];
  if (!(w > 0) || !(h > 0)) return null;
  const sx = (rect[2] - rect[0]) / w;
  const sy = (rect[3] - rect[1]) / h;
  return [sx, 0, 0, sy, rect[0] - sx * t[0], rect[1] - sy * t[1]];
}

/** The appearance shown on screen for an annotation, as a reference to its stream. */
function normalAppearance(doc: PDFDocument, annot: PDFDict): PDFRef | null {
  const ap = annot.lookup(PDFName.of("AP"));
  if (!(ap instanceof PDFDict)) return null;
  const nRaw = ap.get(PDFName.of("N"));
  if (nRaw instanceof PDFRef) {
    const n = doc.context.lookup(nRaw);
    if (n instanceof PDFStream) return nRaw;
    if (n instanceof PDFDict) return stateAppearance(annot, n);
    return null;
  }
  if (nRaw instanceof PDFDict) return stateAppearance(annot, nRaw);
  return null;
}

/** Check boxes and radio buttons: one appearance per state, chosen by /AS. */
function stateAppearance(annot: PDFDict, states: PDFDict): PDFRef | null {
  const as = annot.get(PDFName.of("AS"));
  if (!(as instanceof PDFName)) return null;
  const ref = states.get(as);
  return ref instanceof PDFRef ? ref : null;
}

/** Fields that have a value but no picture of it get one made by pdf-lib. */
async function fillMissingAppearances(doc: PDFDocument) {
  let fields;
  try {
    fields = doc.getForm().getFields();
  } catch {
    return;
  }
  let font: PDFFont | null = null;
  for (const field of fields) {
    if (field.acroField.getWidgets().every(safeHasAppearance)) continue;
    try {
      font ??= await doc.embedFont(StandardFonts.Helvetica);
      (field as any).defaultUpdateAppearances?.(font);
    } catch {
      /* left without a picture: it is removed, as an empty field would look */
    }
  }
}

function safeHasAppearance(w: any): boolean {
  try {
    return !!w.getNormalAppearance();
  } catch {
    return false;
  }
}

export interface FlattenResult {
  flattened: number;
  removed: number;
}

/** Flattens `doc` in place. */
export async function flattenDocument(doc: PDFDocument): Promise<FlattenResult> {
  await fillMissingAppearances(doc);
  let flattened = 0;
  let removed = 0;

  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const keep: (PDFRef | PDFDict)[] = [];
    const ops: any[] = [];

    for (let i = 0; i < annots.size(); i++) {
      const raw = annots.get(i);
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      const subtype = annot.lookup(PDFName.of("Subtype"));
      if (subtype === PDFName.of("Link")) {
        keep.push(raw as PDFRef | PDFDict);
        continue;
      }
      removed++;
      if (subtype === PDFName.of("Popup")) continue;
      const flags = annot.lookup(PDFName.of("F"));
      const f = flags instanceof PDFNumber ? flags.asNumber() : 0;
      if (f & (HIDDEN | NO_VIEW)) continue;

      const stream = normalAppearance(doc, annot);
      const rect = numbers(annot.lookup(PDFName.of("Rect")) as PDFArray, 4);
      if (!stream || !rect) continue;
      const xo = doc.context.lookup(stream);
      if (!(xo instanceof PDFStream)) continue;
      const bbox = numbers(xo.dict.lookup(PDFName.of("BBox")) as PDFArray, 4);
      if (!bbox) continue;
      const matrix = numbers(xo.dict.lookup(PDFName.of("Matrix")) as PDFArray, 6) ?? [1, 0, 0, 1, 0, 0];
      const m = placementMatrix(normBox(rect), normBox(bbox), matrix);
      if (!m) continue;
      // Some writers leave out /Subtype /Form on appearance streams; Do needs it.
      xo.dict.set(PDFName.of("Type"), PDFName.of("XObject"));
      xo.dict.set(PDFName.of("Subtype"), PDFName.of("Form"));
      const name = page.node.newXObject("Flat", stream);
      ops.push(pushGraphicsState(), concatTransformationMatrix(m[0], m[1], m[2], m[3], m[4], m[5]), drawObject(name), popGraphicsState());
      flattened++;
    }

    if (ops.length) page.pushOperators(...ops);
    if (keep.length) page.node.set(PDFName.of("Annots"), doc.context.obj(keep));
    else page.node.delete(PDFName.of("Annots"));
  }

  // No form, no XFA, no scripts or actions that run when the file is opened.
  const catalog = doc.catalog;
  catalog.delete(PDFName.of("AcroForm"));
  catalog.delete(PDFName.of("OpenAction"));
  catalog.delete(PDFName.of("AA"));
  const names = catalog.lookup(PDFName.of("Names"));
  if (names instanceof PDFDict) names.delete(PDFName.of("JavaScript"));
  for (const page of doc.getPages()) page.node.delete(PDFName.of("AA"));

  return { flattened, removed };
}

/** Loads, flattens and saves. */
export async function flattenPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  await flattenDocument(doc);
  return doc.save();
}
