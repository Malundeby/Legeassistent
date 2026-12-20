"use client";

import "./Takstkartotek.css";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ANDRE_HONORARER, GROUPS, TAKSTER, type Takst, type TakstGroup } from "@/app/utils/takstkartotek";
import {
  TAKST_BY_CODE,
  amounts,
  codesFor,
  conflicts,
  hasTime,
  kr,
  searchTakster,
  shortcutsFor,
  type Line,
  type Setting,
  type Time
} from "@/app/utils/takstoppslag";
import TakstRad from "./takst/TakstRad";
import TakstRegning from "./takst/TakstRegning";

const SETTINGS: { id: Setting; label: string }[] = [
  { id: "fastlege", label: "Fastlege" },
  { id: "legevakt", label: "Legevakt" },
  { id: "nav", label: "NAV" },
  { id: "spk", label: "SPK" },
  { id: "npe", label: "NPE" },
  { id: "vaksine", label: "Programvaksiner" },
  { id: "alle", label: "Alle takster" },
  { id: "andre", label: "Andre honorarer" }
];

const TIMES: { id: Time; label: string }[] = [
  { id: "dag", label: "Dag" },
  { id: "kveld", label: "Kveld" },
  { id: "alle", label: "Hele døgnet" }
];

const FAVORITES_KEY = "legeassistent:takstfavoritter";
const FILTER_KEY = "legeassistent:takstfilter";

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}

const groupLabel = (g: TakstGroup) => (g.num ? `${g.num} – ` : "") + (g.short ?? g.name);
const toggled = (list: string[], code: string) => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);

export default function Takstkartotek() {
  const [setting, setSetting] = useState<Setting>("fastlege");
  const [time, setTime] = useState<Time>("dag");
  const [query, setQuery] = useState("");
  const [openCodes, setOpenCodes] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    const savedFavorites = read(FAVORITES_KEY);
    if (Array.isArray(savedFavorites)) setFavorites(savedFavorites.filter((c) => TAKST_BY_CODE.has(c)));
    const saved = read(FILTER_KEY) as { setting?: Setting; time?: Time } | null;
    if (SETTINGS.some((s) => s.id === saved?.setting)) setSetting(saved!.setting!);
    if (TIMES.some((t) => t.id === saved?.time)) setTime(saved!.time!);
  }, []);

  // "/" jumps to the search field, unless the user is typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const inFilter = useMemo(() => codesFor(setting, time), [setting, time]);
  const hits = useMemo(() => searchTakster(deferredQuery, inFilter), [deferredQuery, inFilter]);
  const searching = deferredQuery.trim() !== "";
  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({ group, items: TAKSTER.filter((t) => t.group === group.id && inFilter.has(t.code)) })).filter(
        (g) => g.items.length > 0
      ),
    [inFilter]
  );
  const shortcuts = favorites.length > 0 ? favorites : shortcutsFor(setting, time);

  const choose = (nextSetting: Setting, nextTime: Time) => {
    setSetting(nextSetting);
    setTime(nextTime);
    setOpenCodes([]);
    write(FILTER_KEY, { setting: nextSetting, time: nextTime });
  };

  const toggleOpen = useCallback((code: string) => setOpenCodes((prev) => toggled(prev, code)), []);

  const toggleFavorite = useCallback(
    (code: string) => {
      const next = toggled(favorites, code);
      setFavorites(next);
      write(FAVORITES_KEY, next);
    },
    [favorites]
  );

  const toggleLine = useCallback((code: string) => {
    setLines((prev) => (prev.some((l) => l.code === code) ? prev.filter((l) => l.code !== code) : [...prev, { code, count: 1 }]));
  }, []);

  const setCount = (code: string, count: number) =>
    setLines((prev) => (count < 1 ? prev.filter((l) => l.code !== code) : prev.map((l) => (l.code === code ? { code, count } : l))));

  /** Scrolled down the list: go up again, so the best hit is in view. */
  const showTop = () => {
    const root = rootRef.current;
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start" });
  };

  /** Looks up one takst and opens it. */
  const lookup = useCallback((code: string) => {
    setQuery(code);
    setOpenCodes([code]);
    rootRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const jumpTo = (id: string) => document.getElementById(`takstgruppe-${id}`)?.scrollIntoView({ block: "start" });

  const row = (t: Takst) => {
    const inBill = lines.some((l) => l.code === t.code);
    const blocker = inBill ? undefined : lines.find((l) => conflicts(t, TAKST_BY_CODE.get(l.code)!));
    return (
      <TakstRad
        key={t.code}
        takst={t}
        open={openCodes.includes(t.code)}
        favorite={favorites.includes(t.code)}
        inBill={inBill}
        blockedBy={blocker?.code ?? null}
        outside={searching && !inFilter.has(t.code)}
        relevant={inFilter}
        onToggle={toggleOpen}
        onFavorite={toggleFavorite}
        onBill={toggleLine}
        onLookup={lookup}
      />
    );
  };

  return (
    <div className="tk" ref={rootRef}>
      <div className="tk-head">
        <h2>Takster</h2>
        <p>
          Normaltariffen 2026–2027, beløp i kroner.{" "}
          <a href="https://normaltariffen.no" target="_blank" rel="noopener noreferrer">
            Åpne normaltariffen.no
          </a>
        </p>
      </div>

      <div className="tk-search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
        <input
          ref={searchRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Søk på kode, navn eller ordlyd"
          aria-label="Søk i alle takster"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpenCodes([]);
            showTop();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
            const first = searchTakster(query, inFilter)[0];
            if (e.key === "Enter" && first) setOpenCodes([first.code]);
          }}
        />
        {query ? (
          <button type="button" aria-label="Tøm søket" onClick={() => { setQuery(""); searchRef.current?.focus(); }}>
            ×
          </button>
        ) : (
          <kbd title="Trykk / for å søke">/</kbd>
        )}
      </div>

      <div className="tk-filters">
        <div className="tk-chips" role="group" aria-label="Type takst">
          {SETTINGS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={setting === s.id}
              onClick={() => {
                choose(s.id, s.id === "legevakt" ? "kveld" : "dag");
                setQuery("");
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        {hasTime(setting) && (
          <div className="tk-chips time" role="group" aria-label="Tidspunkt på døgnet">
            {TIMES.map((t) => (
              <button key={t.id} type="button" aria-pressed={time === t.id} onClick={() => choose(setting, t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {!searching && setting !== "andre" && shortcuts.length > 0 && (
        <section className="tk-quick" aria-label={favorites.length > 0 ? "Favoritter" : "Hurtigvalg"}>
          <h3>
            {favorites.length > 0 ? "Favoritter" : "Hurtigvalg"}
            {favorites.length === 0 && <span>Trykk på stjernen ved en takst for å lage din egen liste</span>}
          </h3>
          <div className="tk-quick-grid">
            {shortcuts.map((code) => {
              const t = TAKST_BY_CODE.get(code)!;
              const a = amounts(t);
              return (
                <button key={code} type="button" onClick={() => lookup(code)}>
                  <span className="tk-code">{code}</span>
                  <span className="tk-quick-amount">{kr(a.honorar ?? a.egenandel)}</span>
                  <span className="tk-quick-name">{t.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!searching && hasTime(setting) && time === "kveld" && <EveningRules setting={setting} />}

      {searching ? (
        <section aria-label="Søkeresultat">
          <p className="tk-count" role="status">
            {hits.length === 0 ? `Ingen takster passer til «${deferredQuery.trim()}»` : `${hits.length} treff i alle takster`}
          </p>
          {hits.length > 0 ? (
            <div className="tk-group">
              <ColumnHeads />
              <ul>{hits.map(row)}</ul>
            </div>
          ) : (
            <p className="tk-empty">
              Prøv et kortere ord eller en takstkode. Kartoteket dekker allmennmedisin, så andre takster finner du på{" "}
              <a href="https://normaltariffen.no" target="_blank" rel="noopener noreferrer">normaltariffen.no</a>.
            </p>
          )}
        </section>
      ) : setting === "andre" ? (
        <OtherFees />
      ) : (
        <div className={`tk-body${groups.length > 1 ? " with-nav" : ""}`}>
          {groups.length > 1 && (
            <>
              <nav className="tk-nav" aria-label="Takstgrupper">
                {groups.map(({ group, items }) => (
                  <button key={group.id} type="button" onClick={() => jumpTo(group.id)}>
                    {groupLabel(group)} <span>{items.length}</span>
                  </button>
                ))}
              </nav>
              <select className="tk-jump" aria-label="Hopp til takstgruppe" value="" onChange={(e) => jumpTo(e.target.value)}>
                <option value="" disabled>Hopp til gruppe</option>
                {groups.map(({ group, items }) => (
                  <option key={group.id} value={group.id}>{`${groupLabel(group)} (${items.length})`}</option>
                ))}
              </select>
            </>
          )}
          <div>
            {groups.map(({ group, items }) => (
              <section key={group.id} id={`takstgruppe-${group.id}`} className="tk-group">
                <h3>{group.name}</h3>
                <ColumnHeads />
                <ul>{items.map(row)}</ul>
              </section>
            ))}
          </div>
        </div>
      )}

      {lines.length > 0 && <TakstRegning lines={lines} onCount={setCount} onClear={() => setLines([])} />}

      <footer className="tk-foot">
        Uoffisiell oversikt over takster for allmennmedisin. Satser, ordlyd og ugyldige kombinasjoner er hentet fra{" "}
        <a href="https://normaltariffen.no" target="_blank" rel="noopener noreferrer">normaltariffen.no</a>. Merknader og
        kommentarer er ikke med her. Satsene kan endres, så bruk normaltariffen.no som kilde ved tvil.
      </footer>
    </div>
  );
}

function ColumnHeads() {
  return (
    <div className="tk-cols" aria-hidden="true">
      <span>Kode</span>
      <span>Takst</span>
      <span>Honorar</span>
      <span>Refusjon</span>
      <span>Egenandel</span>
      <span>Repetisjon</span>
    </div>
  );
}

function EveningRules({ setting }: { setting: Setting }) {
  return (
    <div className="tk-note">
      {setting === "fastlege" && (
        <>
          <p>Ved vanlig kontorpraksis brukes dagtakster også etter kl. 16. Kveldstakster kan brukes ved:</p>
          <ul>
            <li>digital konsultasjon etter kl. 16 (2aft, 2afv og 2as)</li>
            <li>
              uforutsett øyeblikkelig hjelp som av medisinske grunner ikke kan vente til neste dag, og som ikke kan tas i ordinær
              arbeidstid (2ak og 11ak)
            </li>
          </ul>
        </>
      )}
      <p>Kveldstakster gjelder hele dagen før skjærtorsdag og Kristi himmelfartsdag.</p>
    </div>
  );
}

function OtherFees() {
  return (
    <section className="tk-group tk-other">
      <h3>Andre honorarer</h3>
      <p>
        Avtaler utenfor takstsystemet. Legeforeningen har samlet alle på siden{" "}
        <a href={ANDRE_HONORARER[0].url} target="_blank" rel="noopener noreferrer">Annen næringsinntekt</a>:
      </p>
      <ul>
        {ANDRE_HONORARER.map((item) => (
          <li key={item.title}>{item.title}</li>
        ))}
      </ul>
    </section>
  );
}
