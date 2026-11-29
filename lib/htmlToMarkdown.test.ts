// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { htmlToMarkdown } from "./htmlToMarkdown";
import { renderMarkdown } from "./miniMarkdown";

const md = (html: string) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return htmlToMarkdown(d);
};

describe("htmlToMarkdown", () => {
  it("keeps inline formatting", () => {
    expect(md("Hei <b>fet</b>, <i>kursiv </i>og <u>linje</u>")).toBe("Hei **fet**, *kursiv* og __linje__");
    expect(md('<span style="font-weight: 700;">x</span>')).toBe("**x**");
  });

  it("turns editor lines into lines", () => {
    expect(md("første<div>andre</div><div><br></div><div>tredje</div>")).toBe("første\nandre\n\ntredje");
    expect(md("a<br>b")).toBe("a\nb");
  });

  it("keeps headings, lists, links and dividers", () => {
    expect(md("<h3>Tittel</h3><ul><li>en</li><li><b>to</b></li></ul><ol><li>x</li><li>y</li></ol><hr>")).toBe(
      "# Tittel\n- en\n- **to**\n1. x\n2. y\n---"
    );
    expect(md('<a href="https://vg.no">VG</a> og <a href="https://fhi.no">https://fhi.no</a>')).toBe(
      "[VG](https://vg.no) og https://fhi.no"
    );
    expect(md('<a href="javascript:alert(1)">farlig</a>')).toBe("farlig");
  });

  it("round-trips through the renderer", () => {
    const text = "# Vakt\n**Husk** *dette* og __hint__\n- punkt en\n- punkt to\n\n1. a\n2. b\n\n[FHI](https://www.fhi.no)";
    const html = renderMarkdown(text);
    expect(renderMarkdown(md(html))).toBe(html);
  });
});
