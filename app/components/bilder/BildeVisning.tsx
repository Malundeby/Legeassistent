"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type Calibration,
  type Line,
  type Pt,
  type View,
  clampPt,
  dist,
  fitView,
  formatLength,
  mmPerPx,
  parseMm,
  toImage,
  zoomAt
} from "@/lib/measure";

/**
 * Full-screen viewer for one received photo: zoom (wheel, buttons, keys, pinch)
 * and pan, and a ruler. Draw a line over something of known length (a ruler or
 * measuring tape in the photo) to calibrate; after that every line shows its
 * length in mm or cm. Measurements are drawn into the picture on Kopier and
 * Last ned. Everything stays in memory.
 */

export type Marks = { lines: Line[]; cal: Calibration | null };
type Tool = "flytt" | "linjal" | "kalibrer";

const COLOR = "#facc15";
const CAL_COLOR = "#38bdf8";
let seq = 1;
const newId = () => `l${seq++}`;

export default function BildeVisning({
  src,
  marks,
  onMarks,
  onCopy,
  onDownload,
  onClose
}: {
  src: string;
  marks: Marks;
  onMarks: (m: Marks) => void;
  onCopy: () => Promise<boolean>;
  onDownload: () => void;
  onClose: () => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>({ s: 1, tx: 0, ty: 0 });
  const [tool, setTool] = useState<Tool>(marks.cal ? "linjal" : "kalibrer");
  const [draft, setDraft] = useState<Line | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [flash, setFlash] = useState("");
  const [calInput, setCalInput] = useState<{ line: Line; text: string } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const marksRef = useRef(marks);
  marksRef.current = marks;

  const per = mmPerPx(marks.cal);

  const fit = useCallback(() => {
    const el = stageRef.current;
    if (!el || !size) return;
    setView(fitView(size.w, size.h, el.clientWidth, el.clientHeight));
  }, [size]);

  useLayoutEffect(() => {
    fit();
  }, [fit]);

  useEffect(() => {
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [fit]);

  const zoomBy = useCallback((factor: number, cx?: number, cy?: number) => {
    const el = stageRef.current;
    if (!el) return;
    setView((v) => zoomAt(v, factor, cx ?? el.clientWidth / 2, cy ?? el.clientHeight / 2));
  }, []);

  const actualSize = () => {
    const el = stageRef.current;
    if (!el) return;
    setView((v) => zoomAt(v, 1 / v.s, el.clientWidth / 2, el.clientHeight / 2));
  };

  // Wheel zoom (non-passive, so the page does not scroll).
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomBy(factor, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  const removeLine = useCallback(
    (id: string) => {
      const m = marksRef.current;
      if (m.cal?.line.id === id) onMarks({ ...m, cal: null });
      else onMarks({ ...m, lines: m.lines.filter((l) => l.id !== id) });
      setSelected(null);
    },
    [onMarks]
  );

  // Keys: Esc closes, +/- zoom, 0 fits, Delete removes the selected line.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") zoomBy(1.25);
      else if (e.key === "-") zoomBy(0.8);
      else if (e.key === "0") fit();
      else if ((e.key === "Delete" || e.key === "Backspace") && selected) removeLine(selected);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, zoomBy, fit, selected, removeLine]);

  // Pointer handling: pan, draw lines, drag line ends, pinch zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: "pan"; x: number; y: number; v: View }
    | { kind: "draw"; line: Line; cal: boolean }
    | { kind: "end"; id: string; end: "a" | "b" }
    | { kind: "pinch"; d: number; v: View; cx: number; cy: number }
    | null
  >(null);

  const local = (e: React.PointerEvent | PointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const imgPt = (p: { x: number; y: number }): Pt => (size ? clampPt(toImage(viewRef.current, p.x, p.y), size.w, size.h) : toImage(viewRef.current, p.x, p.y));

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!size || calInput) return;
    stageRef.current?.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      setDraft(null);
      gesture.current = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), v: viewRef.current, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    const handle = (e.target as Element).closest("[data-end]") as HTMLElement | null;
    if (handle) {
      gesture.current = { kind: "end", id: handle.dataset.line!, end: handle.dataset.end as "a" | "b" };
      setSelected(handle.dataset.line!);
      return;
    }
    const hit = (e.target as Element).closest("[data-line]") as HTMLElement | null;
    if (hit && tool !== "kalibrer") {
      setSelected(hit.dataset.line!);
      gesture.current = { kind: "pan", x: p.x, y: p.y, v: viewRef.current };
      return;
    }
    setSelected(null);
    if (tool === "flytt" || e.button === 1) {
      gesture.current = { kind: "pan", x: p.x, y: p.y, v: viewRef.current };
      return;
    }
    const start = imgPt(p);
    const line = { id: newId(), a: start, b: start };
    gesture.current = { kind: "draw", line, cal: tool === "kalibrer" };
    setDraft(line);
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const z = zoomAt(g.v, d / g.d, g.cx, g.cy);
      setView({ ...z, tx: z.tx + cx - g.cx, ty: z.ty + cy - g.cy });
    } else if (g.kind === "pan") {
      setView({ ...g.v, tx: g.v.tx + p.x - g.x, ty: g.v.ty + p.y - g.y });
    } else if (g.kind === "draw") {
      const line = { ...g.line, b: imgPt(p) };
      g.line = line;
      setDraft(line);
    } else if (g.kind === "end") {
      const m = marksRef.current;
      const move = (l: Line) => (l.id === g.id ? { ...l, [g.end]: imgPt(p) } : l);
      if (m.cal?.line.id === g.id) onMarks({ ...m, cal: { ...m.cal, line: move(m.cal.line) } });
      else onMarks({ ...m, lines: m.lines.map(move) });
    }
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g?.kind === "pinch") {
      gesture.current = null;
      return;
    }
    gesture.current = null;
    if (g?.kind !== "draw") return;
    setDraft(null);
    // Ignore taps: a line must be at least 8 screen pixels long.
    if (dist(g.line.a, g.line.b) * viewRef.current.s < 8) return;
    if (g.cal) {
      setCalInput({ line: g.line, text: marks.cal ? String(marks.cal.mm).replace(".", ",") : "10" });
    } else {
      onMarks({ ...marksRef.current, lines: [...marksRef.current.lines, g.line] });
      setSelected(g.line.id);
    }
  };

  const confirmCal = () => {
    if (!calInput) return;
    const mm = parseMm(calInput.text);
    if (!mm) return;
    onMarks({ ...marksRef.current, cal: { line: calInput.line, mm } });
    setCalInput(null);
    setTool("linjal");
  };

  // Sizes of on-screen marks, kept constant whatever the zoom.
  const u = 1 / view.s;
  const all: { line: Line; cal: boolean }[] = [
    ...(marks.cal ? [{ line: marks.cal.line, cal: true }] : []),
    ...marks.lines.map((line) => ({ line, cal: false })),
    ...(draft ? [{ line: draft, cal: tool === "kalibrer" }] : [])
  ];

  const centre = centreOf(all.map((i) => i.line));
  const items = all.map(({ line, cal }) => ({
    line,
    cal,
    color: cal ? CAL_COLOR : COLOR,
    isSel: selected === line.id,
    label: cal
      ? marks.cal && line.id === marks.cal.line.id
        ? `${formatLength(dist(line.a, line.b), per)} (referanse)`
        : "referanse"
      : formatLength(dist(line.a, line.b), per)
  }));

  return (
    <div className="bv" role="dialog" aria-label="Bildevisning">
      <style>{CSS}</style>
      <div className="bv-bar">
        <div className="bv-group" role="group" aria-label="Verktøy">
          <button type="button" className={`bv-btn${tool === "flytt" ? " on" : ""}`} onClick={() => setTool("flytt")} title="Dra for å flytte bildet">
            ✋ Flytt
          </button>
          <button
            type="button"
            className={`bv-btn${tool === "kalibrer" ? " on" : ""}`}
            onClick={() => setTool("kalibrer")}
            title="Trekk en strek over noe med kjent lengde, for eksempel en linjal i bildet"
          >
            ⇹ Kalibrer
          </button>
          <button
            type="button"
            className={`bv-btn${tool === "linjal" ? " on" : ""}`}
            onClick={() => setTool("linjal")}
            title="Trekk en strek for å måle"
          >
            📏 Linjal
          </button>
          {selected && (
            <button type="button" className="bv-btn" onClick={() => removeLine(selected)} title="Slett valgt strek (Delete)">
              🗑 Slett strek
            </button>
          )}
          {(marks.lines.length > 0 || marks.cal) && (
            <button type="button" className="bv-btn" onClick={() => onMarks({ lines: [], cal: null })}>
              Fjern alle mål
            </button>
          )}
        </div>
        <div className="bv-group" role="group" aria-label="Zoom">
          <button type="button" className="bv-btn" onClick={() => zoomBy(0.8)} aria-label="Zoom ut">
            −
          </button>
          <span className="bv-zoom">{Math.round(view.s * 100)} %</span>
          <button type="button" className="bv-btn" onClick={() => zoomBy(1.25)} aria-label="Zoom inn">
            +
          </button>
          <button type="button" className="bv-btn" onClick={fit}>
            Tilpass
          </button>
          <button type="button" className="bv-btn" onClick={actualSize}>
            100 %
          </button>
        </div>
        <div className="bv-group">
          <button type="button" className="bv-btn bv-primary" onClick={async () => {
              const ok = await onCopy();
              setFlash(ok ? "Kopiert. Lim inn i journalen med Ctrl+V." : "Kunne ikke kopiere. Bruk Last ned.");
              setTimeout(() => setFlash(""), 3000);
            }}
            title="Kopier med målene tegnet inn"
          >
            Kopier
          </button>
          <button type="button" className="bv-btn" onClick={onDownload}>
            Last ned
          </button>
          <button type="button" className="bv-btn" onClick={onClose} aria-label="Lukk (Esc)">
            ✕
          </button>
        </div>
      </div>

      <div className="bv-hint">
        {flash ? <strong className="bv-flash">{flash}</strong> : calInput
          ? "Skriv inn hvor lang streken er i virkeligheten."
          : tool === "kalibrer"
            ? "Trekk en strek over noe med kjent lengde i bildet, for eksempel 1 cm på en linjal."
            : tool === "linjal"
              ? per
                ? `Trekk streker for å måle. Kalibrert: ${formatLength(dist(marks.cal!.line.a, marks.cal!.line.b), per)} = referansen.`
                : "Ikke kalibrert, så lengdene vises i piksler. Bruk Kalibrer først for å få mm."
              : "Dra for å flytte. Hjul, knapper eller to fingre for å zoome."}
      </div>

      <div
        ref={stageRef}
        className={`bv-stage bv-tool-${tool}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div
          className="bv-canvas"
          style={{
            width: size?.w,
            height: size?.h,
            transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})`
          }}
        >
          <img
            src={src}
            alt="Bilde"
            draggable={false}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {size && (
            <svg className="bv-svg" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
              {items.map(({ line, cal, color, isSel }) => (
                <g key={line.id} data-line={line.id}>
                  <line x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} stroke="#000" strokeOpacity={0.45} strokeWidth={3.5 * u} />
                  <line
                    x1={line.a.x}
                    y1={line.a.y}
                    x2={line.b.x}
                    y2={line.b.y}
                    stroke={color}
                    strokeWidth={(isSel ? 2.5 : 1.5) * u}
                    strokeDasharray={cal ? `${6 * u} ${4 * u}` : undefined}
                  />
                  <line x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} stroke="transparent" strokeWidth={16 * u} />
                  {[line.a, line.b].map((p, i) => {
                    const { nx, ny } = normal(line);
                    return <line key={i} x1={p.x - nx * 7 * u} y1={p.y - ny * 7 * u} x2={p.x + nx * 7 * u} y2={p.y + ny * 7 * u} stroke={color} strokeWidth={1.5 * u} />;
                  })}
                </g>
              ))}
              {/* Labels after all lines, beside their own line, so no line runs through the text. */}
              {items.map(({ line, color, label }) => {
                const w = label.length * 7.8 + 12;
                const at = labelPos(line, w, 22, u, centre, size.w, size.h);
                return (
                  <g key={`t${line.id}`} data-line={line.id} transform={`translate(${at.x}, ${at.y}) scale(${u})`}>
                    <rect x={-w / 2} y={-11} width={w} height={22} rx={6} fill="rgba(0,0,0,.78)" />
                    <text x={0} y={5} textAnchor="middle" fontSize={14} fontWeight={600} fill={color} fontFamily="system-ui, sans-serif">
                      {label}
                    </text>
                  </g>
                );
              })}
              {items.map(({ line, cal, color, isSel }) =>
                isSel && line !== draft
                  ? (["a", "b"] as const).map((end) => (
                      <circle
                        key={`${line.id}${end}`}
                        data-line={line.id}
                        data-end={end}
                        cx={line[end].x}
                        cy={line[end].y}
                        r={7 * u}
                        fill="#fff"
                        stroke={color}
                        strokeWidth={2 * u}
                        className="bv-handle"
                      />
                    ))
                  : null
              )}
            </svg>
          )}
        </div>

        {calInput && (
          <form
            className="bv-cal"
            onPointerDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              confirmCal();
            }}
          >
            <label>
              Streken er
              <input autoFocus inputMode="decimal" value={calInput.text} onChange={(e) => setCalInput({ ...calInput, text: e.target.value })} aria-label="Lengde i millimeter" />
              mm
            </label>
            <button type="submit" className="bv-btn bv-primary" disabled={!parseMm(calInput.text)}>
              OK
            </button>
            <button type="button" className="bv-btn" onClick={() => setCalInput(null)}>
              Avbryt
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/** Unit vector at right angles to the line, pointing up (or left for vertical lines). */
function normal(line: Line) {
  const len = dist(line.a, line.b);
  if (!len) return { nx: 0, ny: -1 };
  let nx = -(line.b.y - line.a.y) / len;
  let ny = (line.b.x - line.a.x) / len;
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { nx, ny };
}

/** Middle of all measurement lines: roughly where the lesion is. */
function centreOf(lines: Line[]): Pt | null {
  if (!lines.length) return null;
  let x = 0;
  let y = 0;
  for (const l of lines) {
    x += l.a.x + l.b.x;
    y += l.a.y + l.b.y;
  }
  return { x: x / (lines.length * 2), y: y / (lines.length * 2) };
}

/**
 * Centre of a label of w by h (label units, scaled by u): just past the end of
 * its line that lies furthest from the lesion, so the text never covers what is
 * measured. Kept inside the picture.
 */
function labelPos(line: Line, w: number, h: number, u: number, centre: Pt | null, W: number, H: number): Pt {
  const len = dist(line.a, line.b);
  const c = centre ?? { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 };
  const end = dist(line.a, c) > dist(line.b, c) ? line.a : line.b;
  const other = end === line.a ? line.b : line.a;
  const dx = len ? (end.x - other.x) / len : 1;
  const dy = len ? (end.y - other.y) / len : 0;
  const d = (Math.abs(dx) * w) / 2 + (Math.abs(dy) * h) / 2 + 10;
  const hw = (w / 2) * u;
  const hh = (h / 2) * u;
  return {
    x: Math.max(hw, Math.min(W - hw, end.x + dx * d * u)),
    y: Math.max(hh, Math.min(H - hh, end.y + dy * d * u))
  };
}

/**
 * Draws the photo with its measurements at full resolution, for copying and
 * downloading. Line widths and labels scale with the picture's size.
 */
export async function renderWithMarks(blob: Blob, marks: Marks): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext("2d")!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const per = mmPerPx(marks.cal);
  const u = Math.max(1, Math.max(c.width, c.height) / 900);
  const drawLine = (line: Line, color: string, dashed: boolean) => {
    const { nx, ny } = normal(line);
    g.lineCap = "round";
    g.setLineDash([]);
    g.strokeStyle = "rgba(0,0,0,.45)";
    g.lineWidth = 3.5 * u;
    g.beginPath();
    g.moveTo(line.a.x, line.a.y);
    g.lineTo(line.b.x, line.b.y);
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = 1.5 * u;
    g.setLineDash(dashed ? [6 * u, 4 * u] : []);
    g.beginPath();
    g.moveTo(line.a.x, line.a.y);
    g.lineTo(line.b.x, line.b.y);
    g.stroke();
    g.setLineDash([]);
    for (const p of [line.a, line.b]) {
      g.beginPath();
      g.moveTo(p.x - nx * 7 * u, p.y - ny * 7 * u);
      g.lineTo(p.x + nx * 7 * u, p.y + ny * 7 * u);
      g.stroke();
    }
  };
  const drawLabel = (line: Line, color: string, label: string) => {
    g.font = `600 ${14 * u}px system-ui, sans-serif`;
    const w = g.measureText(label).width / u + 12;
    const at = labelPos(line, w, 22, u, centre, c.width, c.height);
    g.fillStyle = "rgba(0,0,0,.78)";
    g.beginPath();
    g.roundRect(at.x - (w / 2) * u, at.y - 11 * u, w * u, 22 * u, 6 * u);
    g.fill();
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, at.x, at.y + 0.5 * u);
  };
  const list: [Line, string, string, boolean][] = [
    ...(marks.cal
      ? [[marks.cal.line, CAL_COLOR, `${formatLength(dist(marks.cal.line.a, marks.cal.line.b), per)} (referanse)`, true] as [Line, string, string, boolean]]
      : []),
    ...marks.lines.map((l) => [l, COLOR, formatLength(dist(l.a, l.b), per), false] as [Line, string, string, boolean])
  ];
  const centre = centreOf(list.map(([l]) => l));
  for (const [l, color, , dashed] of list) drawLine(l, color, dashed);
  for (const [l, color, label] of list) drawLabel(l, color, label);
  return c;
}

const CSS = `
.bv{position:fixed;inset:0;z-index:1000;background:#111;color:#eee;display:flex;flex-direction:column}
.bv-bar{display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:space-between;align-items:center;padding:10px 12px;background:#1c1c1c;border-bottom:1px solid #333}
.bv-group{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.bv-btn{border:1px solid #444;background:#262626;color:#eee;border-radius:999px;padding:6px 12px;font:inherit;font-size:14px;cursor:pointer}
.bv-btn:hover{background:#333}
.bv-btn.on{background:#facc15;color:#111;border-color:#facc15}
.bv-btn:disabled{opacity:.5;cursor:default}
.bv-primary{background:var(--primary,#b45309);border-color:var(--primary,#b45309);color:#fff}
.bv-zoom{min-width:52px;text-align:center;font-size:13px;color:#bbb}
.bv-hint{padding:6px 12px;font-size:13px;color:#bbb;background:#181818}
.bv-stage{position:relative;flex:1;overflow:hidden;touch-action:none;user-select:none;cursor:crosshair}
.bv-tool-flytt{cursor:grab}
.bv-tool-flytt:active{cursor:grabbing}
.bv-canvas{position:absolute;left:0;top:0;transform-origin:0 0}
.bv-canvas img{display:block;width:100%;height:100%;image-rendering:auto;pointer-events:none}
.bv-svg{position:absolute;left:0;top:0;overflow:visible}
.bv-handle{cursor:move}
.bv-flash{color:#86efac}
.bv-cal{position:absolute;left:50%;top:16px;transform:translateX(-50%);background:#222;border:1px solid #444;border-radius:12px;padding:10px 12px;display:flex;gap:8px;align-items:center;box-shadow:0 8px 24px rgba(0,0,0,.5)}
.bv-cal label{display:flex;gap:6px;align-items:center}
.bv-cal input{width:80px;padding:6px 8px;border-radius:8px;border:1px solid #555;background:#111;color:#fff;font:inherit;font-size:16px}
`;
