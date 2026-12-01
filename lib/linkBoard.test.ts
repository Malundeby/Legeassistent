import { describe, expect, it } from "vitest";
import { BUILTIN_FEEDS, cleanBoard, cleanUrl, filterWords, matchesFilter, columnWidgets, defaultBoard, moveWidget, newWidget, setColumns, shortestColumn, searchUrl, engineForLink, moveItem, dropIndex, type Board } from "./linkBoard";

const board = (): Board => ({
  v: 2,
  columns: 3,
  background: "standard",
  transparency: 0,
  widgets: [
    { ...newWidget("links", 0), id: "a" },
    { ...newWidget("notes", 0), id: "b" },
    { ...newWidget("todo", 1), id: "c" }
  ]
});

describe("link board", () => {
  it("accepts only safe link addresses", () => {
    expect(cleanUrl("felleskatalogen.no")).toBe("https://felleskatalogen.no/");
    expect(cleanUrl("/pdfs/x.pdf")).toBe("/pdfs/x.pdf");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("//evil.example")).toBeNull();
    expect(cleanUrl("data:text/html,hi")).toBeNull();
  });

  it("cleans stored data and drops what does not belong", () => {
    const b = cleanBoard({
      v: 2,
      columns: 12,
      transparency: 3,
      widgets: [
        { kind: "links", title: "", column: 9, color: "neon", tabs: [{ name: "A", links: [{ title: "x", url: "javascript:x" }, { title: "NEL", url: "https://nel.no" }] }] },
        { kind: "rss", tabs: [{ feeds: ["https://fhi.no/rss", "http://usikker.no/rss", "hdir", "file:///etc"] }] },
        "rubbish"
      ]
    })!;
    expect(b.columns).toBe(7);
    expect(b.transparency).toBe(0.8);
    expect(b.widgets).toHaveLength(2);
    expect(b.widgets[0]).toMatchObject({ title: "Lenker", column: 6, color: "standard" });
    expect(b.widgets[0].tabs[0].links).toHaveLength(1);
    expect(b.widgets[1].tabs[0].feeds).toEqual(["https://fhi.no/rss", "hdir"]);
    expect(cleanBoard({ v: 1 })).toBeNull();
    expect(cleanBoard([])).toBeNull();
  });

  it("moves widgets between and within columns", () => {
    let b = moveWidget(board(), "b", 1, "c");
    expect(columnWidgets(b, 1).map((w) => w.id)).toEqual(["b", "c"]);
    b = moveWidget(b, "a", 1, null);
    expect(columnWidgets(b, 1).map((w) => w.id)).toEqual(["b", "c", "a"]);
    expect(columnWidgets(b, 0)).toHaveLength(0);
    expect(shortestColumn(b)).toBe(0);
  });

  it("moves widgets from removed columns", () => {
    const b = setColumns({ ...board(), widgets: [...board().widgets, { ...newWidget("links", 2), id: "d" }] }, 2);
    expect(b.columns).toBe(2);
    expect(b.widgets.find((w) => w.id === "d")!.column).toBe(1);
  });

  it("builds the default board with a RELIS search and a news widget", () => {
    const b = defaultBoard([{ title: "Medisin", items: [{ label: "RELIS", url: "https://relis.no/" }] }], 4);
    expect(b.widgets.map((w) => w.kind)).toEqual(["search", "links", "rss"]);
    expect(b.widgets[0].column).toBe(0);
    expect(b.widgets[2].tabs[0].feeds).toContain("hdir");
  });
});


describe("news filter and feed groups", () => {
  it("splits and matches filter words", () => {
    const w = filterWords(" Primary care, guideline ,x,");
    expect(w).toEqual(["primary care", "guideline"]);
    expect(matchesFilter(w, "New GUIDELINE for asthma")).toBe(true);
    expect(matchesFilter(w, "Cardiac surgery outcomes")).toBe(false);
    expect(matchesFilter([], "anything")).toBe(true);
  });

  it("keeps the filter and built-in feeds when cleaning", () => {
    const b = cleanBoard({
      v: 2,
      columns: 3,
      widgets: [{ id: "a", kind: "rss", column: 0, tabs: [{ id: "t", name: "", feeds: BUILTIN_FEEDS.map((f) => f.url), filter: "guideline" }] }]
    });
    expect(b!.widgets[0].tabs[0].feeds).toHaveLength(BUILTIN_FEEDS.length);
    expect(b!.widgets[0].tabs[0].filter).toBe("guideline");
  });
});

describe("link view", () => {
  it("keeps the icon view for link widgets only", () => {
    const b = cleanBoard({
      v: 2,
      columns: 2,
      widgets: [
        { id: "a", kind: "links", column: 0, view: "ikoner", tabs: [{ id: "t", links: [] }] },
        { id: "b", kind: "notes", column: 1, view: "ikoner", tabs: [{ id: "u", text: "" }] },
        { id: "c", kind: "links", column: 0, view: "rart", tabs: [{ id: "v", links: [] }] }
      ]
    })!;
    expect(b.widgets.map((w) => w.view)).toEqual(["ikoner", undefined, undefined]);
  });

  it("keeps search widgets and builds the RELIS search address", () => {
    const b = cleanBoard({
      v: 2,
      columns: 2,
      widgets: [
        { kind: "search", tabs: [{ engine: "relis" }] },
        { kind: "search", tabs: [{ engine: "ukjent" }] }
      ]
    })!;
    expect(b.widgets.map((w) => [w.kind, w.title, w.tabs[0].engine])).toEqual([
      ["search", "RELIS", "relis"],
      ["search", "RELIS", "relis"]
    ]);
    expect(searchUrl("relis", "  metformin amming ")).toBe("https://relis.no/sok/?cases%5Bquery%5D=metformin%20amming");
    expect(searchUrl("relis", "a&b=c")).toBe("https://relis.no/sok/?cases%5Bquery%5D=a%26b%3Dc");
    expect(searchUrl("relis", "   ")).toBeNull();
    expect(searchUrl("koble", "amoksicillin mikstur")).toBe("https://koble.info/legemidler/?name=amoksicillin%20mikstur");
    expect(engineForLink("https://www.relis.no/")?.id).toBe("relis");
    expect(engineForLink("https://koble.info/legemidler")?.id).toBe("koble");
    expect(engineForLink("https://www.felleskatalogen.no/medisin")?.id).toBe("felleskatalogen");
    expect(engineForLink("https://www.legemiddelhandboka.no/")?.id).toBe("lmh");
    expect(engineForLink("https://nhi.no/")).toBeNull();
    expect(engineForLink("https://www.legehandboka.no/")?.id).toBe("nel");
    expect(engineForLink("https://metodebok.no/index.php?action=home")?.id).toBe("metodebok");
    expect(engineForLink("https://www.helsebiblioteket.no/innhold/retningslinjer/pediatri/generell-veileder-i-pediatri")?.id).toBe("pediatri");
    expect(engineForLink("https://www.helsebiblioteket.no/")).toBeNull();
    expect(engineForLink("https://metodebok.no/bok/elektrolytt")).toBeNull();
    expect(engineForLink("https://metodebok.no/index.php?action=book&book=gynekologi")).toBeNull();
    expect(searchUrl("pediatri", "feberkramper")).toBe("https://www.helsebiblioteket.no/sok/pediatri?q=feberkramper");
    expect(engineForLink("https://brukerhandboken.no/")?.id).toBe("brukerhandboken");
    expect(searchUrl("nel", "hyponatremi")).toBe("https://legehandboka.no/sok?q=hyponatremi");
    expect(searchUrl("metodebok", "akutt nyresvikt")).toBe("https://metodebok.no/index.php?action=search&phrase=akutt%20nyresvikt");
    expect(searchUrl("felleskatalogen", "Glucophage")).toBe("https://www.felleskatalogen.no/medisin/sok?sokord=Glucophage");
    expect(searchUrl("lmh", "metformin amming")).toBe("https://www.legemiddelhandboka.no/search?term=metformin%20amming");
    expect(engineForLink("/skjema")).toBeNull();
    const k = newWidget("search", 1, "koble");
    expect([k.title, k.tabs[0].engine]).toEqual(["Koble", "koble"]);
    expect(cleanBoard({ v: 2, columns: 2, widgets: [k] })!.widgets[0].tabs[0].engine).toBe("koble");
  });

  it("moves a dragged row to where it is dropped", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(["a", "b"], 1, 9)).toEqual(["a", "b"].slice(0, 1).concat("b"));
    const mids = [10, 40, 70, 100];
    expect(dropIndex(mids, 0, 5)).toBe(0);
    expect(dropIndex(mids, 0, 75)).toBe(2);
    expect(dropIndex(mids, 0, 200)).toBe(3);
    expect(dropIndex(mids, 3, 30)).toBe(1);
  });
});
