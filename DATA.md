# Indian brand search

The optional index in [data/brands.json](data/brands.json) contains 778 oral products including 160 combinations before removing overlaps with the curated list. The app loads it as a local chunk when searching, so no search term leaves the app. The browser can still use the curated list if this chunk is unavailable.

## Reliability

The importer starts with 1,503 [Medicinenutri records](https://medicinenutri.com/data/) and compares each candidate with the [A-Z Medicine Dataset of India](https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india). It accepts plain tablets and capsules only, with a numeric amount and unit for every ingredient. The two sources must agree on the normalised product name, form and every ingredient with its strength. The comparison retains decimal points and distinguishes variants. Records with conflicting entries, discontinuation flags in A-Z, special release suffixes, missing values or disagreement on strength are excluded.

A-Z provides at most two composition columns. The importer never reconstructs a longer formula from those columns. It omits any product with more than two ingredients from this optional index. The separately sourced curated catalog can cover such products.

Searching by prefix produces suggestions. Selection requires the user to check the pack. Both sources can have errors or miss a reformulation. The data does not establish clinical suitability, interaction coverage, tablet divisibility, timing or dosing. Unknown or conflicting products need pharmacist review.

## Additional single-source suggestions

[The separate candidate file](public/data/single.json) provides 28,453 additional tablet and capsule labels covering 115 ingredients. Each brand mapping in this file comes from A-Z alone, dated November 2022. Check every ingredient and strength on the current strip. Brand formulas may have changed. These suggestions are excluded from automatic matches.

The script requires a single-word brand followed by an explicit mg quantity and plain tablet or capsule form. It checks the pack description, requires an empty second ingredient column and identical numeric strengths in the name and composition, and excludes discontinued records, release variants, duplicate keys, conflicting manufacturers or ingredients in matching labels and stems already in the curated list or Medicinenutri snapshot. Each ingredient and quantity must also occur as a single ingredient in the two-source index. This checks plausibility only. It does not establish the identity of a new brand. A-Z may omit components and miss conflicting variants.

The browser reads this packaged JSON file once on demand and filters it locally. No medicine query is sent. Each row records the brand stem, strength in mg, ingredient table offset and capsule flag.

## Rebuild

Download [the November 2026 JSON file](https://medicinenutri.com/data/medicinenutri-brand-compositions.json) as `medicinenutri.json` and the [original Kaggle v1 ZIP](https://www.kaggle.com/api/v1/datasets/download/shudhanshusingh/az-medicine-dataset-of-india) as `az.zip`. From the project root run these commands with Python 3.10 or later and the project's Node runtime.

```sh
python scripts/build_brand_index.py medicinenutri.json az.zip
python -B scripts/build_single.py az.zip medicinenutri.json
node --test tests/extended.test.ts tests/single.test.ts
```

The script checks SHA-256 digests and stops on a changed snapshot. Review any update and its licence before replacing the pinned digests. Rebuilding is optional. The output ships with the project.

## Attribution

Compositions from [medicinenutri.com](https://medicinenutri.com/data/) by Satya Babu are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [A-Z Medicine Dataset of India](https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india) by Shudhanshu Singh is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The derived JSON index is released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Keep [the credit and changes notice](public/data/credits.txt) with the data on redistribution.
