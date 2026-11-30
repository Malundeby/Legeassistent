"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildIndex, icpcKind, KIND_TAG, search, type IcpcCode, type IcpcData, type IcpcIndex } from "@/lib/icpcSearch";
import { favoriteGroups, groupNames, topUsed, withCopy, withGroup, withRenamedGroup, withStar, withoutCopies, withTags, tagMatches, MAX_GROUP, MAX_TAG, TOP_USED, type IcpcUsage } from "@/lib/icpcUsage";
import { countIcpcCopy, loadIcpcUsage, renameIcpcGroup, resetIcpcCopies, saveIcpcTags, saveIcpcGroup, saveIcpcStar } from "@/app/utils/icpcUsageStore";
import { useProfile } from "./useProfile";
import "./Diagnoser.css";

/**
 * Diagnoser tab: finds the right ICPC-2 code from words a doctor would use.
 * The code register (public/icpc2.json, from Helsedirektoratet's FAT and the
 * extended term set) is loaded once and searched in the browser.
 */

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

/** Copies a code and shows "Kopiert ✓" for a moment. */
function useCopy(onCopied?: (code: string) => void) {
  const [done, setDone] = useState(false);
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setDone(true);
      onCopied?.(code);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* clipboard not allowed */
    }
  };
  return [done, copy] as const;
}

function StarButton({ code, starred, onToggle }: { code: string; starred: boolean; onToggle: (code: string) => void }) {
  return (
    <button
      type="button"
      className={`dg-star${starred ? " on" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(code);
      }}
      aria-pressed={starred}
      aria-label={starred ? `Fjern ${code} fra favoritter` : `Legg ${code} til i favoritter`}
      title={starred ? "Fjern fra favoritter" : "Legg til i favoritter"}
    >
      {starred ? "★" : "☆"}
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

const NEW_GROUP = "__ny__";
const NO_GROUP = "__uten__";
const NO_TAGS: string[] = [];
const FOLD_KEY = "dg-favoritt-grupper-skjult";

/** Choose a favourite group for one code, or make a new one. */
function GroupPicker({
  code,
  value,
  groups,
  onChange
}: {
  code: string;
  value: string | null;
  groups: string[];
  onChange: (code: string, group: string | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  if (adding) {
    const save = () => {
      if (name.trim()) onChange(code, name);
      setAdding(false);
      setName("");
    };
    return (
      <span className="dg-group-pick" onClick={stop} onKeyDown={stop}>
        <input
          autoFocus
          value={name}
          maxLength={MAX_GROUP}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setAdding(false);
          }}
          placeholder="Navn på gruppe"
          aria-label={`Ny gruppe for ${code}`}
        />
        <button type="button" onClick={save}>
          OK
        </button>
      </span>
    );
  }
  return (
    <select
      className="dg-group-pick"
      value={value ?? ""}
      onClick={stop}
      onKeyDown={stop}
      onChange={(e) => {
        if (e.target.value === NEW_GROUP) setAdding(true);
        else onChange(code, e.target.value || null);
      }}
      aria-label={`Gruppe for ${code}`}
    >
      <option value="">Uten gruppe</option>
      {groups.map((g) => (
        <option key={g} value={g}>
          {g}
        </option>
      ))}
      <option value={NEW_GROUP}>+ Ny gruppe …</option>
    </select>
  );
}

/** The user's own keywords for one code, typed comma separated and saved when the field is left. */
function TagEditor({ code, tags, onSave }: { code: string; tags: string[]; onSave: (code: string, text: string) => void }) {
  const [text, setText] = useState(tags.join(", "));
  useEffect(() => setText(tags.join(", ")), [tags]);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const save = () => {
    if (text.trim() !== tags.join(", ")) onSave(code, text);
  };
  return (
    <input
      className="dg-kw-input"
      value={text}
      maxLength={MAX_TAG * 8 + 20}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onClick={stop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setText(tags.join(", "));
      }}
      placeholder="Stikkord, f.eks. førerkort"
      aria-label={`Stikkord for ${code}, skilt med komma`}
    />
  );
}

function CodeRow({
  c,
  via,
  copies,
  list,
  open,
  setOpen,
  chapter,
  starred,
  onStar,
  onCopied,
  onPick,
  extra,
  tagsOf,
  compact = false
}: {
  c: IcpcCode;
  via?: string;
  copies?: number;
  list: string;
  open: string | null;
  setOpen: (key: string | null) => void;
  chapter: (c: IcpcCode) => string;
  starred: (code: string) => boolean;
  onStar?: (code: string) => void;
  onCopied: (code: string) => void;
  onPick: (code: string) => void;
  /** Shown before the star, e.g. the group picker. */
  extra?: ReactNode;
  /** The user's keywords for a code, shown after the name. */
  tagsOf: (code: string) => string[];
  /** One short line without chapter or details, for favourite groups side by side. */
  compact?: boolean;
}) {
  const tags = tagsOf(c.c);
  const key = `${list}:${c.c}`;
  const isOpen = !compact && open === key;
  const [done, copy] = useCopy(onCopied);
  return (
    <li className={[isOpen && "open", done && "copied"].filter(Boolean).join(" ") || undefined}>
      <div
        className={`dg-row${compact ? " dg-row-compact" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => copy(c.c)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            copy(c.c);
          }
        }}
        title={`Trykk for å kopiere ${c.c}`}
        aria-label={`${c.c} ${c.t}. Trykk for å kopiere koden.`}
      >
        <span className={`dg-code dg-${c.k}`}>{c.c}</span>
        <span className="dg-title">
          <strong>
            {c.t}
            {!compact && (
              <>
                {" "}
                <span className={`dg-tag dg-tag-${icpcKind(c.c)}`}>[{KIND_TAG[icpcKind(c.c)]}]</span>
              </>
            )}
            {tags.map((t) => (
              <span key={t} className="dg-kw">
                {t}
              </span>
            ))}
          </strong>
          {!compact && (
            <small>
              {chapter(c)}
              {via && <> · treff: «{via}»</>}
              {copies !== undefined && <> · kopiert {copies} {copies === 1 ? "gang" : "ganger"}</>}
            </small>
          )}
        </span>
        {done && <span className="dg-copied">Kopiert ✓</span>}
        {extra}
        {onStar && <StarButton code={c.c} starred={starred(c.c)} onToggle={onStar} />}
        {!compact && (
          <button
            type="button"
            className={`dg-info${isOpen ? " on" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(isOpen ? null : key);
            }}
            aria-expanded={isOpen}
            aria-label={isOpen ? `Skjul detaljer for ${c.c}` : `Vis detaljer for ${c.c}`}
            title={isOpen ? "Skjul detaljer" : "Vis kriterier, inklusjon og ICD-10"}
          >
            ⓘ
          </button>
        )}
      </div>
      {isOpen && <Details c={c} onPick={onPick} />}
    </li>
  );
}

/** One row in Mest brukt; a click copies the code. */
function TopRow({ c, n, rank, onCopied }: { c: IcpcCode; n: number; rank: number; onCopied: (code: string) => void }) {
  const [done, copy] = useCopy(onCopied);
  return (
    <li
      role="button"
      tabIndex={0}
      className={done ? "copied" : undefined}
      onClick={() => copy(c.c)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          copy(c.c);
        }
      }}
      title={`${c.c} ${c.t}: kopiert ${n} ${n === 1 ? "gang" : "ganger"}. Trykk for å kopiere.`}
    >
      <span className="dg-rank">{rank}</span>
      <span className="dg-top-code">{c.c}</span>
      <span className="dg-top-name">{c.t}</span>
      <span className="dg-count">{done ? "Kopiert ✓" : `${n}×`}</span>
    </li>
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
    if (hits.length > 0 && hits[0].code.c.toLowerCase() === deferred.trim().toLowerCase()) setOpen(`s:${hits[0].code.c}`);
  }, [hits, deferred]);

  // Favourites and copy counts, only for signed-in users.
  const { user } = useProfile();
  const userId = user?.id ?? null;
  const [usage, setUsage] = useState<Map<string, IcpcUsage>>(() => new Map());
  useEffect(() => {
    let alive = true;
    setUsage(new Map());
    if (userId) loadIcpcUsage(userId).then((u) => alive && setUsage(u));
    return () => {
      alive = false;
    };
  }, [userId]);

  const byCode = useMemo(() => new Map(index?.data.codes.map((c) => [c.c, c]) ?? []), [index]);

  // The user's own keywords match first, then the code register.
  const allHits = useMemo(() => {
    const mine = tagMatches(usage, deferred).flatMap(({ code, tag }) => {
      const c = byCode.get(code);
      return c ? [{ code: c, score: Infinity, via: `ditt stikkord «${tag}»` }] : [];
    });
    if (mine.length === 0) return hits;
    const seen = new Set(mine.map((h) => h.code.c));
    return [...mine, ...hits.filter((h) => !seen.has(h.code.c))].slice(0, 30);
  }, [usage, deferred, byCode, hits]);
  const favGroups = useMemo(
    () => favoriteGroups(usage).map((g) => ({ name: g.name, codes: g.codes.flatMap((c) => byCode.get(c) ?? []) })),
    [usage, byCode]
  );
  const favCount = favGroups.reduce((n, g) => n + g.codes.length, 0);
  const groups = useMemo(() => groupNames(usage), [usage]);
  const [arranging, setArranging] = useState(false);

  // Folded favourite groups, remembered in this browser.
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]");
      if (Array.isArray(v)) setFolded(v.filter((x): x is string => typeof x === "string").slice(0, 100));
    } catch {
      /* storage not available */
    }
  }, []);
  const foldKey = (name: string | null) => name ?? NO_GROUP;
  const isFolded = (name: string | null) => folded.includes(foldKey(name));
  /**
   * Folds or unfolds a group together with the other groups on the same row,
   * so a row of short boxes opens and closes as one. On a phone each row has one group.
   */
  const toggleFold = (name: string | null, el: HTMLElement) => {
    const box = el.closest<HTMLElement>(".dg-subgroup");
    const row = box?.parentElement
      ? Array.from(box.parentElement.querySelectorAll<HTMLElement>(":scope > .dg-subgroup")).filter(
          (b) => Math.abs(b.offsetTop - box.offsetTop) < 2
        )
      : [];
    const keys = row.length > 0 ? row.map((b) => b.dataset.fold ?? NO_GROUP) : [foldKey(name)];
    const fold = !isFolded(name);
    setFolded((f) => {
      const rest = f.filter((x) => !keys.includes(x));
      const next = fold ? [...rest, ...keys] : rest;
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(next));
      } catch {
        /* storage not available */
      }
      return next;
    });
  };
  const topCodes = useMemo(
    () => topUsed(usage).flatMap((u): [IcpcCode, number][] => (byCode.has(u.code) ? [[byCode.get(u.code)!, u.copies]] : [])),
    [usage, byCode]
  );

  const toggleStar = useCallback(
    (code: string) => {
      if (!userId) return;
      const starred = !usage.get(code)?.starred;
      setUsage((u) => withStar(u, code, starred));
      saveIcpcStar(userId, code, starred).then((err) => {
        if (err) setUsage((u) => withStar(u, code, !starred));
      });
    },
    [userId, usage]
  );

  const setGroup = useCallback(
    (code: string, group: string | null) => {
      if (!userId) return;
      const before = usage;
      setUsage((u) => withGroup(u, code, group));
      saveIcpcGroup(userId, code, group).then((err) => {
        if (err) setUsage(before);
      });
    },
    [userId, usage]
  );

  const setTags = useCallback(
    (code: string, text: string) => {
      if (!userId) return;
      const before = usage;
      const next = withTags(usage, code, text);
      setUsage(next);
      saveIcpcTags(userId, code, next.get(code)!.tags).then((err) => {
        if (err) setUsage(before);
      });
    },
    [userId, usage]
  );

  const renameGroup = useCallback(
    (from: string) => {
      if (!userId) return;
      const to = window.prompt(`Nytt navn på «${from}». Tomt navn fjerner gruppen, kodene blir værende som favoritter.`, from);
      if (to === null || to.trim() === from) return;
      const before = usage;
      setUsage((u) => withRenamedGroup(u, from, to));
      renameIcpcGroup(userId, from, to).then((err) => {
        if (err) setUsage(before);
      });
    },
    [userId, usage]
  );

  const resetTop = useCallback(() => {
    if (!userId) return;
    if (!window.confirm("Nullstille Mest brukt? Tellingen av kopierte koder starter på nytt. Favoritter og grupper beholdes.")) return;
    const before = usage;
    setUsage((u) => withoutCopies(u));
    resetIcpcCopies(userId).then((err) => {
      if (err) setUsage(before);
    });
  }, [userId, usage]);

  const copied = useCallback(
    (code: string) => {
      if (!userId) return;
      setUsage((u) => withCopy(u, code));
      void countIcpcCopy(code);
    },
    [userId]
  );

  /** Props shared by every row; `list` keeps the same code in two lists from opening together. */
  const rowProps = (list: string) => ({
    list,
    open,
    setOpen,
    chapter: (c: IcpcCode) => index?.data.chapters[c.c[0]] ?? "",
    starred: (code: string) => usage.get(code)?.starred === true,
    tagsOf: (code: string) => usage.get(code)?.tags ?? NO_TAGS,
    onStar: user ? toggleStar : undefined,
    onCopied: copied,
    onPick: pick
  });

  const pick = (code: string) => {
    setQuery(code);
    inputRef.current?.focus();
  };

  return (
    <div className="dg">
      <div className="dg-head">
        <h2>Diagnoser</h2>
        <p>
          Finn riktig ICPC-2-kode. Søk med egne ord, synonymer, kode eller skrivefeil. Trykk på en diagnose for å kopiere koden, eller ⓘ for detaljer.
        </p>
      </div>

      <div className="dg-search">
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && allHits[0]) setOpen(`s:${allHits[0].code.c}`);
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
        <>
          {user && (
            <>
              <section className="dg-group">
                <div className="dg-group-head">
                  <h3>★ Favoritter</h3>
                  {favCount > 0 && (
                    <button type="button" className="dg-more" onClick={() => setArranging((v) => !v)} aria-pressed={arranging}>
                      {arranging ? "Ferdig" : "Grupper og stikkord"}
                    </button>
                  )}
                </div>
                {favCount === 0 ? (
                  <p className="dg-muted">Trykk ☆ ved en diagnose for å legge den til her.</p>
                ) : (
                  <div className={arranging ? "dg-favgroups" : `dg-favgroups dg-favgrid${favGroups.length === 1 ? " dg-single" : ""}`}>
                  {favGroups.map((g) => (
                    <div key={g.name ?? ""} className="dg-subgroup" data-fold={foldKey(g.name)}>
                      {(g.name !== null || groups.length > 0) && (
                        <h4>
                          <button
                            type="button"
                            className="dg-fold"
                            onClick={(e) => toggleFold(g.name, e.currentTarget)}
                            aria-expanded={arranging || !isFolded(g.name)}
                            disabled={arranging}
                            title={isFolded(g.name) ? "Vis gruppene på denne raden" : "Skjul gruppene på denne raden"}
                          >
                            <span className="dg-chev" aria-hidden="true">
                              {arranging || !isFolded(g.name) ? "▾" : "▸"}
                            </span>
                            {g.name ?? "Uten gruppe"} <span>{g.codes.length}</span>
                          </button>
                          {arranging && g.name !== null && (
                            <button type="button" className="dg-more" onClick={() => renameGroup(g.name!)}>
                              Gi nytt navn
                            </button>
                          )}
                        </h4>
                      )}
                      {(arranging || groups.length === 0 || !isFolded(g.name)) && (
                        <ul className="dg-list">
                          {g.codes.map((c) => (
                            <CodeRow
                              key={c.c}
                              c={c}
                              {...rowProps("f")}
                              compact={!arranging}
                              extra={
                                arranging ? (
                                  <span className="dg-arrange">
                                    <TagEditor code={c.c} tags={usage.get(c.c)?.tags ?? NO_TAGS} onSave={setTags} />
                                    <GroupPicker code={c.c} value={g.name} groups={groups} onChange={setGroup} />
                                  </span>
                                ) : undefined
                              }
                            />
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                  </div>
                )}
                {arranging && favCount > 0 && (
                  <p className="dg-muted">Skriv stikkord skilt med komma, og velg gruppe for hver kode. En gruppe forsvinner når den ikke har flere koder. Du kan søke på stikkordene dine.</p>
                )}
              </section>
              <section className="dg-group">
                <div className="dg-group-head">
                  <h3>Mest brukt</h3>
                  {topCodes.length > 0 && (
                    <button type="button" className="dg-more" onClick={resetTop}>
                      Nullstill
                    </button>
                  )}
                </div>
                {topCodes.length === 0 ? (
                  <p className="dg-muted">Dine {TOP_USED} mest kopierte koder vises her.</p>
                ) : (
                  <ol className="dg-top">
                    {topCodes.map(([c, n], i) => (
                      <TopRow key={c.c} c={c} n={n} rank={i + 1} onCopied={copied} />
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
          {user === null && (
            <p className="dg-muted dg-login">
              <a href="/login">Logg inn</a> for å lagre favoritter og se dine mest brukte koder.
            </p>
          )}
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
        </>
      )}

      {index && query.trim() && allHits.length === 0 && <p className="dg-muted">Ingen koder passer. Prøv et annet ord eller et synonym.</p>}

      {index && query.trim() && allHits.length > 0 && (
        <ul className="dg-list">
          {allHits.map(({ code: c, via }) => (
            <CodeRow key={c.c} c={c} via={via} {...rowProps("s")} />
          ))}
        </ul>
      )}

      {index && (
        <p className="dg-source">
          Kilde: Helsedirektoratet, ICPC-2 {index.data.year} fra FAT og koderegister med utvidet termsett. Sjekk alltid at koden
          passer med journalnotatet.
        </p>
      )}
    </div>
  );
}
