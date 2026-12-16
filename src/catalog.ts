import type { Brand, Salt } from './types.ts'

function salt(name: string, amount: number, unit = 'mg'): Salt {
  return { name, amount, unit }
}

function product(
  name: string,
  hindi: string,
  salts: Salt[],
  reference: string,
  aliases: string[] = [],
  form = 'tablet',
): Brand {
  const source = reference.startsWith('https://') ? reference : 'https://www.1mg.com/drugs/' + reference
  return { name, hindi, salts, form, aliases, source }
}

const crocin =
  'https://www.crocin.com/content/dam/cf-consumer-healthcare/panadol/en_in/adult/productshots/pdfs/Crocin-650-mg-Product-Info.pdf'
const atorva = 'https://www.zydushealthcare.com/brand/atorva/'
const paracetamol = (mg: number) => salt('Paracetamol', mg)

// Amounts are per oral tablet or capsule. Keep every ingredient, including in combination products.
export const catalog: Brand[] = [
  product(
    'Dolo 650',
    'डोलो 650',
    [paracetamol(650)],
    'https://ima-india.org/ima/pdfdata/JIMA-2026/10-JIMA-October-2026.pdf#page=3',
  ),
  product('Crocin 500', 'क्रोसिन 500', [paracetamol(500)], crocin),
  product('Clopilet 75', 'क्लोपिलेट 75', [salt('Clopidogrel', 75)], 'clopilet-tablet-152859'),
  product('Omez 20', 'ओमेज़ 20', [salt('Omeprazole', 20)], 'omez-capsule-1147617', [], 'capsule'),
  product('Telma 40', 'टेल्मा 40', [salt('Telmisartan', 40)], 'telma-40-tablet-156977'),
  product('Atorva 10', 'एटॉर्वा 10', [salt('Atorvastatin', 10)], atorva),
  product(
    'Glycomet 500',
    'ग्लाइकोमेट 500',
    [salt('Metformin', 500)],
    'https://www.apollopharmacy.in/medicine-substitute/glycomet-500mg-tablet',
  ),
  product(
    'Shelcal 500',
    'शेलकैल 500',
    [salt('Elemental Calcium', 500), salt('Vitamin D3', 250, 'IU')],
    'https://torrentpharma.com/pi/storage/Upload/PI_Sheet/2624.pdf',
  ),
  product('Amlong 5', 'एमलॉन्ग 5', [salt('Amlodipine', 5)], 'amlong-tablet-792551'),

  product('Dolo 500', 'डोलो 500', [paracetamol(500)], 'dolo-500-tablet-26676'),
  product('Crocin 650', 'क्रोसिन 650', [paracetamol(650)], crocin),
  product(
    'Crocin Advance',
    'क्रोसिन एडवांस',
    [paracetamol(500)],
    'https://www.crocin.com/content/dam/cf-consumer-healthcare/panadol/en_in/adult/productshots/pdfs/Crocin-advance-Product-Info.pdf',
  ),
  product('Calpol 500', 'कैलपॉल 500', [paracetamol(500)], 'Calpol-Tablet-670754'),
  product('Calpol 650', 'कैलपॉल 650', [paracetamol(650)], 'calpol-650mg-tablet-74819'),
  product(
    'Combiflam',
    'कॉम्बिफ्लैम',
    [salt('Ibuprofen', 400), paracetamol(325)],
    'https://www.sanofi.com/assets/countries/india/docs/consumer-healthcare/for-healthcare-professionals/products-information/Combiflam-Tablets-PI-Jan-2026.pdf',
  ),
  product(
    'Zerodol-P',
    'ज़ेरोडॉल पी',
    [salt('Aceclofenac', 100), paracetamol(325)],
    'Zerodol--P-Tab---67304',
  ),
  product(
    'Zerodol-SP',
    'ज़ेरोडॉल एस पी',
    [salt('Aceclofenac', 100), paracetamol(325), salt('Serratiopeptidase', 15)],
    'zerodol-sp-tablet-67307',
  ),
  product('Brufen 400', 'ब्रूफ़ेन 400', [salt('Ibuprofen', 400)], 'brufen-400-tablet-70206'),
  product('Sumo', 'सूमो', [salt('Nimesulide', 100), paracetamol(325)], 'Sumo-Tablet-66681'),
  product(
    'Sinarest New',
    'सिनारेस्ट न्यू',
    [salt('Chlorpheniramine', 2), paracetamol(500), salt('Phenylephrine', 10)],
    'sinarest-new-tablet-648652',
  ),
  product('Ecosprin 75', 'इकोस्प्रिन 75', [salt('Aspirin', 75)], '75mg-40765'),
  product(
    'Ecosprin-AV 75',
    'इकोस्प्रिन ए वी 75',
    [salt('Aspirin', 75), salt('Atorvastatin', 10)],
    'ECOSPRIN-AV-75MG-CAPSULE-123637',
    [],
    'capsule',
  ),
  product(
    'Ecosprin-AV 75/20',
    'इकोस्प्रिन ए वी 75 और 20',
    [salt('Aspirin', 75), salt('Atorvastatin', 20)],
    'ecosprin-av-20mg-75mg-tablet-167113',
    [],
    'capsule',
  ),
  product('Warf 5', 'वार्फ़ 5', [salt('Warfarin', 5)], 'https://www.1mg.com/drugs-all-medicines/?label=w'),
  product(
    'Telma-H 40/12.5',
    'टेल्मा एच 40 और 12.5',
    [salt('Telmisartan', 40), salt('Hydrochlorothiazide', 12.5)],
    'telma-h-40mg-169462',
  ),
  product(
    'Telma-AM 40/5',
    'टेल्मा ए एम 40 और 5',
    [salt('Telmisartan', 40), salt('Amlodipine', 5)],
    'telma-am-40mg-5mg-tablet-164332',
  ),
  product('Atorva 20', 'एटॉर्वा 20', [salt('Atorvastatin', 20)], atorva),
  product('Atorva 40', 'एटॉर्वा 40', [salt('Atorvastatin', 40)], atorva),
  product('Atorva 80', 'एटॉर्वा 80', [salt('Atorvastatin', 80)], atorva),
  product(
    'Atorva Gold 10',
    'एटॉर्वा गोल्ड 10',
    [salt('Atorvastatin', 10), salt('Clopidogrel', 75), salt('Aspirin', 75)],
    atorva,
    [],
    'capsule',
  ),
  product(
    'Atorva Gold 20',
    'एटॉर्वा गोल्ड 20',
    [salt('Atorvastatin', 20), salt('Clopidogrel', 75), salt('Aspirin', 75)],
    atorva,
    [],
    'capsule',
  ),
  product(
    'Glycomet 500 SR',
    'ग्लाइकोमेट 500 एस आर',
    [salt('Metformin', 500)],
    'glycomet-500-mg-tablet-sr-117725',
    ['Glycomet SR 500'],
  ),
  product(
    'Glycomet-GP 2',
    'ग्लाइकोमेट जी पी 2',
    [salt('Glimepiride', 2), salt('Metformin', 500)],
    'glycomet-gp-2-mg-154396',
    ['Glycomet-GP 2 PR'],
  ),
  product(
    'Thyronorm 50 mcg',
    'थाइरोनॉर्म 50 माइक्रोग्राम',
    [salt('Levothyroxine', 50, 'mcg')],
    'thyronorm-50mcg-tablet-668046',
  ),
  product(
    'Thyronorm 100 mcg',
    'थाइरोनॉर्म 100 माइक्रोग्राम',
    [salt('Levothyroxine', 100, 'mcg')],
    'thyronorm-100mcg-tablet-356791',
  ),
  product('Pan 40', 'पैन 40', [salt('Pantoprazole', 40)], 'pan40-tablet-325250'),
  product(
    'Pan-D',
    'पैन डी',
    [salt('Domperidone', 30), salt('Pantoprazole', 40)],
    'pan-d-capsule-343042',
    ['Pan-D PR'],
    'capsule',
  ),
  product('Nexpro 40', 'नेक्सप्रो 40', [salt('Esomeprazole', 40)], 'nexpro-40mg-tablet-65624'),
  product(
    'Augmentin 625 Duo',
    'ऑगमेंटिन 625 डुओ',
    [salt('Amoxicillin', 500), salt('Clavulanic Acid', 125)],
    'augmentin-625-duo-tablet-138629',
    ['Augmentin Duo 625'],
  ),
  product('Azithral 500', 'अज़िथ्रल 500', [salt('Azithromycin', 500)], 'azithral-500mg-tablet-325616'),
  product('Claribid 500', 'क्लैरिबिड 500', [salt('Clarithromycin', 500)], 'claribid-500-tablet-351227'),
  product('Cetzine 10', 'सेट्ज़ीन 10', [salt('Cetirizine', 10)], 'Cetzine-Tablet-640732'),
  product(
    'Montair-LC',
    'मॉन्टेयर एल सी',
    [salt('Levocetirizine', 5), salt('Montelukast', 10)],
    'montair-lc-tablet-565306',
  ),
]

const normal = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[μµ]g|\bug\b/g, 'mcg')
    .trim()
    .replace(/\s+/g, ' ')

// Never collapse two separate numbers into one strength, e.g. '6-50' into '650'.
const compact = (s: string) => s.replace(/(\d)[\s‐‑–-]+(?=\d)/g, '$1_').replace(/[\s‐‑–-]/g, '')

const labels = (brand: Brand) => [brand.name, ...(brand.aliases ?? [])]

function weight(amount: number, unit: string): number {
  return amount * (unit === 'g' ? 1e6 : unit === 'mg' ? 1e3 : 1)
}

function sameStrength(value: string, brand: Brand) {
  const parts = value.split(/\s*[+/]\s*/)
  const matches = (expected: Salt[]) =>
    parts.length === expected.length &&
    parts.every((part, i) => {
      const m = /^(\d+(?:\.\d+)?)\s*(mg|g|mcg|ug|iu)?$/.exec(part)
      if (!m) return false
      const { amount, unit } = expected[i]
      // No unlabeled microgram or IU amounts. Preserve mixed units and ingredient order.
      const givenUnit = m[2] ?? 'mg'
      if (unit === 'IU' || givenUnit === 'iu')
        return unit === 'IU' && givenUnit === 'iu' && Number(m[1]) === amount
      return weight(Number(m[1]), givenUnit) === weight(amount, unit)
    })
  if (matches(brand.salts)) return true
  // Only use a complete terminal label (e.g. Augmentin Duo 625). An embedded
  // number, the start of a ratio or an explicit mcg strength is not an mg label.
  const labelNumber = /^(\d+)(?:\s*mg)?$/.exec(value)
  return (
    brand.salts.length > 1 &&
    !!labelNumber &&
    labels(brand).some((label) => label.endsWith(' ' + labelNumber[1]))
  )
}

/** Both the product variant and any separately supplied strength must agree. No edit distance. */
export function matchBrand(name: string, strength = ''): Brand | undefined {
  const raw = normal(name)
  const extra = normal(strength)
  const candidates = catalog.filter((brand) => {
    const form =
      brand.form === 'capsule'
        ? /^(?:cap|capsules?)\.?\s+|\s+(?:cap|capsules?)\.?$/g
        : /^(?:tab|tablets?)\.?\s+|\s+(?:tab|tablets?)\.?$/g
    const entry = raw.replace(form, '')
    if (extra && !sameStrength(extra, brand)) return false
    return labels(brand).some((label) => {
      const full = normal(label)
      if (compact(entry) === compact(full)) return true
      const stem = full.replace(/\s+\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?(?:\s*mcg)?$/, '')
      if (extra && compact(entry) === compact(stem)) return true
      const split = /^([^\d]+?)[\s-]*(\d.*)$/.exec(entry)
      return !!split && compact(split[1]) === compact(stem) && sameStrength(split[2], brand)
    })
  })
  return candidates.length === 1 ? candidates[0] : undefined
}

/** A typed strength must match exactly. Only text-only prefixes can suggest variants. */
export function searchCatalog(query: string): Brand[] {
  const exact = matchBrand(query)
  const prefix = compact(normal(query))
  const results = exact ? [exact] : []
  if (prefix.length < 2 || /\d/.test(prefix)) return results
  return results.concat(
    catalog.filter(
      (b) => b !== exact && labels(b).some((label) => compact(normal(label)).startsWith(prefix)),
    ),
  )
}
