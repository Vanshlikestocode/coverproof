"""Build the DME pre-bill checklists (frontend/src/data/dme-checklists.json) from the CMS exports.

Each criterion names its source document and an anchor phrase. The script quotes the whole paragraph that
contains the anchor, verbatim from the CMS text, and stops if an anchor is missing, so no quote can be made up.
Sources: the LCD, its Policy Article and the Standard Documentation Requirements article (A55426), the three
documents a DME MAC reviewer applies.

Usage: python ai-engine/scripts/build_dme_checklists.py --raw data/raw/cms/ex
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from appealwise_engine.text import html_to_text  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "src" / "data" / "dme-checklists.json"
csv.field_size_limit(sys.maxsize)

# id, source, anchor (must occur once in the source), plain-English label
PAP = [
    (
        "in_person_eval",
        "L33718",
        "in-person clinical evaluation by the treating practitioner prior to the sleep test",
        "In-person evaluation before the sleep test",
    ),
    (
        "sleep_test",
        "L33718",
        "greater than or equal to 15 events per hour with a minimum of 30 events",
        "Qualifying sleep test (AHI/RDI and event count)",
    ),
    ("sleep_test_low", "L33718", "less than or equal to 14 events per hour with a minimum of 10 events", None),
    ("symptoms_a", "L33718", "Excessive daytime sleepiness, impaired cognition, mood disorders, or insomnia", None),
    ("symptoms_b", "L33718", "Hypertension, ischemic heart disease, or history of stroke", None),
    (
        "instruction",
        "L33718",
        "has received instruction from the supplier of the device in the proper use and care",
        "Instruction in use and care of the device",
    ),
    (
        "continued",
        "L33718",
        "Adherence to therapy is defined as use of PAP >=4 hours per night on 70% of nights",
        "Months 4+: re-evaluation and adherence",
    ),
    ("reeval", "L33718", "no sooner than the 31st day but no later than the 91st day after initiating therapy", None),
    ("kx", "A52467", "On claims for the first through third months, suppliers must add a KX modifier", None),
    ("kx_4", "A52467", "On the fourth month's claim (and any month thereafter), the supplier must add a KX modifier", None),
]
OXYGEN = [
    (
        "ordered_evaluated",
        "L33797",
        "The treating practitioner has ordered and evaluated the results of a qualifying blood gas study",
        "Test ordered and evaluated by the treating practitioner",
    ),
    (
        "group1",
        "L33797",
        "An arterial PO 2 at or below 55 mm Hg or an arterial oxygen saturation at or below 88 percent taken at rest",
        "Qualifying blood gas study (Group I or II)",
    ),
    ("group2", "L33797", "An arterial PO 2 of 56-59 mm Hg or an arterial blood oxygen saturation of 89 percent", None),
    ("group2_dx", "L33797", "Erythrocythemia with a hematocrit greater than 56 percent", None),
    ("group2_edema", "L33797", "Dependent edema suggesting congestive heart failure", None),
    ("group2_ph", "L33797", "Pulmonary hypertension or cor pulmonale", None),
    (
        "qualified_tester",
        "L33797",
        "Blood gas studies performed by a supplier are not acceptable",
        "Tested by a qualified provider, not the supplier",
    ),
    ("in_person_test", "L33797", "All oxygen qualification testing must be performed in-person", "Testing done in person"),
    (
        "improves",
        "L33797",
        "The provision of oxygen and oxygen equipment in the home setting will improve the beneficiary's condition",
        "Oxygen expected to improve the condition",
    ),
    ("symptomatic", "A52514", "A symptomatic, hypoxemic patient who meets criteria for Group I or II", None),
    ("modifiers", "A52514", "N1 modifier only if all of the criteria", None),
    (
        "group2_retest",
        "A52514",
        "Evaluation and documentation of a repeat qualifying blood gas test by the treating practitioner between the 61",
        None,
    ),
]
SDR = [
    ("swo", "A55426", "A SWO must contain all of the following elements", "Standard Written Order with every required element"),
    ("swo_signature", "A55426", "Signature and date stamps are not allowed", None),
    (
        "supplier_statements",
        "A55426",
        "Supplier prepared statements and physician attestations by themselves do not provide sufficient documentation",
        "Evidence comes from the treating practitioner's records",
    ),
    ("medical_record", "A55426", "The beneficiary's medical record must contain sufficient documentation", None),
    ("pod", "A55426", "PROOF OF DELIVERY (POD)", "Proof of delivery on file"),
]
ITEMS = [
    {
        "id": "pap",
        "name": "CPAP for obstructive sleep apnea",
        "hcpcs": ["E0601"],
        "lcd": "L33718",
        "article": "A52467",
        "criteria": PAP,
    },
    {
        "id": "oxygen",
        "name": "Home oxygen, stationary equipment",
        "hcpcs": ["E1390", "E0439"],
        "lcd": "L33797",
        "article": "A52514",
        "criteria": OXYGEN,
    },
]


def rows(path: Path) -> list[dict]:
    with open(path, encoding="utf-8", errors="replace", newline="") as fh:
        return list(csv.DictReader(fh))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data/raw/cms/ex")
    raw = Path(ap.parse_args().raw)
    docs: dict[str, dict] = {}
    for r in rows(raw / "current_lcd" / "csv" / "lcd.csv"):
        if r["status"] == "A" and r["lcd_id"] in ("33718", "33797"):
            docs[f"L{r['lcd_id']}"] = {
                "title": html_to_text(r["title"]),
                "version": int(r["lcd_version"]),
                "effective": r["rev_eff_date"][:10] or r["orig_det_eff_date"][:10],
                "url": f"https://www.cms.gov/medicare-coverage-database/view/lcd.aspx?lcdid={r['lcd_id']}",
                "text": html_to_text(r["indication"]),
            }
    for r in rows(raw / "current_article" / "csv" / "article.csv"):
        if r["status"] == "A" and r["article_id"] in ("52467", "52514", "55426"):
            docs[f"A{r['article_id']}"] = {
                "title": html_to_text(r["title"]),
                "version": int(r["article_version"]),
                "effective": r["article_eff_date"][:10],
                "url": f"https://www.cms.gov/medicare-coverage-database/view/article.aspx?articleid={r['article_id']}",
                "text": html_to_text(r["description"]),
            }
    assert len(docs) == 5, sorted(docs)

    def quote(src: str, anchor: str) -> str:
        text = docs[src]["text"].split("\n")
        hits = [i for i, ln in enumerate(text) if anchor in ln]
        if len(hits) != 1:
            raise SystemExit(f"anchor not found exactly once in {src}: {anchor!r} ({len(hits)} hits)")
        out = [text[hits[0]].lstrip("- ").strip()]
        if out[0].endswith(":"):  # a list lead-in: the list is the requirement, so quote it too
            for ln in text[hits[0] + 1 :]:
                if not ln.startswith("- "):
                    break
                out.append(ln)
        return "\n".join(out)

    out_items = []
    for item in ITEMS:
        quotes = {
            cid: {"source": src, "quote": quote(src, anchor), "label": label}
            for cid, src, anchor, label in item["criteria"] + SDR
        }
        out_items.append({k: v for k, v in item.items() if k != "criteria"} | {"quotes": quotes})
    meta = {k: {kk: v[kk] for kk in ("title", "version", "effective", "url")} for k, v in docs.items()}
    OUT.write_text(
        json.dumps(
            {"documents": meta, "items": out_items, "source": "CMS Medicare Coverage Database exports, 2026-11-26"}, indent=1
        )
    )
    print("wrote", OUT, {i["id"]: len(i["quotes"]) for i in out_items})


if __name__ == "__main__":
    main()
