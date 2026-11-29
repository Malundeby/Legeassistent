"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BUILTIN_FEEDS, FEED_GROUPS, filterWords, matchesFilter, type FeedGroup } from "@/lib/linkBoard";
import { ago, loadNews, sourceHue, type NewsItem } from "@/lib/newsClient";

/**
 * The news column on the Nyheter og tall tab: all chosen sources merged into one
 * list, with group buttons, a source picker and a word filter. The choice is kept
 * in this browser.
 */

const PREF_KEY = "nyheter-valg";
const PAGE = 25;

interface NewsPrefs {
  feeds: string[]; // feed ids from BUILTIN_FEEDS
  filter: string;
}

const ALL_IDS = BUILTIN_FEEDS.map((f) => f.id);

function loadPrefs(): NewsPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "null");
    if (p && Array.isArray(p.feeds)) {
      return {
        feeds: p.feeds.filter((id: unknown) => typeof id === "string" && ALL_IDS.includes(id)),
        filter: typeof p.filter === "string" ? p.filter.slice(0, 200) : ""
      };
    }
  } catch {
    /* ignore */
  }
  return { feeds: ALL_IDS, filter: "" };
}

export default function NewsFeed() {
  const [prefs, setPrefs] = useState<NewsPrefs | null>(null);
  const [state, setState] = useState<{ items: NewsItem[]; errors: string[]; loading: boolean }>({
    items: [],
    errors: [],
    loading: true
  });
  const [shown, setShown] = useState(PAGE);
  const [picker, setPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => setPrefs(loadPrefs()), []);

  const update = (fn: (p: NewsPrefs) => NewsPrefs) =>
    setPrefs((p) => {
      if (!p) return p;
      const next = fn(p);
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  const urls = useMemo(
    () => (prefs ? BUILTIN_FEEDS.filter((f) => prefs.feeds.includes(f.id)).map((f) => f.url) : []),
    [prefs]
  );
  const urlKey = urls.join("|");

  const refresh = useCallback(
    async (force = false) => {
      if (!prefs) return;
      setState((s) => ({ ...s, loading: true }));
      const { items, errors } = await loadNews(urlKey ? urlKey.split("|") : [], force);
      setState({ items, errors, loading: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [urlKey, prefs === null]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => setShown(PAGE), [urlKey, prefs?.filter]);

  // Close the source picker on outside click or Escape.
  useEffect(() => {
    if (!picker) return;
    const onDown = (e: PointerEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) setPicker(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicker(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [picker]);

  if (!prefs) return <section className="nf" aria-busy="true" />;

  const words = filterWords(prefs.filter);
  const matching = words.length ? state.items.filter((i) => matchesFilter(words, `${i.title} ${i.summary ?? ""}`)) : state.items;
  const list = matching.slice(0, shown);

  const groupIds = (g: FeedGroup) => BUILTIN_FEEDS.filter((f) => f.group === g).map((f) => f.id);
  const groupState = (g: FeedGroup) => {
    const ids = groupIds(g);
    const on = ids.filter((id) => prefs.feeds.includes(id)).length;
    return on === 0 ? "off" : on === ids.length ? "on" : "some";
  };
  const toggleGroup = (g: FeedGroup) => {
    const ids = groupIds(g);
    update((p) => ({
      ...p,
      feeds: groupState(g) === "on" ? p.feeds.filter((id) => !ids.includes(id)) : [...new Set([...p.feeds, ...ids])]
    }));
  };
  const toggleFeed = (id: string) =>
    update((p) => ({ ...p, feeds: p.feeds.includes(id) ? p.feeds.filter((x) => x !== id) : [...p.feeds, id] }));

  return (
    <section className="nf" aria-label="Nyheter">
      <div className="nf-head">
        <h3>Nyheter</h3>
        <button type="button" className="hw-reload" onClick={() => refresh(true)} title="Hent på nytt" aria-label="Hent nyheter på nytt">
          ↻
        </button>
      </div>

      <div className="nf-controls">
        <div className="nf-groups" role="group" aria-label="Kildegrupper">
          {FEED_GROUPS.map((g) => {
            const st = groupState(g);
            return (
              <button
                key={g}
                type="button"
                className={`nf-chip nf-chip-${st}`}
                aria-pressed={st === "on" ? true : st === "some" ? "mixed" : false}
                onClick={() => toggleGroup(g)}
              >
                {g}
              </button>
            );
          })}
          <div className="nf-picker-wrap" ref={pickerRef}>
            <button
              type="button"
              className="nf-chip nf-chip-plain"
              aria-expanded={picker}
              onClick={() => setPicker((v) => !v)}
            >
              Kilder ({prefs.feeds.length}) ▾
            </button>
            {picker && (
              <div className="nf-picker" role="dialog" aria-label="Velg kilder">
                {FEED_GROUPS.map((g) => (
                  <div key={g} className="nf-picker-group">
                    <p>{g}</p>
                    {BUILTIN_FEEDS.filter((f) => f.group === g).map((f) => (
                      <label key={f.id}>
                        <input type="checkbox" checked={prefs.feeds.includes(f.id)} onChange={() => toggleFeed(f.id)} />
                        <span
                          className="lb-src"
                          style={{ ["--src-h" as string]: String(sourceHue(f.name)) }}
                        >
                          {f.name}
                        </span>
                        {f.note && <small>{f.note}</small>}
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="nf-filter">
          <input
            type="search"
            value={prefs.filter}
            maxLength={200}
            aria-label="Filtrer nyheter på ord"
            placeholder="Filtrer, f.eks. hypertensjon, guideline, diabetes"
            onChange={(e) => {
              const v = e.target.value;
              update((p) => ({ ...p, filter: v }));
            }}
          />
        </div>
      </div>

      {words.length > 0 && !state.loading && (
        <p className="nf-meta">
          {matching.length} av {state.items.length} saker passer filteret. Skill ord med komma.
        </p>
      )}
      {state.loading && state.items.length === 0 && <p className="hw-muted">Henter nyheter …</p>}
      {prefs.feeds.length === 0 && <p className="hw-muted">Ingen kilder valgt. Velg en gruppe over.</p>}
      {!state.loading && prefs.feeds.length > 0 && matching.length === 0 && (
        <p className="hw-muted">Ingen saker passer filteret.</p>
      )}

      <ul className="nf-list">
        {list.map((i) => (
          <li key={`${i.feedUrl}|${i.link}`}>
            <div className="nf-item-meta">
              <span className="lb-src" style={{ ["--src-h" as string]: String(sourceHue(i.source)) }}>
                {i.source}
              </span>
              <time dateTime={i.date}>{ago(i.date)}</time>
            </div>
            <a href={i.link} target="_blank" rel="noopener noreferrer">
              {i.title}
            </a>
            {i.summary && i.summary !== i.title && <p>{i.summary}</p>}
          </li>
        ))}
      </ul>

      {matching.length > shown && (
        <button type="button" className="hw-btn nf-more" onClick={() => setShown((n) => n + PAGE)}>
          Vis flere ({matching.length - shown} til)
        </button>
      )}
      {state.errors.length > 0 && (
        <details className="nf-errors">
          <summary>{state.errors.length} kilde{state.errors.length > 1 ? "r" : ""} svarte ikke</summary>
          <ul>
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
