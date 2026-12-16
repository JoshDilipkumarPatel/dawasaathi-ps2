"""Rebuild the optional Indian brand search index. See DATA.md for input licences."""

import argparse
import csv
import hashlib
import io
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path


def read_snapshot(path, expected):
    content = path.read_bytes()
    if hashlib.sha256(content).hexdigest() != expected:
        raise ValueError(f"Unrecognised snapshot {path}. Review changes before rebuilding.")
    return content


def brand_key(name):
    # Retain strength separators, decimal points and release suffixes.
    name = re.sub(r"(?<=\d)\s*mg\b", "", name.lower())
    return re.sub(r"[\s-]", "", name)


def salt_key(composition):
    composition = re.sub(r"[\s()]", "", composition.lower())
    return (composition.replace("amoxycillin", "amoxicillin")
            .replace("paracetamol/acetaminophen", "paracetamol")
            .replace("cefalexin", "cephalexin")
            .replace("torasemide", "torsemide"))


def supporting_index(archive):
    # A-Z has only two composition columns. It is never used to supply a missing
    # ingredient, infer a strength or truncate a longer list.
    seen = defaultdict(set)
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        with z.open("A_Z_medicines_dataset_of_India.csv") as stream:
            for row in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")):
                match = re.fullmatch(r"(.+?)\s+(tablet|capsule)\b(.*)", row["name"].lower())
                if not match:
                    continue
                name, form, suffix = match.groups()
                key = brand_key(name)
                if suffix.strip() or row["Is_discontinued"] != "FALSE" or row["type"] != "allopathy":
                    seen[key].add(None)
                    continue
                salts = [salt_key(row[f"short_composition{i}"]) for i in (1, 2)]
                seen[key].add((form, tuple(sorted(s for s in salts if s))))
    return seen


def parse_salt(ingredient):
    match = re.fullmatch(r"(\d+(?:\.\d+)?) (mg|mcg|IU)", ingredient["strength"])
    if not match or not ingredient["name"].strip():
        return None
    value, unit = match.groups()
    amount = float(value) if "." in value else int(value)
    if amount <= 0:
        return None
    return {"name": ingredient["name"], "amount": amount, "unit": unit}


def verified_subset(products, reference):
    items = {}
    for product in products:
        form = product["form"].lower()
        key = brand_key(product["brand"])
        if form not in {"tablet", "capsule"} or not product["ingredients"]:
            continue
        salts = [parse_salt(i) for i in product["ingredients"]]
        if None in salts:
            continue
        composition = tuple(sorted(salt_key(i["name"] + i["strength"]) for i in product["ingredients"]))
        if reference.get(key) != {(form, composition)}:
            continue
        if key in items or not re.fullmatch(r"https://medicinenutri.com/medicine/[a-z0-9-]+/", product["url"]):
            raise ValueError(f"Check duplicate product or source URL for {key}")
        items[key] = {"name": product["brand"], "form": form, "salts": salts, "source": product["url"]}
    return list(items.values())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("medicinenutri", type=Path)
    cli.add_argument("az_zip", type=Path)
    args = cli.parse_args()
    source = read_snapshot(args.medicinenutri, "1d1043a9c062be5236d9310cc4c5cc58b555f38c489b8dcf33c33c14bacd0a3f")
    az = read_snapshot(args.az_zip, "b28b701cc5f8fcd3add2a57a0c478f19f22fe4beee83f5723e58ed87fc43fc39")
    records = verified_subset(json.loads(source)["brands"], supporting_index(az))
    output = Path(__file__).resolve().parents[1] / "data" / "brands.json"
    output.parent.mkdir(exist_ok=True)
    lines = [json.dumps(record, ensure_ascii=False) for record in records]
    output.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8", newline="\n")
    print(f"{len(records)} products, {sum(len(b['salts']) > 1 for b in records)} combinations")
