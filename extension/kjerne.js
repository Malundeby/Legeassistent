/* Pure helpers shared by the content script, popup and tests. No DOM, no chrome.* */
(function (root) {
  const normalize = (s) => String(s ?? "").toLocaleLowerCase("nb").normalize("NFC");

  /** The hurtigkode right before the cursor, e.g. "rygg" in "Status .rygg". Needs a space or line start before the dot. */
  function codeBefore(text) {
    const m = /(?:^|\s)\.([\p{L}\p{N}_-]{1,40})$/u.exec(text);
    return m ? { code: normalize(m[1]), length: m[1].length + 1 } : null;
  }

  /** code -> phrase. The user's own phrase wins over the shared one. */
  function codeMap(phrases) {
    const map = new Map();
    for (const p of phrases) if (p.code && !p.own) map.set(p.code, p);
    for (const p of phrases) if (p.code && p.own) map.set(p.code, p);
    return map;
  }

  /** mode "navn": title and code only. mode "alt": also text and category. All words must match. */
  function search(phrases, query, mode, limit = 50) {
    const words = normalize(query).split(/\s+/).map((w) => w.replace(/^\.+/, "")).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const p of phrases) {
      const title = normalize(p.title);
      const code = p.code ?? "";
      const rest = mode === "alt" ? normalize(`${p.body} ${p.path ?? ""}`) : "";
      let score = p.own ? 1 : 0;
      let ok = true;
      for (const w of words) {
        if (code === w) score += 1000;
        else if (code.includes(w)) score += 100;
        else if (title.includes(w)) score += 10;
        else if (!rest.includes(w)) { ok = false; break; }
      }
      if (ok) hits.push({ p, score });
    }
    hits.sort((a, b) => b.score - a.score || a.p.title.localeCompare(b.p.title, "nb"));
    return hits.slice(0, limit).map((h) => h.p);
  }

  /** A short piece of the text around the first word found, split so the word can be marked. */
  function excerpt(body, query, length = 110) {
    const flat = String(body).replace(/\s+/g, " ").trim();
    const low = flat.toLocaleLowerCase("nb");
    for (const w of normalize(query).split(/\s+/).map((x) => x.replace(/^\.+/, "")).filter(Boolean)) {
      const i = low.indexOf(w);
      if (i < 0) continue;
      const start = Math.max(0, i - 40);
      const end = Math.min(flat.length, Math.max(i + w.length, start + length));
      return [(start ? "…" : "") + flat.slice(start, i), flat.slice(i, i + w.length), flat.slice(i + w.length, end) + (end < flat.length ? "…" : "")];
    }
    return [flat.slice(0, length) + (flat.length > length ? "…" : ""), "", ""];
  }

  /** One flat list from the answer of /api/fraser/pakke. */
  function fromPackage(data) {
    const pick = (x, own) => ({
      id: String(x.id), title: String(x.title), body: String(x.body).replace(/\r\n?/g, "\n"),
      code: x.code ? normalize(x.code) : null, path: own ? "Mine fraser" : String(x.path ?? ""), own,
    });
    return [...data.egne.map((x) => pick(x, true)), ...data.felles.map((x) => pick(x, false))];
  }

  root.LAFraser = { normalize, codeBefore, codeMap, search, excerpt, fromPackage };
})(globalThis);
