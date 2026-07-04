import json
import re
from pathlib import Path
from docx import Document


SOURCE = Path(r"assets\Bio_FLP_03_corrected.docx")
OUTPUT = Path(r"data.js")


def clean_option(text):
    return re.sub(r"\s*✓\s*$", "", text).strip()


paragraphs = [p.text.strip() for p in Document(SOURCE).paragraphs if p.text.strip()]
questions = []
topic = "Biology"
index = 0

while index < len(paragraphs):
    line = paragraphs[index]
    if line.startswith("Topic:"):
        topic = line.split(":", 1)[1].strip()
        index += 1
        continue

    match = re.match(r"^(\d+)\.\s+(.*)$", line)
    if not match:
        index += 1
        continue

    number = int(match.group(1))
    question_text = match.group(2).strip()
    options = []
    correct = None
    cursor = index + 1

    while cursor < len(paragraphs) and len(options) < 4:
        option_match = re.match(r"^\(([a-dA-D])\)\s+(.*)$", paragraphs[cursor])
        if option_match:
            raw = option_match.group(2)
            if "✓" in raw:
                correct = len(options)
            options.append(clean_option(raw))
        cursor += 1

    difficulty = ""
    explanation = ""
    while cursor < len(paragraphs):
        current = paragraphs[cursor]
        if current.startswith("Topic:") or re.match(r"^\d+\.\s+", current):
            break
        if current.startswith("Difficulty:"):
            difficulty = current.split(":", 1)[1].strip()
        elif current.startswith("Explanation:"):
            explanation = current.split(":", 1)[1].strip()
        cursor += 1

    if len(options) != 4 or correct is None:
        raise ValueError(f"Question {number} did not parse correctly")

    questions.append({
        "number": number,
        "topic": topic,
        "question": question_text,
        "options": options,
        "correct": correct,
        "difficulty": difficulty,
        "explanation": explanation,
    })
    index = cursor

expected = list(range(1, len(questions) + 1))
actual = [question["number"] for question in questions]
if actual != expected:
    raise ValueError(f"Question numbering is not sequential: {actual}")

payload = {
    "title": "Biology FLP 03",
    "subject": "Biology",
    "durationMinutes": len(questions),
    "questions": questions,
}
OUTPUT.write_text("window.TEST_DATA = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
print(f"Wrote {len(questions)} questions to {OUTPUT}")
