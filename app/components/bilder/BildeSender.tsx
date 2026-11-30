"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { openImageChannel } from "@/lib/imageChannel";
import { Sender } from "@/lib/imagePeer";
import { prepareImage } from "@/lib/imagePrep";
import { MAX_IMAGES, importKey, isKeyText, isSessionId, seal, toBase64Url } from "@/lib/imageTransfer";

/**
 * Phone side of the Bilder tab, opened from the QR code. Takes photos, strips
 * their metadata, encrypts them and sends them to the PC. Nothing is kept on
 * the phone by this page.
 */

type State = "starting" | "ready" | "nolink" | "loggedout" | "expired" | "error";
type Sent = { n: number; status: "sender" | "sendt" | "feil"; how?: string; msg?: string };

export default function BildeSender() {
  const [state, setState] = useState<State>("starting");
  const [error, setError] = useState("");
  const [direct, setDirect] = useState(false);
  const [sent, setSent] = useState<Sent[]>([]);
  const [busy, setBusy] = useState(false);
  const ctx = useRef<{ id: string; key: CryptoKey; sender: Sender; notify: () => void; close: () => void } | null>(null);
  const count = useRef(0);
  const linkRef = useRef<{ keyText: string; id: string | null } | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    // The key is after # and never reaches a server. Take it, then remove it
    // from the address bar and the browser history.
    linkRef.current ??= {
      keyText: window.location.hash.slice(1),
      id: new URLSearchParams(window.location.search).get("id")
    };
    const { keyText, id } = linkRef.current;
    window.history.replaceState(null, "", window.location.pathname);
    if (!isSessionId(id) || !isKeyText(keyText)) {
      setState("nolink");
      return;
    }

    (async () => {
      try {
        const supabase = createClient();
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) return setState("loggedout");
        const key = await importKey(keyText);
        const { data, error: err } = await supabase
          .from("image_transfers")
          .update({ claimed_at: new Date().toISOString() })
          .eq("id", id)
          .select("id")
          .maybeSingle();
        if (err || !data) return setState("expired");
        const ch = await openImageChannel(supabase, id);
        const sender = new Sender(ch.signal, setDirect);
        sender.start();
        if (cancelled) {
          sender.close();
          ch.close();
          return;
        }
        ctx.current = {
          id,
          key,
          sender,
          notify: () => ch.signal.send({ t: "stored", from: "phone" }),
          close: () => {
            sender.close();
            ch.close();
          }
        };
        setState("ready");
      } catch (e) {
        setState("error");
        setError(e instanceof Error ? e.message : "Noe gikk galt.");
      }
    })();
    return () => {
      cancelled = true;
      ctx.current?.close();
      ctx.current = null;
    };
  }, []);

  const sendFiles = async (files: FileList | null) => {
    const c = ctx.current;
    if (!c || !files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        if (count.current >= MAX_IMAGES) {
          setError(`Maks ${MAX_IMAGES} bilder per QR-kode. Skann en ny kode for flere.`);
          break;
        }
        const n = ++count.current;
        setSent((l) => [{ n, status: "sender" }, ...l]);
        const update = (u: Partial<Sent>) => setSent((l) => l.map((s) => (s.n === n ? { ...s, ...u } : s)));
        try {
          const plain = await prepareImage(file);
          const sealed = await seal(c.key, c.id, plain);
          plain.fill(0);
          const localId = toBase64Url(crypto.getRandomValues(new Uint8Array(9)));
          // Direct first (waiting briefly for the connection), then the stored path.
          if ((await c.sender.waitOpen(n === 1 ? 4000 : 500)) && (await c.sender.send(localId, sealed))) {
            update({ status: "sendt", how: "direkte" });
            continue;
          }
          const { error: err } = await createClient()
            .from("image_transfer_items")
            .insert({ transfer_id: c.id, iv: toBase64Url(sealed.iv), data: toBase64Url(sealed.data) });
          if (err) throw new Error(err.message.includes("Maks") ? `Maks ${MAX_IMAGES} bilder.` : "Økten er utløpt eller avsluttet.");
          c.notify();
          update({ status: "sendt", how: "via kryptert mellomlager" });
        } catch (e) {
          update({ status: "feil", msg: e instanceof Error ? e.message : "Feil" });
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="bs">
      <style>{CSS}</style>
      <h1>Send bilder til PC</h1>
      {state === "starting" && <p>Kobler til …</p>}
      {state === "nolink" && <p>Lenken mangler eller er ufullstendig. Skann QR-koden i fanen Bilder på PC-en.</p>}
      {state === "loggedout" && (
        <p>
          Du må være logget inn på telefonen. <a href="/login">Logg inn</a>, og skann QR-koden på nytt etterpå.
        </p>
      )}
      {state === "expired" && <p>QR-koden er utløpt eller allerede brukt. Lag en ny kode på PC-en.</p>}
      {state === "error" && <p className="bs-err">{error}</p>}
      {state === "ready" && (
        <>
          <p className="bs-muted">{direct ? "✓ Direkte forbindelse til PC-en." : "Koblet til PC-en."}</p>
          <p className="bs-tip">
            📏 Tips: Legg en linjal eller et målebånd ved siden av lesjonen, og ta bildet rett ovenfra. Da kan lesjonen
            måles på PC-en.
          </p>
          <div className="bs-buttons">
            <button type="button" className="bs-btn bs-primary" disabled={busy} onClick={() => cameraRef.current?.click()}>
              📷 Ta bilde
            </button>
            <button type="button" className="bs-btn" disabled={busy} onClick={() => galleryRef.current?.click()}>
              Velg fra bilder
            </button>
          </div>
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              void sendFiles(e.target.files).then(() => (e.target.value = ""));
            }}
          />
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void sendFiles(e.target.files).then(() => (e.target.value = ""));
            }}
          />
          {error && <p className="bs-err">{error}</p>}
          <ul className="bs-list">
            {sent.map((s) => (
              <li key={s.n}>
                Bilde {s.n}:{" "}
                {s.status === "sender" ? "sender …" : s.status === "sendt" ? `✓ sendt (${s.how})` : `✕ ${s.msg}`}
              </li>
            ))}
          </ul>
          <p className="bs-muted bs-small">
            Bildene krypteres på telefonen, og GPS og annen informasjon fjernes før de sendes. Bilder du tar med
            «Ta bilde» lagres vanligvis ikke i telefonens bildegalleri, men sjekk galleriet på Android.
          </p>
        </>
      )}
    </main>
  );
}

const CSS = `
.bs{max-width:520px;margin:0 auto;padding:20px 16px}
.bs h1{font-size:24px;margin:8px 0 12px}
.bs-muted{color:var(--muted)}
.bs-small{font-size:13px}
.bs-tip{background:#fef9c3;color:#713f12;border-radius:10px;padding:10px 12px;font-size:15px}
.bs-err{color:#b91c1c}
.bs-buttons{display:flex;flex-direction:column;gap:12px;margin:18px 0}
.bs-btn{border:1px solid var(--border,#d6c9b6);background:var(--card,#fff);border-radius:14px;padding:16px;font:inherit;font-size:18px;cursor:pointer;color:inherit}
.bs-primary{background:var(--primary);color:#fff;border-color:var(--primary);font-weight:600}
.bs-btn:disabled{opacity:.6}
.bs-list{list-style:none;padding:0;margin:0 0 16px;font-size:15px}
.bs-list li{padding:6px 0;border-bottom:1px solid var(--border,#eee)}
`;
