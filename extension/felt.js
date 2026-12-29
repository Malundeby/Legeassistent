/* Runs in ordinary web pages: hurtigkoder, quick search and insertion.
   What the user types is only compared with the codes here. It is never stored or sent. */
(() => {
  const { codeBefore, codeMap, search, excerpt } = LAFraser;
  const ownSite = /(^|\.)legeassistent\.no$/.test(location.hostname);
  const topHost = (() => {
    try {
      const a = location.ancestorOrigins;
      return new URL(a && a.length ? a[a.length - 1] : location.href).hostname;
    } catch {
      return location.hostname;
    }
  })();

  let phrases = [];
  let codes = new Map();
  let settings = { avslatt: [], sokevalg: "siste", sistSokt: "navn" };
  const enabled = () => !settings.avslatt.includes(topHost);

  const KEYS = ["fraser", "avslatt", "sokevalg", "sistSokt"];
  function apply(d) {
    if (d.fraser) {
      phrases = d.fraser;
      codes = codeMap(phrases);
    }
    for (const k of ["avslatt", "sokevalg", "sistSokt"]) if (d[k] !== undefined) settings[k] = d[k];
  }
  chrome.storage.local.get(KEYS).then(apply);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    apply(Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.newValue])));
  });

  // ---------- fields ----------
  const TEXT_TYPES = new Set(["text", "search", "url", "tel"]);

  function deepActive(doc = document) {
    let el = doc.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  /** The editable element for a target, or null. Password fields are never included. */
  function editable(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.localName === "textarea") return el.readOnly || el.disabled ? null : el;
    if (el.localName === "input") return TEXT_TYPES.has(el.type) && !el.readOnly && !el.disabled ? el : null;
    if (!el.isContentEditable) return null;
    let host = el;
    while (host.parentElement?.isContentEditable) host = host.parentElement;
    return host;
  }
  const isBox = (el) => el.localName === "textarea" || el.localName === "input";

  /** Where the cursor last was: { el, range?, url } */
  let last = null;
  let reported = null;

  function remember() {
    if (palette) return;
    const el = editable(deepActive());
    if (!el) return;
    last = { el, range: isBox(el) ? null : currentRange(el), url: location.href };
    if (!ownSite && reported !== el && document.hasFocus()) {
      reported = el;
      message({ type: "felt" });
    }
  }
  function message(m) {
    try {
      chrome.runtime.sendMessage(m).catch(() => undefined);
    } catch {
      /* the extension was updated; the page must be reloaded */
    }
  }
  function currentRange(el) {
    const s = (el.getRootNode().getSelection?.() ?? document.getSelection());
    if (!s?.rangeCount) return null;
    const r = s.getRangeAt(0);
    return el.contains(r.commonAncestorContainer) ? r.cloneRange() : null;
  }
  window.addEventListener("focusin", () => { reported = null; remember(); }, true);
  window.addEventListener("focus", () => { reported = null; remember(); }, true);
  document.addEventListener("selectionchange", remember, true);

  // ---------- insertion ----------
  /** Inserts at the cursor through the browser's own editing, so undo and the page's own handling still work. */
  function insertAt(el, text) {
    if (isBox(el)) {
      if (el.localName === "input") text = text.replace(/\s*\n\s*/g, " ");
      const start = el.selectionStart, end = el.selectionEnd, before = el.value;
      if (document.execCommand("insertText", false, text) && el.value !== before) return true;
      const proto = el.localName === "textarea" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const next = before.slice(0, start) + text + before.slice(end);
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, next);
      el.setSelectionRange(start + text.length, start + text.length);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: text }));
      return el.value === next;
    }
    let ok = true;
    text.split("\n").forEach((line, i) => {
      if (i) ok = document.execCommand("insertLineBreak") && ok;
      if (line) ok = document.execCommand("insertText", false, line) && ok;
    });
    return ok;
  }

  function insertRemembered(text) {
    const { el, range } = last;
    el.focus({ preventScroll: true });
    if (range) {
      const s = el.getRootNode().getSelection?.() ?? document.getSelection();
      s.removeAllRanges();
      s.addRange(range);
    }
    const ok = insertAt(el, text);
    if (ok) el.scrollIntoView?.({ block: "nearest" });
    return ok;
  }

  // ---------- 1: hurtigkode ----------
  function textBeforeCursor(el) {
    if (isBox(el)) {
      if (el.selectionStart !== el.selectionEnd) return null;
      return el.value.slice(Math.max(0, el.selectionStart - 60), el.selectionStart);
    }
    const s = el.getRootNode().getSelection?.() ?? document.getSelection();
    if (!s?.isCollapsed || s.anchorNode?.nodeType !== 3) return null;
    return s.anchorNode.data.slice(Math.max(0, s.anchorOffset - 60), s.anchorOffset);
  }

  function expand() {
    const el = editable(deepActive());
    if (!el) return false;
    const before = textBeforeCursor(el);
    const found = before && codeBefore(before);
    const phrase = found && codes.get(found.code);
    if (!phrase) return false;
    if (isBox(el)) {
      el.setSelectionRange(el.selectionStart - found.length, el.selectionStart);
    } else {
      const s = el.getRootNode().getSelection?.() ?? document.getSelection();
      const { anchorNode, anchorOffset } = s;
      s.setBaseAndExtent(anchorNode, anchorOffset - found.length, anchorNode, anchorOffset);
    }
    insertAt(el, phrase.body);
    remember();
    return true;
  }

  // ---------- keys ----------
  window.addEventListener("keydown", (e) => {
    // Only real key presses. A page must not be able to pull phrases out by itself.
    if (!e.isTrusted) return;
    if (palette) {
      paletteKey(e);
      e.stopImmediatePropagation();
      return;
    }
    if (!enabled() || e.isComposing) return;
    const altGr = e.getModifierState("AltGraph") || (e.ctrlKey && e.altKey);
    if (e.code === "Space" && altGr) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openPalette();
      return;
    }
    if ((e.key === " " || e.key === "Tab") && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && expand()) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  // The page must neither react to typing in the search field nor pull focus out of it.
  for (const t of ["keyup", "keypress", "focusin", "focusout", "beforeinput", "input"]) {
    window.addEventListener(t, (e) => {
      if (!palette || e.target !== palette.host) return;
      if (t === "input") palette.update();
      e.stopImmediatePropagation();
    }, true);
  }

  // ---------- 3: quick search ----------
  let palette = null;

  const CSS = `
:host{all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important}
*{box-sizing:border-box}
.bak{position:absolute;inset:0;background:rgba(40,25,15,.28)}
.boks{position:relative;margin:min(12vh,90px) auto 0;width:min(620px,calc(100vw - 16px));max-height:min(560px,calc(100vh - 16px - min(12vh,90px)));display:flex;flex-direction:column;background:#faf5ec;color:#4a3527;border:1px solid #e2cdb0;border-radius:14px;box-shadow:0 18px 50px rgba(40,25,15,.35);font:14px/1.45 system-ui,"Segoe UI",sans-serif;overflow:hidden}
.topp{padding:10px 10px 8px;border-bottom:1px solid #e2cdb0}
input{width:100%;height:38px;border:1px solid #d8bf9d;border-radius:9px;padding:0 12px;font:16px system-ui,"Segoe UI",sans-serif;color:#3c2a1f;background:#fff;outline:none}
input:focus{border-color:#b5573f;box-shadow:0 0 0 2px #f2e2da}
.valg{display:flex;align-items:center;gap:6px;margin-top:8px}
.valg button{border:1px solid #d8bf9d;background:none;border-radius:999px;padding:3px 11px;font:13px system-ui,"Segoe UI",sans-serif;color:#6b5240;cursor:pointer}
.valg button[aria-pressed=true]{background:#f2e2da;border-color:#b5573f;color:#9a4630;font-weight:600}
.valg span{margin-left:auto;font-size:12px;color:#7a5f4a}
.liste{overflow:auto;padding:6px;min-height:60px}
.rad{padding:8px 10px;border-radius:9px;cursor:pointer}
.rad[aria-selected=true]{background:#f2e2da;box-shadow:inset 3px 0 0 #b5573f}
.navn{font-weight:600;color:#3c2a1f}
code{margin-left:7px;padding:1px 6px;border-radius:5px;background:#e7d9c6;font:600 12px ui-monospace,Consolas,monospace;color:#5d4636}
.sti{font-size:12px;color:#7a5f4a}
.utdrag{font-size:13px;color:#6b5240}
mark{background:#f7d58a;color:inherit;border-radius:3px}
.tom{padding:20px;text-align:center;color:#6b5240}
.bunn{padding:7px 12px;border-top:1px solid #e2cdb0;font-size:12px;color:#7a5f4a}`;

  function h(tag, props = {}, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  }

  function openPalette() {
    if (palette || !document.documentElement) return;
    remember();
    // A code or text in a field this page has since removed must not be a target.
    const active = editable(deepActive());
    const target = active && last?.el === active ? last : null;

    const host = document.createElement("legeassistent-sok");
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    const input = h("input", { type: "text", spellcheck: false, autocomplete: "off" });
    input.setAttribute("aria-label", "Søk i fraser");
    const nameBtn = h("button", { type: "button", textContent: "Navn og hurtigkode" });
    const allBtn = h("button", { type: "button", textContent: "Hele teksten" });
    const count = h("span");
    count.setAttribute("aria-live", "polite");
    const list = h("div", { className: "liste" });
    list.setAttribute("role", "listbox");
    const backdrop = h("div", { className: "bak" });
    const foot = h("div", {
      className: "bunn",
      textContent: target ? "Enter setter inn   ·   Tab bytter søkemåte   ·   Esc lukker" : "Ingen skrivefelt er valgt. Enter kopierer frasen   ·   Tab bytter søkemåte   ·   Esc lukker",
    });
    const box = h("div", { className: "boks" }, h("div", { className: "topp" }, input, h("div", { className: "valg" }, nameBtn, allBtn, count)), list, foot);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Hurtigsøk i fraser");
    root.append(backdrop, box);

    const p = (palette = { host, target, hits: [], index: 0, mode: settings.sokevalg === "siste" ? settings.sistSokt : settings.sokevalg });

    p.setMode = (mode) => {
      p.mode = mode;
      settings.sistSokt = mode;
      chrome.storage.local.set({ sistSokt: mode });
      p.update();
      input.focus();
    };
    p.update = () => {
      const q = input.value;
      nameBtn.setAttribute("aria-pressed", String(p.mode === "navn"));
      allBtn.setAttribute("aria-pressed", String(p.mode === "alt"));
      p.hits = search(phrases, q, p.mode);
      p.index = 0;
      p.more = !p.hits.length && p.mode === "navn" ? search(phrases, q, "alt").length : 0;
      count.textContent = q.trim() ? `${p.hits.length} treff` : "";
      list.replaceChildren(
        ...(p.hits.length
          ? p.hits.map((x, i) => {
              const [a, b, c] = excerpt(x.body, q);
              const row = h("div", { className: "rad" },
                h("div", {}, h("span", { className: "navn", textContent: x.title }), ...(x.code ? [h("code", { textContent: `.${x.code}` })] : [])),
                h("div", { className: "sti", textContent: x.own ? "Mine fraser" : `Fellespakken › ${x.path}` }),
                h("div", { className: "utdrag" }, a, ...(b ? [h("mark", { textContent: b })] : []), c));
              row.setAttribute("role", "option");
              row.addEventListener("mousedown", (e) => { e.preventDefault(); if (e.isTrusted) choose(i); });
              return row;
            })
          : [h("div", {
              className: "tom",
              textContent: !phrases.length
                ? "Frasene er ikke hentet ennå. Klikk på utvidelsens ikon og velg Hent nå."
                : !q.trim() ? "Skriv for å søke, for eksempel rygg."
                : p.more ? `Ingen treff i navn eller hurtigkode. Trykk Enter for ${p.more} treff i hele teksten.` : "Ingen treff.",
            })])
      );
      p.mark();
    };
    p.mark = () => {
      if (!p.hits.length) return;
      [...list.children].forEach((r, i) => r.setAttribute("aria-selected", String(i === p.index)));
      list.children[p.index]?.scrollIntoView({ block: "nearest" });
    };

    nameBtn.addEventListener("click", () => p.setMode("navn"));
    allBtn.addEventListener("click", () => p.setMode("alt"));
    backdrop.addEventListener("mousedown", (e) => { e.preventDefault(); closePalette(); });

    // Inside an open modal dialog everything outside it is blocked, so join the dialog.
    (target?.el.closest?.("dialog[open]") ?? document.body ?? document.documentElement).append(host);
    p.update();
    input.focus();
  }

  function closePalette(refocus = true) {
    const p = palette;
    if (!p) return;
    palette = null;
    p.host.remove();
    if (refocus && p.target?.el.isConnected) {
      p.target.el.focus({ preventScroll: true });
      if (p.target.range) {
        const s = document.getSelection();
        s.removeAllRanges();
        s.addRange(p.target.range);
      }
    }
  }

  function choose(i) {
    const p = palette;
    const phrase = p?.hits[i];
    if (!phrase) return;
    closePalette(false);
    if (p.target?.el.isConnected) {
      last = p.target;
      if (insertRemembered(phrase.body)) return;
    }
    copy(phrase);
  }

  async function copy(phrase) {
    try {
      await navigator.clipboard.writeText(phrase.body);
      toast(`Kopiert: ${phrase.title}`);
    } catch {
      toast("Frasen kunne ikke settes inn her. Åpne den på legeassistent.no.");
    }
  }

  function toast(text) {
    const host = document.createElement("legeassistent-melding");
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`:host{all:initial!important;position:fixed!important;left:50%!important;bottom:24px!important;transform:translateX(-50%)!important;z-index:2147483647!important}div{background:#3c2a1f;color:#fff;font:14px system-ui,"Segoe UI",sans-serif;padding:9px 16px;border-radius:9px}`);
    root.adoptedStyleSheets = [sheet];
    const box = h("div", { textContent: text });
    box.setAttribute("role", "status");
    root.append(box);
    (document.body ?? document.documentElement).append(host);
    setTimeout(() => host.remove(), 2600);
  }

  function paletteKey(e) {
    const p = palette;
    if (e.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      if (p.hits.length) p.index = (p.index + step + p.hits.length) % p.hits.length;
      p.mark();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (p.hits.length) choose(p.index);
      else if (p.more) p.setMode("alt");
    } else if (e.key === "Tab") {
      e.preventDefault();
      p.setMode(p.mode === "navn" ? "alt" : "navn");
    } else if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    }
  }

  // ---------- messages from the service worker and popup ----------
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.type === "apne-sok") {
      // Every frame gets this; only the one the user is in opens the search.
      const inFrame = ["iframe", "frame"].includes(document.activeElement?.localName);
      if (enabled() && document.hasFocus() && !inFrame) palette ? closePalette() : openPalette();
    }
    if (msg.type === "vert" && window === window.top) reply({ host: topHost, pa: enabled() });
    if (msg.type === "sett-inn-sist") {
      const el = last?.el;
      if (!enabled() || !el?.isConnected || !editable(el) || !el.getClientRects().length) reply({ ok: false, reason: "ingen-felt" });
      // Same field, but another page (often another patient): make the user click first.
      else if (last.url !== location.href) reply({ ok: false, reason: "endret-side" });
      else reply(insertRemembered(msg.text) ? { ok: true, host: topHost } : { ok: false, reason: "ingen-felt" });
    }
  });
})();
