"use client";

import { useState } from "react";
import type { ScoredItem } from "@/lib/newsScore";

export interface PickRow {
  link: string;
  title: string;
  source: string;
  status: "publisert" | "avvist";
  note: string | null;
  score: number;
  category: string | null;
  decided_at: string;
}

type Decision = "publisert" | "avvist";

async function post(payload: Record<string, unknown>): Promise<string | null> {
  const res = await fetch("/api/admin/nyheter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (res.ok) return null;
  return (await res.json().catch(() => ({}))).error ?? "Kunne ikke lagre";
}

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("nb-NO", { day: "numeric", month: "short" }) : "uten dato";

function scoreColor(score: number, at: number) {
  if (score >= at + 10) return "#1f7a4d";
  if (score >= at) return "#5f7f2a";
  if (score >= at - 15) return "#a06a12";
  return "#8a7a6a";
}

const chip: React.CSSProperties = {
  fontSize: 12,
  padding: "2px 8px",
  borderRadius: 999,
  background: "var(--surface-2)",
  border: "1px solid var(--border-soft)"
};

function SuggestionCard({
  item,
  suggestAt,
  onDone
}: {
  item: ScoredItem;
  suggestAt: number;
  onDone: (link: string, d: Decision, note: string) => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function decide(d: Decision) {
    setBusy(true);
    setErr(null);
    const e = await post({
      action: d === "publisert" ? "publish" : "reject",
      link: item.link,
      title: item.title,
      summary: item.summary,
      source: item.source,
      date: item.date,
      score: item.score,
      category: item.category,
      reasons: item.reasons,
      note
    });
    setBusy(false);
    if (e) setErr(e);
    else onDone(item.link, d, note);
  }

  return (
    <div className="calc-card" style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <span
          title="Relevans for fastleger, 0 til 100"
          style={{
            minWidth: 44,
            textAlign: "center",
            fontWeight: 700,
            fontSize: 18,
            color: "#fff",
            background: scoreColor(item.score, suggestAt),
            borderRadius: 10,
            padding: "6px 4px"
          }}
        >
          {item.score}
        </span>
        <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>
            {item.source} · {day(item.date)} · {item.category}
          </div>
          <a href={item.link} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "var(--heading)" }}>
            {item.title}
          </a>
        </div>
      </div>
      {item.summary && item.summary !== item.title && (
        <p style={{ margin: 0, fontSize: 14, color: "var(--text)" }}>{item.summary.slice(0, 280)}</p>
      )}
      {item.reasons.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {item.reasons.map((r) => (
            <span key={r} style={chip}>
              {r}
            </span>
          ))}
        </div>
      )}
      <input
        type="text"
        value={note}
        maxLength={600}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Kommentar til leserne (valgfri), f.eks. hva dette betyr i praksis"
        aria-label="Kommentar til leserne"
        style={{ padding: 8, borderRadius: 8, border: "1px solid var(--border)", font: "inherit", background: "#fff" }}
      />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="tool-action active" disabled={busy} onClick={() => decide("publisert")}>
          Publiser
        </button>
        <button type="button" className="tool-action" disabled={busy} onClick={() => decide("avvist")}>
          Avvis
        </button>
        {err && <span style={{ color: "#b42318", fontSize: 13 }}>{err}</span>}
      </div>
    </div>
  );
}

function PickList({ rows, label, onUndo }: { rows: PickRow[]; label: string; onUndo: (r: PickRow) => void }) {
  if (rows.length === 0) return null;
  return (
    <details style={{ marginTop: 16 }}>
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        {label} ({rows.length})
      </summary>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8, marginTop: 10 }}>
        {rows.map((r) => (
          <li key={r.link} className="calc-card" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>
                {r.source} · {r.score} poeng · {day(r.decided_at)}
              </div>
              <a href={r.link} target="_blank" rel="noopener noreferrer">
                {r.title}
              </a>
              {r.note && <div style={{ fontSize: 13, marginTop: 4 }}>{r.note}</div>}
            </div>
            <button type="button" className="tool-action" onClick={() => onUndo(r)}>
              {r.status === "publisert" ? "Fjern" : "Angre"}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function NewsSuggestions({
  items,
  published,
  rejected,
  suggestAt
}: {
  items: ScoredItem[];
  published: PickRow[];
  rejected: PickRow[];
  suggestAt: number;
}) {
  const [open, setOpen] = useState(items);
  const [pub, setPub] = useState(published);
  const [rej, setRej] = useState(rejected);
  const [showAll, setShowAll] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const suggested = open.filter((i) => i.score >= suggestAt);
  const rest = open.filter((i) => i.score < suggestAt);

  function done(link: string, d: Decision, note: string) {
    const item = open.find((i) => i.link === link);
    setOpen((xs) => xs.filter((i) => i.link !== link));
    if (!item) return;
    const row: PickRow = {
      link,
      title: item.title,
      source: item.source,
      status: d,
      note: note || null,
      score: item.score,
      category: item.category,
      decided_at: new Date().toISOString()
    };
    (d === "publisert" ? setPub : setRej)((xs) => [row, ...xs]);
  }

  async function undo(r: PickRow) {
    const e = await post({ action: "undo", link: r.link });
    if (e) return setErr(e);
    (r.status === "publisert" ? setPub : setRej)((xs) => xs.filter((x) => x.link !== r.link));
  }

  return (
    <div>
      {err && <p style={{ color: "#b42318" }}>{err}</p>}
      <h3 style={{ marginTop: 20 }}>Foreslått ({suggested.length})</h3>
      {suggested.length === 0 && <p style={{ color: "var(--muted)" }}>Ingen nye forslag over {suggestAt} poeng akkurat nå.</p>}
      <div style={{ display: "grid", gap: 12 }}>
        {suggested.map((i) => (
          <SuggestionCard key={i.link} item={i} suggestAt={suggestAt} onDone={done} />
        ))}
      </div>

      {rest.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <button type="button" className="tool-action" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Skjul" : "Vis"} saker under {suggestAt} poeng ({rest.length})
          </button>
          {showAll && (
            <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
              {rest.map((i) => (
                <SuggestionCard key={i.link} item={i} suggestAt={suggestAt} onDone={done} />
              ))}
            </div>
          )}
        </div>
      )}

      <PickList rows={pub} label="Publisert" onUndo={undo} />
      <PickList rows={rej} label="Avvist" onUndo={undo} />
    </div>
  );
}
