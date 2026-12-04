"""Render launch visuals (architecture diagram, cover, 7-slide LinkedIn carousel as PNG + PDF) from HTML with Playwright.

Every number comes from ai-engine/artifacts/eval.json; every product image is a real screenshot in assets/screenshots.
Usage: python docs/launch/render.py
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "launch"
SHOTS = ROOT / "assets" / "screenshots"
EVAL = json.loads((ROOT / "ai-engine" / "artifacts" / "eval.json").read_text())
RET, CHK, LET, CORPUS = EVAL["retrieval"], EVAL["checker"]["test"], EVAL["letters"]["results"], EVAL["corpus"]
LIVE = "coverproof.vercel.app"
REPO = "github.com/Vanshlikestocode/coverproof"

FONTS = (
    "<link href='https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600"
    "&family=IBM+Plex+Serif:wght@400;500;600&display=swap' rel='stylesheet'>"
)
BASE_CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{background:#ead9ae;color:#1e1a14;font-family:'IBM Plex Sans',system-ui,sans-serif;overflow:hidden}
.d{font-family:'IBM Plex Serif',sans-serif;letter-spacing:-.02em}.mono{font-family:'IBM Plex Mono',monospace}
.card{border:1px solid #cdbb8c;background:#fbf6e7;border-radius:8px}
.eyebrow{font-size:22px;color:#5a4a2e}
.logo{display:flex;align-items:center;gap:14px;font-family:'IBM Plex Serif';font-weight:600;font-size:28px}
.shot{border-radius:8px;border:1px solid #cdbb8c;width:100%}
.paper{background:#fbf6e7;color:#1e1a14;font-family:'IBM Plex Serif',Georgia,serif;border-radius:8px}
.chip{display:inline-block;background:#4a3c8c;color:#fff;font:600 15px 'IBM Plex Sans';border-radius:6px;padding:1px 7px;vertical-align:3px}
.foot{position:absolute;bottom:48px;left:72px;right:72px;display:flex;justify-content:space-between;color:#6a5a3a;font-size:20px}
td{padding:12px 0;border-top:1px solid #cdbb8c}
"""
LOGO_SVG = (
    "<svg viewBox='0 0 32 32' width='46' height='46'><rect x='1' y='1' width='30' height='30' rx='9' fill='#fbf6e7' stroke='#cdbb8c'/>"
    "<path d='M8 10.5h16v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 8 22.5z' fill='none' stroke='#4a3c8c' stroke-width='1.8'/>"
    "<path d='M8 11l8 6 8-6' fill='none' stroke='#4a3c8c' stroke-width='1.8'/>"
    "<path d='M17.5 21.5l2.4 2.4 5-5.4' fill='none' stroke='#4a3c8c' stroke-width='2.4' stroke-linecap='round'/></svg>"
)


def pct(v: float) -> str:
    return f"{v * 100:.1f}%"


def img(name: str) -> str:
    return "data:image/jpeg;base64," + base64.b64encode((SHOTS / name).read_bytes()).decode()


def page(body: str, w: int, h: int) -> str:
    return f"<html><head>{FONTS}<style>{BASE_CSS} body{{width:{w}px;height:{h}px}}</style></head><body>{body}</body></html>"


def arch_svg() -> str:
    def box(x, y, w, h, title, sub, color="#4a3c8c"):
        lines = "".join(
            f"<text x='{x + 20}' y='{y + 62 + i * 22}' fill='#5a4a2e' font-size='15' font-family='IBM Plex Mono'>{t}</text>"
            for i, t in enumerate(sub)
        )
        return (
            f"<rect x='{x}' y='{y}' width='{w}' height='{h}' rx='16' fill='#fbf6e7' stroke='{color}' stroke-opacity='.6'/>"
            f"<text x='{x + 20}' y='{y + 34}' fill='#1e1a14' font-size='20' font-family='IBM Plex Sans' font-weight='600'>{title}</text>"
            + lines
        )

    def arrow(x1, y1, x2, y2, label=""):
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        t = (
            f"<text x='{mx + 8}' y='{my - 8}' fill='#6a5a3a' font-size='13' font-family='IBM Plex Mono'>{label}</text>"
            if label
            else ""
        )
        return f"<line x1='{x1}' y1='{y1}' x2='{x2}' y2='{y2}' stroke='#6a5a3a' stroke-width='2' marker-end='url(#a)'/>" + t

    steps = [
        "1 redact identifiers (MBI, SSN, phone, email, DOB, member/record ids)",
        "2 plan 3 queries -> BM25 + bge-small dense -> reciprocal rank fusion -> MiniLM cross-encoder rerank (top 30)",
        "3 llama3.2 drafts sentences, each citing fact [F] and policy [P] sources",
        "4 checker: numbers/codes in source, negation match, >=90% content words -> one repair round -> drop the rest",
        "5 assemble letter with numbered references to the cited LCD/NCD passages",
    ]
    return f"""<svg viewBox='0 0 1600 900' width='1600' height='900' xmlns='http://www.w3.org/2000/svg'>
<defs><marker id='a' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='8' markerHeight='8' orient='auto'>
<path d='M0,0L10,5L0,10z' fill='#6a5a3a'/></marker></defs>
<rect width='1600' height='900' fill='#ead9ae'/>
<text x='60' y='70' fill='#1e1a14' font-size='34' font-family='IBM Plex Serif' font-weight='600'>CoverProof architecture</text>
<text x='60' y='102' fill='#6a5a3a' font-size='16' font-family='IBM Plex Mono'>request path (top) · offline index build (bottom)</text>
{box(60, 150, 300, 150, "Next.js 16 web app", ["Vercel · React 19", "Motion + Recharts", "live field validation"])}
{box(470, 150, 330, 150, "FastAPI API", ["Vercel Python fn / Docker", "JWT · DB rate limits", "owner-scoped cases"])}
{box(910, 150, 300, 150, "Postgres (Neon)", ["users · cases", "attempts (throttle)", "Alembic migrations"], "#4a3c8c")}
{box(1300, 150, 240, 150, "Local LLM", ["Ollama llama3.2", "drafts only", "never judges support"], "#7a4f0e")}
{arrow(360, 225, 470, 225, "HTTPS")}{arrow(800, 225, 910, 225, "SQL")}
<path d='M 700 150 L 700 128 L 1420 128 L 1420 146' fill='none' stroke='#6a5a3a' stroke-width='2' marker-end='url(#a)'/>
<text x='1000' y='120' fill='#6a5a3a' font-size='13' font-family='IBM Plex Mono'>redacted facts + policy spans</text>
{box(470, 380, 1070, 220, "Agent (onnxruntime int8, no torch)", steps, "#a3221b")}
{arrow(635, 300, 635, 380, "case")}
{box(60, 680, 1480, 170, "Offline index build", [f"CMS MCD exports -> {CORPUS['lcd']} active LCDs + {CORPUS['ncd']} NCDs -> {CORPUS['spans']:,} citable spans (~170 words)", "BM25 postings (numpy CSR) + bge-small-en-v1.5 embeddings (fp16) · LCD -> MAC -> state map for jurisdiction filtering", "eval: CMS code-to-policy links (set A) + llama3.2 passage questions (set B) · checker calibrated on a dev split"], "#6a5a3a")}
{arrow(1005, 680, 1005, 600, "artifacts")}
</svg>"""


SLIDE_W, SLIDE_H = 1080, 1350


def slide(n: int, inner: str) -> str:
    return page(
        f"""
<div style='position:absolute;inset:72px 72px 120px'>
<div class='logo'>{LOGO_SVG}CoverProof<span class='mono' style='margin-left:auto;color:#6a5a3a;font-size:20px;font-weight:400'>{n}/7</span></div>
<div style='margin-top:60px'>{inner}</div></div>
<div class='foot'><span>{LIVE}</span><span>{REPO}</span></div>""",
        SLIDE_W,
        SLIDE_H,
    )


def slides() -> list[str]:
    a, b = RET["code_grounded"], RET["passage_questions"]
    rows = "".join(
        f"<tr><td>{m}</td><td class='mono' style='text-align:right'>{a[m]['mrr@10']:.3f}</td>"
        f"<td class='mono' style='text-align:right'>{b[m]['mrr@10']:.3f}</td></tr>"
        for m in ("bm25", "dense", "hybrid", "hybrid+rerank")
    )
    lrows = "".join(
        f"<tr><td>{m}</td><td class='mono' style='text-align:right'>{pct(v['first_pass_support'])}</td>"
        f"<td class='mono' style='text-align:right'>{pct(v['letters_citing_relevant'])}</td></tr>"
        for m, v in LET.items()
        if "extractive" not in m
    )
    return [
        slide(
            1,
            """<div class='eyebrow'>The problem</div>
<h1 class='d' style='font-size:100px;line-height:.95;margin-top:28px;font-weight:700'>Denials are cheap to send.<br>Appeals are not.</h1>
<p style='font-size:32px;line-height:1.45;color:#5a4a2e;margin-top:48px'>The average initial denial rate was 11.6% in 2025, about $48B in lost provider revenue (Kodiak, via TechTarget). The rule a reviewer will check sits somewhere in hundreds of Medicare coverage policies. And a chat assistant will cheerfully invent one.</p>""",
        ),
        slide(
            2,
            f"""<div class='eyebrow'>What I built</div>
<h1 class='d' style='font-size:78px;line-height:1;margin-top:24px;font-weight:700'>An appeal copilot where every sentence cites the policy.</h1>
<img class='shot' style='margin-top:52px' src='{img("05-case-letter.jpg")}'>""",
        ),
        slide(
            3,
            """<div class='eyebrow'>How it works</div>
<div style='margin-top:36px;display:grid;gap:20px'>"""
            + "".join(
                f"<div class='card' style='padding:28px 34px'><div class='mono' style='color:#4a3c8c;font-size:20px'>0{i}</div>"
                f"<div class='d' style='font-size:36px;font-weight:600;margin-top:6px'>{t}</div><div style='font-size:24px;color:#5a4a2e;margin-top:8px;line-height:1.4'>{d}</div></div>"
                for i, (t, d) in enumerate(
                    [
                        ("Redact", "MBIs, SSNs, phones, emails and DOBs never reach storage or the model."),
                        (
                            "Retrieve two ways",
                            f"BM25 + embeddings over {CORPUS['spans']:,} spans from {CORPUS['docs']:,} LCDs/NCDs, fused, then reranked.",
                        ),
                        ("Draft with citations", "Local llama3.2 writes; each sentence names its sources."),
                        ("Check, repair, drop", "Numbers, negations and words must match the cited text."),
                    ],
                    1,
                )
            )
            + "</div>",
        ),
        slide(
            4,
            f"""<div class='eyebrow'>AI architecture</div>
<div class='card' style='margin-top:36px;padding:16px'>{arch_svg().replace("width='1600' height='900'", "width='100%'")}</div>
<p style='font-size:26px;color:#5a4a2e;margin-top:34px;line-height:1.45'>Both transformers run as int8 ONNX models: no torch, no GPU, no paid API. The LLM writes sentences but never decides what counts as support.</p>""",
        ),
        slide(
            5,
            f"""<div class='eyebrow'>Key functionality</div>
<h1 class='d' style='font-size:70px;line-height:1;margin-top:24px;font-weight:700'>Unsupported claims get struck out, with the reason.</h1>
<img class='shot' style='margin-top:46px' src='{img("06-sentence-check.jpg")}'>""",
        ),
        slide(
            6,
            f"""<div class='eyebrow'>Hardest problem + verified results</div>
<p style='font-size:27px;line-height:1.45;margin-top:24px'>A checker strict enough to stop invented criteria also rejects honest paraphrase. Calibrated on a dev split, it rejects <b style='color:#4a3c8c'>{pct(1 - CHK["wrong_span"]["accepted"])}</b> of wrong-policy citations and <b style='color:#4a3c8c'>{pct(1 - CHK["number_swap"]["accepted"])}</b> of changed numbers, but only accepts {pct(CHK["paraphrase"]["accepted"])} of paraphrases.</p>
<table style='width:100%;font-size:27px;margin-top:30px;border-collapse:collapse'><tr style='color:#6a5a3a;font-size:20px'><td>MRR@10</td><td style='text-align:right'>{a["n"]} code-grounded</td><td style='text-align:right'>{b["n"]} passage Qs</td></tr>{rows}</table>
<table style='width:100%;font-size:25px;margin-top:26px;border-collapse:collapse'><tr style='color:#6a5a3a;font-size:20px'><td>Letters ({LET[next(iter(LET))]["cases"]} cases)</td><td style='text-align:right'>first-pass support</td><td style='text-align:right'>cite a CMS-linked policy</td></tr>{lrows}</table>""",
        ),
        slide(
            7,
            f"""<div class='eyebrow'>Try it</div>
<h1 class='d' style='font-size:108px;line-height:.95;margin-top:28px;font-weight:700'>Open source.<br>Live now.</h1>
<div class='card mono' style='margin-top:64px;padding:40px;font-size:31px;line-height:1.8'>
<div><span style='color:#6a5a3a'>demo&nbsp;&nbsp;</span>{LIVE}</div><div><span style='color:#6a5a3a'>code&nbsp;&nbsp;</span>{REPO}</div></div>
<p style='font-size:27px;color:#5a4a2e;margin-top:48px;line-height:1.45'>FastAPI · onnxruntime · Ollama · Next.js 16 · Motion · Postgres (Neon) · Vercel · Docker · Playwright</p>""",
        ),
    ]


def cover() -> str:
    return page(
        f"""
<div style='position:absolute;left:64px;top:56px' class='logo'>{LOGO_SVG}CoverProof</div>
<h1 class='d' style='position:absolute;left:64px;top:150px;font-size:84px;line-height:.98;font-weight:700'>Every denial<br>has a policy.<br>Cite it.</h1>
<p style='position:absolute;left:64px;top:470px;width:480px;font-size:22px;color:#5a4a2e;line-height:1.45'>Appeal letters where every sentence is checked against the Medicare policy text it cites.</p>
<img src='{img("05-case-letter.jpg")}' style='position:absolute;left:600px;top:110px;width:640px;border-radius:8px;border:1px solid #cdbb8c;'>""",
        1200,
        627,
    )


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        pg = b.new_page(device_scale_factor=2)

        def render(html: str, w: int, h: int, path: Path):
            pg.set_viewport_size({"width": w, "height": h})
            pg.set_content(html, wait_until="networkidle")
            pg.wait_for_timeout(400)
            pg.screenshot(path=str(path), type="png")

        render(page(arch_svg(), 1600, 900), 1600, 900, OUT / "architecture.png")
        render(cover(), 1200, 627, OUT / "cover.png")
        pages = slides()
        for i, html in enumerate(pages, 1):
            render(html, SLIDE_W, SLIDE_H, OUT / f"carousel-{i}.png")
        # LinkedIn carousels upload as a PDF document: one slide per page.
        imgs = "".join(
            f"<img src='data:image/png;base64,{base64.b64encode((OUT / f'carousel-{i}.png').read_bytes()).decode()}' "
            f"style='width:{SLIDE_W}px;height:{SLIDE_H}px;display:block;page-break-after:always'>"
            for i in range(1, len(pages) + 1)
        )
        pg.set_content(f"<html><body style='margin:0'>{imgs}</body></html>")
        pg.pdf(path=str(OUT / "carousel.pdf"), width=f"{SLIDE_W}px", height=f"{SLIDE_H}px", print_background=True)
        b.close()
    print("wrote", sorted(x.name for x in OUT.iterdir()))


if __name__ == "__main__":
    main()
