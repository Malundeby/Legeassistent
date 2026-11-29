/**
 * Turns the HTML of the note editor (a contentEditable box) back into the small
 * Markdown subset that lib/miniMarkdown.ts renders, so notes are still stored as
 * plain text. Only bold, italic, underline, headings, lists, links, line breaks
 * and dividing lines are kept; everything else becomes its text.
 */
import { safeHref } from "./miniMarkdown";

const BLOCK = new Set(["DIV", "P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "HR", "BLOCKQUOTE", "PRE"]);

/** Wraps text in a marker, keeping spaces at the edges outside it. */
function wrap(inner: string, mark: string): string {
  if (!inner.trim()) return inner;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!;
  return `${m[1]}${mark}${m[2]}${mark}${m[3]}`;
}

function styleFlags(el: Element) {
  const st = (el.getAttribute("style") ?? "").toLowerCase();
  return {
    bold: /font-weight:\s*(bold|[6-9]00)/.test(st),
    italic: /font-style:\s*italic/.test(st),
    underline: /text-decoration[^;]*underline/.test(st)
  };
}

function inline(node: Node): string {
  if (node.nodeType === 3) return (node.textContent ?? "").replace(/ /g, " ").replace(/\n/g, " ");
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const tag = el.tagName;
  if (tag === "BR") return "\n";
  let inner = Array.from(el.childNodes).map(inline).join("");
  if (tag === "B" || tag === "STRONG") return wrap(inner, "**");
  if (tag === "I" || tag === "EM") return wrap(inner, "*");
  if (tag === "U" || tag === "INS") return wrap(inner, "__");
  if (tag === "A") {
    const href = safeHref(el.getAttribute("href") ?? "");
    if (!href) return inner;
    const text = inner.trim();
    return !text || text === href || `https://${text}` === href ? href : `[${text}](${href})`;
  }
  if (tag === "SPAN" || tag === "FONT") {
    const f = styleFlags(el);
    if (f.underline) inner = wrap(inner, "__");
    if (f.italic) inner = wrap(inner, "*");
    if (f.bold) inner = wrap(inner, "**");
  }
  return inner;
}

export function htmlToMarkdown(root: Node): string {
  const lines: string[] = [];
  let cur = "";
  const pushCur = () => {
    lines.push(...cur.split("\n").map((l) => l.trimEnd()));
    cur = "";
  };

  const walk = (parent: Node) => {
    for (const node of Array.from(parent.childNodes)) {
      const el = node.nodeType === 1 ? (node as Element) : null;
      if (!el || !BLOCK.has(el.tagName)) {
        if (el?.tagName === "BR") pushCur();
        else cur += inline(node);
        continue;
      }
      if (cur) pushCur();
      const tag = el.tagName;
      if (tag === "HR") {
        lines.push("---");
      } else if (/^H[1-6]$/.test(tag)) {
        const text = inline(el).replace(/\n/g, " ").trim();
        // miniMarkdown shows # as the larger heading and ## as the smaller one.
        if (text) lines.push(`${tag === "H1" || tag === "H2" || tag === "H3" ? "#" : "##"} ${text}`);
      } else if (tag === "UL" || tag === "OL") {
        let n = 1;
        for (const li of Array.from(el.children)) {
          const text = inline(li).replace(/\n/g, " ").trim();
          if (text) lines.push(tag === "OL" ? `${n++}. ${text}` : `- ${text}`);
        }
      } else if (tag === "LI") {
        const text = inline(el).replace(/\n/g, " ").trim();
        if (text) lines.push(`- ${text}`);
      } else {
        const before = lines.length;
        walk(el);
        if (cur) pushCur();
        if (lines.length === before) lines.push(""); // an empty line (<div><br></div>)
        if (tag === "P") lines.push("");
      }
    }
  };
  walk(root);
  if (cur) pushCur();
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
