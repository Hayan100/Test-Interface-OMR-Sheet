import json
import re
from pathlib import Path

source = Path(r"tmp\mdcat-columns.txt")
output = Path("data.js")
lines = source.read_text(encoding="utf-8").splitlines()

# Official KMU-MDCAT 2024 Code B key (questions 1-180). A comma means either
# listed option is accepted; * means all four options receive credit.
code_b_key = """
b a a a b d c d a d d a d a c a b d a b d b a a d a c d c d
b a c a b a c d a a,b a c a b b b d a d c c d c a c d c b b b
c c d d c a d c a d d d d d c b d b b b b c d c a d c d a d
d b b b a a a b b c a d a c c c b c c d d c a c c d a d d c
c d c b d c b d c d c * b b c a a a a d a c d a a c a d c c
b a a a c c b d c a a a c b a b d c b a c a b d d c d c c c
""".split()

if len(code_b_key) != 180:
    raise ValueError(f"Expected 180 Code B answers, found {len(code_b_key)}")

def accepted_options(value):
    if value == "*":
        return [0, 1, 2, 3]
    values = value.split(",")
    indexes = [ord(option) - ord("a") for option in values]
    return indexes[0] if len(indexes) == 1 else indexes

questions = []
current = None
active_option = None

for raw in lines:
    line = " ".join(raw.strip().split())
    if not line or line.startswith("===") or line.startswith("Page ") or line in {"Page", "of 10"}:
        continue
    match = re.match(r"^(\d{1,3})\.\s*(.*)$", line)
    if match:
        if current:
            questions.append(current)
        current = {"number": int(match.group(1)), "question": match.group(2), "options": []}
        active_option = None
        continue
    if not current:
        continue
    option = re.match(r"^([a-d])\.\s*(.*)$", line)
    if option:
        active_option = ord(option.group(1)) - ord("a")
        while len(current["options"]) <= active_option:
            current["options"].append("")
        current["options"][active_option] = option.group(2)
    elif active_option is None:
        current["question"] += " " + line
    elif not line.startswith(("MCQs:", "BIOLOGY", "Time:", "urs No Negative")):
        current["options"][active_option] += " " + line

if current:
    questions.append(current)

# Known column-boundary extraction repairs, transcribed from the supplied paper.
repairs = {
    24: ("The corpus luteum is essentially formed from", ["Graafian follicle", "Ovum", "Oogonium", "Oocyte"]),
    34: ("Which is true for an X linked dominant trait?", ["All female offspring of the affected father will be affected", "Half of the female offspring of the affected father will be affected", "No male offspring of an affected mother will be affected", "No female offspring of the affected father will be affected"]),
    45: ("The neurotransmitter _______ is hydrolysed by monoamine oxidase", ["Acetylcholine", "Adrenaline", "Glutamate", "Serotonin"]),
    56: ("Which term best describes an organism's physical characteristic?", ["Allele", "Genetic code", "Genotype", "Trait"]),
    68: ("Lipids, which do not contain fatty acid are:", ["Neutral lipids", "Phosphatidic acids", "Steroids", "Waxes"]),
    78: ("How many moles of NaCl are produced from 16.5g of HCl, according to the neutralization reaction? HCl(aq) + NaOH(aq) → NaCl(aq) + H2O(l)", ["0.252", "0.452", "0.652", "0.852"]),
    82: ("For a first order reaction A → B, the rate constant is 0.0458 s⁻¹. Calculate rate of the reaction if the concentration of reactant is 0.35 mol dm⁻³.", ["0.012 mol dm⁻³ s⁻¹", "0.014 mol dm⁻³ s⁻¹", "0.016 mol dm⁻³ s⁻¹", "0.018 mol dm⁻³ s⁻¹"]),
    84: ("What mass of aluminium oxide (Al2O3) is produced from 18.5g of Al metal, when it reacts completely with oxygen gas according to the equation 4Al(s) + 3O2(g) → 2Al2O3(s)?", ["30.8g", "32.6g", "34.9g", "36.5g"]),
    88: ("ΔH can be measured indirectly by applying", ["Avogadro's law", "Faraday's law", "Gas's law", "Hess's law"]),
    98: ("Name of ketone functional group is", ["Amino", "Carbonyl", "Carboxyl", "Formyl"]),
    110: ("Acetic acid can be prepared by the hydrolysis of", ["Ethanal", "Ethanol", "Methanoic acid", "Methyl cyanide"]),
    121: ("What is the mass of 1 mole of calcium carbonate (CaCO3)?", ["50g", "75g", "100g", "125g"]),
    138: ("According to Coulomb's law, what happens to the electrostatic force between the 2-point charges if the distance between them is doubled?", ["The force becomes one-fourth", "The force becomes half", "The force doubles", "The force remains the same"]),
    157: ("The basic principle behind the operation of the transformer is.", ["Coulomb's law", "Electromagnetic induction", "Gas's Law", "Hess's law"]),
}

by_number = {q["number"]: q for q in questions}
for number, (question, options) in repairs.items():
    if number in by_number:
        by_number[number]["question"] = question
        by_number[number]["options"] = options

selected = []
for number in range(1, 181):
    q = by_number.get(number)
    if not q:
        raise ValueError(f"Missing question {number}")
    q["question"] = q["question"].strip()
    q["options"] = [option.strip() for option in q["options"]]
    if len(q["options"]) != 4 or any(not option for option in q["options"]):
        print(f"BAD {number}: {q}")
    selected.append({
        "number": number,
        "topic": "MDCAT 2024",
        "question": q["question"],
        "options": q["options"],
        "correct": accepted_options(code_b_key[number - 1]),
        "difficulty": "",
        "explanation": "Scored using the official KMU-MDCAT 2024 Code B answer key.",
    })

payload = {"title": "MDCAT 2024 - Version B", "subject": "MDCAT", "durationMinutes": 180, "questions": selected}
output.write_text("window.TEST_DATA = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
print(f"parsed={len(questions)} selected={len(selected)}")
