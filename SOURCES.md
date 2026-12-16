# Medicine and safety references

This adult demonstration screens confirmed, regularly scheduled oral medicines for a limited set of concerns. The flags are prompts for a pharmacist or prescriber to review the original prescriptions. **An empty report cannot establish safety.** A medicine missing from the tracking list may have been flagged for review. This does not mean a clinician has discontinued it.

## Product identity

[The curated catalogue](src/catalog.ts) records the source link, oral form and per-unit ingredients for each entry. Key examples include [Dolo 650](https://ima-india.org/ima/pdfdata/JIMA-2026/10-JIMA-October-2026.pdf#page=3), [Crocin](https://www.crocin.com/content/dam/cf-consumer-healthcare/panadol/en_in/adult/productshots/pdfs/Crocin-650-mg-Product-Info.pdf), [Shelcal](https://torrentpharma.com/pi/storage/Upload/PI_Sheet/2624.pdf), [Atorva](https://www.zydushealthcare.com/brand/atorva/) and [Combiflam](https://www.sanofi.com/assets/countries/india/docs/consumer-healthcare/for-healthcare-professionals/products-information/Combiflam-Tablets-PI-Jan-2026.pdf). Some records use Indian pharmacy listings as secondary sources. Check the current strip, formulation and strength, including all active ingredients in combination medicines. Brands can change. Neither the curated list nor the separate [extended search](src/extended.ts) covers every Indian product.

## Daily dose screening

The engine multiplies each ingredient amount by the units per dose and the number of scheduled doses. It sums compatible masses across the entire list. For example, four Dolo 650 tablets plus three Crocin 500 tablets give **4,100 mg of paracetamol** in a scheduled day. This deliberately unsafe fictional example tests the alert. The app cannot determine what a patient actually took from a prescription.

| Ingredient | Adult screening threshold in 24 hours | Reference |
| --- | ---: | --- |
| Paracetamol, also called acetaminophen | 4,000 mg | [FDA consumer safety guidance](https://www.fda.gov/drugs/safe-use-over-counter-pain-relievers-and-fever-reducers/acetaminophen) |
| Amlodipine | 10 mg | [Tablet prescribing information](https://www.medicines.org.uk/emc/medicine/24517/spc) |
| Telmisartan | 80 mg | [Micardis label, upper end of the recommended range](https://www.accessdata.fda.gov/drugsatfda_docs/label/2022/020850s045lbl.pdf) |
| Atorvastatin | 80 mg | [NHS England lipid management guidance](https://www.england.nhs.uk/statistics/wp-content/uploads/sites/50/2020/04/lipid-management-pathway-version-7-March-2024.pdf) |
| Ibuprofen | 2,400 mg | [Brufen prescription tablet information](https://www.medicines.org.uk/emc/medicine/10849) |
| Aceclofenac | 200 mg | [Preservex recommended adult daily amount](https://www.medicines.org.uk/emc/medicine/21972/spc) |
| Domperidone | 30 mg | [MHRA cardiac safety update](https://www.gov.uk/drug-safety-update/domperidone-risks-of-cardiac-side-effects) |

A total **above** a threshold triggers a flag. These are reference values from selected international labels. A product label, patient or indication may require a lower limit. In particular, a combination tablet can have its own daily limit even when every salt falls below the amounts listed here. No interval, rolling intake, duration, allergy, formulation-specific or as-needed dose check is performed.

## Interaction and profile checks

The [screening rules](src/safety.ts) include a link with each clinical warning and both English and Hindi explanations. The high and moderate priorities are implementation choices for this prototype. They have not undergone clinical validation.

| Concern | Examples of supporting references |
| --- | --- |
| Reduced clopidogrel effect with omeprazole or esomeprazole | [MHRA drug safety update](https://www.gov.uk/drug-safety-update/clopidogrel-and-proton-pump-inhibitors-interaction-updated-advice) |
| Bleeding or reduced aspirin effect | [NHS clopidogrel interactions](https://www.nhs.uk/medicines/clopidogrel/taking-clopidogrel-with-other-medicines-and-herbal-supplements/), [warfarin interactions](https://www.medicines.org.uk/emc/product/5766/smpc), [FDA on ibuprofen and aspirin](https://www.fda.gov/drugs/safe-use-aspirin/information-about-taking-ibuprofen-and-aspirin-together) |
| Kidney and blood pressure concerns | [National Kidney Foundation on pain medicines](https://www.kidney.org/kidney-topics/pain-medicines-and-kidney-disease) and [ACE inhibitors and ARBs](https://www.kidney.org/kidney-topics/ace-inhibitors-and-arbs), [metformin precautions](https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/021574s032lbl.pdf) |
| Interactions affecting absorption or drug levels | [Levothyroxine and supplements](https://medlineplus.gov/druginfo/meds/a682461.html), [macrolide antibiotics and statins](https://sps.nhs.uk/articles/managing-interactions-between-macrolides-and-statins/) |
| Older adults | [Glimepiride](https://medlineplus.gov/druginfo/meds/a696016.html), [chlorpheniramine](https://medlineplus.gov/druginfo/meds/a682543.html), [NSAIDs](https://medlineplus.gov/druginfo/meds/a682159.html) |
| Pregnancy | [FDA on NSAIDs](https://www.fda.gov/drugs/drug-safety-and-availability/fda-recommends-avoiding-use-nsaids-pregnancy-20-weeks-or-later-because-they-can-result-low-amniotic), [MHRA on ACE inhibitors and ARBs](https://www.gov.uk/drug-safety-update/ace-inhibitors-and-angiotensin-ii-receptor-antagonists-not-for-use-in-pregnancy), [warfarin](https://medlineplus.gov/druginfo/meds/a682277.html) and [atorvastatin](https://www.nhs.uk/medicines/atorvastatin/) |

The profile flags cannot establish organ function, gestational age or an individually appropriate dose. The automated tests in [tests/safety.test.ts](tests/safety.test.ts) cover the fictional examples, strength conflicts, unit handling, interaction specificity and profile logic. Run them with `node --test tests/safety.test.ts`.
