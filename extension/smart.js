/* Smart text and simple formatting. The website and the extension both use this file,
   so a phrase always gives the same result. No DOM, no chrome.*

   Smart text:  {dato} {dato+14} {dato+3m} {dato lang} {ukedag} {uke+2} {klokkeslett}
                {felt: antall dager}  {valg: høyre | venstre}  {valg side: høyre | venstre}
                {valgfri: Ingen utstråling.}  {markør}
   Formatting:  **fet**  //kursiv//  __understreket__  "# Overskrift"  "- punkt"  "1. punkt" */
(function (root) {
  const CURSOR = "\uE000";
  const two = (n) => String(n).padStart(2, "0");

  // ---------- dates ----------
  function shift(now, n, unit) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
    if (unit === "m" || unit === "å") {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n * (unit === "å" ? 12 : 1));
      // 31 January + 1 month is the last day of February.
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else {
      d.setDate(d.getDate() + n * (unit === "u" ? 7 : 1));
    }
    return d;
  }
  function isoWeek(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  }
  const MONTHS = "januar februar mars april mai juni juli august september oktober november desember".split(" ");
  const DAYS = "søndag mandag tirsdag onsdag torsdag fredag lørdag".split(" ");

  /** The value of an automatic field such as "dato+14", or null when it is something else. */
  function auto(inner, now) {
    const m = /^(dato|ukedag|uke|klokkeslett)(\s+lang)?\s*(?:([+-])\s*(\d{1,4})\s*([dumå])?)?(\s+lang)?$/i.exec(inner.trim());
    if (!m) return null;
    const kind = m[1].toLowerCase();
    const long = Boolean(m[2] || m[6]);
    if ((long && kind !== "dato") || (kind === "klokkeslett" && m[3])) return null;
    const n = m[4] ? Number(m[4]) * (m[3] === "-" ? -1 : 1) : 0;
    const d = shift(now, n, (m[5] || (kind === "uke" ? "u" : "d")).toLowerCase());
    if (kind === "ukedag") return DAYS[d.getDay()];
    if (kind === "uke") return String(isoWeek(d));
    if (kind === "klokkeslett") return `${two(d.getHours())}:${two(d.getMinutes())}`;
    return long ? `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
  }

  // ---------- smart text ----------
  /** Splits into plain strings and { inner, raw } for each outermost {…}. */
  function tokens(text) {
    const out = [];
    let plainFrom = 0;
    let unbalanced = false;
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== "{") continue;
      let depth = 0, end = -1;
      for (let j = i; j < text.length; j++) {
        if (text[j] === "{") depth++;
        else if (text[j] === "}" && --depth === 0) { end = j; break; }
      }
      if (end < 0) { unbalanced = true; continue; }
      if (i > plainFrom) out.push(text.slice(plainFrom, i));
      out.push({ inner: text.slice(i + 1, end), raw: text.slice(i, end + 1) });
      plainFrom = end + 1;
      i = end;
    }
    if (plainFrom < text.length) out.push(text.slice(plainFrom));
    return { list: out, unbalanced };
  }
  function splitOptions(s) {
    const out = [""];
    let depth = 0;
    for (const c of s) {
      if (c === "{") depth++;
      if (c === "}") depth--;
      if (c === "|" && !depth) out.push("");
      else out[out.length - 1] += c;
    }
    return out.map((x) => x.trim()).filter(Boolean);
  }

  /** Reads a phrase. prompts are what the user must answer; render(values) gives the finished text (still with formatting marks). */
  function parse(source, now = new Date()) {
    const text = String(source).replaceAll(CURSOR, "");
    const { list, unbalanced } = tokens(text);
    const errors = unbalanced ? ["En { mangler avsluttende }."] : [];
    const prompts = [];
    const byKey = new Map();
    const nested = (s) =>
      tokens(s).list.map((t) => {
        if (typeof t === "string") return t;
        const v = auto(t.inner, now);
        if (v === null && !/^\s*(navn|signatur|lege)\s*$/i.test(t.inner)) errors.push(`${t.raw} kan ikke ligge inni et annet felt. Bare dato, uke, ukedag og klokkeslett kan det.`);
        return v ?? t.raw;
      }).join("");
    const ask = (p) => {
      if (!byKey.has(p.key)) { byKey.set(p.key, p); prompts.push(p); }
      return { prompt: byKey.get(p.key) };
    };
    /** For a choice without its own label: the words just before it. */
    const context = (before) => {
      const line = plain(before.slice(before.lastIndexOf("\n") + 1)).trim().split(/(?<=[.!?])\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).pop() ?? "";
      return line.length > 45 ? "…" + line.slice(-45).replace(/^\S*\s/, "") : line;
    };

    let sofar = "";
    const parts = list.map((t, i) => {
      if (typeof t === "string") { sofar += t; return t; }
      const inner = t.inner.trim();
      let m;
      const value = auto(inner, now);
      if (value !== null) { sofar += value; return value; }
      if (/^mark[øo]r$/i.test(inner)) return { cursor: true };
      if ((m = /^felt\s*:\s*(\S[\s\S]*)$/i.exec(inner))) {
        const label = m[1].trim();
        sofar += "…";
        return ask({ key: `felt:${label.toLowerCase()}`, type: "felt", label });
      }
      if ((m = /^valgfri\s*:\s*(\S[\s\S]*)$/i.exec(inner))) {
        return ask({ key: `valgfri:${i}`, type: "valgfri", label: "", text: nested(m[1].trim()) });
      }
      if ((m = /^valg(?:\s+([^:|]+?))?\s*:\s*(\S[\s\S]*)$/i.exec(inner))) {
        const options = splitOptions(m[2]).map(nested);
        if (options.length < 2) errors.push(`${t.raw} trenger minst to valg med | mellom.`);
        const label = m[1]?.trim() || context(sofar) || "Velg";
        sofar += "…";
        return ask({ key: m[1] ? `valg:${m[1].trim().toLowerCase()}:${options.join("|")}` : `valg:${i}`, type: "valg", label, options });
      }
      if (!/^(navn|signatur|lege)$/i.test(inner)) errors.push(`${t.raw} er ikke et kjent felt, og blir stående som vanlig tekst.`);
      sofar += t.raw;
      return t.raw;
    });

    const answered = (p, values) => (p.type === "valg" ? p.options[values[p.key]] !== undefined : p.type === "felt" ? Boolean(String(values[p.key] ?? "").trim()) : true);
    const missing = (values = {}) => prompts.filter((p) => !answered(p, values)).length;

    function render(values = {}) {
      let out = "";
      let skipSpace = false;
      let hasCursor = false;
      for (const part of parts) {
        let s;
        if (typeof part === "string") s = part;
        else if (part.cursor) { s = hasCursor ? "" : CURSOR; hasCursor = true; }
        else {
          const p = part.prompt;
          if (p.type === "felt") s = String(values[p.key] ?? "").trim() || `[${p.label}?]`;
          else if (p.type === "valg") s = p.options[values[p.key]] ?? `[VELG: ${p.options.join(" / ")}]`;
          else if (values[p.key]) s = p.text;
          else {
            // Left out: don't leave a double space or an empty line behind.
            if (/(^|\s)$/.test(out)) skipSpace = true;
            continue;
          }
        }
        if (skipSpace && s) {
          s = /(^|\n)$/.test(out) ? s.replace(/^[ \t]*\n?/, "") : s.replace(/^ /, "");
          skipSpace = false;
        }
        out += s;
      }
      return skipSpace ? out.replace(/[ \n]+$/, "") : out;
    }
    return { prompts, errors: [...new Set(errors)], render, missing };
  }

  // ---------- formatting ----------
  const INLINE = [
    [/(?<!\*)\*\*(?=[^\s*])(.+?)(?<=[^\s*])\*\*(?!\*)/g, "strong"],
    [/(?<!_)__(?=[^\s_])(.+?)(?<=[^\s_])__(?!_)/g, "u"],
    [/(?<![:/\p{L}\p{N}])\/\/(?=[^\s/])(.+?)(?<=[^\s/:])\/\/(?![/\p{L}\p{N}])/gu, "em"],
  ];
  const HEAD = /^#{1,3} +(?=\S)/;
  const BULLET = /^\s*[-•] +(?=\S)/;
  const NUMBER = /^\s*(\d{1,2})[.)] +(?=\S)/;
  const strip = (s) => INLINE.reduce((t, [re]) => t.replace(re, "$1"), s);
  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s) => INLINE.reduce((t, [re, tag]) => t.replace(re, `<${tag}>$1</${tag}>`), escape(s));

  /** The text without formatting marks. List signs stay, since they read fine as plain text. */
  function plain(markup) {
    return String(markup).split("\n").map((l) => strip(l.replace(HEAD, ""))).join("\n");
  }

  /** Groups lines into headings, lists and paragraphs. "1." is only a list when "2." follows. */
  function blocks(markup) {
    const lines = String(markup).split("\n");
    const out = [];
    const bare = (l) => (l ?? "").replaceAll(CURSOR, "");
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const last = out[out.length - 1];
      const num = NUMBER.exec(bare(l));
      const list = last?.type === "ol" && !last.done && num && Number(num[1]) === last.items.length + 1;
      if (HEAD.test(bare(l))) out.push({ type: "h", text: l.replace(/#{1,3} +/, "") });
      else if (BULLET.test(bare(l))) {
        const item = l.replace(/[-•] +/, "").trimStart();
        if (last?.type === "ul" && !last.done) last.items.push(item);
        else out.push({ type: "ul", items: [item] });
      } else if (list || (num && num[1] === "1" && NUMBER.exec(bare(lines[i + 1]))?.[1] === "2")) {
        const item = l.replace(/\d{1,2}[.)] +/, "").trimStart();
        if (list) last.items.push(item);
        else out.push({ type: "ol", items: [item] });
      } else if (!l.trim()) {
        if (last) last.done = true;
      } else if (last?.type === "p" && !last.done) last.lines.push(l);
      else out.push({ type: "p", lines: [l] });
    }
    return out;
  }

  function hasFormat(markup) {
    return blocks(markup).some((b) => b.type !== "p") || strip(markup) !== markup;
  }

  /** Safe HTML: everything is escaped, and only the tags made here are added. */
  function html(markup) {
    const list = blocks(markup);
    // One paragraph is given without <p>, so it can go in the middle of a line.
    if (list.length === 1 && list[0].type === "p") return list[0].lines.map(inline).join("<br>");
    return list.map((b) =>
      b.type === "h" ? `<h3>${inline(b.text)}</h3>`
      : b.type === "p" ? `<p>${b.lines.map(inline).join("<br>")}</p>`
      : `<${b.type}>${b.items.map((x) => `<li>${inline(x)}</li>`).join("")}</${b.type}>`
    ).join("");
  }

  /** The text as it reads in a rich text field, one line per block. Used to count cursor steps. */
  function visible(markup) {
    return blocks(markup).map((b) => strip(b.type === "h" ? b.text : (b.lines ?? b.items).join("\n"))).join("\n");
  }

  root.LASmart = { CURSOR, parse, plain, html, hasFormat, visible };
})(globalThis);
