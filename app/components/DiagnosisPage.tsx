"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { buildIndex, search, type IcpcCode, type IcpcData, type IcpcIndex } from "@/lib/icpcSearch";
import "./Diagnoser.css";

/**
 * Diagnoser tab: finds the right ICPC-2 code from words a doctor would use.
 * The code register (public/icpc2.json, from Helsedirektoratet's FAT and the
 * extended term set) is loaded once and searched in the browser.
 */

const KIND_LABEL: Record<IcpcCode["k"], string> = { d: "Sykdom", s: "Symptom/plage", p: "Prosess" };
const EXAMPLES = ["forkjølelse", "svie ved vannlating", "hælspore", "diabetis", "lumbago", "R74"];

let cached: Promise<IcpcIndex> | null = null;
function loadIndex(): Promise<IcpcIndex> {
  cached ??= fetch("/icpc2.json")
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<IcpcData>;
    })
    .then(buildIndex)
    .catch((e) => {
      cached = null;
      throw e;
    });
  return cached;
}

function CopyButton({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`dg-copy${done ? " done" : ""}`}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(code);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard not allowed */
        }
      }}
      aria-label={`Kopier ${code}`}
      title="Kopier koden"
    >
      {done ? "Kopiert ✓" : "Kopier"}
    </button>
  );
}

function CodeLink({ code, onPick }: { code: string; onPick: (c: string) => void }) {
  if (!code) return null;
  return (
    <button type="button" className="dg-codelink" onClick={() => onPick(code)} title={`Vis ${code}`}>
      {code}
    </button>
  );
}

function Details({ c, onPick }: { c: IcpcCode; onPick: (code: string) => void }) {
  const [allIcd, setAllIcd] = useState(false);
  const icdTerms = c.icdTerms ?? [];
  return (
    <div className="dg-details">
      {c.kriterie && (
        <section>
          <h4>Kriterier</h4>
          <p>{c.kriterie}</p>
        </section>
      )}
      {c.inc && (
        <section>
          <h4>Inklusjon</h4>
          <ul>
            {c.inc.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}
      {c.exc && (
        <section>
          <h4>Eksklusjon</h4>
          <ul>
            {c.exc.map(([t, code]) => (
              <li key={t + code}>
                {t} <CodeLink code={code} onPick={onPick} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {c.vurder && c.vurder.length > 0 && (
        <section>
          <h4>Vurder</h4>
          <ul>
            {c.vurder.map(([t, code]) => (
              <li key={t + code}>
                {t} <CodeLink code={code} onPick={onPick} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {c.merk && (
        <section>
          <h4>Merk</h4>
          <p>{c.merk}</p>
        </section>
      )}
      {c.icd && (
        <section>
          <h4>ICD-10</h4>
          <p>
            <strong>{c.icd[0]}</strong> {c.icd[1]}
          </p>
          {icdTerms.length > 0 && (
            <>
              <ul className="dg-icd">
                {(allIcd ? icdTerms : icdTerms.slice(0, 6)).map(([t, code]) => (
                  <li key={t + code}>
                    <span>{t}</span> <code>{code}</code>
                  </li>
                ))}
              </ul>
              {icdTerms.length > 6 && (
                <button type="button" className="dg-more" onClick={() => setAllIcd((v) => !v)}>
                  {allIcd ? "Vis færre" : `Vis alle ${icdTerms.length} ICD-10-termer`}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default function DiagnosisPage() {
  const [index, setIndex] = useState<IcpcIndex | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const deferred = useDeferredValue(query);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    loadIndex()
      .then((i) => alive && setIndex(i))
      .catch(() => alive && setError(true));
    inputRef.current?.focus();
    return () => {
      alive = false;
    };
  }, []);

  const hits = useMemo(() => (index ? search(index, deferred, 30) : []), [index, deferred]);

  useEffect(() => {
    // Open the result straight away when the search is a single exact code.
    setOpen(hits.length > 0 && hits[0].code.c.toLowerCase() === deferred.trim().toLowerCase() ? hits[0].code.c : null);
  }, [hits, deferred]);

  const pick = (code: string) => {
    setQuery(code);
    inputRef.current?.focus();
  };

  return (
    <div className="dg">
      <div className="dg-head">
        <h2>Diagnoser</h2>
        <p>
          Finn riktig ICPC-2-kode. Søk med egne ord, synonymer, kode eller skrivefeil. Sykdomsdiagnoser vises før symptomer.
        </p>
      </div>

      <div className="dg-search">
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) setOpen(hits[0].code.c);
            if (e.key === "Escape") setQuery("");
          }}
          placeholder="F.eks. forkjølelse, svie ved vannlating, L84"
          aria-label="Søk etter diagnose"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </div>

      {error && <p className="dg-muted">Kunne ikke laste kodeverket. Last inn siden på nytt.</p>}
      {!index && !error && <p className="dg-muted">Laster kodeverket …</p>}

      {index && !query.trim() && (
        <div className="dg-empty">
          <p className="dg-muted">Prøv for eksempel:</p>
          <div className="dg-examples">
            {EXAMPLES.map((x) => (
              <button key={x} type="button" onClick={() => pick(x)}>
                {x}
              </button>
            ))}
          </div>
        </div>
      )}

      {index && query.trim() && hits.length === 0 && <p className="dg-muted">Ingen koder passer. Prøv et annet ord eller et synonym.</p>}

      <ul className="dg-list">
        {hits.map(({ code: c, via }) => {
          const isOpen = open === c.c;
          return (
            <li key={c.c} className={isOpen ? "open" : undefined}>
              <div
                className="dg-row"
                role="button"
                tabIndex={0}
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : c.c)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpen(isOpen ? null : c.c);
                  }
                }}
              >
                <span className={`dg-code dg-${c.k}`}>{c.c}</span>
                <span className="dg-title">
                  <strong>{c.t}</strong>
                  <small>
                    {KIND_LABEL[c.k]} · {index?.data.chapters[c.c[0]] ?? ""}
                    {via && <> · treff: «{via}»</>}
                  </small>
                </span>
                <CopyButton code={c.c} />
              </div>
              {isOpen && <Details c={c} onPick={pick} />}
            </li>
          );
        })}
      </ul>

      {index && (
        <p className="dg-source">
          Kilde: Helsedirektoratet, ICPC-2 {index.data.year} fra FAT og koderegister med utvidet termsett. Sjekk alltid at koden
          passer med journalnotatet.
        </p>
      )}
    </div>
  );
}
