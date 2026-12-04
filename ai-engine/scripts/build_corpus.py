"""Build the citable policy corpus from the CMS Medicare Coverage Database CSV exports.

Input: the extracted ncd_csv.zip / current_lcd_csv.zip folders. Output: artifacts/docs.json (one entry per policy, with the
states its MACs serve) and artifacts/spans.json.gz (policy text cut into ~170-word citable spans).
Only narrative policy text is kept (public domain). CPT descriptors (AMA copyright) are never read.

Usage: python ai-engine/scripts/build_corpus.py --raw data/raw/cms/ex
"""

from __future__ import annotations

import argparse
import csv
import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.text import chunk, html_to_text  # noqa: E402

ART = Path(__file__).resolve().parents[1] / "artifacts"
csv.field_size_limit(sys.maxsize)

LCD_SECTIONS = [
    ("indication", "Coverage indications, limitations and/or medical necessity"),
    ("associated_info", "Documentation requirements and associated information"),
    ("analysis_of_evidence", "Analysis of evidence (rationale for determination)"),
    ("cms_cov_policy", "CMS national coverage policy"),
]
NCD_SECTIONS = [
    ("itm_srvc_desc", "Item/service description"),
    ("indctn_lmtn", "Indications and limitations of coverage"),
    ("othr_txt", "Other"),
]


def rows(path: Path) -> list[dict]:
    with open(path, encoding="utf-8", errors="replace", newline="") as fh:
        return list(csv.DictReader(fh))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data/raw/cms/ex")
    args = ap.parse_args()
    raw = Path(args.raw)
    lcd_dir, ncd_dir = raw / "current_lcd" / "csv", raw / "ncd" / "csv"

    state = {r["state_id"]: r["state_abbrev"] for r in rows(lcd_dir / "state_lookup.csv")}
    contractors = {r["contractor_id"]: r["contractor_bus_name"] for r in rows(lcd_dir / "contractor.csv")}
    c_states: dict[str, set[str]] = defaultdict(set)
    for r in rows(lcd_dir / "contractor_jurisdiction.csv"):
        if not r["term_date"] and r["state_id"] in state:
            c_states[r["contractor_id"]].add(state[r["state_id"]])
    lcd_contractors: dict[str, set[str]] = defaultdict(set)
    for r in rows(lcd_dir / "lcd_x_contractor.csv"):
        lcd_contractors[r["lcd_id"]].add(r["contractor_id"])

    docs, spans = [], []

    def add(doc: dict, sections: list[tuple[str, str]], record: dict) -> None:
        n0 = len(spans)
        for col, label in sections:
            text = html_to_text(record.get(col, ""))
            if len(text.split()) < 12:  # "N/A" and empty sections
                continue
            for c in chunk(text):
                spans.append({"id": len(spans), "doc": len(docs), "section": label, "text": c})
        if len(spans) > n0:
            doc["spans"] = [n0, len(spans)]
            docs.append(doc)

    for r in rows(lcd_dir / "lcd.csv"):
        if r["status"] != "A":  # 'P' rows are proposed LCDs, not yet in force
            continue
        cids = sorted(lcd_contractors.get(r["lcd_id"], ()))
        add(
            {
                "kind": "LCD",
                "key": f"L{r['lcd_id']}",
                "title": html_to_text(r["title"]),
                "version": int(r["lcd_version"]),
                "effective": r["rev_eff_date"][:10] or r["orig_det_eff_date"][:10],
                "contractors": sorted({contractors[c] for c in cids if c in contractors}),
                "states": sorted(set().union(*(c_states[c] for c in cids)) if cids else set()),
                "url": f"https://www.cms.gov/medicare-coverage-database/view/lcd.aspx?lcdid={r['lcd_id']}",
            },
            LCD_SECTIONS,
            r,
        )
    for r in rows(ncd_dir / "ncd_trkg.csv"):
        if r["NCD_trmntn_dt"]:
            continue
        add(
            {
                "kind": "NCD",
                "key": f"NCD {r['NCD_mnl_sect']}",
                "title": html_to_text(r["NCD_mnl_sect_title"]),
                "version": int(r["NCD_vrsn_num"]),
                "effective": r["NCD_efctv_dt"][:10],
                "contractors": [],
                "states": [],  # national: applies everywhere
                "url": f"https://www.cms.gov/medicare-coverage-database/view/ncd.aspx?ncdid={r['NCD_id']}",
                "ncd_id": r["NCD_id"],
            },
            NCD_SECTIONS,
            r,
        )
    ART.mkdir(parents=True, exist_ok=True)
    (ART / "docs.json").write_text(json.dumps(docs, separators=(",", ":")))
    with gzip.open(ART / "spans.json.gz", "wt", encoding="utf-8") as fh:
        json.dump(spans, fh, separators=(",", ":"))
    words = sum(len(s["text"].split()) for s in spans)
    kinds = {k: sum(d["kind"] == k for d in docs) for k in ("LCD", "NCD")}
    print(f"docs {len(docs)} {kinds} spans {len(spans)} words {words} mean {words / len(spans):.0f}")


if __name__ == "__main__":
    main()
