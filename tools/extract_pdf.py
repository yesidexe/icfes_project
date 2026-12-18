#!/usr/bin/env python3
"""Extrae texto (con layout) y figuras de un PDF de cuadernillo Saber Pro.

Uso:
    .venv/bin/python tools/extract_pdf.py <ruta.pdf> [--out carpeta_salida]

Genera:
    <salida>/raw.txt          texto completo con marcas de página [PAGE n]
    <salida>/pXX.txt          texto por página
    <salida>/figures/pXX_iNN.png   imágenes raster embebidas (si las hay)
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pdfplumber


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--out", default=None)
    ap.add_argument("--no-images", action="store_true")
    args = ap.parse_args()

    pdf_path = Path(args.pdf).resolve()
    if not pdf_path.exists():
        print(f"No existe: {pdf_path}", file=sys.stderr)
        return 1

    out_dir = Path(args.out) if args.out else pdf_path.parent / f"{pdf_path.stem}__extract"
    out_dir.mkdir(parents=True, exist_ok=True)
    fig_dir = out_dir / "figures"
    fig_dir.mkdir(exist_ok=True)

    raw_parts: list[str] = []
    n_images = 0

    with pdfplumber.open(pdf_path) as pdf:
        for pno, page in enumerate(pdf.pages, start=1):
            text = page.extract_text(layout=True) or ""
            raw_parts.append(f"\n[PAGE {pno}]\n{text}\n")
            (out_dir / f"p{pno:02d}.txt").write_text(
                f"[PAGE {pno}]\n{text}\n", encoding="utf-8"
            )

            if args.no_images:
                continue
            for ino, img in enumerate(page.images, start=1):
                # descarta imágenes diminutas (viñetas, separadores, iconos)
                if img["width"] < 40 or img["height"] < 40:
                    continue
                try:
                    crop = page.crop(
                        (img["x0"], img["top"], img["x1"], img["bottom"]),
                        strict=False,
                    )
                    im = crop.to_image(resolution=150)
                except Exception as exc:  # pragma: no cover
                    print(f"  ! p{pno} img{ino}: {exc}", file=sys.stderr)
                    continue
                dest = fig_dir / f"p{pno:02d}_i{ino:02d}.png"
                im.save(dest)
                n_images += 1

    (out_dir / "raw.txt").write_text("".join(raw_parts), encoding="utf-8")
    print(f"OK  {pdf_path.name}")
    print(f"    texto -> {out_dir / 'raw.txt'}")
    print(f"    figuras ({n_images}) -> {fig_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
