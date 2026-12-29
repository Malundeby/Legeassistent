"use client";

import { useMemo, useRef, useState } from "react";
import { parseSmart, plainText, richHtml, withoutCursor, type SmartValues } from "@/app/utils/smarttekst";

const SMART: { label: string; text: string }[] = [
  { label: "Dagens dato", text: "{dato}" },
  { label: "Dato om 14 dager", text: "{dato+14}" },
  { label: "Dato om 3 måneder", text: "{dato+3m}" },
  { label: "Dato med månedsnavn", text: "{dato lang}" },
  { label: "Ukedag", text: "{ukedag}" },
  { label: "Ukenummer", text: "{uke}" },
  { label: "Klokkeslett", text: "{klokkeslett}" },
  { label: "Felt å fylle ut", text: "{felt: antall dager}" },
  { label: "Valg mellom flere", text: "{valg: høyre | venstre | bilateralt}" },
  { label: "Valgfri setning", text: "{valgfri: Ingen utstråling til ben.}" },
  { label: "Her skal markøren stå", text: "{markør}" },
  { label: "Navnet mitt", text: "{navn}" },
  { label: "Signaturen min", text: "{signatur}" },
];

/** The text of a phrase, with buttons for formatting and smart fields, and a preview. */
export function TextEditor({ id, value, onChange, autoFocus }: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const smart = useMemo(() => parseSmart(value), [value]);
  const preview = withoutCursor(smart.render());
  const special = preview !== value || plainText(preview) !== preview || /^\s*([-•]|\d+[.)]) /m.test(value);

  /** Replaces the selection and selects `select` characters from `from` within the new text. */
  function replace(start: number, end: number, text: string, from: number, length: number) {
    const el = ref.current!;
    el.focus();
    el.setSelectionRange(start, end);
    // Through the browser's own editing, so Ctrl+Z works.
    if (!el.ownerDocument.execCommand("insertText", false, text)) onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => el.setSelectionRange(start + from, start + from + length));
  }
  function wrap(mark: string) {
    const { selectionStart: a, selectionEnd: b } = ref.current!;
    const raw = value.slice(a, b);
    const text = raw.trim() || "tekst";
    const lead = raw.trim() ? raw.length - raw.trimStart().length : 0;
    const tail = raw.trim() ? raw.length - raw.trimEnd().length : raw.length;
    // Marks work within one line, so each selected line gets its own.
    const marked = text.split("\n").map((l) => (l.trim() ? `${mark}${l}${mark}` : l)).join("\n");
    replace(a + lead, b - tail, marked, marked.includes("\n") ? 0 : mark.length, marked.includes("\n") ? marked.length : text.length);
  }
  function lines(prefix: (i: number) => string) {
    const { selectionStart: a, selectionEnd: b } = ref.current!;
    const start = value.lastIndexOf("\n", a - 1) + 1;
    const next = value.indexOf("\n", b);
    const end = next < 0 ? value.length : next;
    const text = value
      .slice(start, end)
      .split("\n")
      .map((l, i) => prefix(i) + l.replace(/^\s*(?:#{1,3}|[-•]|\d{1,2}[.)]) +/, ""))
      .join("\n");
    replace(start, end, text, text.length, 0);
  }

  return (
    <>
      <div className="fk-tools" role="toolbar" aria-label="Formatering">
        <button type="button" title="Fet" aria-label="Fet" onClick={() => wrap("**")}><b>F</b></button>
        <button type="button" title="Kursiv" aria-label="Kursiv" onClick={() => wrap("//")}><i>K</i></button>
        <button type="button" title="Understreket" aria-label="Understreket" onClick={() => wrap("__")}><u>U</u></button>
        <button type="button" onClick={() => lines(() => "# ")}>Overskrift</button>
        <button type="button" onClick={() => lines(() => "- ")}>• Liste</button>
        <button type="button" onClick={() => lines((i) => `${i + 1}. `)}>1. Liste</button>
        <select
          aria-label="Sett inn smartfelt"
          value=""
          onChange={(e) => {
            const text = e.target.value;
            const { selectionStart: a, selectionEnd: b } = ref.current!;
            const m = /^\{\w+: /.exec(text);
            // The example text is selected, ready to be written over.
            replace(a, b, text, m ? m[0].length : text.length, m ? text.length - m[0].length - 1 : 0);
          }}
        >
          <option value="" disabled>Smartfelt…</option>
          {SMART.map((s) => (
            <option key={s.text} value={s.text}>{s.label}</option>
          ))}
        </select>
      </div>
      <textarea id={id} ref={ref} value={value} onChange={(e) => onChange(e.target.value)} rows={7} maxLength={8000} autoFocus={autoFocus} />
      {smart.errors.map((e) => (
        <p key={e} className="fk-err">{e}</p>
      ))}
      {special && value.trim() && (
        <>
          <span className="fk-label">Forhåndsvisning</span>
          <div className="fk-preview" dangerouslySetInnerHTML={{ __html: richHtml(preview) }} />
        </>
      )}
    </>
  );
}

/** Asks for the values of a phrase with smart fields before it is copied or inserted. */
export function FillForm({
  title,
  body,
  canInsert,
  onCopy,
  onInsert,
  onClose,
}: {
  title: string;
  body: string;
  canInsert: boolean;
  onCopy: (markup: string) => void;
  onInsert: (markup: string) => void;
  onClose: () => void;
}) {
  const smart = useMemo(() => parseSmart(body), [body]);
  const [values, setValues] = useState<SmartValues>({});
  const set = (key: string, v: string | number | boolean) => setValues((o) => ({ ...o, [key]: v }));
  const markup = smart.render(values);
  const missing = smart.missing(values);

  return (
    <form
      className="fk-form"
      onSubmit={(e) => {
        e.preventDefault();
        (canInsert ? onInsert : onCopy)(markup);
      }}
    >
      <b>{title}</b>
      {smart.prompts.map((p, i) =>
        p.type === "felt" ? (
          <div key={p.key} className="fk-fill">
            <label htmlFor={`fk-f${i}`}>{p.label}</label>
            <input id={`fk-f${i}`} autoFocus={i === 0} autoComplete="off" value={String(values[p.key] ?? "")} onChange={(e) => set(p.key, e.target.value)} />
          </div>
        ) : p.type === "valg" ? (
          <fieldset key={p.key} className="fk-fill">
            <legend>{p.label}</legend>
            {p.options!.map((o, n) => (
              <label key={n} className="fk-pick">
                <input type="radio" name={`fk-v${i}`} autoFocus={i === 0 && n === 0} checked={values[p.key] === n} onChange={() => set(p.key, n)} />
                {plainText(o)}
              </label>
            ))}
          </fieldset>
        ) : (
          <label key={p.key} className="fk-pick">
            <input type="checkbox" autoFocus={i === 0} checked={Boolean(values[p.key])} onChange={(e) => set(p.key, e.target.checked)} />
            {plainText(p.text!)}
          </label>
        )
      )}
      <span className="fk-label">Slik blir teksten</span>
      <div className="fk-preview" dangerouslySetInnerHTML={{ __html: richHtml(withoutCursor(markup)) }} />
      {missing > 0 && <p className="fk-ctx" role="status">{missing} felt er ikke fylt ut og blir merket med [ ] i teksten.</p>}
      <div className="fk-row">
        <button type="button" className="fk-btn" onClick={onClose}>Avbryt</button>
        <button type={canInsert ? "button" : "submit"} className={`fk-btn${canInsert ? "" : " fk-primary"}`} onClick={canInsert ? () => onCopy(markup) : undefined}>Kopier</button>
        {canInsert && <button type="submit" className="fk-btn fk-primary">Sett inn</button>}
      </div>
    </form>
  );
}
