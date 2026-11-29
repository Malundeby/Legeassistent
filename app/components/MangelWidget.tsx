"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DMP_OVERVIEW,
  groupByProduct,
  needsNewChoice,
  searchShortages,
  shortDate,
  type ShortageData
} from "@/lib/drugShortage";

/**
 * Legemiddelmangel widget on Lenker. Shows only the shortages where DMP says
 * another active substance should be considered (the ones the doctor has to
 * act on), and searches all active shortages for people. Data from
 * /api/mangel, which reads DMP's overview.
 */

const SHOWN = 6;

let cached: Promise<ShortageData> | null = null;
function loadShortages(): Promise<ShortageData> {
  cached ??= fetch("/api/mangel")
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<ShortageData>;
    })
    .catch((e) => {
      cached = null;
      throw e;
    });
  return cached;
}

const until = (iso: string) => (iso ? `til ${shortDate(iso)}` : "ukjent slutt");

export default function MangelWidget() {
  const [data, setData] = useState<ShortageData | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let alive = true;
    loadShortages()
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => (data ? groupByProduct(data.items.filter(needsNewChoice)) : []), [data]);
  const hits = useMemo(() => (data ? searchShortages(data.items, q, 12) : []), [data, q]);

  if (error)
    return (
      <p className="lb-empty">
        Fikk ikke hentet mangellisten. Se{" "}
        <a href={DMP_OVERVIEW} target="_blank" rel="noopener noreferrer">
          DMPs oversikt
        </a>
        .
      </p>
    );
  if (!data) return <p className="lb-empty">Henter mangellisten fra DMP …</p>;

  const shown = showAll ? groups : groups.slice(0, SHOWN);
  return (
    <div className="lb-mangel">
      <form className="lb-search" role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          type="search"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Søk i alle ${data.items.length} aktive mangler`}
          aria-label="Søk i aktive legemiddelmangler"
          enterKeyHint="search"
        />
      </form>

      {q.trim() ? (
        <>
          {hits.length === 0 ? (
            <p className="lb-empty">
              Ingen aktive mangler på «{q.trim()}». Avsluttede mangler finner du hos{" "}
              <a href={DMP_OVERVIEW} target="_blank" rel="noopener noreferrer">
                DMP
              </a>
              .
            </p>
          ) : (
            <ul className="lb-news lb-mangel-list">
              {hits.map((s) => (
                <li key={s.name + s.from}>
                  <a href={s.link ?? DMP_OVERVIEW} target="_blank" rel="noopener noreferrer" title={s.reason}>
                    {s.name}
                  </a>
                  <small>
                    <span className={needsNewChoice(s) ? "lb-mangel-act" : undefined}>{s.action || "Ingen tiltak oppgitt"}</span> ·{" "}
                    {s.status === "Kommende" ? "kommende, " : ""}
                    {until(s.to)}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <p className="lb-mangel-lead">
            <strong>{groups.length}</strong> der DMP sier at annet virkestoff bør vurderes. De andre{" "}
            {data.items.length - groups.reduce((n, g) => n + g.packs.length, 0)} løses som regel på apoteket.
          </p>
          <ul className="lb-news lb-mangel-list">
            {shown.map((g) => (
              <li key={g.product}>
                <a
                  href={g.link ?? DMP_OVERVIEW}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={g.packs.map((p) => p.name).join("\n")}
                >
                  {g.product}
                </a>
                <small>
                  {g.substance && <>{g.substance} · </>}
                  {until(g.to)}
                  {g.packs.length > 1 && <> · {g.packs.length} pakninger</>}
                </small>
              </li>
            ))}
          </ul>
          {groups.length > SHOWN && (
            <button type="button" className="lb-link-btn" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Vis færre" : `Vis alle ${groups.length}`}
            </button>
          )}
        </>
      )}

      <p className="lb-mangel-src">
        Kilde:{" "}
        <a href={DMP_OVERVIEW} target="_blank" rel="noopener noreferrer">
          DMP
        </a>
        {data.asOf && <>, status {shortDate(data.asOf)}</>}
      </p>
    </div>
  );
}
