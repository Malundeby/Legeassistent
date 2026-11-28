/**
 * A small, safe subset of Markdown for note widgets. Everything is escaped
 * first; only the formatting below is turned into HTML, and links must be
 * http(s), mailto or tel. The output can be put in innerHTML.
 *
 *   # Overskrift / ## Mindre overskrift
 *   **fet**, *kursiv*, __understreket__
 *   - punkt / 1. nummerert punkt
 *   [tekst](https://…) and bare https://… addresses become links
 *   --- becomes a dividing line
 */

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url)) return url;
  if (/^www\./i.test(url)) return `https://${url}`;
  return null;
}

const link = (href: string, text: string) =>
  `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;

/** Formatting inside one line. `text` is raw; the result is HTML. */
export function inline(text: string): string {
  // Pull out [text](url) first so the URL is not touched by the other rules.
  const parts: string[] = [];
  let rest = text;
  let out = "";
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/;
  for (let m = re.exec(rest); m; m = re.exec(rest)) {
    out += formatText(rest.slice(0, m.index));
    const href = safeHref(m[2]);
    out += href ? link(href, formatText(m[1], false)) : formatText(m[0]);
    rest = rest.slice(m.index + m[0].length);
  }
  out += formatText(rest);
  parts.push(out);
  return parts.join("");
}

function formatText(raw: string, autolink = true): string {
  let s = escape(raw);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__(.+?)__/g, "<u>$1</u>");
  s = s.replace(/(^|[\s(])\*(?!\s)(.+?)(?<!\s)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  if (autolink) {
    s = s.replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<]+[^\s<.,!?:;)'"])/g, (_m, pre: string, url: string) => {
      const plain = url.replace(/&amp;/g, "&");
      const href = safeHref(plain);
      return href ? `${pre}${link(href, url)}` : `${pre}${url}`;
    });
  }
  return s;
}

/** Whole note to HTML. */
export function renderMarkdown(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let list: "ul" | "ol" | null = null;
  let para: string[] = [];

  const flushPara = () => {
    if (para.length) html.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const closeList = () => {
    if (list) html.push(`</${list}>`);
    list = null;
  };

  for (const line of lines) {
    const t = line.trim();
    let m: RegExpMatchArray | null;
    if (!t) {
      flushPara();
      closeList();
    } else if ((m = t.match(/^(#{1,3})\s+(.+)$/))) {
      flushPara();
      closeList();
      const level = m[1].length === 1 ? 3 : 4;
      html.push(`<h${level}>${inline(m[2])}</h${level}>`);
    } else if (/^(-{3,}|\*{3,})$/.test(t)) {
      flushPara();
      closeList();
      html.push("<hr>");
    } else if ((m = t.match(/^[-*•]\s+(.+)$/))) {
      flushPara();
      if (list !== "ul") {
        closeList();
        html.push("<ul>");
        list = "ul";
      }
      html.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = t.match(/^\d+[.)]\s+(.+)$/))) {
      flushPara();
      if (list !== "ol") {
        closeList();
        html.push("<ol>");
        list = "ol";
      }
      html.push(`<li>${inline(m[1])}</li>`);
    } else {
      closeList();
      para.push(t);
    }
  }
  flushPara();
  closeList();
  return html.join("");
}
