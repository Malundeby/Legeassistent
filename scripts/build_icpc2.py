"""
Builds public/icpc2.json for the Diagnoser tab.

Sources (both from Helsedirektoratet):
  1. FAT, the code system API: every ICPC-2 code with inclusion, exclusion,
     criteria and ICD-10 references.
     https://fat.kote.helsedirektoratet.no/api/code-systems/icpc2?pageSize=3000
  2. "Fil 1 <år> - ICPC-2 koderegister med utvidet termsett (flere linjer per
     kode)" (Excel) from https://www.helsedirektoratet.no/digitalisering-og-e-helse/helsefaglige-kodeverk/icpc
     which has the extra search terms (synonyms).

Run once a year when the new files are out:
  python3 scripts/build_icpc2.py <fat.json> <fil1.xlsx> <fil3.xlsx> <år>
(Fil 3 is "Konverteringsfil ICPC-2 til ICD-10", used when FAT has no main ICD-10 reference.)
(download the two files first; needs openpyxl).
"""
import html
import json
import re
import sys

import openpyxl


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def rows(table_html):
    """Rows of a FAT html table as (text, [linked codes])."""
    out = []
    for tr in re.findall(r"<tr>([\s\S]*?)</tr>", table_html or ""):
        codes = re.findall(r'href="#([A-Z]\d\d)"', tr)
        t = text(re.sub(r"<a [^>]*>[\s\S]*?</a>", " ", tr))
        if t or codes:
            out.append((t, codes))
    return out


def more_info(s):
    """kriterie, merk, vurder (with codes), ICD-10 main ref and ICD-10 terms from moreInfo."""
    s = s or ""
    marks = list(re.finditer(r"<i>\s*([^<:]+):\s*</i>", s))
    info = {}
    for i, m in enumerate(marks):
        key = m.group(1).strip().lower()
        body = s[m.end() : marks[i + 1].start() if i + 1 < len(marks) else len(s)]
        if key in ("kriterie", "merk"):
            info[key] = text(body)
        elif key == "vurder":
            info["vurder"] = [[text(t), c] for t, c in re.findall(r">([^<>]+?)\s*<a href=\"#([A-Z]\d\d)\"", body)]
        elif key == "hovedref":
            code = re.findall(r"concept/([A-Z0-9.]+)", body)
            if code:
                info["icd"] = [code[0], text(re.sub(r"<a [^>]*>[\s\S]*?</a>", "", body))]
        elif key == "termer":
            terms = [[text(t).strip(" ,"), c] for t, c in re.findall(r'([^,<>]+?)\s*<a href="/codesystem/ICD-10/concept/([A-Z0-9.]+)"', body)]
            terms = [t for t in terms if t[0]]
            if terms:
                info["icdTerms"] = terms
    return info


def kind(code):
    n = int(code[1:3])
    return "s" if n < 30 else "p" if n < 70 else "d"


def main(fat_path, xlsx_path, icd_path, year):
    fat = json.load(open(fat_path, encoding="utf-8"))["data"]
    chapters = {c["codeValue"]: c["nameNorwegian"] for c in fat if c["hierarchyLevel"] == 0}

    syn = {}
    ws = openpyxl.load_workbook(xlsx_path, read_only=True).worksheets[0]
    for i, r in enumerate(ws.iter_rows(values_only=True)):
        if i == 0 or not r[0] or not r[1]:
            continue
        syn.setdefault(str(r[0]).strip(), []).append(str(r[1]).strip())

    icd_main = {}
    ws = openpyxl.load_workbook(icd_path, read_only=True).worksheets[0]
    for i, r in enumerate(ws.iter_rows(values_only=True)):
        if i and r[0] and r[2]:
            icd_main.setdefault(str(r[0]).strip(), [str(r[2]).strip(), str(r[3] or "").strip()])

    codes = []
    for c in fat:
        code = c["codeValue"]
        if c["hierarchyLevel"] != 2 or not c.get("active") or not re.fullmatch(r"[A-Z]\d\d", code):
            continue
        title = c["nameNorwegian"].strip()
        item = {"c": code, "t": title, "k": kind(code)}
        inc = [t for t, _ in rows(c.get("inclusion")) if t]
        exc = [[t, codes_[0] if codes_ else ""] for t, codes_ in rows(c.get("exclusion")) if t]
        if inc:
            item["inc"] = inc
        if exc:
            item["exc"] = exc
        item.update(more_info(c.get("moreInfo")))
        if "icd" not in item and code in icd_main:
            item["icd"] = icd_main[code]
        s = [t for t in dict.fromkeys(syn.get(code, [])) if t.lower() != title.lower()]
        if s:
            item["syn"] = s
        codes.append(item)

    out = {"year": year, "source": "Helsedirektoratet, FAT og ICPC-2 koderegister med utvidet termsett", "chapters": chapters, "codes": codes}
    with open("public/icpc2.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(len(codes), "koder")


if __name__ == "__main__":
    main(*sys.argv[1:5])
