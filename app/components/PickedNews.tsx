"use client";

import { useEffect, useState } from "react";
import { ago, sourceHue } from "@/lib/newsClient";

/**
 * The Nyheter tab: news the admin approved from the scored suggestions in
 * /admin/nyheter. Nothing else is shown.
 */

interface Pick {
  link: string;
  title: string;
  summary: string | null;
  source: string;
  published_at: string | null;
  category: string | null;
  note: string | null;
  decided_at: string;
}

export default function PickedNews() {
  const [items, setItems] = useState<Pick[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/nyheter/utvalgt")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => alive && setItems(Array.isArray(j?.items) ? j.items : []))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section className="nf nf-picked" aria-label="Nyheter for fastleger" aria-busy={items === null}>
      {items === null && <p className="hw-muted">Henter nyheter …</p>}
      {items?.length === 0 && <p className="hw-muted">Ingen nyheter er publisert ennå.</p>}
      <ul className="nf-list">
        {(items ?? []).map((i) => (
          <li key={i.link}>
            <div className="nf-item-meta">
              <span className="lb-src" style={{ ["--src-h" as string]: String(sourceHue(i.source)) }}>
                {i.source}
              </span>
              {i.category && i.category !== "Annet" && <span className="nf-cat">{i.category}</span>}
              <time dateTime={i.published_at ?? i.decided_at}>{ago(i.published_at ?? i.decided_at)}</time>
            </div>
            <a href={i.link} target="_blank" rel="noopener noreferrer">
              {i.title}
            </a>
            {i.note ? <p className="nf-note">{i.note}</p> : i.summary && i.summary !== i.title && <p>{i.summary}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
