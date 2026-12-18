#!/usr/bin/env python3
"""Renderiza páginas de un PDF a PNG y recorta figuras por bbox.

Uso:
    .venv/bin/python tools/render_pages.py <pdf> --out work/render/<slug> [--dpi 140]
    .venv/bin/python tools/render_pages.py <pdf> --crop 7:120,300,480,520:site/assets/figures/x.png

--crop acepta `pagina:x0,top,x1,bottom:destino` (coordenadas en puntos PDF).
--dpi es el DPI real de salida (pdfplumber 0.11.x lo recibe tal cual).
"""
from __future__ import annotations

import argparse
from pathlib import Path

import pdfplumber


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--out")
    ap.add_argument("--dpi", type=int, default=140)
    ap.add_argument("--crop", action="append", default=[])
    args = ap.parse_args()

    pdf_path = Path(args.pdf).resolve()
    # pdfplumber 0.11.x recibe el DPI directamente en `resolution`.
    resolution = args.dpi

    with pdfplumber.open(pdf_path) as pdf:
        if args.out:
            out = Path(args.out)
            out.mkdir(parents=True, exist_ok=True)
            for pno, page in enumerate(pdf.pages, start=1):
                im = page.to_image(resolution=resolution)
                im.save(out / f"p{pno:03d}.png")
            print(f"{len(pdf.pages)} páginas -> {out}")

        for spec in args.crop:
            page_s, bbox_s, dest = spec.split(":")
            pno = int(page_s)
            x0, top, x1, bottom = (float(v) for v in bbox_s.split(","))
            page = pdf.pages[pno - 1]
            crop = page.crop((x0, top, x1, bottom), strict=False)
            d = Path(dest)
            d.parent.mkdir(parents=True, exist_ok=True)
            crop.to_image(resolution=resolution).save(d)
            print(f"recorte p{pno} -> {d}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
