"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "pdfjs-dist/web/pdf_viewer.css";
import { createClient } from "@/lib/supabase/client";
import { profileName, profilePhone, profileSignature, profileStamp } from "@/lib/profile";
import {
  INKS,
  PEN_WIDTH,
  drawingBounds,
  drawingPath,
  drawingInkPath,
  isPenStyle,
  inkHex,
  inkRgb,
  isImageSignature,
  isInk,
  signatureAspect,
  type Drawing,
  type Ink,
  type SavedSignature,
  type SignatureImage
} from "@/lib/drawing";
import SignatureUpload, { SIGUP_CSS, SignatureImageView, coloredSignaturePng } from "@/app/components/SignatureUpload";
import SignaturePad, { InkPicker, SIGPAD_CSS } from "@/app/components/SignaturePad";
import StampView, { STAMP, STAMP_CSS } from "@/app/components/StampView";
import { stampPng, stampSizePt } from "@/lib/stampImage";
import { flattenDocument, flattenPdf } from "@/lib/pdfFlatten";
import { loadDrawnSignature, saveDrawnSignature } from "@/app/utils/signatureStore";
import {
  findLabels,
  formatNorwegianDate,
  isDateFieldName,
  isSignerFieldName,
  isTrustedPdfHost,
  pdfFetchUrl,
  pdfSourceHost,
  pdfWorkerSrc,
  standaloneLabel,
  uploadDownloadName,
  wrapLines,
  type LabelKind
} from "@/app/utils/pdfSkjema";

/* eslint-disable @typescript-eslint/no-explicit-any */
type PdfJs = any;
type PdfDoc = any;
type Viewer = any;

/** Text the user (or the prefill) placed on a page. Position is a fraction of the page, top left. */
interface Mark {
  id: string;
  page: number;
  x: number;
  y: number;
  size: number;
  text: string;
  auto?: LabelKind;
  /** Not text: a circle, a hand-drawn signature or a stamp. These use x, y, w and h. */
  shape?: "ring" | "sign" | "stamp";
  drawing?: Drawing;
  /** A signature from a photo (instead of drawn strokes). */
  image?: SignatureImage;
  ink?: Ink;
  /** Box width as a fraction of the page, once the user has resized it. Text then wraps inside. */
  w?: number;
  /** Minimum box height as a fraction of the page. */
  h?: number;
}

type Quick = "navn" | "signatur" | "dato" | "telefon";
const QUICK_BUTTONS: { kind: Quick; label: string; noun: string; missing: string }[] = [
  { kind: "navn", label: "Navn", noun: "navnet", missing: "Legg inn navnet ditt først" },
  { kind: "signatur", label: "Navn og kontaktinfo", noun: "navn og kontaktinfo", missing: "Legg inn navn og kontaktinfo på profilsiden" },
  { kind: "dato", label: "Dato", noun: "datoen", missing: "" },
  { kind: "telefon", label: "Telefon", noun: "telefonnummeret", missing: "Legg inn telefonnummer på profilsiden" }
];
type Tool = "none" | "text" | "kryss" | "ring" | "sign" | "stamp" | Quick;

/** Width of a placed signature at first, in points. */
const SIGN_WIDTH_PT = 130;
const SIGN_MAX_HEIGHT_PT = 48;

/** Default circle: about the size of a short word or a number in a form. */
const RING_PT = { w: 34, h: 20 };
const RING_LINE_PT = 1.2;
const isQuick = (t: Tool): t is Quick => t === "navn" || t === "signatur" || t === "dato" || t === "telefon";

const LINE_HEIGHT = 1.15;
const MARK_FONT = "Helvetica, Arial, sans-serif";
let measureCtx: CanvasRenderingContext2D | null = null;
/** Width in CSS pixels of one line of mark text at the given font size. */
function textWidthPx(text: string, fontPx: number, bold = false): number {
  if (typeof document === "undefined") return text.length * fontPx * 0.55;
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * fontPx * 0.55;
  measureCtx.font = `${bold ? "700 " : ""}${fontPx}px ${MARK_FONT}`;
  return measureCtx.measureText(text).width;
}


/**
 * The pdf.js worker is started as soon as the page runs, in parallel with
 * downloading pdf.js itself, and reused for every document opened.
 */
let workerPort: Worker | null = null;
function startWorker(src: string) {
  if (workerPort || typeof Worker === "undefined") return;
  try {
    workerPort = new Worker(src, { type: "module" });
  } catch {
    workerPort = null;
  }
}

/** Starts downloading pdf.js as early as possible; the same promise is reused. */
let pdfjsPromise: Promise<[any, any]> | null = null;
function loadPdfJs() {
  // pdf_viewer.mjs reads globalThis.pdfjsLib when it loads, so it must come second.
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then(async (pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerSrc(pdfjs.version);
    if (workerPort) pdfjs.GlobalWorkerOptions.workerPort = workerPort;
    (globalThis as any).pdfjsLib = pdfjs;
    const viewerLib = await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
    return [pdfjs, viewerLib] as [any, any];
  });
  pdfjsPromise.catch(() => {
    pdfjsPromise = null;
  });
  return pdfjsPromise;
}
const PT_TO_PX = 96 / 72;

/**
 * Prints a PDF from the page itself, as one image per PDF page. Chrome's PDF
 * viewer in a hidden frame often ignores print() and prints the whole web page,
 * so we render the pages with pdf.js and let print CSS show only them.
 */
async function printPdfPages(pdfjs: any, bytes: Uint8Array) {
  document.querySelectorAll("#pu-print, #pu-print-style").forEach((el) => el.remove());
  const task = pdfjs.getDocument({ data: bytes.slice(), enableXfa: false, isEvalSupported: false });
  const pdf = await task.promise;
  const holder = document.createElement("div");
  holder.id = "pu-print";
  const urls: string[] = [];
  let first: { w: number; h: number } | null = null;
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      first ??= { w: base.width, h: base.height };
      // About 200 dpi for A4, capped so big pages don't use too much memory.
      const vp = page.getViewport({ scale: Math.min(200 / 72, 4200 / Math.max(base.width, base.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp, intent: "print" }).promise;
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      canvas.width = canvas.height = 0;
      if (!blob) continue;
      const src = URL.createObjectURL(blob);
      urls.push(src);
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      holder.appendChild(img);
    }
  } finally {
    void task.destroy();
  }
  if (urls.length === 0) throw new Error("Kunne ikke lage utskriften.");
  const style = document.createElement("style");
  style.id = "pu-print-style";
  style.textContent = `
@media screen { #pu-print { display: none; } }
@media print {
  @page { size: ${first!.w}pt ${first!.h}pt; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; overflow: visible !important; }
  body > *:not(#pu-print) { display: none !important; }
  #pu-print { display: block !important; }
  #pu-print img { display: block; width: 100vw; height: 100vh; object-fit: contain; break-after: page; page-break-after: always; }
  #pu-print img:last-child { break-after: auto; page-break-after: auto; }
}`;
  document.head.appendChild(style);
  document.body.appendChild(holder);
  await Promise.all(Array.from(holder.querySelectorAll("img")).map((img) => img.decode().catch(() => undefined)));
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener("afterprint", cleanup);
    holder.remove();
    style.remove();
    urls.forEach((u) => URL.revokeObjectURL(u));
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
  // Some browsers return from print() before the dialog closes and never fire afterprint.
  setTimeout(cleanup, 60 * 1000);
}
let nextId = 1;
const newId = () => `m${nextId++}`;

function fileName(url: string, title?: string) {
  const base = (title || decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || "skjema").replace(/\.pdf$/i, ""))
    .replace(/[\\/:*?"<>|]+/g, " ")
    .trim();
  return `${base || "skjema"} utfylt.pdf`;
}

/** A PDF the user opened from their own machine. Kept in memory only. */
export type LocalPdf = { bytes: Uint8Array; name: string };

export default function PdfUtfyller({
  url = "",
  file,
  title,
  workerSrc,
  onClose
}: {
  url?: string;
  file?: LocalPdf;
  title?: string;
  workerSrc?: string;
  onClose?: () => void;
}) {
  // Before anything else: start the worker and the pdf.js download.
  if (typeof window !== "undefined") {
    if (workerSrc) startWorker(workerSrc);
    void loadPdfJs().catch(() => undefined);
  }

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerDivRef = useRef<HTMLDivElement | null>(null);
  const pdfjsRef = useRef<PdfJs>(null);
  const docRef = useRef<PdfDoc>(null);
  const viewerRef = useRef<Viewer>(null);
  const layersRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const hasFormRef = useRef(false);
  const dirtyRef = useRef(false);

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [marks, setMarks] = useState<Mark[]>([]);
  const marksRef = useRef<Mark[]>([]);
  const undoRef = useRef<Mark[][]>([]);
  const redoRef = useRef<Mark[][]>([]);
  const lastStepRef = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  const [pages, setPages] = useState<number[]>([]);
  const [tool, setTool] = useState<Tool>("none");
  const [scale, setScale] = useState(1);
  const [busy, setBusy] = useState<"" | "print" | "download">("");
  // Flatten on download and print: fields and marks become part of the page.
  const [lock, setLock] = useState(true);
  const [hasForm, setHasForm] = useState(false);
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [userName, setUserName] = useState("");
  const [userSignature, setUserSignature] = useState("");
  const [userPhone, setUserPhone] = useState("");
  const [userStamp, setUserStamp] = useState("");
  const [ink, setInk] = useState<Ink>("blaa");
  const [savedDrawing, setSavedDrawing] = useState<SavedSignature | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [padDrawing, setPadDrawing] = useState<SavedSignature | null>(null);
  const [padUpload, setPadUpload] = useState(false);
  const [padSave, setPadSave] = useState(true);
  const pendingDrawingRef = useRef<SavedSignature | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [nameSaved, setNameSaved] = useState(false);
  const [loadKey, setLoadKey] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [top, setTop] = useState(0);
  // Search in the PDF (Ctrl/Cmd+F or the Søk button), with pdf.js' find controller.
  const eventBusRef = useRef<any>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findCount, setFindCount] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const [findPending, setFindPending] = useState(false);

  // Fill the window below the account bar.
  useEffect(() => {
    const measure = () => setTop(Math.max(0, rootRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Signed-in user's name (stored in the Supabase user profile, never in the PDF).
  // Looked up once, at the same time as the PDF loads, instead of before it.
  const userPromiseRef = useRef<Promise<{ id: string | null; name: string }> | null>(null);
  const userInfo = useCallback(() => {
    userPromiseRef.current ??= createClient()
      .auth.getUser()
      .then(({ data }) => {
        const user = data.user;
        const name = profileName(user);
        setUserId(user?.id ?? null);
        setUserName(name);
        setUserSignature(profileSignature(user));
        setUserPhone(profilePhone(user));
        setUserStamp(profileStamp(user));
        if (isInk(user?.user_metadata?.stamp_ink)) setInk(user.user_metadata.stamp_ink);
        if (user?.id) loadDrawnSignature(user.id).then(setSavedDrawing);
        setNameDraft(name);
        return { id: user?.id ?? null, name };
      })
      .catch(() => {
        setUserId(null);
        return { id: null, name: "" };
      });
    return userPromiseRef.current;
  }, []);

  // Warn before closing the tab when something has been filled in, since nothing is saved.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const attachLayer = useCallback((pageNumber: number, pageDiv: HTMLElement | undefined) => {
    if (!pageDiv) return;
    let layer = layersRef.current.get(pageNumber);
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "pu-layer";
      layer.dataset.page = String(pageNumber);
      layersRef.current.set(pageNumber, layer);
    }
    if (layer.parentElement !== pageDiv) pageDiv.appendChild(layer);
  }, []);

  // Load the PDF and set up the viewer. pdf.js, the PDF itself and the user lookup
  // run at the same time; pages are shown before the whole file has arrived.
  useEffect(() => {
    let cancelled = false;
    let loadingTask: any = null;

    (async () => {
      setStatus("loading");
      setError("");
      setMarks([]);
      marksRef.current = [];
      undoRef.current = [];
      redoRef.current = [];
      setPages([]);
      dirtyRef.current = false;
      layersRef.current = new Map();

      const source = file ? "" : pdfFetchUrl(url, window.location.origin);
      if (!file && !source) {
        setStatus("error");
        setError("Denne lenken kan ikke åpnes her.");
        return;
      }

      const userP = userInfo();
      try {
        const [pdfjs, viewerLib] = await loadPdfJs();
        if (cancelled) return;
        pdfjsRef.current = pdfjs;

        loadingTask = pdfjs.getDocument(
          file
            ? // The user's own file: read from memory, never sent anywhere. pdf.js takes
              // over the buffer it is given, so it gets a copy (Nullstill opens it again).
              { data: file.bytes.slice(), enableXfa: false, isEvalSupported: false }
            : {
                url: new URL(source!, window.location.origin).toString(),
                enableXfa: false,
                isEvalSupported: false,
                // Our forms are small; one streamed download (which the page already
                // preloaded) is faster than many range requests.
                disableRange: true
              }
        );
        let doc: any;
        try {
          doc = await loadingTask.promise;
        } catch (e: any) {
          if (cancelled) return;
          throw new Error(file ? loadErrorMessageLocal(e) : await loadErrorMessage(source!, e));
        }
        if (cancelled) return;
        docRef.current = doc;

        const today = formatNorwegianDate(new Date());
        const storage = doc.annotationStorage;

        // 1) Fillable PDFs: put the date and the doctor's name in matching fields before the form is drawn.
        const [fieldObjects, user] = await Promise.all([doc.getFieldObjects(), userP]);
        if (cancelled) return;
        const name = user.name;
        const fields: Record<string, any[]> = fieldObjects ?? {};
        const fieldNames = Object.keys(fields);
        const formPdf = fieldNames.some((n) => fields[n].some((f) => f.editable !== false && f.type && f.type !== "button"));
        hasFormRef.current = formPdf;
        setHasForm(formPdf);
        for (const n of fieldNames) {
          for (const f of fields[n]) {
            if (f.type !== "text" || f.editable === false || (f.value && String(f.value).trim())) continue;
            if (isDateFieldName(n)) storage.setValue(f.id, { value: today });
            else if (name && isSignerFieldName(n)) storage.setValue(f.id, { value: name });
          }
        }

        // Viewer with pdf.js' own form layer, so fillable fields can be typed in directly.
        const container = containerRef.current!;
        const viewerDiv = viewerDivRef.current!;
        viewerDiv.innerHTML = "";
        const eventBus = new viewerLib.EventBus();
        const linkService = new viewerLib.PDFLinkService({ eventBus, externalLinkTarget: 2 });
        const findController = new viewerLib.PDFFindController({ linkService, eventBus });
        const viewer = new viewerLib.PDFViewer({
          container,
          viewer: viewerDiv,
          eventBus,
          linkService,
          findController,
          annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS,
          annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE,
          // The text layer is needed to show search hits (and lets text be selected and copied).
          textLayerMode: 1,
          removePageBorders: false
        });
        eventBusRef.current = eventBus;
        eventBus.on("updatefindmatchescount", (e: any) => e.matchesCount && setFindCount(e.matchesCount));
        eventBus.on("updatefindcontrolstate", (e: any) => {
          setFindPending(e.state === 3);
          if (e.matchesCount) setFindCount(e.matchesCount);
        });
        linkService.setViewer(viewer);
        viewerRef.current = viewer;

        eventBus.on("pagesinit", () => {
          viewer.currentScaleValue = window.innerWidth < 700 ? "page-width" : "auto";
          const numbers: number[] = [];
          for (let i = 1; i <= doc.numPages; i++) {
            numbers.push(i);
            attachLayer(i, viewer.getPageView(i - 1)?.div);
          }
          setPages(numbers);
          setScale(viewer.currentScale);
        });
        eventBus.on("scalechanging", (e: any) => setScale(e.scale));
        eventBus.on("pagerendered", (e: any) => attachLayer(e.pageNumber, e.source?.div));
        eventBus.on("annotationlayerrendered", (e: any) => attachLayer(e.pageNumber, e.source?.div));

        storage.onSetModified = () => {
          dirtyRef.current = true;
        };

        viewer.setDocument(doc);
        linkService.setDocument(doc, null);
        findController.setDocument(doc);
        setStatus("ready");

        // 2) Flat PDFs: find printed "Dato: ____" labels and place text after them.
        // Runs after the pages are on screen, so it does not delay showing the form.
        if (!formPdf) {
          const auto = await findAutoMarks(doc, pdfjs, today, name, () => cancelled);
          if (cancelled || auto.length === 0) return;
          // Prefilled text is part of every state, so undo never removes it unasked.
          undoRef.current = undoRef.current.map((snap) => [...auto, ...snap]);
          redoRef.current = redoRef.current.map((snap) => [...auto, ...snap]);
          setSilently((ms) => [...auto, ...ms]);
        }
      } catch (e) {
        if (cancelled) return;
        setStatus("error");
        setError(e instanceof Error ? e.message : "Kunne ikke åpne PDF-en.");
      }
    })();

    return () => {
      cancelled = true;
      try {
        viewerRef.current?.setDocument(null);
      } catch {
        /* ignore */
      }
      viewerRef.current = null;
      eventBusRef.current = null;
      docRef.current?.destroy?.();
      docRef.current = null;
      loadingTask?.destroy?.();
    };
    // Saving a new name triggers a reload via loadKey.
  }, [url, file, loadKey, attachLayer, userInfo]);

  // Keep the viewer sized to the window.
  useEffect(() => {
    const onResize = () => {
      const v = viewerRef.current;
      if (v && (v.currentScaleValue === "auto" || v.currentScaleValue === "page-width")) {
        v.currentScaleValue = window.innerWidth < 700 ? "page-width" : "auto";
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /**
   * Every change to the marks goes through here, so Ctrl+Z / Cmd+Z can step back.
   * Changes with the same key are one step: a whole drag or resize, or typing in
   * one box without a pause of more than 1.5 seconds.
   */
  const change = (fn: (ms: Mark[]) => Mark[], key?: string, gesture = false) => {
    const prev = marksRef.current;
    const next = fn(prev);
    if (next === prev) return;
    const now = Date.now();
    const sameStep = key && key === lastStepRef.current.key && (gesture || now - lastStepRef.current.at < 1500);
    if (!sameStep) {
      undoRef.current.push(prev);
      if (undoRef.current.length > 200) undoRef.current.shift();
    }
    lastStepRef.current = { key: key ?? null, at: now };
    redoRef.current = [];
    marksRef.current = next;
    dirtyRef.current = true;
    setMarks(next);
  };
  /** Changes that are not a user step (prefill, tidying away an empty box). */
  const setSilently = (fn: (ms: Mark[]) => Mark[]) => {
    marksRef.current = fn(marksRef.current);
    setMarks(marksRef.current);
  };

  const visible = (ms: Mark[]) => ms.filter((m) => m.shape || m.text.trim());
  const sameMarks = (a: Mark[], b: Mark[]) => JSON.stringify(visible(a)) === JSON.stringify(visible(b));
  const step = (from: React.MutableRefObject<Mark[][]>, to: React.MutableRefObject<Mark[][]>) => {
    const current = marksRef.current;
    while (from.current.length) {
      const snap = from.current.pop()!;
      if (sameMarks(snap, current)) continue;
      to.current.push(current);
      const restored = visible(snap);
      marksRef.current = restored;
      lastStepRef.current = { key: null, at: 0 };
      dirtyRef.current = true;
      setMarks(restored);
      return true;
    }
    return false;
  };
  const undo = () => step(undoRef, redoRef);
  const redo = () => step(redoRef, undoRef);

  const updateMark = (id: string, patch: Partial<Mark>, key?: string, gesture = false) => {
    change((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)), key, gesture);
  };
  const removeMark = (id: string) => {
    change((ms) => ms.filter((m) => m.id !== id));
  };
  /** An empty text box that loses focus just disappears; that is not a step to undo. */
  const dropIfEmpty = (id: string) => {
    setSilently((ms) => ms.filter((m) => m.id !== id || m.shape || m.text.trim()));
  };

  const runFind = (query: string, type: "" | "again", previous = false) => {
    eventBusRef.current?.dispatch("find", {
      source: null,
      type,
      query,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: previous,
      matchDiacritics: false
    });
  };
  const openFind = () => {
    setFindOpen(true);
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  };
  const closeFind = () => {
    setFindOpen(false);
    eventBusRef.current?.dispatch("findbarclose", { source: null });
  };

  // Ctrl+F / Cmd+F searches in the PDF instead of only the part of the page the browser has drawn.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f" && status === "ready") {
        e.preventDefault();
        openFind();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Ctrl+Z / Cmd+Z undoes the last change, Shift+Ctrl+Z / Ctrl+Y redoes it.
  // In the PDF's own form fields and in other inputs the browser's undo is used.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== "z" && k !== "y") return;
      const t = e.target as HTMLElement | null;
      const field = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (field && !(t as HTMLElement).dataset.mark) return;
      e.preventDefault();
      if (k === "y" || e.shiftKey) redoRef.current.length && redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onLayerClick = (page: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (tool === "none" || e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pxPerPt = scale * PT_TO_PX;
    if (tool === "sign" && pendingDrawingRef.current) {
      const d = pendingDrawingRef.current;
      let wPt = SIGN_WIDTH_PT;
      let hPt = wPt / signatureAspect(d);
      if (hPt > SIGN_MAX_HEIGHT_PT) {
        wPt *= SIGN_MAX_HEIGHT_PT / hPt;
        hPt = SIGN_MAX_HEIGHT_PT;
      }
      const wPx = wPt * pxPerPt;
      const hPx = hPt * pxPerPt;
      const mark: Mark = {
        id: newId(),
        page,
        x: (e.clientX - rect.left - wPx / 2) / rect.width,
        y: (e.clientY - rect.top - hPx / 2) / rect.height,
        w: wPx / rect.width,
        h: hPx / rect.height,
        size: 12,
        text: "",
        shape: "sign",
        ...(isImageSignature(d) ? { image: d } : { drawing: d }),
        ink
      };
      change((ms) => [...ms, mark]);
      setTool("none");
      return;
    }
    if (tool === "stamp") {
      const sz = stampSizePt(userStamp);
      const wPx = sz.w * pxPerPt;
      const hPx = sz.h * pxPerPt;
      const mark: Mark = {
        id: newId(),
        page,
        x: (e.clientX - rect.left - wPx / 2) / rect.width,
        y: (e.clientY - rect.top - hPx / 2) / rect.height,
        w: wPx / rect.width,
        h: hPx / rect.height,
        size: STAMP.size,
        text: userStamp,
        shape: "stamp",
        ink
      };
      change((ms) => [...ms, mark]);
      setTool("none");
      return;
    }
    if (tool === "ring") {
      // Centred on the click, so you click on what you want to circle.
      const wPx = RING_PT.w * pxPerPt;
      const hPx = RING_PT.h * pxPerPt;
      const ring: Mark = {
        id: newId(),
        page,
        x: (e.clientX - rect.left - wPx / 2) / rect.width,
        y: (e.clientY - rect.top - hPx / 2) / rect.height,
        w: wPx / rect.width,
        h: hPx / rect.height,
        size: 12,
        text: "",
        shape: "ring"
      };
      change((ms) => [...ms, ring]);
      return;
    }
    const size = tool === "kryss" ? 12 : 11;
    const x = (e.clientX - rect.left - (tool === "kryss" ? size * 0.33 * pxPerPt : 0)) / rect.width;
    const y = (e.clientY - rect.top - size * 0.55 * pxPerPt) / rect.height;
    const text = tool === "kryss" ? "X" : isQuick(tool) ? quickValue(tool) : "";
    const mark: Mark = { id: newId(), page, x, y, size, text };
    change((ms) => [...ms, mark]);
    if (tool === "text") setFocusId(mark.id);
    // Name and signature are placed once per click on the button.
    if (isQuick(tool)) setTool("none");
  };

  const startDrag = (mark: Mark, e: React.PointerEvent<HTMLElement>) => {
    const layer = layersRef.current.get(mark.page);
    if (!layer) return;
    e.preventDefault();
    const rect = layer.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const key = `drag:${mark.id}:${Date.now()}`;
    const move = (ev: PointerEvent) => {
      updateMark(
        mark.id,
        {
          x: mark.x + (ev.clientX - startX) / rect.width,
          y: mark.y + (ev.clientY - startY) / rect.height
        },
        key,
        true
      );
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Drag the corner to make a text box wider (text wraps) or taller. */
  const startResize = (mark: Mark, e: React.PointerEvent<HTMLElement>) => {
    const layer = layersRef.current.get(mark.page);
    const box = (e.currentTarget as HTMLElement).parentElement;
    if (!layer || !box) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = layer.getBoundingClientRect();
    const start = box.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const key = `resize:${mark.id}:${Date.now()}`;
    const keepShape = mark.shape === "sign" || mark.shape === "stamp";
    const move = (ev: PointerEvent) => {
      if (keepShape && mark.w && mark.h) {
        // Signatures and stamps grow and shrink as a whole, text included.
        const f = Math.max(0.3, Math.min(4, (start.width + ev.clientX - startX) / start.width));
        updateMark(mark.id, { w: mark.w * f, h: mark.h * f, size: mark.size * f }, key, true);
        return;
      }
      updateMark(
        mark.id,
        {
          w: Math.max(24, start.width + ev.clientX - startX) / rect.width,
          h: Math.max(8, start.height + ev.clientY - startY) / rect.height
        },
        key,
        true
      );
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const resizeText = (mark: Mark, step: number) => {
    updateMark(mark.id, { size: Math.min(28, Math.max(6, mark.size + step)) });
  };

  /**
   * Name or signature button: typed into the field that has focus (a form field
   * in the PDF or one of our text boxes), otherwise placed where the user clicks next.
   */
  const quickValue = (kind: Quick): string =>
    kind === "navn" ? userName : kind === "signatur" ? userSignature : kind === "telefon" ? userPhone : formatNorwegianDate(new Date());

  const quickInsert = (kind: Quick) => {
    const value = quickValue(kind);
    if (!value) return;
    const el = document.activeElement;
    const inViewer = el instanceof HTMLElement && containerRef.current?.contains(el);
    const markId = el instanceof HTMLTextAreaElement ? el.dataset.mark : undefined;
    if (inViewer && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && !el.readOnly && el.type !== "checkbox" && el.type !== "radio") {
      const text = el instanceof HTMLInputElement ? value.replace(/\n+/g, ", ") : value;
      const startPos = el.selectionStart ?? el.value.length;
      const endPos = el.selectionEnd ?? el.value.length;
      const next = el.value.slice(0, startPos) + text + el.value.slice(endPos);
      if (markId) {
        updateMark(markId, { text: next }, `quick:${markId}:${Date.now()}`);
      } else {
        // A pdf.js form field: setting the value and firing "input" stores it in the form.
        el.value = next;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        dirtyRef.current = true;
      }
      const caret = startPos + text.length;
      requestAnimationFrame(() => el.setSelectionRange?.(caret, caret));
      return;
    }
    setTool(tool === kind ? "none" : kind);
  };

  /** Builds the filled-in PDF in memory. */
  const buildPdf = async (): Promise<Uint8Array> => {
    const doc = docRef.current;
    const bytes: Uint8Array = hasFormRef.current ? await doc.saveDocument() : await doc.getData();
    const live = marks.filter((m) => !m.shape && m.text.trim());
    const rings = marks.filter((m) => m.shape === "ring" && m.w && m.h);
    const shapes = marks.filter((m) => (m.shape === "sign" || m.shape === "stamp") && m.w && m.h);
    if (live.length === 0 && rings.length === 0 && shapes.length === 0) return lock ? flattenPdf(bytes) : bytes;
    const { PDFDocument, StandardFonts, rgb, LineCapStyle } = await import("pdf-lib");
    const out = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const font = await out.embedFont(StandardFonts.Helvetica);
    const safe = (s: string) =>
      Array.from(s)
        .map((ch) => {
          try {
            font.encodeText(ch);
            return ch;
          } catch {
            return "?";
          }
        })
        .join("");
    for (const m of live) {
      const page = await doc.getPage(m.page);
      const vp = page.getViewport({ scale: 1 });
      // Same inner width as the box on screen (border and padding are 2 px on each side).
      const maxWidth = m.w ? m.w * vp.width - 4 / PT_TO_PX : undefined;
      const lines = wrapLines(m.text, maxWidth, (t) => font.widthOfTextAtSize(safe(t), m.size)).map(safe);
      lines.forEach((line, i) => {
        if (!line) return;
        const [px, py] = vp.convertToPdfPoint(m.x * vp.width, m.y * vp.height + m.size * 0.85 + i * m.size * LINE_HEIGHT);
        out.getPage(m.page - 1).drawText(line, { x: px, y: py, size: m.size, font, color: rgb(0, 0, 0) });
      });
    }
    for (const m of rings) {
      const page = await doc.getPage(m.page);
      const vp = page.getViewport({ scale: 1 });
      const wPt = m.w! * vp.width;
      const hPt = m.h! * vp.height;
      const [cx, cy] = vp.convertToPdfPoint((m.x + m.w! / 2) * vp.width, (m.y + m.h! / 2) * vp.height);
      const quarterTurn = (((vp.rotation ?? 0) % 180) + 180) % 180 === 90;
      out.getPage(m.page - 1).drawEllipse({
        x: cx,
        y: cy,
        xScale: Math.max(1, (quarterTurn ? hPt : wPt) / 2 - RING_LINE_PT / 2),
        yScale: Math.max(1, (quarterTurn ? wPt : hPt) / 2 - RING_LINE_PT / 2),
        borderColor: rgb(0, 0, 0),
        borderWidth: RING_LINE_PT
      });
    }
    for (const m of shapes) {
      const page = await doc.getPage(m.page);
      const vp = page.getViewport({ scale: 1 });
      const target = out.getPage(m.page - 1);
      const wPt = m.w! * vp.width;
      const hPt = m.h! * vp.height;
      const color = rgb(...inkRgb(m.ink));
      if (m.shape === "sign" && m.image) {
        const png = await out.embedPng(await coloredSignaturePng(m.image, m.ink));
        const [lx, ly] = vp.convertToPdfPoint(m.x * vp.width, (m.y + m.h!) * vp.height);
        target.drawImage(png, { x: lx, y: ly, width: wPt, height: hPt });
        continue;
      }
      if (m.shape === "sign" && m.drawing) {
        const b = drawingBounds(m.drawing);
        const [px, py] = vp.convertToPdfPoint(m.x * vp.width, m.y * vp.height);
        if (isPenStyle(m.drawing)) {
          target.drawSvgPath(drawingInkPath(m.drawing, b.x, b.y), { x: px, y: py, scale: wPt / b.w, color });
        } else {
          target.drawSvgPath(drawingPath(m.drawing, b.x, b.y), {
            x: px,
            y: py,
            scale: wPt / b.w,
            borderColor: color,
            borderWidth: PEN_WIDTH,
            borderLineCap: LineCapStyle.Round
          });
        }
        continue;
      }
      // Stamp: drawn as a worn rubber stamp (same look as on screen), at 8 pixels per point.
      const png = await out.embedPng(await stampPng(m.text, m.ink ?? "blaa", wPt, hPt, m.size));
      const [sx, sy] = vp.convertToPdfPoint(m.x * vp.width, (m.y + m.h!) * vp.height);
      target.drawImage(png, { x: sx, y: sy, width: wPt, height: hPt });
    }
    if (lock) await flattenDocument(out);
    return out.save();
  };

  const toBlobUrl = (bytes: Uint8Array) =>
    URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));

  const handlePrint = async () => {
    if (busy) return;
    setBusy("print");
    try {
      await printPdfPages(pdfjsRef.current, await buildPdf());
    } catch (e) {
      alertError(e);
    } finally {
      setBusy("");
    }
  };

  // Ctrl/Cmd+P prints the filled-in form, not the web page around it.
  const printRef = useRef(handlePrint);
  printRef.current = handlePrint;
  useEffect(() => {
    if (status !== "ready") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        void printRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status]);

  const handleDownload = async () => {
    setBusy("download");
    try {
      const blobUrl = toBlobUrl(await buildPdf());
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = file ? uploadDownloadName(file.name) : fileName(url, title);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60 * 1000);
      dirtyRef.current = false;
    } catch (e) {
      alertError(e);
    } finally {
      setBusy("");
    }
  };

  const alertError = (e: unknown) => {
    setError(e instanceof Error ? `Noe gikk galt: ${e.message}` : "Noe gikk galt.");
  };

  const handleReset = () => {
    if (dirtyRef.current && !window.confirm("Tømme alt du har fylt inn?")) return;
    setTool("none");
    setLoadKey((k) => k + 1);
  };

  const saveName = async () => {
    const name = nameDraft.trim();
    const supabase = createClient();
    const { error: err } = await supabase.auth.updateUser({ data: { full_name: name } });
    if (err) {
      setError(`Kunne ikke lagre navnet: ${err.message}`);
      return;
    }
    setUserName(name);
    userPromiseRef.current = Promise.resolve({ id: userId ?? null, name });
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 2500);
    if (!dirtyRef.current) setLoadKey((k) => k + 1);
  };

  const pxPerPt = scale * PT_TO_PX;
  const zoom = (factor: number) => {
    const v = viewerRef.current;
    if (v) v.currentScale = Math.min(4, Math.max(0.4, v.currentScale * factor));
  };

  const sourceHost = !file && typeof window !== "undefined" ? pdfSourceHost(url, window.location.origin) : null;
  const unknownSource = !!sourceHost && !isTrustedPdfHost(sourceHost);
  const shownTitle = unknownSource ? `Skjema fra ${sourceHost}` : title || "Skjema";

  return (
    <div className="pu" ref={rootRef} style={{ height: `calc(100dvh - ${top}px)` }}>
      <style dangerouslySetInnerHTML={{ __html: CSS + SIGPAD_CSS + STAMP_CSS + SIGUP_CSS }} />
      <div className="pu-bar">
        <div className="pu-title">
          <strong>{file ? file.name : shownTitle}</strong>
          <span>
            {file
              ? "Åpnet fra din maskin. Filen blir i nettleseren, sendes ikke noe sted og lagres ikke."
              : "Fylles ut her i nettleseren. Ingenting lagres. Skriv ut eller last ned før du lukker."}
            {sourceHost && ` Skjemaet er hentet fra ${sourceHost}.`}
            {unknownSource && <b> Vi kjenner ikke denne kilden. Bruk bare skjemaet hvis du stoler på den.</b>}
          </span>
        </div>
        <div className="pu-tools" role="toolbar" aria-label="Verktøy">
          <button type="button" className={`pu-btn${tool === "text" ? " on" : ""}`} onClick={() => setTool(tool === "text" ? "none" : "text")} aria-pressed={tool === "text"} title="Klikk på skjemaet for å skrive">
            T Tekst
          </button>
          <button type="button" className={`pu-btn${tool === "kryss" ? " on" : ""}`} onClick={() => setTool(tool === "kryss" ? "none" : "kryss")} aria-pressed={tool === "kryss"} title="Klikk i en boks for å sette kryss">
            ✕ Kryss
          </button>
          <button type="button" className={`pu-btn${tool === "ring" ? " on" : ""}`} onClick={() => setTool(tool === "ring" ? "none" : "ring")} aria-pressed={tool === "ring"} title="Klikk på det du vil sette ring rundt">
            ◯ Runding
          </button>
          <span className="pu-sep" />
          {QUICK_BUTTONS.map(({ kind, label, missing }) => {
            const value = quickValue(kind);
            return (
              <button
                key={kind}
                type="button"
                className={`pu-btn${tool === kind ? " on" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => quickInsert(kind)}
                disabled={!value}
                aria-pressed={tool === kind}
                title={value ? `Sett inn «${value.replace(/\n/g, ", ")}» i feltet du står i, eller klikk der det skal stå` : missing}
              >
                {label}
              </button>
            );
          })}
          <span className="pu-sep" />
          <button
            type="button"
            className={`pu-btn${tool === "sign" || padOpen ? " on" : ""}`}
            onClick={() => {
              if (tool === "sign") return setTool("none");
              setPadDrawing(savedDrawing ? { ...savedDrawing, ink } : null);
              setPadSave(!savedDrawing && Boolean(userId));
              setPadUpload(false);
              setPadOpen((o) => !o);
            }}
            aria-pressed={tool === "sign" || padOpen}
            aria-expanded={padOpen}
            title="Tegn signaturen og legg den på arket"
          >
            ✍ Håndskrift
          </button>
          <button
            type="button"
            className={`pu-btn${tool === "stamp" ? " on" : ""}`}
            onClick={() => setTool(tool === "stamp" ? "none" : "stamp")}
            disabled={!userStamp}
            aria-pressed={tool === "stamp"}
            title={userStamp ? "Klikk der stempelet skal stå" : "Lag stempel på profilsiden"}
          >
            ▭ Stempel
          </button>
          <InkPicker value={ink} inks={INKS} onChange={(i) => { setInk(i); setPadDrawing((d) => (d ? { ...d, ink: i } : d)); }} />
          <span className="pu-sep" />
          <button
            type="button"
            className={`pu-btn${findOpen ? " on" : ""}`}
            onClick={() => (findOpen ? closeFind() : openFind())}
            disabled={status !== "ready"}
            aria-pressed={findOpen}
            title="Søk i dokumentet (Ctrl+F)"
          >
            🔍 Søk
          </button>
          <span className="pu-sep" />
          <button type="button" className="pu-btn" onClick={() => zoom(1 / 1.15)} aria-label="Zoom ut">−</button>
          <span className="pu-zoom">{Math.round(scale * 100)} %</span>
          <button type="button" className="pu-btn" onClick={() => zoom(1.15)} aria-label="Zoom inn">+</button>
          <span className="pu-sep" />
          <button
            type="button"
            className="pu-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={undo}
            disabled={status !== "ready" || undoRef.current.length === 0}
            title="Angre siste endring (Ctrl+Z / Cmd+Z)"
            aria-label="Angre"
          >
            ↶ Angre
          </button>
          <button type="button" className="pu-btn" onClick={handleReset} disabled={status !== "ready"}>Nullstill</button>
          {onClose && (
            <button
              type="button"
              className="pu-btn"
              onClick={() => {
                if (dirtyRef.current && !window.confirm("Lukke dokumentet? Det du har lagt inn, forsvinner.")) return;
                dirtyRef.current = false;
                onClose();
              }}
            >
              Lukk
            </button>
          )}
          <label
            className="pu-lock"
            title="Felt, signatur og stempel blir en del av siden i PDF-en du laster ned eller skriver ut, så mottaker ikke kan endre eller flytte dem. Skript i PDF-en fjernes."
          >
            <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> Lås (flat ut)
          </label>
          <button type="button" className="pu-btn" onClick={handleDownload} disabled={status !== "ready" || busy !== ""}>
            {busy === "download" ? "Lager …" : "Last ned"}
          </button>
          <button type="button" className="pu-btn pu-primary" onClick={handlePrint} disabled={status !== "ready" || busy !== ""}>
            {busy === "print" ? "Lager …" : "Skriv ut"}
          </button>
        </div>
      </div>

      <div className="pu-sub">
        {status === "ready" && (
          <span>
            {isQuick(tool)
              ? `Klikk der ${QUICK_BUTTONS.find((q) => q.kind === tool)!.noun} skal stå.`
              : tool === "sign"
                ? "Klikk der signaturen skal stå. Dra i ◢ for å gjøre den større eller mindre."
                : tool === "stamp"
                  ? "Klikk der stempelet skal stå. Dra i ◢ for å gjøre det større eller mindre."
                : hasForm && tool === "none"
                  ? "Klikk i feltene for å fylle ut. Hurtigvalgene settes inn i feltet du står i."
                  : tool === "none"
                    ? "Velg Tekst, Kryss eller Runding og klikk på skjemaet. Dra i ⠿ for å flytte og i ◢ for å endre størrelsen."
                    : tool === "text"
                      ? "Klikk der du vil skrive. Shift+Enter gir ny linje."
                      : tool === "ring"
                        ? "Klikk midt på det du vil sette ring rundt. Dra i ◢ for å gjøre ringen større eller mindre."
                        : "Klikk i boksen du vil krysse av."}
          </span>
        )}
        {userId ? (
          <span className="pu-name">
            <label>
              Ditt navn{" "}
              <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Fylles inn som lege" />
            </label>
            {nameDraft.trim() !== userName && (
              <button type="button" className="pu-btn" onClick={saveName}>Lagre</button>
            )}
            {nameSaved && <span className="pu-ok">Lagret</span>}
          </span>
        ) : userId === null ? (
          <span className="pu-muted">
            <a href={`/login?next=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname + window.location.search : "/skjema")}`}>Logg inn</a> for å få navnet ditt fylt inn.
          </span>
        ) : null}
        {userId && (!userSignature || !userPhone) && (
          <span className="pu-muted">
            <a href="/profil">Legg inn {!userSignature && !userPhone ? "navn og kontaktinfo og telefon" : !userSignature ? "navn og kontaktinfo" : "telefon"}</a> for hurtigvalg.
          </span>
        )}
      </div>

      {padOpen && (
        <div className="pu-sigpop" role="dialog" aria-label="Håndskrevet signatur">
          {padUpload ? (
            <SignatureUpload
              ink={ink}
              onCancel={() => setPadUpload(false)}
              onUse={(img) => {
                setPadDrawing(img);
                setPadUpload(false);
              }}
            />
          ) : isImageSignature(padDrawing) ? (
            <div className="pu-sigpop-image">
              <span style={{ display: "block", width: `min(100%, ${Math.round((130 * padDrawing.w) / padDrawing.h)}px)` }}>
                <SignatureImageView sig={padDrawing} ink={ink} />
              </span>
            </div>
          ) : (
            <SignaturePad value={padDrawing} ink={ink} onChange={setPadDrawing} />
          )}
          {!padUpload && <div className="pu-sigpop-row">
            <InkPicker value={ink} inks={INKS} onChange={(i) => { setInk(i); setPadDrawing((d) => (d ? { ...d, ink: i } : d)); }} />
            {userId && (
              <label className="pu-sigpop-save">
                <input type="checkbox" checked={padSave} onChange={(e) => setPadSave(e.target.checked)} /> Lagre i profilen
              </label>
            )}
            <span className="pu-sigpop-spacer" />
            <button type="button" className="pu-btn" onClick={() => setPadUpload(true)}>Last opp bilde</button>
            <button type="button" className="pu-btn" onClick={() => setPadDrawing(null)} disabled={!padDrawing}>
              {isImageSignature(padDrawing) ? "Tegn i stedet" : "Tøm"}
            </button>
            <button type="button" className="pu-btn" onClick={() => setPadOpen(false)}>Avbryt</button>
            <button
              type="button"
              className="pu-btn pu-primary"
              disabled={!padDrawing}
              onClick={async () => {
                if (!padDrawing) return;
                pendingDrawingRef.current = { ...padDrawing, ink };
                setPadOpen(false);
                setTool("sign");
                if (padSave && userId) {
                  const err = await saveDrawnSignature(userId, { ...padDrawing, ink });
                  if (err) setError(`Signaturen ble ikke lagret i profilen: ${err}`);
                  else setSavedDrawing({ ...padDrawing, ink });
                }
              }}
            >
              Legg på arket
            </button>
          </div>}
        </div>
      )}

      {error && <p className="pu-error" role="alert">{error}</p>}
      {status === "loading" && <p className="pu-info">Åpner PDF …</p>}
      {status === "error" && url && (
        <p className="pu-info">
          <a href={url} target="_blank" rel="noreferrer">Åpne PDF-en direkte</a> i stedet.
        </p>
      )}

      <div className={`pu-stage${isQuick(tool) ? " pu-tool-quick" : tool !== "none" ? ` pu-tool-${tool}` : ""}`}>
        <div ref={containerRef} className="pu-container">
          <div ref={viewerDivRef} className="pdfViewer" />
        </div>
        {findOpen && (
          <div className="pu-find" role="search">
            <input
              ref={findInputRef}
              type="search"
              value={findQuery}
              placeholder="Søk i dokumentet"
              aria-label="Søk i dokumentet"
              onChange={(e) => {
                setFindQuery(e.target.value);
                runFind(e.target.value, "");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runFind(findQuery, "again", e.shiftKey);
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  closeFind();
                }
              }}
            />
            <span className="pu-find-count" aria-live="polite">
              {findQuery.trim() ? (findPending && !findCount.total ? "Søker …" : findCount.total ? `${findCount.current} av ${findCount.total}` : "Ingen treff") : ""}
            </span>
            <button type="button" className="pu-btn" onClick={() => runFind(findQuery, "again", true)} disabled={!findCount.total} aria-label="Forrige treff" title="Forrige (Shift+Enter)">↑</button>
            <button type="button" className="pu-btn" onClick={() => runFind(findQuery, "again")} disabled={!findCount.total} aria-label="Neste treff" title="Neste (Enter)">↓</button>
            <button type="button" className="pu-btn" onClick={closeFind} aria-label="Lukk søk" title="Lukk (Esc)">×</button>
          </div>
        )}
      </div>

      {pages.map((p) => {
        const layer = layersRef.current.get(p);
        if (!layer) return null;
        return createPortal(
          <div className="pu-marks" onClick={(e) => onLayerClick(p, e)}>
            {marks
              .filter((m) => m.page === p)
              .map((m) =>
                m.shape ? (
                  <ShapeBox
                    key={m.id}
                    mark={m}
                    label={m.shape === "ring" ? "Runding" : m.shape === "sign" ? "Håndskrevet signatur" : "Stempel"}
                    onRemove={() => removeMark(m.id)}
                    onDrag={(e) => startDrag(m, e)}
                    onResize={(e) => startResize(m, e)}
                  >
                    {m.shape === "ring" ? (
                      <span className="pu-ring-line" style={{ borderWidth: `${Math.max(1, RING_LINE_PT * pxPerPt)}px` }} aria-hidden="true" />
                    ) : m.shape === "sign" && m.image ? (
                      <SignatureImageView sig={m.image} ink={m.ink} className="pu-sign-img" />
                    ) : m.shape === "sign" && m.drawing ? (
                      <SignShape drawing={m.drawing} ink={m.ink} />
                    ) : (
                      <StampView text={m.text} ink={m.ink ?? "blaa"} fill />
                    )}
                  </ShapeBox>
                ) : (
                <MarkBox
                  key={m.id}
                  mark={m}
                  pxPerPt={pxPerPt}
                  autoFocus={m.id === focusId}
                  onText={(text) => updateMark(m.id, { text }, `text:${m.id}`)}
                  onBlurEmpty={() => dropIfEmpty(m.id)}
                  onRemove={() => removeMark(m.id)}
                  onDrag={(e) => startDrag(m, e)}
                  onResize={(e) => startResize(m, e)}
                  onSize={(step) => resizeText(m, step)}
                />
                )
              )}
          </div>,
          layer,
          `layer-${p}`
        );
      })}
    </div>
  );
}

/** A readable message when a file from the user's machine cannot be opened. */
function loadErrorMessageLocal(e: any): string {
  if (e?.name === "InvalidPDFException") return "Filen er ikke en gyldig PDF.";
  if (e?.name === "PasswordException") return "PDF-en er passordbeskyttet. Fjern passordet og prøv igjen.";
  return e instanceof Error && e.message ? `Kunne ikke åpne PDF-en: ${e.message}` : "Kunne ikke åpne PDF-en.";
}

/** A readable message when pdf.js cannot load the file. Our /api/pdf proxy explains why in JSON. */
async function loadErrorMessage(source: string, e: any): Promise<string> {
  const status = typeof e?.status === "number" ? e.status : 0;
  if (status) {
    try {
      const res = await fetch(source);
      const j = await res.json();
      if (j?.error) return `Kunne ikke hente PDF-en: ${j.error}.`;
    } catch {
      /* not json */
    }
    return `Kunne ikke hente PDF-en (${status}).`;
  }
  if (e?.name === "InvalidPDFException") return "Filen er ikke en gyldig PDF.";
  if (e?.name === "PasswordException") return "PDF-en er passordbeskyttet og kan ikke åpnes her.";
  return e instanceof Error && e.message ? `Kunne ikke åpne PDF-en: ${e.message}` : "Kunne ikke åpne PDF-en.";
}

/** Finds "Dato" and doctor's name blanks in a flat PDF and returns text to place there. */
async function findAutoMarks(doc: any, pdfjs: any, today: string, name: string, isCancelled: () => boolean): Promise<Mark[]> {
  const auto: Mark[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    if (isCancelled()) return [];
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const boxes = (content.items as any[])
      .filter((it) => it.str && it.str.trim())
      .map((it) => {
        const tx = pdfjs.Util.transform(vp.transform, it.transform);
        const h = Math.hypot(tx[2], tx[3]) || 10;
        return { item: it, left: tx[4], right: tx[4] + it.width, base: tx[5], h };
      });
    const found: Mark[] = [];
    for (const box of boxes) {
      const { item, base, h } = box;
      const str: string = item.str;
      const size = Math.min(12, Math.max(9, h));
      const text = (kind: LabelKind) => (kind === "date" ? today : name);

      // "Dato: ______"
      for (const hit of findLabels(str)) {
        if (hit.kind === "signer" && !name) continue;
        const atEnd = hit.index >= str.trimEnd().length;
        if (atEnd) {
          // "Dato:" at the end of a text run: only if what follows on the line is a blank to write on.
          const next = boxes
            .filter((o) => o !== box && Math.abs(o.base - base) < h * 0.5 && o.left >= box.right - 1)
            .sort((a, b) => a.left - b.left)[0];
          if (next && /^\//.test(next.item.str.trim())) continue;
          if (next && next.left - box.right < 55 && !/^[_.…]/.test(next.item.str.trim())) continue;
        }
        const x = box.left + (item.width * Math.min(hit.index, str.length)) / str.length + (atEnd ? 4 : 1);
        found.push({ id: newId(), page: p, x: x / vp.width, y: (base - size * 1.05) / vp.height, size, text: text(hit.kind), auto: hit.kind });
      }

      // "Dato" printed under an empty space near the bottom of the page: write above it.
      const kind = standaloneLabel(str);
      if (!kind || (kind === "signer" && !name) || base < vp.height * 0.55) continue;
      const top = base - h - size * 1.6;
      const blocked = boxes.some(
        (o) => o !== box && o.base < base - h * 0.5 && o.base > top - 2 && o.right > box.left && o.left < box.left + Math.max(item.width, 80)
      );
      if (blocked) continue;
      found.push({ id: newId(), page: p, x: (box.left + 1) / vp.width, y: top / vp.height, size, text: text(kind), auto: kind });
    }
    // Many date blanks on one page is a diary; leave those for the patient.
    const dates = found.filter((m) => m.auto === "date").length;
    auto.push(...(dates >= 3 ? found.filter((m) => m.auto !== "date") : found));
  }
  // Later "Dato" blanks are usually for something else (e.g. an earlier test); fill only the first.
  const firstDate = auto.find((m) => m.auto === "date");
  return auto.filter((m) => m.auto !== "date" || m === firstDate);
}

/** A circle, signature or stamp on the page. Drag to move, corner to resize, Delete to remove. */
function ShapeBox({
  mark: m,
  label,
  children,
  onRemove,
  onDrag,
  onResize
}: {
  mark: Mark;
  label: string;
  children: React.ReactNode;
  onRemove: () => void;
  onDrag: (e: React.PointerEvent<HTMLElement>) => void;
  onResize: (e: React.PointerEvent<HTMLElement>) => void;
}) {
  return (
    <div
      className={`pu-shape pu-shape-${m.shape}`}
      tabIndex={0}
      role="img"
      aria-label={`${label}. Trykk Delete for å fjerne.`}
      style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w! * 100}%`, height: `${m.h! * 100}%` }}
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest(".pu-ctrl") || t.classList.contains("pu-grip")) return;
        onDrag(e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          onRemove();
        }
      }}
    >
      {children}
      <span className="pu-ctrl">
        <button type="button" onClick={onRemove} aria-label="Fjern" title="Fjern">×</button>
      </span>
      <span className="pu-grip" onPointerDown={onResize} title="Dra for å endre størrelse" aria-hidden="true" />
    </div>
  );
}

/** A hand-drawn signature, scaled to fill its box. */
function SignShape({ drawing, ink }: { drawing: Drawing; ink?: Ink }) {
  const b = drawingBounds(drawing);
  return (
    <svg className="pu-sign-svg" viewBox={`0 0 ${b.w} ${b.h}`} preserveAspectRatio="none" aria-hidden="true">
      {isPenStyle(drawing) ? (
        <path d={drawingInkPath(drawing, b.x, b.y)} fill={inkHex(ink)} />
      ) : (
        <path
          d={drawingPath(drawing, b.x, b.y)}
          fill="none"
          stroke={inkHex(ink)}
          strokeWidth={PEN_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** One text box on the page. Without a set width it grows with the text; once resized, text wraps. */
function MarkBox({
  mark: m,
  pxPerPt,
  autoFocus,
  onText,
  onRemove,
  onBlurEmpty,
  onDrag,
  onResize,
  onSize
}: {
  mark: Mark;
  pxPerPt: number;
  autoFocus: boolean;
  onText: (text: string) => void;
  onRemove: () => void;
  onBlurEmpty: () => void;
  onDrag: (e: React.PointerEvent<HTMLElement>) => void;
  onResize: (e: React.PointerEvent<HTMLElement>) => void;
  onSize: (step: number) => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const fontPx = m.size * pxPerPt;
  const linePx = fontPx * LINE_HEIGHT;
  const fixed = m.w !== undefined;
  const lines = m.text.split("\n");
  const autoWidth = Math.max(fontPx * 0.8, ...lines.map((l) => textWidthPx(l, fontPx))) + 6;

  // Grow the box to fit all lines, never smaller than the height the user dragged to.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pageHeight = el.closest(".pu-layer")?.clientHeight ?? 0;
    const minPx = m.h !== undefined ? m.h * pageHeight : 0;
    el.style.height = "0px";
    el.style.height = `${Math.max(linePx + 2, el.scrollHeight, minPx)}px`;
  });

  const label = m.auto === "date" ? "Dato" : m.auto === "signer" ? "Navn" : "Tekst";
  return (
    <div
      className={`pu-mark${fixed ? " fixed" : ""}`}
      style={{
        left: `${m.x * 100}%`,
        top: `${m.y * 100}%`,
        width: fixed ? `${m.w! * 100}%` : undefined
      }}
    >
      <span className="pu-handle" onPointerDown={onDrag} title="Dra for å flytte" aria-hidden="true">⠿</span>
      <textarea
        ref={ref}
        data-mark={m.id}
        autoFocus={autoFocus}
        value={m.text}
        rows={1}
        wrap={fixed ? "soft" : "off"}
        spellCheck={false}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
        onBlur={() => {
          if (!m.text.trim()) onBlurEmpty();
        }}
        style={{
          fontSize: `${fontPx}px`,
          lineHeight: `${linePx}px`,
          width: fixed ? "100%" : `${autoWidth}px`
        }}
        aria-label={label}
      />
      <span className="pu-ctrl">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onSize(-1)} aria-label="Mindre skrift" title="Mindre skrift">A−</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onSize(1)} aria-label="Større skrift" title="Større skrift">A+</button>
        <button type="button" onClick={onRemove} aria-label="Fjern" title="Fjern">×</button>
      </span>
      <span className="pu-grip" onPointerDown={onResize} title="Dra for å endre størrelse" aria-hidden="true" />
    </div>
  );
}

const CSS = `
.pu{position:relative;display:flex;flex-direction:column;background:var(--bg);color:#2b2b2b;font-family:inherit}
.pu-bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;padding:10px 14px;background:#fff;border-bottom:1px solid var(--border-soft)}
.pu-title{display:flex;flex-direction:column;min-width:0}
.pu-title strong{font-size:16px}
.pu-title span{font-size:12px;color:var(--muted)}
.pu-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.pu-btn{height:32px;min-width:32px;padding:0 10px;border:1px solid var(--border);border-radius:8px;background:#fff;cursor:pointer;font:inherit;font-size:13px;color:inherit}
.pu-btn:hover:not(:disabled){background:var(--surface-3)}
.pu-btn:disabled{opacity:.5;cursor:default}
.pu-btn.on{background:var(--primary-bg);border-color:var(--primary);color:var(--primary-dark)}
.pu-primary{background:var(--primary);border-color:var(--primary);color:#fff}
.pu-primary:hover:not(:disabled){background:var(--primary-dark)}
.pu-sep{width:1px;height:22px;background:var(--border-soft);margin:0 2px}
.pu-zoom{font-size:12px;min-width:44px;text-align:center;color:var(--muted)}
.pu-sub{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;justify-content:space-between;padding:6px 14px;font-size:12.5px;color:var(--text);background:var(--surface-3);border-bottom:1px solid var(--border-soft)}
.pu-name{display:flex;align-items:center;gap:6px}
.pu-name input{height:28px;border:1px solid var(--border);border-radius:6px;padding:0 8px;font:inherit;width:190px}
.pu-ok{color:#2f7d32}
.pu-muted a,.pu-info a{color:var(--primary-dark)}
.pu-lock{display:inline-flex;align-items:center;gap:5px;font-size:13px;white-space:nowrap;cursor:pointer;padding:0 4px}
.pu-error{margin:8px 14px 0;color:#b42318}
.pu-info{margin:8px 14px 0}
.pu-stage{position:relative;flex:1;min-height:0}
.pu-container{position:absolute;inset:0;overflow:auto}
.pu-find{position:absolute;top:10px;right:18px;z-index:70;display:flex;align-items:center;gap:4px;padding:6px;background:#fff;border:1px solid var(--border);border-radius:10px;box-shadow:var(--shadow-soft)}
.pu-find input{height:30px;width:220px;max-width:46vw;border:1px solid var(--border);border-radius:7px;padding:0 8px;font:inherit;font-size:14px}
.pu-find input:focus{outline:2px solid var(--focus);outline-offset:0}
.pu-find-count{min-width:72px;text-align:center;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.pu-container .textLayer .highlight{background-color:rgba(255,200,0,.45)}
.pu-container .textLayer .highlight.selected{background-color:rgba(255,120,0,.6)}
.pu-container .pdfViewer .page{margin:12px auto;box-shadow:0 6px 18px rgba(0,0,0,.12);border:0}
.pu-layer{position:absolute;inset:0;z-index:30;pointer-events:none}
.pu-marks{position:absolute;inset:0}
.pu-tool-text .pu-marks{pointer-events:auto;cursor:text}
.pu-tool-kryss .pu-marks,.pu-tool-ring .pu-marks{pointer-events:auto;cursor:crosshair}
.pu-tool-sign .pu-marks,.pu-tool-stamp .pu-marks{pointer-events:auto;cursor:copy}
.pu-shape{position:absolute;pointer-events:auto;cursor:move;touch-action:none;outline:none}
.pu-shape-ring{border-radius:50%}
.pu-sign-img{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.pu-sigpop-image{display:flex;align-items:center;justify-content:center;min-height:110px;padding:10px;border:1px solid var(--border);border-radius:10px;background:#fff}
.pu-sign-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.pu-shape-stamp .stamp-view{width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;pointer-events:none}
.pu-sigpop{position:absolute;z-index:60;right:14px;top:96px;width:min(560px,calc(100vw - 28px));padding:12px;background:#fff;border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow-strong);display:flex;flex-direction:column;gap:10px}
.pu-sigpop .sigpad{max-width:none}
.pu-sigpop-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.pu-sigpop-save{display:flex;align-items:center;gap:6px;font-size:13px}
.pu-sigpop-spacer{flex:1}
.pu-ring-line{position:absolute;inset:0;border-style:solid;border-color:#000;border-radius:50%;pointer-events:none;box-sizing:border-box}
.pu-shape:hover,.pu-shape:focus-visible{background:rgba(var(--primary-rgb),.08);box-shadow:0 0 0 1px var(--primary)}
.pu-shape:hover .pu-ctrl,.pu-shape:hover .pu-grip,.pu-shape:focus-within .pu-ctrl,.pu-shape:focus-within .pu-grip,.pu-shape:focus .pu-ctrl,.pu-shape:focus .pu-grip{opacity:1;pointer-events:auto}
.pu-tool-quick .pu-marks{pointer-events:auto;cursor:copy}
.pu-mark{position:absolute;pointer-events:auto;display:flex}
.pu-mark textarea{display:block;box-sizing:border-box;border:1px dashed transparent;background:rgba(255,255,255,.01);padding:0 1px;margin:0;font-family:Helvetica,Arial,sans-serif;color:#000;outline:none;border-radius:2px;resize:none;overflow:hidden;white-space:pre;min-width:1ch}
.pu-mark.fixed textarea{white-space:pre-wrap;overflow-wrap:anywhere}
.pu-mark:hover textarea,.pu-mark textarea:focus{border-color:var(--primary);background:rgba(255,255,255,.85)}
.pu-handle{position:absolute;left:-15px;top:0;width:14px;font-size:11px;line-height:1.2;color:var(--primary-dark);opacity:0;cursor:grab;user-select:none;text-align:center;touch-action:none}
.pu-ctrl{position:absolute;right:0;bottom:100%;display:flex;gap:2px;padding-bottom:2px;opacity:0;pointer-events:none}
.pu-ctrl button{height:18px;min-width:20px;padding:0 4px;border:1px solid var(--border);border-radius:4px;background:#fff;color:var(--primary-dark);font:600 11px/1 system-ui,sans-serif;cursor:pointer}
.pu-ctrl button:hover{background:var(--primary-bg)}
.pu-grip{position:absolute;right:-5px;bottom:-5px;width:11px;height:11px;border-right:2px solid var(--primary);border-bottom:2px solid var(--primary);cursor:nwse-resize;opacity:0;touch-action:none}
.pu-mark:hover .pu-handle,.pu-mark:hover .pu-ctrl,.pu-mark:hover .pu-grip,.pu-mark:focus-within .pu-handle,.pu-mark:focus-within .pu-ctrl,.pu-mark:focus-within .pu-grip{opacity:1;pointer-events:auto}
@media (hover:none){.pu-handle,.pu-grip{opacity:.7}}
`;
