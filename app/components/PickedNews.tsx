"use client";

import { useEffect, useState } from "react";
import { ago, sourceHue } from "@/lib/newsClient";

/**
 * "Utvalgt for fastleger": news the admin picked from the scored suggestions
 * in /admin/nyheter. Hidden when nothing is picked.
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
  const [items, setItems] = useState<Pick[]>([]);

  useEffect(() => {
    let alive = true;
    fetch("/api/nyheter/utvalgt")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => alive && setItems(Array.isArray(j?.items) ? j.items : []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="nf nf-picked" aria-label="Utvalgt for fastleger">
      <div className="nf-head">
        <h3>Utvalgt for fastleger</h3>
      </div>
      <ul className="nf-list">
        {items.map((i) => (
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
