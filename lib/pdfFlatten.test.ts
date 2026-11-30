import { describe, expect, it } from "vitest";
import { PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { flattenPdf, placementMatrix, transformBox } from "./pdfFlatten";

async function formPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 300]);
  const form = doc.getForm();
  const name = form.createTextField("navn");
  name.setText("Kari Nordmann");
  name.addToPage(page, { x: 50, y: 200, width: 200, height: 24 });
  const box = form.createCheckBox("samtykke");
  box.addToPage(page, { x: 50, y: 150, width: 16, height: 16 });
  box.check();
  const empty = form.createTextField("tom");
  empty.addToPage(page, { x: 50, y: 100, width: 200, height: 24 });
  // A link that should survive, and a script that runs on open that should not.
  const link = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10] });
  page.node.addAnnot(doc.context.register(link));
  doc.catalog.set(
    PDFName.of("OpenAction"),
    doc.context.obj({ S: "JavaScript", JS: PDFString.of("app.alert(1)") })
  );
  return doc.save();
}

describe("flattenPdf", () => {
  it("removes fields and scripts, keeps links, draws the values", async () => {
    const out = await PDFDocument.load(await flattenPdf(await formPdf()));
    expect(out.catalog.get(PDFName.of("AcroForm"))).toBeUndefined();
    expect(out.catalog.get(PDFName.of("OpenAction"))).toBeUndefined();
    expect(out.getForm().getFields()).toHaveLength(0);
    const page = out.getPage(0);
    const annots = page.node.Annots();
    expect(annots?.size()).toBe(1);
    expect((annots!.lookup(0) as PDFDict).lookup(PDFName.of("Subtype"))).toBe(PDFName.of("Link"));
    const xobjects = (page.node.Resources()!.lookup(PDFName.of("XObject")) as PDFDict).keys();
    // Name and the ticked box are drawn; the empty field still has a (blank) picture.
    expect(xobjects.length).toBeGreaterThanOrEqual(2);
  });

  it("leaves a PDF without forms readable", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const out = await PDFDocument.load(await flattenPdf(await doc.save()));
    expect(out.getPageCount()).toBe(1);
  });
});

describe("placement", () => {
  it("maps the appearance box onto the rectangle", () => {
    expect(placementMatrix([50, 200, 250, 224], [0, 0, 200, 24], [1, 0, 0, 1, 0, 0])).toEqual([1, 0, 0, 1, 50, 200]);
    expect(placementMatrix([0, 0, 20, 10], [0, 0, 10, 5], [1, 0, 0, 1, 0, 0])).toEqual([2, 0, 0, 2, 0, 0]);
  });
  it("handles rotated appearance matrices", () => {
    expect(transformBox([0, 0, 10, 20], [0, 1, -1, 0, 0, 0])).toEqual([-20, 0, 0, 10]);
    const m = placementMatrix([0, 0, 20, 10], [0, 0, 10, 20], [0, 1, -1, 0, 0, 0])!;
    expect(m[0]).toBe(1);
    expect(m[4]).toBe(20);
  });
});
