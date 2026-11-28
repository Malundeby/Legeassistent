"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./LinkBoard.css";
import {
  BUILTIN_FEEDS,
  FEED_GROUPS,
  filterWords,
  matchesFilter,
  DEFAULT_TITLES,
  MAX_COLUMNS,
  WIDGET_COLORS,
  cleanBoard,
  cleanUrl,
  columnWidgets,
  defaultBoard,
  emptyTab,
  linkHost,
  moveWidget,
  newId,
  newWidget,
  setColumns,
  shortestColumn,
  updateTab,
  updateWidget,
  type Board,
  type BoardTab,
  type BoardWidget,
  type WidgetColor,
  type WidgetKind
} from "@/lib/linkBoard";
import { BOARD_BACKGROUNDS, backgroundById } from "@/lib/boardBackgrounds";
import { renderMarkdown } from "@/lib/miniMarkdown";
import type { Feed, FeedItem } from "@/lib/feeds";
import { defaultLinkBoxes } from "@/app/utils/toolHubLinks";
import { loadUserBoard, saveUserBoard } from "@/app/utils/dashboardSync";
import { isPdfUrl, skjemaHref } from "@/app/utils/pdfSkjema";
import { createClient } from "@/lib/supabase/client";

/**
 * The Lenker tab: a start.me-style board. Fixed columns of widgets (links,
 * notes, to-dos, news), each widget with optional tabs. Signed in, the board
 * is saved to the account (user_dashboards.page); otherwise in this browser.
 */

const STORAGE_KEY = "legeassistent-lenker-v2";

const COLORS: Record<WidgetColor, { label: string; rgb: string; text?: string }> = {
  standard: { label: "Standard", rgb: "255, 255, 255" },
  gra: { label: "Grå", rgb: "238, 241, 244" },
  bla: { label: "Blå", rgb: "227, 237, 248" },
  gronn: { label: "Grønn", rgb: "228, 241, 231" },
  gul: { label: "Gul", rgb: "251, 243, 214" },
  rod: { label: "Rød", rgb: "249, 227, 225" },
  lilla: { label: "Lilla", rgb: "236, 230, 246" },
  mork: { label: "Mørk", rgb: "44, 52, 64", text: "#f3f5f8" }
};

const KIND_LABELS: { kind: WidgetKind; label: string; hint: string; icon: string }[] = [
  { kind: "links", label: "Lenker", hint: "En liste med lenker, med faner om du vil", icon: "🔗" },
  { kind: "notes", label: "Notater", hint: "Tekst med overskrifter, lister og lenker", icon: "📝" },
  { kind: "todo", label: "Oppgaver", hint: "En enkel huskeliste", icon: "☑️" },
  { kind: "rss", label: "Nyheter", hint: "Siste saker fra Tidsskriftet, FHI og Helsedirektoratet", icon: "📰" }
];

type DropTarget = { column: number; beforeId: string | null };

export default function LinkBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [saveError, setSaveError] = useState(false);
  const [addOpen, setAddOpen] = useState<number | "top" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  // Load: the account when signed in, this browser otherwise, the standard board the first time.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fromLocal = () => {
        try {
          return cleanBoard(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
        } catch {
          return null;
        }
      };
      let next: Board | null = null;
      let uid: string | null = null;
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getUser();
        uid = data.user?.id ?? null;
        next = uid ? cleanBoard(await loadUserBoard(supabase, uid)) : fromLocal();
      } catch {
        next = fromLocal();
      }
      if (cancelled) return;
      setUserId(uid);
      setBoard(next ?? defaultBoard(defaultLinkBoxes, 4));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Save shortly after each change.
  const firstSave = useRef(true);
  useEffect(() => {
    if (!board || userId === undefined) return;
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    const t = setTimeout(async () => {
      try {
        if (userId) await saveUserBoard(createClient(), userId, board);
        else localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
        setSaveError(false);
      } catch {
        setSaveError(true);
      }
    }, userId ? 700 : 250);
    return () => clearTimeout(t);
  }, [board, userId]);

  const change = useCallback((fn: (b: Board) => Board) => setBoard((b) => (b ? fn(b) : b)), []);
  const changeWidget = useCallback(
    (id: string, fn: (w: BoardWidget) => BoardWidget) => change((b) => updateWidget(b, id, fn)),
    [change]
  );

  const addWidget = (kind: WidgetKind, column?: number) => {
    if (!board) return;
    const w = newWidget(kind, column ?? shortestColumn(board));
    change((b) => ({ ...b, widgets: [...b.widgets, w] }));
    if (kind !== "rss" && kind !== "todo") setEditing(w.id);
    setAddOpen(null);
  };

  if (!board) return <div className="lb-loading">Laster lenkesiden …</div>;

  const bg = backgroundById(board.background);
  const alpha = 1 - board.transparency;

  return (
    <section
      className={`lb${bg.dark ? " lb-dark" : ""}${bg.id !== "standard" ? " lb-has-bg" : ""}`}
      style={{ background: bg.css, ["--lb-alpha" as string]: String(alpha) }}
    >
      <div className="lb-bar">
        <p className="lb-note">
          {userId ? "Siden lagres på kontoen din." : "Siden lagres i denne nettleseren."} Ikke skriv pasientopplysninger her.
          {saveError && <span className="lb-error"> Kunne ikke lagre. Prøv igjen.</span>}
        </p>
        <div className="lb-bar-actions">
          <div className="lb-pop-anchor">
            <button type="button" className="lb-btn primary" onClick={() => setAddOpen(addOpen === "top" ? null : "top")} aria-expanded={addOpen === "top"}>
              + Widget
            </button>
            {addOpen === "top" && <AddMenu onPick={(k) => addWidget(k)} onClose={() => setAddOpen(null)} />}
          </div>
          <div className="lb-pop-anchor">
            <button type="button" className="lb-btn" onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen}>
              ⚙ Oppsett
            </button>
            {settingsOpen && <SettingsPanel board={board} change={change} onClose={() => setSettingsOpen(false)} />}
          </div>
        </div>
      </div>

      <div className="lb-columns" style={{ ["--lb-cols" as string]: String(board.columns) }}>
        {Array.from({ length: board.columns }, (_, col) => {
          const list = columnWidgets(board, col);
          return (
            <div
              key={col}
              className={`lb-column${drop && drop.column === col && drop.beforeId === null ? " drop-end" : ""}`}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                // Below the last widget (or in an empty column): drop at the end.
                if (!(e.target as HTMLElement).closest(".lb-widget")) setDrop({ column: col, beforeId: null });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && drop) change((b) => moveWidget(b, dragId, drop.column, drop.beforeId));
                setDragId(null);
                setDrop(null);
              }}
            >
              {list.map((w, i) => (
                <WidgetCard
                  key={w.id}
                  widget={w}
                  columns={board.columns}
                  editing={editing === w.id}
                  dropBefore={drop?.column === col && drop.beforeId === w.id}
                  dragging={dragId === w.id}
                  onEdit={(on) => setEditing(on ? w.id : null)}
                  change={(fn) => changeWidget(w.id, fn)}
                  onDelete={() => change((b) => ({ ...b, widgets: b.widgets.filter((x) => x.id !== w.id) }))}
                  onMove={(c) => change((b) => moveWidget(b, w.id, c, null))}
                  onDragStart={() => setDragId(w.id)}
                  onDragEnd={() => {
                    setDragId(null);
                    setDrop(null);
                  }}
                  onDragOverCard={(after) => {
                    if (!dragId || dragId === w.id) return;
                    const next = after ? list[i + 1]?.id ?? null : w.id;
                    setDrop({ column: col, beforeId: next === dragId ? null : next });
                  }}
                />
              ))}
              <div className="lb-pop-anchor lb-col-add">
                <button type="button" className="lb-add-col" onClick={() => setAddOpen(addOpen === col ? null : col)} aria-label="Legg til widget i kolonnen">
                  +
                </button>
                {addOpen === col && <AddMenu onPick={(k) => addWidget(k, col)} onClose={() => setAddOpen(null)} />}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Menus ---------- */

function useOutside(onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".lb-pop-anchor > button")) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);
  return ref;
}

function AddMenu({ onPick, onClose }: { onPick: (k: WidgetKind) => void; onClose: () => void }) {
  const ref = useOutside(onClose);
  return (
    <div className="lb-pop" ref={ref} role="menu">
      {KIND_LABELS.map((k) => (
        <button key={k.kind} type="button" role="menuitem" className="lb-pop-item" onClick={() => onPick(k.kind)}>
          <span className="lb-pop-icon" aria-hidden="true">{k.icon}</span>
          <span>
            <strong>{k.label}</strong>
            <small>{k.hint}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

function SettingsPanel({ board, change, onClose }: { board: Board; change: (fn: (b: Board) => Board) => void; onClose: () => void }) {
  const ref = useOutside(onClose);
  const allCollapsed = board.widgets.length > 0 && board.widgets.every((w) => w.collapsed);
  return (
    <div className="lb-pop lb-settings" ref={ref} role="dialog" aria-label="Oppsett">
      <h4>Kolonner</h4>
      <div className="lb-seg">
        {Array.from({ length: MAX_COLUMNS }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" className={board.columns === n ? "on" : ""} aria-pressed={board.columns === n} onClick={() => change((b) => setColumns(b, n))}>
            {n}
          </button>
        ))}
      </div>
      <h4>Bakgrunn</h4>
      {(["farge", "gradient", "bilde"] as const).map((g) => (
        <div key={g} className="lb-bg-grid">
          {BOARD_BACKGROUNDS.filter((b) => b.group === g).map((b) => (
            <button
              key={b.id}
              type="button"
              className={`lb-bg${board.background === b.id ? " on" : ""}`}
              style={{ background: b.id === "standard" ? "var(--bg)" : b.css }}
              title={b.label}
              aria-label={b.label}
              aria-pressed={board.background === b.id}
              onClick={() => change((x) => ({ ...x, background: b.id }))}
            />
          ))}
        </div>
      ))}
      <label className="lb-range">
        Gjennomsiktige widgets
        <input
          type="range"
          min={0}
          max={0.8}
          step={0.05}
          value={board.transparency}
          onChange={(e) => change((b) => ({ ...b, transparency: Number(e.target.value) }))}
        />
        <span>{Math.round(board.transparency * 100)} %</span>
      </label>
      <div className="lb-settings-row">
        <button type="button" className="lb-btn" onClick={() => change((b) => ({ ...b, widgets: b.widgets.map((w) => ({ ...w, collapsed: !allCollapsed })) }))}>
          {allCollapsed ? "Fold ut alle" : "Fold sammen alle"}
        </button>
        <button
          type="button"
          className="lb-btn danger"
          onClick={() => {
            if (window.confirm("Tilbakestille Lenker-siden til standardoppsettet? Dine endringer på siden blir borte.")) {
              change(() => defaultBoard(defaultLinkBoxes, 4));
            }
          }}
        >
          Tilbakestill
        </button>
      </div>
    </div>
  );
}

/* ---------- Widget ---------- */

function WidgetCard({
  widget: w,
  columns,
  editing,
  dropBefore,
  dragging,
  onEdit,
  change,
  onDelete,
  onMove,
  onDragStart,
  onDragEnd,
  onDragOverCard
}: {
  widget: BoardWidget;
  columns: number;
  editing: boolean;
  dropBefore: boolean;
  dragging: boolean;
  onEdit: (on: boolean) => void;
  change: (fn: (w: BoardWidget) => BoardWidget) => void;
  onDelete: () => void;
  onMove: (column: number) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOverCard: (after: boolean) => void;
}) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const tab = w.tabs.find((t) => t.id === w.activeTab) ?? w.tabs[0];
  const color = COLORS[w.color];
  const setTab = (fn: (t: BoardTab) => BoardTab) => change((x) => updateTab(x, tab.id, fn));

  return (
    <article
      className={`lb-widget${dragging ? " dragging" : ""}${dropBefore ? " drop-before" : ""}${w.color === "mork" ? " dark" : ""}`}
      style={{ ["--lb-w-rgb" as string]: color.rgb, color: color.text }}
      onDragOver={(e) => {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        onDragOverCard(e.clientY > r.top + r.height / 2);
      }}
    >
      <div
        className="lb-w-head"
        draggable={!renaming}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", w.id);
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        title="Dra for å flytte"
      >
        <button
          type="button"
          className="lb-collapse"
          onClick={() => change((x) => ({ ...x, collapsed: !x.collapsed }))}
          aria-label={w.collapsed ? "Fold ut" : "Fold sammen"}
          aria-expanded={!w.collapsed}
        >
          {w.collapsed ? "▸" : "▾"}
        </button>
        {renaming ? (
          <input
            className="lb-title-input"
            defaultValue={w.title}
            autoFocus
            maxLength={80}
            onBlur={(e) => {
              const v = e.target.value.trim();
              change((x) => ({ ...x, title: v || DEFAULT_TITLES[x.kind] }));
              setRenaming(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <h3 onDoubleClick={() => setRenaming(true)}>{w.title}</h3>
        )}
        <div className="lb-w-actions">
          {w.kind !== "todo" && (
            <button type="button" className={`lb-icon${editing ? " on" : ""}`} onClick={() => onEdit(!editing)} aria-pressed={editing} title={editing ? "Ferdig" : "Rediger"} aria-label={editing ? "Ferdig" : "Rediger"}>
              {editing ? "✓" : "✎"}
            </button>
          )}
          <div className="lb-pop-anchor">
            <button type="button" className="lb-icon" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Meny" title="Meny">
              ⋯
            </button>
            {menu && (
              <WidgetMenu
                widget={w}
                columns={columns}
                onClose={() => setMenu(false)}
                onRename={() => {
                  setRenaming(true);
                  setMenu(false);
                }}
                onAddTab={() => {
                  const t = emptyTab(w.kind, `Fane ${w.tabs.length + 1}`);
                  if (w.kind === "rss") t.feeds = [BUILTIN_FEEDS[0].url];
                  change((x) => ({
                    ...x,
                    collapsed: false,
                    // Naming the first tab too, so both are visible.
                    tabs: [...x.tabs.map((old, i) => (i === 0 && !old.name ? { ...old, name: "Fane 1" } : old)), t],
                    activeTab: t.id
                  }));
                  onEdit(true);
                  setMenu(false);
                }}
                onColor={(c) => change((x) => ({ ...x, color: c }))}
                onMove={(c) => {
                  onMove(c);
                  setMenu(false);
                }}
                onDelete={() => {
                  if (window.confirm(`Slette widgeten «${w.title}»?`)) onDelete();
                  setMenu(false);
                }}
              />
            )}
          </div>
        </div>
      </div>

      {!w.collapsed && (
        <>
          {(w.tabs.length > 1 || (editing && w.tabs.length > 1)) && (
            <Tabs
              widget={w}
              editing={editing}
              onSelect={(id) => change((x) => ({ ...x, activeTab: id }))}
              onRename={(id, name) => change((x) => updateTab(x, id, (t) => ({ ...t, name })))}
              onRemove={(id) =>
                change((x) => {
                  const tabs = x.tabs.filter((t) => t.id !== id);
                  return { ...x, tabs, activeTab: x.activeTab === id ? tabs[0].id : x.activeTab };
                })
              }
            />
          )}
          <div className="lb-w-body">
            {w.kind === "links" && <LinksBody tab={tab} editing={editing} setTab={setTab} />}
            {w.kind === "notes" && <NotesBody tab={tab} editing={editing} setTab={setTab} onStartEdit={() => onEdit(true)} />}
            {w.kind === "todo" && <TodoBody tab={tab} setTab={setTab} />}
            {w.kind === "rss" && <RssBody tab={tab} editing={editing} setTab={setTab} />}
          </div>
        </>
      )}
    </article>
  );
}

function WidgetMenu({
  widget,
  columns,
  onClose,
  onRename,
  onAddTab,
  onColor,
  onMove,
  onDelete
}: {
  widget: BoardWidget;
  columns: number;
  onClose: () => void;
  onRename: () => void;
  onAddTab: () => void;
  onColor: (c: WidgetColor) => void;
  onMove: (column: number) => void;
  onDelete: () => void;
}) {
  const ref = useOutside(onClose);
  return (
    <div className="lb-pop lb-menu" ref={ref} role="menu">
      <button type="button" role="menuitem" className="lb-pop-item" onClick={onRename}>
        Gi nytt navn
      </button>
      <button type="button" role="menuitem" className="lb-pop-item" onClick={onAddTab}>
        Legg til fane
      </button>
      <div className="lb-menu-sec">
        <span>Farge</span>
        <div className="lb-swatches">
          {WIDGET_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`lb-swatch${widget.color === c ? " on" : ""}`}
              style={{ background: `rgb(${COLORS[c].rgb})` }}
              title={COLORS[c].label}
              aria-label={COLORS[c].label}
              aria-pressed={widget.color === c}
              onClick={() => onColor(c)}
            />
          ))}
        </div>
      </div>
      {columns > 1 && (
        <div className="lb-menu-sec">
          <span>Flytt til kolonne</span>
          <div className="lb-seg small">
            {Array.from({ length: columns }, (_, i) => (
              <button key={i} type="button" className={widget.column === i ? "on" : ""} onClick={() => onMove(i)}>
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" role="menuitem" className="lb-pop-item danger" onClick={onDelete}>
        Slett widget
      </button>
    </div>
  );
}

function Tabs({
  widget,
  editing,
  onSelect,
  onRename,
  onRemove
}: {
  widget: BoardWidget;
  editing: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="lb-tabs" role="tablist">
      {widget.tabs.map((t, i) => {
        const active = t.id === widget.activeTab;
        const label = t.name || `Fane ${i + 1}`;
        return editing && active ? (
          <span key={t.id} className="lb-tab on editing">
            <input value={t.name} placeholder={`Fane ${i + 1}`} maxLength={60} onChange={(e) => onRename(t.id, e.target.value)} aria-label="Navn på fanen" />
            {widget.tabs.length > 1 && (
              <button type="button" onClick={() => window.confirm(`Slette fanen «${label}» og innholdet i den?`) && onRemove(t.id)} aria-label="Slett fanen" title="Slett fanen">
                ×
              </button>
            )}
          </span>
        ) : (
          <button key={t.id} type="button" role="tab" aria-selected={active} className={`lb-tab${active ? " on" : ""}`} onClick={() => onSelect(t.id)}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Widget bodies ---------- */

function Favicon({ url }: { url: string }) {
  const host = linkHost(url);
  const [broken, setBroken] = useState(false);
  if (!host || broken) return <span className="lb-fav fallback" aria-hidden="true">{isPdfUrl(url) ? "📄" : "•"}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="lb-fav" src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`} alt="" width={16} height={16} loading="lazy" onError={() => setBroken(true)} />
  );
}

function LinksBody({ tab, editing, setTab }: { tab: BoardTab; editing: boolean; setTab: (fn: (t: BoardTab) => BoardTab) => void }) {
  const links = tab.links ?? [];
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");

  const add = () => {
    const clean = cleanUrl(url);
    if (!clean) {
      setErr("Skriv en gyldig adresse, for eksempel felleskatalogen.no");
      return;
    }
    const name = title.trim() || linkHost(clean)?.replace(/^www\./, "") || clean;
    setTab((t) => ({ ...t, links: [...(t.links ?? []), { id: newId("l"), title: name, url: clean }] }));
    setTitle("");
    setUrl("");
    setErr("");
  };
  const move = (i: number, d: number) =>
    setTab((t) => {
      const l = [...(t.links ?? [])];
      const j = i + d;
      if (j < 0 || j >= l.length) return t;
      [l[i], l[j]] = [l[j], l[i]];
      return { ...t, links: l };
    });

  if (!editing) {
    return links.length === 0 ? (
      <p className="lb-empty">Ingen lenker ennå. Trykk ✎ for å legge til.</p>
    ) : (
      <ul className="lb-links">
        {links.map((l) => (
          <li key={l.id}>
            <a href={isPdfUrl(l.url) ? skjemaHref(l.url, l.title) : l.url} target="_blank" rel="noopener noreferrer" title={l.url}>
              <Favicon url={l.url} />
              <span>{l.title}</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="lb-edit">
      <ul className="lb-edit-links">
        {links.map((l, i) => (
          <li key={l.id}>
            <Favicon url={l.url} />
            <input
              value={l.title}
              onChange={(e) => setTab((t) => ({ ...t, links: (t.links ?? []).map((x) => (x.id === l.id ? { ...x, title: e.target.value } : x)) }))}
              aria-label="Navn"
            />
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Flytt opp">↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === links.length - 1} aria-label="Flytt ned">↓</button>
            <button type="button" className="danger" onClick={() => setTab((t) => ({ ...t, links: (t.links ?? []).filter((x) => x.id !== l.id) }))} aria-label="Fjern">×</button>
          </li>
        ))}
      </ul>
      <form
        className="lb-add-link"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Adresse (https://…)" aria-label="Adresse" />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Navn (valgfritt)" aria-label="Navn" />
        <button type="submit" className="lb-btn primary">Legg til</button>
      </form>
      {err && <p className="lb-error">{err}</p>}
    </div>
  );
}

const MD_ACTIONS: { label: string; title: string; wrap?: [string, string]; line?: string }[] = [
  { label: "B", title: "Fet", wrap: ["**", "**"] },
  { label: "I", title: "Kursiv", wrap: ["*", "*"] },
  { label: "U", title: "Understreket", wrap: ["__", "__"] },
  { label: "H", title: "Overskrift", line: "# " },
  { label: "•", title: "Punktliste", line: "- " },
  { label: "1.", title: "Nummerert liste", line: "1. " },
  { label: "🔗", title: "Lenke", wrap: ["[", "](https://)"] }
];

function NotesBody({ tab, editing, setTab, onStartEdit }: { tab: BoardTab; editing: boolean; setTab: (fn: (t: BoardTab) => BoardTab) => void; onStartEdit: () => void }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const html = useMemo(() => renderMarkdown(tab.text ?? ""), [tab.text]);

  const apply = (a: (typeof MD_ACTIONS)[number]) => {
    const el = ref.current;
    if (!el) return;
    const v = el.value;
    const s = el.selectionStart;
    const e = el.selectionEnd;
    let next: string;
    let caret: number;
    if (a.wrap) {
      const sel = v.slice(s, e) || (a.label === "🔗" ? "tekst" : "");
      next = v.slice(0, s) + a.wrap[0] + sel + a.wrap[1] + v.slice(e);
      caret = s + a.wrap[0].length + sel.length;
    } else {
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      next = v.slice(0, lineStart) + a.line + v.slice(lineStart);
      caret = e + a.line!.length;
    }
    setTab((t) => ({ ...t, text: next }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  if (!editing) {
    return tab.text?.trim() ? (
      <div className="lb-note-view" dangerouslySetInnerHTML={{ __html: html }} onDoubleClick={onStartEdit} />
    ) : (
      <p className="lb-empty">Tomt notat. Trykk ✎ for å skrive.</p>
    );
  }
  return (
    <div className="lb-edit">
      <div className="lb-md-tools">
        {MD_ACTIONS.map((a) => (
          <button key={a.title} type="button" title={a.title} aria-label={a.title} onMouseDown={(e) => e.preventDefault()} onClick={() => apply(a)}>
            {a.label}
          </button>
        ))}
      </div>
      <textarea
        ref={ref}
        className="lb-note-input"
        value={tab.text ?? ""}
        onChange={(e) => setTab((t) => ({ ...t, text: e.target.value }))}
        rows={Math.min(18, Math.max(5, (tab.text ?? "").split("\n").length + 1))}
        placeholder={"# Overskrift\n**fet**, *kursiv*, - punkt\nLim inn lenker, de blir klikkbare."}
        autoFocus
      />
    </div>
  );
}

function TodoBody({ tab, setTab }: { tab: BoardTab; setTab: (fn: (t: BoardTab) => BoardTab) => void }) {
  const items = tab.items ?? [];
  const [text, setText] = useState("");
  const done = items.filter((i) => i.done).length;
  return (
    <div className="lb-todo">
      {items.length > 0 && (
        <div className="lb-progress" aria-label={`${done} av ${items.length} fullført`}>
          <span style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      <ul>
        {items.map((it) => (
          <li key={it.id} className={it.done ? "done" : ""}>
            <label>
              <input type="checkbox" checked={it.done} onChange={() => setTab((t) => ({ ...t, items: (t.items ?? []).map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)) }))} />
              <span>{it.text}</span>
            </label>
            <button type="button" onClick={() => setTab((t) => ({ ...t, items: (t.items ?? []).filter((x) => x.id !== it.id) }))} aria-label="Fjern">
              ×
            </button>
          </li>
        ))}
      </ul>
      <form
        className="lb-todo-add"
        onSubmit={(e) => {
          e.preventDefault();
          const v = text.trim();
          if (!v) return;
          setTab((t) => ({ ...t, items: [...(t.items ?? []), { id: newId("i"), text: v.slice(0, 500), done: false }] }));
          setText("");
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ny oppgave" aria-label="Ny oppgave" />
      </form>
      {done > 0 && (
        <button type="button" className="lb-link-btn" onClick={() => setTab((t) => ({ ...t, items: (t.items ?? []).filter((x) => !x.done) }))}>
          Fjern fullførte ({done})
        </button>
      )}
    </div>
  );
}

/* News: fetched through /api/rss and kept for the session, so tabs and re-renders don't refetch. */
const feedCache = new Map<string, { at: number; feed?: Feed; error?: string }>();
const FEED_TTL = 10 * 60 * 1000;

async function loadFeed(url: string, force = false): Promise<{ feed?: Feed; error?: string }> {
  const hit = feedCache.get(url);
  if (hit && !force && Date.now() - hit.at < FEED_TTL) return hit;
  try {
    const res = await fetch(`/api/rss?url=${encodeURIComponent(url)}`);
    const j = await res.json();
    const out = res.ok ? { at: Date.now(), feed: j as Feed } : { at: Date.now(), error: String(j?.error ?? "Kunne ikke hente") };
    feedCache.set(url, out);
    return out;
  } catch {
    return { error: "Kunne ikke hente nyhetene." };
  }
}

const feedName = (url: string, feed?: Feed) =>
  BUILTIN_FEEDS.find((f) => f.url === url)?.name ?? feed?.title ?? linkHost(url) ?? url;

/** A stable colour per source, for the small label in a combined list. */
function sourceHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function ago(iso?: string): string {
  if (!iso) return "";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} t`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} d`;
  return new Date(iso).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });
}

function RssBody({ tab, editing, setTab }: { tab: BoardTab; editing: boolean; setTab: (fn: (t: BoardTab) => BoardTab) => void }) {
  const feeds = useMemo(() => tab.feeds ?? [], [tab.feeds]);
  const [state, setState] = useState<{ items: (FeedItem & { source: string })[]; errors: string[]; loading: boolean }>({ items: [], errors: [], loading: true });
  const [custom, setCustom] = useState("");
  const [customErr, setCustomErr] = useState("");
  const [showAll, setShowAll] = useState(false);

  const refresh = useCallback(
    async (force = false) => {
      setState((s) => ({ ...s, loading: true }));
      const results = await Promise.all(feeds.map(async (u) => ({ u, r: await loadFeed(u, force) })));
      const items: (FeedItem & { source: string })[] = [];
      const errors: string[] = [];
      for (const { u, r } of results) {
        if (r.feed) items.push(...r.feed.items.map((i) => ({ ...i, source: feedName(u, r.feed) })));
        else errors.push(`${feedName(u)}: ${r.error}`);
      }
      items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
      setState({ items, errors, loading: false });
    },
    [feeds]
  );

  useEffect(() => {
    if (!editing) refresh();
  }, [refresh, editing]);

  if (editing) {
    const toggle = (url: string) =>
      setTab((t) => {
        const f = t.feeds ?? [];
        return { ...t, feeds: f.includes(url) ? f.filter((x) => x !== url) : [...f, url] };
      });
    const own = feeds.filter((f) => !BUILTIN_FEEDS.some((b) => b.url === f));
    return (
      <div className="lb-edit">
        {FEED_GROUPS.map((g) => (
          <div key={g} className="lb-feed-group">
            <p className="lb-edit-label">{g}</p>
            {BUILTIN_FEEDS.filter((f) => f.group === g).map((f) => (
              <label key={f.id} className="lb-check">
                <input type="checkbox" checked={feeds.includes(f.url)} onChange={() => toggle(f.url)} /> {f.name}
                {f.note && <small className="lb-feed-note">{f.note}</small>}
              </label>
            ))}
          </div>
        ))}
        {own.length > 0 && <p className="lb-edit-label">Egne</p>}
        {own.map((u) => (
          <label key={u} className="lb-check">
            <input type="checkbox" checked onChange={() => toggle(u)} /> <span className="lb-url">{u}</span>
          </label>
        ))}
        <form
          className="lb-add-link"
          onSubmit={(e) => {
            e.preventDefault();
            const u = cleanUrl(custom);
            if (!u || !u.startsWith("https://")) {
              setCustomErr("Skriv en https-adresse til en RSS- eller Atom-strøm.");
              return;
            }
            if (!feeds.includes(u)) setTab((t) => ({ ...t, feeds: [...(t.feeds ?? []), u].slice(0, 16) }));
            setCustom("");
            setCustomErr("");
          }}
        >
          <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Egen RSS-adresse (https://…)" aria-label="Egen RSS-adresse" />
          <button type="submit" className="lb-btn primary">Legg til</button>
        </form>
        {customErr && <p className="lb-error">{customErr}</p>}
        <label className="lb-edit-label lb-filter-label" htmlFor={`f-${tab.id}`}>
          Filter
        </label>
        <input
          id={`f-${tab.id}`}
          className="lb-filter-input"
          value={tab.filter ?? ""}
          maxLength={200}
          onChange={(e) => {
            const v = e.target.value;
            setTab((t) => ({ ...t, filter: v }));
          }}
          placeholder="F.eks. primary care, guideline, hypertensjon"
        />
        <p className="lb-hint">Skill ord med komma. Bare saker der et av ordene står i tittelen eller ingressen vises. Tomt viser alt.</p>
      </div>
    );
  }

  if (feeds.length === 0) return <p className="lb-empty">Ingen kilder valgt. Trykk ✎ for å velge.</p>;
  const words = filterWords(tab.filter);
  const matching = words.length ? state.items.filter((i) => matchesFilter(words, `${i.title} ${i.summary ?? ""}`)) : state.items;
  const shown = showAll ? matching.slice(0, 40) : matching.slice(0, 8);
  return (
    <div className="lb-rss">
      {state.loading && state.items.length === 0 && <p className="lb-empty">Henter nyheter …</p>}
      {words.length > 0 && !state.loading && (
        <p className="lb-filter-note">
          {matching.length} av {state.items.length} saker passer filteret «{words.join(", ")}»
        </p>
      )}
      <ul className="lb-news">
        {shown.map((i) => (
          <li key={i.link}>
            <a href={i.link} target="_blank" rel="noopener noreferrer" title={i.summary}>
              {i.title}
            </a>
            <small>
              {feeds.length > 1 && <span className="lb-src" style={{ ["--src-h" as string]: String(sourceHue(i.source)) }}>{i.source}</span>}
              {ago(i.date)}
            </small>
          </li>
        ))}
      </ul>
      {state.errors.map((e) => (
        <p key={e} className="lb-error small">{e}</p>
      ))}
      <div className="lb-rss-foot">
        {matching.length > 8 && (
          <button type="button" className="lb-link-btn" onClick={() => setShowAll((s) => !s)}>
            {showAll ? "Vis færre" : `Vis flere (${Math.min(40, matching.length) - 8})`}
          </button>
        )}
        <button type="button" className="lb-link-btn" onClick={() => refresh(true)} disabled={state.loading}>
          {state.loading ? "Henter …" : "Oppdater"}
        </button>
      </div>
    </div>
  );
}
