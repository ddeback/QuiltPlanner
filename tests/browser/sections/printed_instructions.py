"""Verify the instructions in real Letter and A4 PDFs, including spillover captions."""

import json
from pathlib import Path
import re
import subprocess

from common import pdf_paths
from guide import open_guide
from sections.guide_output import (QUARTER_DIAMOND_CUT_PT, SQUARE_PT, STUB_PRINT, fit_under_print,
                                   print_templates, stroked)

NAME = "printed_instructions"
PHONE = False
SAMPLE = Path(__file__).resolve().parents[3] / "samples" / "nine-patch.quilt"
TITLE = ("NorthwoodGuild_2026_SpringFestival_BabyQuilt_NinePatch_ScrappyBlueandCream_"
         "36x48inch_GiftForSamuelandElizabeth_OriginalDesign_Revision03")
PAPER = ("Letter", "A4")


def pdf_text(pdf):
    return subprocess.check_output(["pdftotext", "-layout", "-", "-"], input=pdf).decode("utf-8")


def open_packet(run, quilt):
    page = run.open_app()
    page.set_input_files("#open-input", {"name": "print.quilt", "mimeType": "application/json",
                                       "buffer": json.dumps(quilt).encode()})
    run.expect(page.locator("#project-name")).to_have_value(quilt["name"])
    open_guide(run)
    run.expect(page.locator("#cutting-print")).to_be_enabled()
    run.js(STUB_PRINT)


def long_name(run):
    open_packet(run, {**json.loads(SAMPLE.read_text()), "name": TITLE})
    for paper in PAPER:
        text = " ".join(pdf_text(run.page.pdf(format=paper)).split())
        run.check(f"packet: long title on {paper} preserves the rightmost quantity and last strip instruction",
                  TITLE in text.replace(" ", "") and "CUTS USE NEEDED HAVE BUY" in text
                  and "B Navy 18″ ⅝ yd" in text and "at least 44″ × 56″" in text
                  and "3 strips × 8 + last strip × 6 = 30 squares" in text, text=text)


def template_quilt(kind, fabrics):
    quilt = json.loads(SAMPLE.read_text())
    quilt["name"] = TITLE
    quilt["shapes"] = [{"id": "template", "type": kind, "name": kind, "params": {"side": 1 if kind == "hexagon" else 2}}]
    quilt["fabrics"] = [{"id": f"f{i}", "name": f"Solid {i}", "kind": "color", "color": "#af1234"}
                        for i in range(fabrics)]
    centre = quilt["layout"]["centre"]
    piece = centre["pieces"][0]
    hands = [1] if kind == "hexagon" else [1, -1]
    pieces = [{**piece, "id": f"p{n}", "shapeId": "template", "fabricId": f"f{n % fabrics}",
               "x": 2 + n % 10 * 4, "y": 2 + n // 10 * 4, "flipX": hands[n // fabrics]}
              for n in range(fabrics * len(hands))]
    centre.update(width=40, height=100, pieces=pieces)
    quilt["order"] = [p["id"] for p in pieces]
    return quilt


def check_templates(run, kind, letters):
    open_packet(run, template_quilt(kind, len(letters)))
    fit = fit_under_print(run)
    expected_pages = 1 if len(letters) == 12 else 2
    run.check(f"packet: {kind}, {len(letters)} fabrics fit the planned sheets without clipping",
              len(fit["pages"]) == expected_pages and not fit["outside"] and not fit["cutOff"], fit=fit)
    for paper in PAPER:
        print_templates(run)
        pdf = run.page.pdf(format=paper)
        pages = pdf_paths(pdf)
        text = pdf_text(pdf)
        lines = [line.strip() for line in text.splitlines()]

        def counts(prefix):
            return [letter for line in lines if line.startswith(prefix)
                    for letter in re.findall(r"\b1 in ([A-Z]+)\b", line)]

        run.check(f"packet: {kind} on {paper} includes all {len(letters)} counts per face at full scale",
                  counts("Cut ") == letters and counts("Turned over:") == (letters if kind == "quarterDiamond" else [])
                  and len(pages) == expected_pages and all(stroked(paths, SQUARE_PT) for paths in pages)
                  and (kind != "quarterDiamond" or stroked(pages[0], QUARTER_DIAMOND_CUT_PT))
                  and all(f"page {n} of {expected_pages}" in text for n in range(1, expected_pages + 1)),
                  text=text, pages=len(pages))


def run(run):
    alphabet = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    many = alphabet + ["A" + c for c in alphabet] + ["B" + c for c in alphabet]
    run.isolated_groups(long_name, lambda r: check_templates(r, "hexagon", alphabet[:12]),
                        lambda r: check_templates(r, "quarterDiamond", alphabet[:12]),
                        lambda r: check_templates(r, "quarterDiamond", many))
