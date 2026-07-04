from pathlib import Path
import pdfplumber

source = Path(r"assets\MDCATVerB.pdf")
out = Path(r"tmp\mdcat-columns.txt")
out.parent.mkdir(parents=True, exist_ok=True)
parts = []

with pdfplumber.open(source) as pdf:
    for page_number, page in enumerate(pdf.pages, 1):
        midpoint = page.width / 2
        for label, box in (
            ("LEFT", (20, 80, midpoint - 9, page.height - 45)),
            ("RIGHT", (midpoint + 9, 80, page.width - 20, page.height - 45)),
        ):
            text = page.crop(box).extract_text(x_tolerance=2, y_tolerance=3) or ""
            parts.append(f"\n=== PAGE {page_number} {label} ===\n{text}")

out.write_text("\n".join(parts), encoding="utf-8")
print(out)
