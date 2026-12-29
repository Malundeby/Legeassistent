/* Runs in ordinary web pages: hurtigkoder, quick search and insertion.
   What the user types is only compared with the codes here. It is never stored or sent. */
(() => {
  const { codeBefore, codeMap, search, excerpt } = LAFraser;
  const { CURSOR, parse, plain, html, hasFormat, visible } = LASmart;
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
  const selectionOf = (el) => el.getRootNode().getSelection?.() ?? document.getSelection();

  /** Plain text at the cursor through the browser's own editing, so undo and the page's own handling still work. */
  function insertPlain(el, text) {
    if (isBox(el)) {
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

  /** Puts the cursor in front of `rest`, the text just inserted. Counts letters only, since
      a line break can be a <br> or a new block depending on the editor. */
  function moveBefore(el, rest) {
    const sel = selectionOf(el);
    const nodes = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const end = document.createRange();
    end.setStart(el, 0);
    end.setEnd(sel.focusNode, sel.focusOffset);
    while (walk.nextNode()) if (end.intersectsNode(walk.currentNode)) nodes.push(walk.currentNode);
    let left = rest.replaceAll("\n", "").length;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const length = n === sel.focusNode ? sel.focusOffset : n.length;
      // At a line break the cursor belongs at the end of the line before.
      if (length > left || (length === left && !rest.startsWith("\n"))) return sel.collapse(n, length - left);
      left -= length;
    }
  }

  /** Into a rich text field. Editors that handle paste themselves (CKEditor, Quill, TinyMCE …) get it
      that way, since they undo changes made behind their back. Other fields use the browser's editing. */
  function insertRich(el, markup) {
    const formatted = hasFormat(markup) && el.getAttribute("contenteditable") !== "plaintext-only";
    const clean = markup.replaceAll(CURSOR, "");
    const rest = (formatted ? visible(markup) : plain(markup)).split(CURSOR)[1];
    // The editor must first notice what is selected. The code is replaced by the insertion.
    setTimeout(() => {
      const data = new DataTransfer();
      if (formatted) data.setData("text/html", html(clean));
      data.setData("text/plain", plain(clean));
      const before = el.innerHTML;
      const node = selectionOf(el).anchorNode;
      const at = node && el.contains(node) ? (node.nodeType === 1 ? node : node.parentElement) : el;
      const taken = !at.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true, composed: true }));
      if (!taken && !(formatted && document.execCommand("insertHTML", false, html(clean)))) insertPlain(el, plain(clean));
      setTimeout(() => {
        // Some editors refuse the paste without inserting anything.
        if (taken && el.isConnected && el.innerHTML === before) insertPlain(el, plain(clean));
        if (rest) moveBefore(el, rest);
        remember();
      }, taken ? 200 : 0);
    }, 20);
    return true;
  }

  /** Inserts finished text (may have formatting marks and a cursor mark) at the cursor. */
  function insertAt(el, markup) {
    if (!isBox(el)) return insertRich(el, markup);
    let text = plain(markup);
    if (el.localName === "input") text = text.replace(/\s*\n\s*/g, " ");
    const [first, rest] = text.split(CURSOR);
    const start = el.selectionStart;
    const ok = insertPlain(el, first + (rest ?? ""));
    if (ok && rest) el.setSelectionRange(start + first.length, start + first.length);
    return ok;
  }

  /** Back to the remembered field and place, then insert. codeLength: how much right before the cursor to replace. */
  function insertRemembered(markup, codeLength = 0) {
    const { el, range } = last;
    el.focus({ preventScroll: true });
    if (range) {
      const s = selectionOf(el);
      s.removeAllRanges();
      s.addRange(range);
    }
    if (codeLength) selectBack(el, codeLength);
    const ok = insertAt(el, markup);
    if (ok) el.scrollIntoView?.({ block: "nearest" });
    return ok;
  }

  function selectBack(el, length) {
    if (isBox(el)) return el.setSelectionRange(el.selectionStart - length, el.selectionStart);
    const { anchorNode, anchorOffset } = selectionOf(el);
    selectionOf(el).setBaseAndExtent(anchorNode, anchorOffset - length, anchorNode, anchorOffset);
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
    const smart = parse(phrase.body);
    if (smart.prompts.length) {
      // The code stays in the field until the form is filled in, so Esc changes nothing.
      remember();
      openForm(openShell(last), phrase, smart, found.length);
      return true;
    }
    selectBack(el, found.length);
    insertAt(el, smart.render());
    remember();
    return true;
  }

  // ---------- keys ----------
  window.addEventListener("keydown", (e) => {
    // Only real key presses. A page must not be able to pull phrases out by itself.
    if (!e.isTrusted) return;
    if (palette) {
      if (!e.isComposing) palette.key(e);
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
.skjema{overflow:auto;padding:12px 14px}
.skjema h2{margin:0 0 10px;font-size:16px;color:#3c2a1f}
.felt{margin-bottom:12px}
.felt>.ledd{display:block;margin-bottom:4px;font-size:13px;font-weight:600;color:#5d4636}
.svar{display:flex;flex-wrap:wrap;gap:6px;border-radius:9px;outline:none;padding:2px}
.svar:focus{box-shadow:0 0 0 2px #b5573f}
.svar button{border:1px solid #d8bf9d;background:#fff;border-radius:8px;padding:5px 11px;font:14px system-ui,"Segoe UI",sans-serif;color:#4a3527;cursor:pointer;text-align:left}
.svar button[aria-checked=true]{background:#b5573f;border-color:#b5573f;color:#fff}
.svar button small{opacity:.65;margin-right:6px}
.vis{border-top:1px dashed #d8bf9d;padding-top:10px;color:#4a3527;overflow-wrap:anywhere}
.vis p,.vis ul,.vis ol,.vis h3{margin:0 0 6px}.vis h3{font-size:15px}.vis ul,.vis ol{padding-left:22px}
.knapper{display:flex;gap:8px;justify-content:flex-end;padding:0 14px 12px}
.knapper button{height:34px;border:1px solid #b5573f;border-radius:8px;padding:0 14px;font:600 14px system-ui,"Segoe UI",sans-serif;cursor:pointer;background:none;color:#9a4630}
.knapper button.hoved{background:#b5573f;color:#fff}
.bunn{padding:7px 12px;border-top:1px solid #e2cdb0;font-size:12px;color:#7a5f4a}`;

  function h(tag, props = {}, ...children) {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  }

  /** The frame shared by the search and the form: backdrop, box and where to insert. */
  function openShell(target) {
    const host = document.createElement("legeassistent-sok");
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    const backdrop = h("div", { className: "bak" });
    const box = h("div", { className: "boks" });
    box.setAttribute("role", "dialog");
    root.append(backdrop, box);
    backdrop.addEventListener("mousedown", (e) => { e.preventDefault(); closePalette(); });
    // Inside an open modal dialog everything outside it is blocked, so join the dialog.
    (target?.el.closest?.("dialog[open]") ?? document.body ?? document.documentElement).append(host);
    return (palette = { host, root, box, target, update() {}, key() {} });
  }

  function openPalette() {
    if (palette || !document.documentElement) return;
    remember();
    // A field this page has since removed must not be a target.
    const active = editable(deepActive());
    const target = active && last?.el === active ? last : null;
    const p = openShell(target);

    const input = h("input", { type: "text", spellcheck: false, autocomplete: "off" });
    input.setAttribute("aria-label", "Søk i fraser");
    const nameBtn = h("button", { type: "button", textContent: "Navn og hurtigkode" });
    const allBtn = h("button", { type: "button", textContent: "Hele teksten" });
    const count = h("span");
    count.setAttribute("aria-live", "polite");
    const list = h("div", { className: "liste" });
    list.setAttribute("role", "listbox");
    const foot = h("div", {
      className: "bunn",
      textContent: target ? "Enter setter inn   ·   Tab bytter søkemåte   ·   Esc lukker" : "Ingen skrivefelt er valgt. Enter kopierer frasen   ·   Tab bytter søkemåte   ·   Esc lukker",
    });
    p.box.append(h("div", { className: "topp" }, input, h("div", { className: "valg" }, nameBtn, allBtn, count)), list, foot);
    p.box.setAttribute("aria-label", "Hurtigsøk i fraser");
    Object.assign(p, { hits: [], index: 0, mode: settings.sokevalg === "siste" ? settings.sistSokt : settings.sokevalg, key: searchKey });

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
              const [a, b, c] = excerpt(plain(x.body), q);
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
    const smart = parse(phrase.body);
    if (smart.prompts.length) openForm(p, phrase, smart);
    else finish(phrase.title, smart.render());
  }

  /** Closes the box and puts the text in the field, or on the clipboard when there is none. */
  function finish(title, markup, codeLength = 0) {
    const p = palette;
    closePalette(false);
    if (p.target?.el.isConnected) {
      last = p.target;
      if (insertRemembered(markup, codeLength)) return;
    }
    copy(title, markup.replaceAll(CURSOR, ""));
  }

  async function copy(title, markup) {
    try {
      const item = { "text/plain": new Blob([plain(markup)], { type: "text/plain" }) };
      if (hasFormat(markup)) item["text/html"] = new Blob([html(markup)], { type: "text/html" });
      await navigator.clipboard.write([new ClipboardItem(item)]);
      toast(`Kopiert: ${title}`);
    } catch {
      toast("Frasen kunne ikke settes inn her. Åpne den på legeassistent.no.");
    }
  }

  // ---------- form for smart text ----------
  function openForm(p, phrase, smart, codeLength = 0) {
    const values = {};
    const stops = [];
    const preview = h("div", { className: "vis" });
    const foot = h("div", { className: "bunn" });
    foot.setAttribute("aria-live", "polite");
    const insertBtn = h("button", { type: "button", className: "hoved", textContent: p.target ? "Sett inn" : "Kopier" });
    const cancelBtn = h("button", { type: "button", textContent: "Avbryt" });

    const rows = smart.prompts.map((q) => {
      let control;
      if (q.type === "felt") {
        control = h("input", { type: "text", autocomplete: "off", spellcheck: false });
        control.setAttribute("aria-label", q.label);
        control.read = () => (values[q.key] = control.value);
      } else {
        const names = q.type === "valg" ? q.options : ["Ta med"];
        control = h("div", { className: "svar", tabIndex: 0 });
        control.setAttribute("role", q.type === "valg" ? "radiogroup" : "group");
        control.setAttribute("aria-label", q.type === "valg" ? q.label : q.text);
        const buttons = names.map((name, i) => {
          const b = h("button", { type: "button", tabIndex: -1 }, ...(q.type === "valg" && i < 9 ? [h("small", { textContent: String(i + 1) })] : []), plain(name));
          b.setAttribute("role", q.type === "valg" ? "radio" : "checkbox");
          b.addEventListener("mousedown", (e) => e.preventDefault());
          b.addEventListener("click", () => { control.pick(i); control.focus(); });
          return b;
        });
        control.append(...buttons);
        control.show = () => buttons.forEach((b, i) => b.setAttribute("aria-checked", String(q.type === "valg" ? values[q.key] === i : Boolean(values[q.key]))));
        control.pick = (i) => {
          if (i < 0 || i >= names.length) return;
          values[q.key] = q.type === "valg" ? i : !values[q.key];
          control.show();
          p.update();
        };
        control.step = (d) => {
          if (q.type !== "valg") return;
          const at = values[q.key];
          control.pick(at === undefined ? (d > 0 ? 0 : names.length - 1) : (at + d + names.length) % names.length);
        };
        control.show();
      }
      stops.push(control);
      return h("div", { className: "felt" }, h("span", { className: "ledd", textContent: q.type === "valgfri" ? plain(q.text) : q.label }), control);
    });
    stops.push(insertBtn, cancelBtn);

    const submit = () => finish(phrase.title, smart.render(values), codeLength);
    insertBtn.addEventListener("click", submit);
    cancelBtn.addEventListener("click", () => closePalette());

    p.update = () => {
      for (const s of stops) s.read?.();
      // html() escapes everything and adds only its own tags.
      preview.innerHTML = trusted(html(smart.render(values).replaceAll(CURSOR, "")));
      const n = smart.missing(values);
      foot.textContent = (n ? `${n} felt er ikke fylt ut og blir merket med [ ] i teksten` : "Alt er fylt ut") + "   ·   Tab neste   ·   Piler eller tall velger   ·   Enter setter inn   ·   Esc lukker";
    };
    p.key = (e) => {
      const at = stops.indexOf(p.root.activeElement);
      const c = stops[at];
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (e.key === "Escape") { e.preventDefault(); closePalette(); }
      else if (e.key === "Tab") {
        e.preventDefault();
        stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        c === cancelBtn ? closePalette() : submit();
      } else if (c?.pick && step) { e.preventDefault(); c.step(step); }
      else if (c?.pick && e.key === " ") { e.preventDefault(); c.pick(0); }
      else if (c?.pick && /^[1-9]$/.test(e.key)) { e.preventDefault(); c.pick(Number(e.key) - 1); }
    };

    p.box.replaceChildren(
      h("div", { className: "skjema" }, h("h2", { textContent: phrase.title }), ...rows, preview),
      h("div", { className: "knapper" }, cancelBtn, insertBtn),
      foot
    );
    p.box.setAttribute("aria-label", `Fyll ut ${phrase.title}`);
    p.update();
    stops[0].focus();
  }

  /** Pages may demand TrustedHTML (Google and others). */
  let policy;
  function trusted(s) {
    if (!window.trustedTypes) return s;
    try {
      policy ??= trustedTypes.createPolicy("legeassistent-fraser", { createHTML: (x) => x });
      return policy.createHTML(s);
    } catch {
      return s;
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

  function searchKey(e) {
    const p = palette;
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
