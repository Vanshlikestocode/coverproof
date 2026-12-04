"""Render three domain-derived colour directions for CoverProof side by side (docs/design/directions.png)."""

from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(__file__).with_name("directions.png")
FONTS = "<link href='https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Serif:wght@400;500;600&display=swap' rel='stylesheet'>"

D = [
    dict(
        name="A. Claim form",
        why="CMS-1500 drop-out red on white; data typed in black",
        bg="#FBFAF6",
        surface="#F3EFE6",
        fg="#161616",
        muted="#5E5A52",
        accent="#B42318",
        on="#FBFAF6",
        ok="#1F6B45",
        bad="#B42318",
        rule="#E7B4AE",
        paper="#FFFFFF",
        mark="#F9DDD8",
        bars=["#D9D3C7", "#B9B1A2", "#8C8475", "#B42318"],
    ),
    dict(
        name="B. Case file",
        why="Manila folder, rubber-stamp inks: violet received, red denied, green approved",
        bg="#EAD9AE",
        surface="#F6EDD3",
        fg="#1E1A14",
        muted="#5A4A2E",
        accent="#4A3C8C",
        on="#FFFFFF",
        ok="#2E6B3A",
        bad="#A3221B",
        rule="#8A7A55",
        paper="#FBF6E7",
        mark="#DCD3F2",
        bars=["#C9B98E", "#A8976A", "#7E6D45", "#4A3C8C"],
    ),
    dict(
        name="C. Legal pad",
        why="Canary pad, blue rules, red margin; ballpoint blue acts, highlighter marks evidence",
        bg="#FFF4B8",
        surface="#FFFBE3",
        fg="#1A1F2E",
        muted="#4A5068",
        accent="#1F3FAE",
        on="#FFFFFF",
        ok="#1D6B3F",
        bad="#C8322B",
        rule="#8FB3DC",
        paper="#FFFBE3",
        mark="#E9F76B",
        bars=["#D9D2A0", "#B5B08A", "#7F8096", "#1F3FAE"],
    ),
]


def panel(d):
    mrr = [0.476, 0.453, 0.501, 0.465]
    bars = "".join(
        f"<div style='display:flex;align-items:center;gap:8px;margin:5px 0'><span style='width:92px;font:12px IBM Plex Mono;color:{d['muted']}'>{n}</span>"
        f"<span style='height:10px;width:{v * 320:.0f}px;background:{c};border-radius:2px'></span><span style='font:12px IBM Plex Mono'>{v:.3f}</span></div>"
        for n, v, c in zip(["bm25", "dense", "hybrid", "hybrid+rr"], mrr, d["bars"])
    )
    lines = (
        "" if d["name"][0] != "C" else f"background-image:repeating-linear-gradient(transparent 0 27px,{d['rule']} 27px 28px);"
    )
    margin = "" if d["name"][0] != "C" else f"border-left:2px solid {d['bad']};"
    grid = (
        ""
        if d["name"][0] != "A"
        else f"background-image:linear-gradient({d['rule']} 1px,transparent 1px);background-size:100% 26px;"
    )
    return f"""
<div style='background:{d["bg"]};color:{d["fg"]};padding:28px;display:flex;flex-direction:column;gap:18px'>
  <div style='display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid {d["fg"]}22;padding-bottom:12px'>
    <b style='font:600 18px IBM Plex Serif'>CoverProof</b><span style='font:12px IBM Plex Mono;color:{d["muted"]}'>{d["name"]}</span></div>
  <div style='font:500 34px/1.1 IBM Plex Serif'>Every denial has a policy. Cite it.</div>
  <div style='font:14px IBM Plex Sans;color:{d["muted"]}'>{d["why"]}</div>
  <div style='position:relative;background:{d["surface"]};border:1px solid {d["fg"]}33;border-radius:6px;padding:14px;{grid}'>
    <div style='font:11px IBM Plex Mono;color:{d["accent"] if d["name"][0] == "A" else d["muted"]};text-transform:uppercase;letter-spacing:.08em'>24. Procedures, services or supplies</div>
    <div style='font:15px IBM Plex Mono;margin-top:6px'>E0601 · CPAP device · G47.33</div>
    <span style='position:absolute;right:14px;top:14px;border:2px solid {d["bad"]};color:{d["bad"]};font:600 12px IBM Plex Mono;padding:2px 8px;transform:rotate(-8deg)'>DENIED CO-50</span>
  </div>
  <div style='background:{d["paper"]};border:1px solid {d["fg"]}33;border-radius:6px;padding:16px 18px;font:15px/28px IBM Plex Serif;{lines}{margin}'>
    The policy covers the device when the
    <mark style='background:{d["mark"]};color:{d["fg"]}'>AHI is greater than or equal to 15 events per hour</mark>
    <span style='background:{d["accent"]};color:{d["on"]};font:600 11px IBM Plex Sans;border-radius:3px;padding:1px 5px'>1</span>.
    The test recorded an AHI of 22
    <span style='background:{d["accent"]};color:{d["on"]};font:600 11px IBM Plex Sans;border-radius:3px;padding:1px 5px'>F3</span>.
    <div style='color:{d["muted"]};text-decoration:line-through {d["bad"]}'>The policy requires an AHI of at least 30.</div>
    <div style='font:12px IBM Plex Mono;color:{d["bad"]}'>dropped: 30 not found in cited source</div>
  </div>
  <div style='display:flex;gap:10px'>
    <span style='background:{d["accent"]};color:{d["on"]};font:500 14px IBM Plex Sans;padding:10px 16px;border-radius:6px'>Draft appeal</span>
    <span style='border:1px solid {d["fg"]};font:500 14px IBM Plex Sans;padding:10px 16px;border-radius:6px'>Policy search</span>
    <span style='margin-left:auto;border:2px solid {d["ok"]};color:{d["ok"]};font:600 12px IBM Plex Mono;padding:8px 10px;transform:rotate(3deg)'>OVERTURNED</span>
  </div>
  <div><div style='font:12px IBM Plex Sans;color:{d["muted"]};margin-bottom:4px'>MRR@10, code-grounded denials (real results)</div>{bars}</div>
</div>"""


html = f"<html><head>{FONTS}</head><body style='margin:0;display:grid;grid-template-columns:repeat(3,1fr);width:1800px'>{''.join(panel(d) for d in D)}</body></html>"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1800, "height": 900}, device_scale_factor=1)
    pg.set_content(html, wait_until="networkidle")
    pg.screenshot(path=str(OUT), full_page=True)
    b.close()
print(OUT)
