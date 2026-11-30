"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/client";
import { openImageChannel } from "@/lib/imageChannel";
import BildeVisning, { type Marks, renderWithMarks } from "@/app/components/bilder/BildeVisning";
import { Receiver } from "@/lib/imagePeer";
import {
  IDLE_MINUTES,
  QR_MINUTES,
  SESSION_MINUTES,
  fromBase64Url,
  importKey,
  newKeyText,
  open,
  sendLink,
  type Sealed
} from "@/lib/imageTransfer";

/**
 * Bilder tab (PC): shows a QR code; photos taken on the phone appear here,
 * ready to copy into the journal. Images live only in this page's memory.
 */

type Img = { id: string; url: string; blob: Blob; at: Date; via: "direkte" | "kryptert mellomlager"; marks: Marks };
const NO_MARKS: Marks = { lines: [], cal: null };
type Phase = "start" | "loading" | "waiting" | "paired" | "expired" | "closed" | "loggedout" | "error";

const POLL_MS = 4000;

export default function BildeMottak({ active = true }: { active?: boolean }) {
  const [phase, setPhase] = useState<Phase>("start");
  const [error, setError] = useState("");
  const [qr, setQr] = useState("");
  const [link, setLink] = useState("");
  const [images, setImages] = useState<Img[]>([]);
  const [direct, setDirect] = useState(false);
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now());
  const [viewing, setViewing] = useState<string | null>(null);

  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const sessionRef = useRef<{ id: string; key: CryptoKey; createdAt: number } | null>(null);
  const cleanupRef = useRef<() => void>(() => {});
  const fetchingRef = useRef(false);
  const directCountRef = useRef(0);
  const lastUseRef = useRef(Date.now());
  const imagesRef = useRef<Img[]>([]);
  imagesRef.current = images;

  const sb = () => (supabaseRef.current ??= createClient());

  const addImage = useCallback(async (sealed: Sealed, via: Img["via"], id: string) => {
    const s = sessionRef.current;
    if (!s) return;
    const plain = await open(s.key, s.id, sealed);
    const blob = new Blob([plain as BlobPart], { type: "image/jpeg" });
    const url = URL.createObjectURL(blob);
    lastUseRef.current = Date.now();
    setImages((list) => (list.some((i) => i.id === id) ? list : [{ id, url, blob, at: new Date(), via, marks: NO_MARKS }, ...list]));
  }, []);

  /** Encrypted images waiting in the database: fetch, decrypt, delete at once. */
  const fetchStored = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const { data: t } = await sb()
        .from("image_transfers")
        .select("claimed_at, closed_at, expires_at")
        .eq("id", s.id)
        .maybeSingle();
      if (sessionRef.current?.id !== s.id) return;
      if (!t || t.closed_at) return;
      if (t.claimed_at) setPhase((p) => (p === "waiting" ? "paired" : p));
      const { data: rows } = await sb().from("image_transfer_items").select("id, iv, data").eq("transfer_id", s.id);
      for (const r of rows ?? []) {
        try {
          await addImage({ iv: fromBase64Url(r.iv), data: fromBase64Url(r.data) }, "kryptert mellomlager", r.id);
        } catch {
          setNotice("Et bilde kunne ikke åpnes og ble forkastet.");
        }
        await sb().from("image_transfer_items").delete().eq("id", r.id);
      }
    } finally {
      fetchingRef.current = false;
    }
  }, [addImage]);

  const stopSession = useCallback(async (closeInDb: boolean) => {
    cleanupRef.current();
    cleanupRef.current = () => {};
    const s = sessionRef.current;
    sessionRef.current = null;
    setDirect(false);
    if (s && closeInDb) {
      // Closing makes the clean-up job delete anything still waiting.
      await sb().from("image_transfer_items").delete().eq("transfer_id", s.id);
      await sb().from("image_transfers").update({ closed_at: new Date().toISOString() }).eq("id", s.id);
    }
  }, []);

  const startSession = useCallback(async () => {
    await stopSession(true);
    setPhase("loading");
    setError("");
    setNotice("");
    try {
      const { data: auth } = await sb().auth.getUser();
      if (!auth.user) {
        setPhase("loggedout");
        return;
      }
      const { data, error: err } = await sb().from("image_transfers").insert({}).select("id, created_at").single();
      if (err || !data) throw new Error(err?.message?.includes("For mange") ? "For mange overføringer siste time. Vent litt." : "Kunne ikke starte overføringen.");
      const keyText = newKeyText();
      const key = await importKey(keyText);
      const id: string = data.id;
      sessionRef.current = { id, key, createdAt: Date.now() };
      directCountRef.current = 0;
      const href = sendLink(window.location.origin, id, keyText);
      setLink(href);
      setQr(await QRCode.toString(href, { type: "svg", errorCorrectionLevel: "M", margin: 1 }));

      const ch = await openImageChannel(sb(), id);
      const receiver = new Receiver(
        ch.signal,
        async (header, sealed) => {
          await addImage(sealed, "direkte", header.id);
          directCountRef.current += 1;
          setPhase((p) => (p === "waiting" ? "paired" : p));
          void sb().from("image_transfers").update({ direct_count: directCountRef.current }).eq("id", id);
        },
        (ok) => {
          setDirect(ok);
          if (ok) setPhase((p) => (p === "waiting" ? "paired" : p));
        }
      );
      const offStored = ch.signal.on((m) => {
        if (m?.t === "stored") void fetchStored();
      });
      const poll = setInterval(() => void fetchStored(), POLL_MS);
      cleanupRef.current = () => {
        clearInterval(poll);
        offStored();
        receiver.close();
        ch.close();
      };
      setPhase("waiting");
    } catch (e) {
      setPhase("error");
      setError(e instanceof Error ? e.message : "Noe gikk galt.");
    }
  }, [addImage, fetchStored, stopSession]);

  const clearImages = useCallback(() => {
    imagesRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    setImages([]);
  }, []);

  const finish = useCallback(async () => {
    clearImages();
    setQr("");
    setLink("");
    await stopSession(true);
    setPhase("closed");
  }, [clearImages, stopSession]);

  // Start when the tab is first shown.
  const started = useRef(false);
  useEffect(() => {
    if (!active || started.current) return;
    started.current = true;
    void startSession();
  }, [active, startSession]);

  // Clock for the countdown, expiry and the idle timer.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    const touch = () => (lastUseRef.current = Date.now());
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => {
      clearInterval(t);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, []);

  useEffect(() => {
    const s = sessionRef.current;
    if (s && (phase === "waiting" || phase === "paired")) {
      const age = now - s.createdAt;
      if ((phase === "waiting" && age > QR_MINUTES * 60_000) || age > SESSION_MINUTES * 60_000) {
        setQr("");
        void stopSession(true);
        setPhase("expired");
      }
    }
    if (imagesRef.current.length && now - lastUseRef.current > IDLE_MINUTES * 60_000) {
      clearImages();
      setNotice(`Bildene ble fjernet etter ${IDLE_MINUTES} minutter uten bruk.`);
    }
  }, [now, phase, stopSession, clearImages]);

  // Leaving the page: close the session (best effort; the clean-up job covers the rest).
  useEffect(() => {
    const leave = () => {
      const s = sessionRef.current;
      if (s) void sb().from("image_transfers").update({ closed_at: new Date().toISOString() }).eq("id", s.id);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
      cleanupRef.current();
      imagesRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    };
  }, []);

  const copy = async (img: Img): Promise<boolean> => {
    lastUseRef.current = Date.now();
    try {
      // Browsers only accept PNG on the clipboard. Measurements are drawn in.
      const png = await canvasBlob(await renderWithMarks(img.blob, img.marks), "image/png");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setNotice("Kopiert. Lim inn i journalen med Ctrl+V.");
      return true;
    } catch {
      setNotice("Kunne ikke kopiere. Bruk Last ned i stedet.");
      return false;
    }
  };

  const download = async (img: Img, n: number) => {
    lastUseRef.current = Date.now();
    const hasMarks = img.marks.lines.length > 0 || img.marks.cal;
    const url = hasMarks
      ? URL.createObjectURL(await canvasBlob(await renderWithMarks(img.blob, img.marks), "image/jpeg", 0.92))
      : img.url;
    const a = document.createElement("a");
    a.href = url;
    const hhmm = img.at.toTimeString().slice(0, 5).replace(":", "");
    a.download = `bilde-${hhmm}-${n}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (url !== img.url) setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  const setMarks = (id: string, marks: Marks) => {
    lastUseRef.current = Date.now();
    setImages((l) => l.map((i) => (i.id === id ? { ...i, marks } : i)));
  };

  const discard = (img: Img) => {
    URL.revokeObjectURL(img.url);
    setImages((l) => l.filter((i) => i.id !== img.id));
  };

  const endAll = async () => {
    await sb().from("image_transfers").update({ closed_at: new Date().toISOString() }).is("closed_at", null);
    await finish();
    setNotice("Alle aktive overføringer er avsluttet.");
  };

  const viewed = images.find((i) => i.id === viewing) ?? null;
  const s = sessionRef.current;
  const left = s ? Math.max(0, (phase === "waiting" ? QR_MINUTES : SESSION_MINUTES) * 60_000 - (now - s.createdAt)) : 0;
  const mmss = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;

  return (
    <div className="bm">
      <style>{CSS}</style>
      <div className="bm-head">
        <div>
          <h2>Bilder fra telefon</h2>
          <p className="bm-muted">
            Skann koden med telefonen og ta bilder. De dukker opp her, klare til å kopieres inn i journalen.
          </p>
          <p className="bm-tip">
            📏 Tips: Legg en linjal eller et målebånd ved siden av lesjonen når du tar bildet. Da kan du måle størrelsen
            i bildet etterpå med Zoom og mål.
          </p>
        </div>
      </div>

      <div className="bm-grid">
        <section className="bm-card bm-qr">
          {phase === "loading" && <p>Lager QR-kode …</p>}
          {phase === "loggedout" && (
            <p>
              <a href="/login">Logg inn</a> for å bruke bildeoverføring.
            </p>
          )}
          {(phase === "waiting" || phase === "paired") && qr && (
            <>
              {phase === "waiting" ? (
                <>
                  <div className="bm-code" dangerouslySetInnerHTML={{ __html: qr }} />
                  <p className="bm-muted">
                    Skann med kameraet på telefonen. Gjelder én gang, i {mmss}.
                  </p>
                  <details className="bm-muted">
                    <summary>Kan ikke skanne?</summary>
                    <p style={{ wordBreak: "break-all" }}>Åpne denne lenken på telefonen: {link}</p>
                  </details>
                </>
              ) : (
                <>
                  <p className="bm-ok">✓ Telefonen er koblet til</p>
                  <p className="bm-muted">
                    {direct ? "Direkte forbindelse." : "Via kryptert mellomlager."} Økten varer i {mmss}.
                  </p>
                </>
              )}
              <p style={{ marginBottom: 0 }}>
                <button type="button" className="bm-btn" onClick={() => void finish()}>
                  Avslutt
                </button>
              </p>
            </>
          )}
          {(phase === "expired" || phase === "closed" || phase === "error" || phase === "start") && (
            <>
              <p>
                {phase === "expired"
                  ? "Økten er utløpt."
                  : phase === "closed"
                    ? "Overføringen er avsluttet."
                    : phase === "error"
                      ? error
                      : ""}
              </p>
              <button type="button" className="bm-btn bm-primary" onClick={() => void startSession()}>
                Ny QR-kode
              </button>
            </>
          )}
        </section>

        <section className="bm-card bm-images">
          {notice && (
            <p className="bm-notice" role="status">
              {notice}
            </p>
          )}
          {images.length === 0 ? (
            <p className="bm-muted">Ingen bilder ennå.</p>
          ) : (
            <>
              <div className="bm-row">
                <span className="bm-muted">
                  {images.length} {images.length === 1 ? "bilde" : "bilder"}
                </span>
                <button type="button" className="bm-btn" onClick={clearImages}>
                  Tøm alle
                </button>
              </div>
              <ul className="bm-list">
                {images.map((img, i) => (
                  <li key={img.id}>
                    <button type="button" className="bm-thumb" onClick={() => setViewing(img.id)} title="Åpne med zoom og linjal">
                      <img src={img.url} alt={`Bilde ${images.length - i}`} />
                      {(img.marks.lines.length > 0 || img.marks.cal) && <span className="bm-badge">📏 {img.marks.lines.length}</span>}
                    </button>
                    <div className="bm-actions">
                      <button type="button" className="bm-btn bm-primary" onClick={() => void copy(img)}>
                        Kopier
                      </button>
                      <button type="button" className="bm-btn" onClick={() => setViewing(img.id)}>
                        Zoom og mål
                      </button>
                      <button type="button" className="bm-btn" onClick={() => void download(img, images.length - i)}>
                        Last ned
                      </button>
                      <button type="button" className="bm-btn" onClick={() => discard(img)}>
                        Forkast
                      </button>
                    </div>
                    <span className="bm-muted bm-small">
                      {img.at.toTimeString().slice(0, 5)} · {img.via}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <p className="bm-muted bm-small">
        Bildene krypteres på telefonen med en nøkkel som bare finnes i QR-koden. De går direkte til denne
        siden, eller ligger kryptert hos oss i høyst 10 minutter hvis direkte forbindelse ikke går. Ingenting
        lagres i nettleseren, og bildene forsvinner når du lukker siden eller etter {IDLE_MINUTES} minutter
        uten bruk. GPS og annen informasjon fjernes fra bildene.{" "}
        <button type="button" className="bm-link" onClick={() => void endAll()}>
          Avslutt alle økter
        </button>
      </p>
      {viewed && (
        <BildeVisning
          key={viewed.id}
          src={viewed.url}
          marks={viewed.marks}
          onMarks={(m) => setMarks(viewed.id, m)}
          onCopy={() => copy(viewed)}
          onDownload={() => void download(viewed, images.length - images.indexOf(viewed))}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

async function canvasBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
  c.width = c.height = 0;
  if (!blob) throw new Error("Bilde");
  return blob;
}

const CSS = `
.bm{margin-top:20px}
.bm h2{margin:0 0 6px;font-size:24px;font-weight:700;color:var(--heading)}
.bm-muted{color:var(--muted)}
.bm-small{font-size:13px}
.bm-grid{display:grid;grid-template-columns:minmax(240px,320px) 1fr;gap:16px;margin:16px 0}
@media (max-width:760px){.bm-grid{grid-template-columns:1fr}}
.bm-card{background:var(--card,#fff);border:1px solid var(--border,#e5dccf);border-radius:16px;padding:18px}
.bm-qr{text-align:center}
.bm-code svg{width:100%;max-width:260px;height:auto;background:#fff;border-radius:8px}
.bm-ok{font-weight:600;color:#15803d;font-size:16px}
.bm-btn{border:1px solid var(--border,#d6c9b6);background:var(--card,#fff);border-radius:999px;padding:6px 14px;font:inherit;font-size:14px;cursor:pointer;color:inherit}
.bm-btn:hover{filter:brightness(.97)}
.bm-primary{background:var(--primary);color:#fff;border-color:var(--primary)}
.bm-link{background:none;border:0;padding:0;font:inherit;color:var(--primary-dark);text-decoration:underline;cursor:pointer}
.bm-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.bm-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.bm-list li{display:flex;flex-direction:column;gap:6px}
.bm-thumb{position:relative;display:block;padding:0;border:0;background:none;cursor:zoom-in}
.bm-list img{width:100%;height:180px;object-fit:contain;background:#f4efe7;border-radius:10px;display:block}
.bm-badge{position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.7);color:#facc15;border-radius:999px;padding:2px 8px;font-size:12px}
.bm-actions{display:flex;gap:6px;flex-wrap:wrap}
.bm-tip{background:#fef9c3;color:#713f12;border-radius:10px;padding:8px 12px;margin:8px 0 0;font-size:14px}
.bm-notice{background:#ecfdf5;border-radius:8px;padding:6px 10px;margin-top:0}
`;
