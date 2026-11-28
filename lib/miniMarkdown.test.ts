import { describe, expect, it } from "vitest";
import { renderMarkdown, safeHref } from "./miniMarkdown";

describe("renderMarkdown", () => {
  it("formats headings, emphasis, lists and links", () => {
    const html = renderMarkdown(
      "# Spirometri\n**Viktig**: *se* video\nhttps://www.youtube.com/watch?v=k4HLyLAZPUQ\n\n- en\n- [to](https://ex.no/a)\n\n1. Validere\n2. Oppsummere"
    );
    expect(html).toContain("<h3>Spirometri</h3>");
    expect(html).toContain("<strong>Viktig</strong>: <em>se</em> video");
    expect(html).toContain('<a href="https://www.youtube.com/watch?v=k4HLyLAZPUQ" target="_blank" rel="noopener noreferrer">');
    expect(html).toContain('<ul><li>en</li><li><a href="https://ex.no/a"');
    expect(html).toContain("<ol><li>Validere</li><li>Oppsummere</li></ol>");
  });

  it("escapes HTML and refuses unsafe links", () => {
    const html = renderMarkdown('<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror=y>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain("&lt;script&gt;");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("www.fhi.no")).toBe("https://www.fhi.no");
  });

  it("keeps a URL with & intact and stops before punctuation", () => {
    const html = renderMarkdown("Se https://ex.no/?a=1&t=0s.");
    expect(html).toContain('href="https://ex.no/?a=1&amp;t=0s"');
    expect(html).toContain("</a>.");
  });
});
