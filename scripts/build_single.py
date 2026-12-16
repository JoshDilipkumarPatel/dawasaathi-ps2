"""Build a separate single-source suggestion list. See DATA.md before updating."""
import argparse
from collections import defaultdict
import csv
import io
import json
from pathlib import Path
import re
import subprocess
import zipfile

from build_brand_index import read_snapshot, salt_key

ROOT = Path(__file__).resolve().parents[1]
LABEL = re.compile(r"([a-z]{3,24})\s+(\d+(?:\.\d+)?)\s*mg\s+(tablet|capsule)", re.I)
ACTIVE = re.compile(r"([a-z ]+)\s*\((\d+(?:\.\d+)?)\s*mg\)", re.I)
PREFIX = re.compile(r"([a-z]{3,24})[\s-]*(\d+(?:\.\d+)?)", re.I)
SPECIAL = re.compile(r"(?:sr|xl|xr|cr|mr|er|dr|pr|tr|dt|od|plus|forte|retard|chrono)$", re.I)


def products(archive, existing, blocked):
    allowed = {salt_key(s["name"] + str(s["amount"]) + "mg"): s["name"]
               for b in existing if len(b["salts"]) == 1
               for s in b["salts"] if s["unit"] == "mg"}
    # Any same-stem oral tablet or capsule with a different salt, manufacturer
    # or dosage form is cause to withhold suggestions for the entire stem.
    families = defaultdict(set)
    seen = defaultdict(list)
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        with z.open("A_Z_medicines_dataset_of_India.csv") as stream:
            for row in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")):
                name = row["name"].strip()
                bare = re.fullmatch(r"([a-z]{3,24})\s+(tablet|capsule)\b.*", name, re.I)
                if bare:
                    # The same brand without a number is ambiguous for a partial reading.
                    families[bare[1].lower()].add(None)
                prefix = PREFIX.match(name)
                if not prefix:
                    continue
                stem = prefix[1].lower()
                if stem in blocked or SPECIAL.search(stem):
                    continue
                key = (stem, float(prefix[2]))
                # Every other listing for this exact strength, including
                # special-release or discontinued variants, invalidates it.
                seen[key].append(None)
                label = LABEL.fullmatch(name)
                salt = ACTIVE.fullmatch(row["short_composition1"].strip())
                if not label:
                    continue
                maker = row["manufacturer_name"].strip()
                form = label[3].lower()
                if not salt or row["short_composition2"].strip() or not maker:
                    families[stem].add(None)
                    continue
                families[stem].add((maker, form, salt_key(salt[1])))
                if (row["Is_discontinued"] != "FALSE" or row["type"] != "allopathy"
                        or label[2] != salt[2] or float(label[2]) <= 0
                        or not re.fullmatch(r"(?:strip|bottle) of \d+ " + form + r"s?",
                                            row["pack_size_label"].lower().strip())):
                    continue
                ingredient = allowed.get(salt_key(salt[1] + salt[2] + "mg"))
                if ingredient:
                    seen[key][-1] = (label[1], label[2], ingredient, form)
    return [rows[0] for (stem, _), rows in sorted(seen.items())
            if len(rows) == 1 and rows[0] and len(families[stem]) == 1]


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("az_zip", type=Path)
    cli.add_argument("medicinenutri", type=Path)
    args = cli.parse_args()
    az = read_snapshot(args.az_zip, "b28b701cc5f8fcd3add2a57a0c478f19f22fe4beee83f5723e58ed87fc43fc39")
    mn = read_snapshot(args.medicinenutri, "1d1043a9c062be5236d9310cc4c5cc58b555f38c489b8dcf33c33c14bacd0a3f")
    source = json.loads(mn)["brands"]
    existing = json.loads((ROOT / "data/brands.json").read_text(encoding="utf-8"))
    curated = json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {catalog} from './src/catalog.ts'; console.log(JSON.stringify(catalog))"
    ], cwd=ROOT))
    names = [b["brand"] for b in source] + [
        label for b in curated for label in [b["name"], *b.get("aliases", [])]]
    blocked = {re.split(r"[^a-z]", label.lower())[0] for label in names}
    rows = products(az, existing, blocked)
    salts = sorted({salt for _, _, salt, _ in rows})
    ids = {salt: n for n, salt in enumerate(salts)}
    data = {"salts": salts, "rows": [[stem, amount, ids[salt], int(form == "capsule")]
                                     for stem, amount, salt, form in rows]}
    path = ROOT / "public/data/single.json"
    path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(len(rows), "products,", len(salts), "salts,", path.stat().st_size, "bytes")
