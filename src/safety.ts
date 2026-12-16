import type { Country, Finding, LabReport, Medicine, Profile, Salt } from './types.ts'

// Screening thresholds for scheduled adult oral doses. They are never dose recommendations.
const adultLimits = [
  {
    name: 'Paracetamol',
    hi: 'पैरासिटामोल',
    mg: 4000,
    source:
      'https://www.fda.gov/drugs/safe-use-over-counter-pain-relievers-and-fever-reducers/acetaminophen',
  },
  {
    name: 'Amlodipine',
    hi: 'एम्लोडिपिन',
    mg: 10,
    source: 'https://www.medicines.org.uk/emc/medicine/24517/spc',
  },
  {
    name: 'Telmisartan',
    hi: 'टेल्मिसार्टन',
    mg: 80,
    source: 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2022/020850s045lbl.pdf',
  },
  {
    name: 'Atorvastatin',
    hi: 'एटोरवास्टेटिन',
    mg: 80,
    source:
      'https://www.england.nhs.uk/statistics/wp-content/uploads/sites/50/2020/04/lipid-management-pathway-version-7-March-2024.pdf',
  },
  {
    name: 'Ibuprofen',
    hi: 'आइबुप्रोफ़ेन',
    mg: 2400,
    source: 'https://www.medicines.org.uk/emc/medicine/10849',
  },
  {
    name: 'Aceclofenac',
    hi: 'एसिक्लोफ़ेनैक',
    mg: 200,
    source: 'https://www.medicines.org.uk/emc/medicine/21972/spc',
  },
  {
    name: 'Domperidone',
    hi: 'डॉम्पेरिडोन',
    mg: 30,
    source: 'https://www.gov.uk/drug-safety-update/domperidone-risks-of-cardiac-side-effects',
  },
  {
    name: 'Metformin',
    hi: 'मेटफ़ॉर्मिन',
    mg: 2550,
    source: 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2017/020357s037s039lbl.pdf',
  },
  {
    name: 'Diclofenac',
    hi: 'डाइक्लोफ़ेनाक',
    mg: 150,
    source: 'https://www.medicines.org.uk/emc/medicine/22645/smpc',
  },
  {
    name: 'Azithromycin',
    hi: 'अज़िथ्रोमाइसिन',
    mg: 500,
    source: 'https://www.nhs.uk/medicines/azithromycin/how-and-when-to-take-azithromycin/',
  },
  {
    name: 'Pantoprazole',
    hi: 'पैंटोप्राज़ोल',
    mg: 80,
    source: 'https://www.medicines.org.uk/emc/medicine/24372/smpc',
  },
  {
    name: 'Omeprazole',
    hi: 'ओमेप्राज़ोल',
    mg: 80,
    source: 'https://www.medicines.org.uk/emc/medicine/29018/smpc',
  },
  {
    name: 'Cetirizine',
    hi: 'सेटिरीज़ीन',
    mg: 10,
    source: 'https://www.nhs.uk/medicines/cetirizine/',
  },
] as const

const synonyms: Readonly<Record<string, string>> = {
  acetaminophen: 'paracetamol',
  apap: 'paracetamol',
  'acetylsalicylic acid': 'aspirin',
  thyroxine: 'levothyroxine',
  'levothyroxine sodium': 'levothyroxine',
  'chlorpheniramine maleate': 'chlorpheniramine',
  chlorphenamine: 'chlorpheniramine',
  'metformin hydrochloride': 'metformin',
  'metformin hcl': 'metformin',
  'amlodipine besylate': 'amlodipine',
  'amlodipine besilate': 'amlodipine',
  'atorvastatin calcium': 'atorvastatin',
  'clopidogrel bisulfate': 'clopidogrel',
  colecalciferol: 'vitamin d3',
  cholecalciferol: 'vitamin d3',
  amoxycillin: 'amoxicillin',
  'diclofenac sodium': 'diclofenac',
  'diclofenac potassium': 'diclofenac',
}

function key(name: string): string {
  const lower = name.toLowerCase().trim().replace(/\s+/g, ' ')
  return Object.hasOwn(synonyms, lower) ? synonyms[lower] : lower
}

function mg({ amount, unit }: Salt): number {
  switch (unit.trim().toLowerCase()) {
    case 'g':
      return amount * 1000
    case 'mg':
      return amount
    case 'mcg':
    case 'μg':
    case 'µg':
    case 'ug':
      return amount / 1000
    default:
      return NaN
  }
}

const nsaids = [
  'ibuprofen',
  'aceclofenac',
  'diclofenac',
  'naproxen',
  'nimesulide',
  'indomethacin',
  'ketorolac',
  'mefenamic acid',
  'meloxicam',
  'celecoxib',
  'etoricoxib',
]
const arbs = [
  'telmisartan',
  'valsartan',
  'losartan',
  'olmesartan',
  'olmesartan medoxomil',
  'irbesartan',
  'candesartan',
  'azilsartan',
]
const aceInhibitors = ['ramipril', 'enalapril', 'lisinopril', 'captopril', 'perindopril']
const diuretics = [
  'hydrochlorothiazide',
  'chlorthalidone',
  'indapamide',
  'furosemide',
  'torsemide',
  'torasemide',
  'spironolactone',
]
const ppis = ['omeprazole', 'esomeprazole', 'pantoprazole', 'lansoprazole', 'rabeprazole']
const kidneySource = 'https://www.kidney.org/kidney-topics/pain-medicines-and-kidney-disease'
const painSource = 'https://medlineplus.gov/druginfo/meds/a682159.html'
const metforminSource = 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/021574s032lbl.pdf'

const ids = (medicines: Medicine[]) => [...new Set(medicines.map((m) => m.id))]
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 6 })

export function checkSafety(
  medicines: Medicine[],
  profile: Profile,
  reports: LabReport[] = [],
  now = new Date(),
): Finding[] {
  const findings: Finding[] = []
  if (!medicines.length) return findings

  const bySalt = new Map<string, { medicine: Medicine; salt: Salt }[]>()
  for (const medicine of medicines) {
    for (const salt of medicine.brand.salts) {
      const name = key(salt.name)
      if (!bySalt.has(name)) bySalt.set(name, [])
      bySalt.get(name)!.push({ medicine, salt })
    }
  }
  const withSalt = (...names: string[]) =>
    medicines.filter((m) => m.brand.salts.some((s) => names.includes(key(s.name))))

  const adult = Number.isInteger(profile.age) && profile.age >= 18
  if (!adult)
    findings.push({
      id: 'adult-only',
      kind: 'profile',
      severity: 'high',
      medicineIds: ids(medicines),
      title: 'Adult dose check unavailable',
      titleHi: 'वयस्कों की खुराक की जाँच लागू नहीं है',
      reason: 'This check only covers adults aged 18 and over. Ask a clinician to verify every dose.',
      reasonHi: 'यह जाँच केवल 18 वर्ष और उससे अधिक उम्र के लिए है। हर खुराक डॉक्टर से जाँचें।',
    })

  // Never add quantities across incompatible units, or interpret missing intake data as zero.
  const incomplete = medicines.filter(
    (m) =>
      !m.brand.salts.length ||
      !m.times.length ||
      !Number.isFinite(m.dose) ||
      m.dose <= 0 ||
      m.brand.salts.some(
        (s) =>
          !s.name.trim() ||
          !Number.isFinite(s.amount) ||
          s.amount <= 0 ||
          (adultLimits.some((limit) => key(limit.name) === key(s.name)) && !Number.isFinite(mg(s))),
      ),
  )
  if (incomplete.length)
    findings.push({
      id: 'incomplete',
      kind: 'profile',
      severity: 'high',
      medicineIds: ids(incomplete),
      title: 'Dose check incomplete',
      titleHi: 'खुराक की जाँच अधूरी है',
      reason:
        'Confirm the ingredients, strength, dose and timing with a pharmacist. A daily total may be missing.',
      reasonHi: 'फ़ार्मासिस्ट से दवा के घटक, ताकत, खुराक और समय जाँचें। दिन का कुल हिसाब अधूरा हो सकता है।',
    })

  if (adult)
    for (const { name, hi, mg: limit, source } of adultLimits) {
      const rows = bySalt.get(key(name))
      if (!rows) continue
      const total = Number(
        rows
          .reduce((sum, { medicine, salt }) => {
            // An unreadable amount triggers its own alert. It cannot cancel a known excess.
            const add = mg(salt) * medicine.dose * medicine.times.length
            return Number.isFinite(add) && add > 0 ? sum + add : sum
          }, 0)
          .toFixed(6),
      )
      if (!Number.isFinite(total) || total <= limit) continue
      const paracetamol = name === 'Paracetamol'
      findings.push({
        id: 'limit-' + key(name),
        kind: 'limit',
        severity: 'high',
        source,
        salt: name,
        total,
        limit,
        unit: 'mg',
        medicineIds: ids(rows.map((r) => r.medicine)),
        title: name + ' above daily limit',
        titleHi: hi + ' की दैनिक सीमा पार',
        reason:
          `The prescriptions add up to ${fmt(total)} mg in 24 hours, above the adult reference of ${fmt(limit)} mg. ` +
          (paracetamol
            ? 'Too much can damage the liver. If already taken, seek emergency care now, even if you feel well.'
            : 'Ask your prescriber to review the dose promptly.'),
        reasonHi:
          `पर्चों में 24 घंटे की कुल मात्रा ${fmt(total)} मि.ग्रा. है। वयस्कों की सीमा ${fmt(limit)} मि.ग्रा. है। ` +
          (paracetamol
            ? 'इससे लिवर को नुकसान हो सकता है। यदि इतनी दवा ले चुके हैं तो ठीक महसूस होने पर भी तुरंत आपातकालीन मदद लें।'
            : 'डॉक्टर से खुराक तुरंत जाँचें।'),
      })
    }

  for (const [name, rows] of bySalt) {
    const medicineIds = ids(rows.map((r) => r.medicine))
    if (medicineIds.length < 2) continue
    const common = adultLimits.find((l) => key(l.name) === name)
    const salt = common?.name ?? rows[0].salt.name
    const saltHi = common?.hi ?? salt
    const count = new Set(rows.map((r) => r.medicine.rx)).size
    const context = count > 1 ? `across ${count} prescriptions` : 'on the same prescription'
    const contextHi = count > 1 ? `${count} पर्चों की` : 'एक ही पर्चे की'
    findings.push({
      id: 'duplicate-' + name,
      kind: 'duplicate',
      severity: 'moderate',
      medicineIds,
      salt,
      source: common?.source ?? rows[0].medicine.brand.source,
      title: 'Duplicate ' + salt.toLowerCase(),
      titleHi: saltHi + ' दोहराई गई है',
      reason: `${medicineIds.length} medicines ${context} contain ${salt.toLowerCase()}. Taking them together can lead to an extra dose.`,
      reasonHi: `${contextHi} ${medicineIds.length} दवाओं में ${saltHi} है। साथ लेने से खुराक ज़्यादा हो सकती है।`,
    })
  }

  const pain = withSalt(...nsaids)
  const arb = withSalt(...arbs)
  const ace = withSalt(...aceInhibitors)
  const water = withSalt(...diuretics)
  const clopidogrel = withSalt('clopidogrel')
  const aspirin = withSalt('aspirin')
  const warfarin = withSalt('warfarin')

  function warn(
    id: string,
    severity: Finding['severity'],
    groups: Medicine[][],
    source: string,
    title: string,
    titleHi: string,
    reason: string,
    reasonHi: string,
  ) {
    if (groups.some((group) => group.length === 0)) return
    findings.push({
      id,
      severity,
      kind: groups.length > 1 ? 'interaction' : 'profile',
      medicineIds: ids(groups.flat()),
      source,
      title,
      titleHi,
      reason,
      reasonHi,
    })
  }

  warn(
    'clopidogrel-ppi',
    'high',
    [clopidogrel, withSalt('omeprazole', 'esomeprazole')],
    'https://www.gov.uk/drug-safety-update/clopidogrel-and-proton-pump-inhibitors-interaction-updated-advice',
    'Clopidogrel may work less well',
    'क्लोपिडोग्रेल का असर घट सकता है',
    'This acidity medicine can reduce how well clopidogrel prevents blood clots. Ask your doctor to review the combination.',
    'एसिडिटी की यह दवा खून के थक्के रोकने वाली क्लोपिडोग्रेल का असर घटा सकती है। डॉक्टर से दोनों दवाएँ जाँचें।',
  )
  warn(
    'clopidogrel-bleeding',
    'high',
    [clopidogrel, [...pain, ...warfarin]],
    'https://www.nhs.uk/medicines/clopidogrel/taking-clopidogrel-with-other-medicines-and-herbal-supplements/',
    'Bleeding risk with clopidogrel',
    'क्लोपिडोग्रेल के साथ खून बहने का खतरा',
    'Taking these medicines with clopidogrel can make bleeding more likely.',
    'इन दवाओं को क्लोपिडोग्रेल के साथ लेने से खून बहने का खतरा बढ़ सकता है।',
  )
  warn(
    'warfarin-bleeding',
    'high',
    [warfarin, [...pain, ...aspirin]],
    'https://www.nhs.uk/medicines/warfarin/',
    'Bleeding risk with warfarin',
    'वारफ़रिन के साथ खून बहने का खतरा',
    'Warfarin slows blood clotting. This combination can cause serious bleeding.',
    'वारफ़रिन खून जमने की गति धीमी करती है। साथ लेने से गंभीर रक्तस्राव हो सकता है।',
  )
  warn(
    'warfarin-potentiation',
    'high',
    [
      warfarin,
      withSalt(
        'metronidazole',
        'fluconazole',
        'clarithromycin',
        'erythromycin',
        'sulfamethoxazole',
        'tramadol',
      ),
    ],
    'https://www.medicines.org.uk/emc/product/5766/smpc',
    'Warfarin may have a stronger effect',
    'वारफ़रिन का असर बढ़ सकता है',
    'This combination can increase the risk of bleeding. Ask your doctor to check your blood clotting test.',
    'इन दवाओं से खून बहने का खतरा बढ़ सकता है। डॉक्टर से खून जमने की जाँच के बारे में पूछें।',
  )
  warn(
    'aspirin-ibuprofen',
    'high',
    [aspirin, withSalt('ibuprofen')],
    'https://www.fda.gov/drugs/safe-use-aspirin/information-about-taking-ibuprofen-and-aspirin-together',
    'Aspirin may work less well',
    'एस्पिरिन का असर घट सकता है',
    'Ibuprofen taken with aspirin may reduce the protection aspirin gives the heart.',
    'आइबुप्रोफ़ेन साथ लेने से दिल की रक्षा के लिए दी गई एस्पिरिन का असर घट सकता है।',
  )
  warn(
    'aspirin-nsaid',
    'high',
    [aspirin, pain],
    painSource,
    'Risk of stomach bleeding',
    'पेट में खून बहने का खतरा',
    'Combining aspirin with these anti-inflammatory painkillers can cause ulcers or bleeding.',
    'एस्पिरिन के साथ दर्द की ये दवाएँ लेने से पेट में घाव या खून बहने का खतरा बढ़ सकता है।',
  )
  const presentGroups = (names: string[]) => names.filter((s) => bySalt.has(s)).map((s) => withSalt(s))
  const painGroups = presentGroups(nsaids)
  const acidGroups = presentGroups(ppis)
  if (painGroups.length > 1)
    warn(
      'double-nsaid',
      'high',
      painGroups,
      'https://www.nhs.uk/medicines/ibuprofen-for-adults/',
      'Similar painkillers overlap',
      'एक जैसी दर्द की दवाएँ',
      'These painkillers belong to the same group. Combining them increases the risk of stomach ulcers.',
      'दर्द की ये दवाएँ एक ही समूह की हैं। साथ लेने से पेट में घाव का खतरा बढ़ता है।',
    )
  if (acidGroups.length > 1)
    warn(
      'double-ppi',
      'moderate',
      acidGroups,
      'https://www.medicines.org.uk/emc/product/15375/smpc',
      'Similar acidity medicines overlap',
      'एसिडिटी की एक जैसी दवाएँ',
      'These medicines reduce stomach acid in the same way. Ask whether both prescriptions are still needed.',
      'ये दवाएँ एक ही तरह से पेट का एसिड कम करती हैं। डॉक्टर से पूछें कि क्या दोनों की ज़रूरत है।',
    )
  warn(
    'nsaid-kidney',
    'high',
    [pain, [...arb, ...ace, ...water]],
    'https://www.kidney.org/kidney-topics/ace-inhibitors-and-arbs',
    'Risk of kidney injury',
    'गुर्दों को नुकसान का खतरा',
    'These painkillers and blood pressure medicines together may harm the kidneys, especially during dehydration.',
    'दर्द और ब्लड प्रेशर की ये दवाएँ साथ लेने से गुर्दों को नुकसान हो सकता है, खासकर शरीर में पानी की कमी होने पर।',
  )
  warn(
    'ace-arb',
    'high',
    [ace, arb],
    'https://www.gov.uk/drug-safety-update/combination-use-of-medicines-from-different-classes-of-renin-angiotensin-system-blocking-agents-risk-of-hyperkalaemia-hypotension-and-impaired-renal-function-new-warnings',
    'Blood pressure medicines overlap',
    'ब्लड प्रेशर की दवाओं का मेल जाँचें',
    'Together these medicines may lower blood pressure too far, raise potassium or harm the kidneys.',
    'साथ लेने से ब्लड प्रेशर बहुत कम हो सकता है, पोटैशियम बढ़ सकता है या गुर्दों को नुकसान हो सकता है।',
  )
  warn(
    'statin-antibiotic',
    'high',
    [withSalt('atorvastatin', 'simvastatin'), withSalt('clarithromycin', 'erythromycin')],
    'https://sps.nhs.uk/articles/managing-interactions-between-macrolides-and-statins/',
    'Risk of muscle damage',
    'मांसपेशियों को नुकसान का खतरा',
    'This antibiotic can increase the amount of cholesterol medicine in the blood and damage muscles.',
    'यह एंटीबायोटिक खून में कोलेस्ट्रॉल की दवा का स्तर बढ़ा सकती है। इससे मांसपेशियों को नुकसान हो सकता है।',
  )
  warn(
    'statin-antifungal',
    'high',
    [withSalt('atorvastatin', 'simvastatin'), withSalt('itraconazole', 'ketoconazole')],
    'https://www.gov.uk/drug-safety-update/statins-interactions-and-updated-advice-for-atorvastatin',
    'Cholesterol medicine may build up',
    'कोलेस्ट्रॉल की दवा का स्तर बढ़ सकता है',
    'This antifungal can raise levels of cholesterol medicine and increase the risk of muscle damage.',
    'फंगल संक्रमण की इस दवा से कोलेस्ट्रॉल की दवा का स्तर बढ़ सकता है और मांसपेशियों को नुकसान हो सकता है।',
  )
  warn(
    'ciprofloxacin-tizanidine',
    'high',
    [withSalt('ciprofloxacin'), withSalt('tizanidine')],
    'https://www.medicines.org.uk/emc/product/4346/smpc',
    'Tizanidine may build up',
    'टिज़ैनिडीन का स्तर बढ़ सकता है',
    'This antibiotic can sharply increase tizanidine levels, causing excessive sleepiness and low blood pressure.',
    'इस एंटीबायोटिक से टिज़ैनिडीन का स्तर बहुत बढ़ सकता है। तेज़ नींद आ सकती है और ब्लड प्रेशर गिर सकता है।',
  )
  warn(
    'domperidone-clarithromycin',
    'high',
    [withSalt('domperidone'), withSalt('clarithromycin')],
    'https://www.medicines.org.uk/emc/medicine/22754/spc',
    'Heart rhythm risk',
    'धड़कन अनियमित होने का खतरा',
    'This antibiotic and domperidone together can cause a dangerous irregular heartbeat.',
    'यह एंटीबायोटिक और डॉम्पेरिडोन साथ लेने से दिल की धड़कन खतरनाक रूप से अनियमित हो सकती है।',
  )
  warn(
    'sertraline-serotonin',
    'high',
    [withSalt('sertraline'), withSalt('tramadol', 'sumatriptan', 'amitriptyline', 'nortriptyline')],
    'https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/215133s003lbl.pdf',
    'Risk of serotonin syndrome',
    'सेरोटोनिन सिंड्रोम का खतरा',
    'Together these medicines can cause a dangerous buildup of serotonin, a chemical that carries signals in the body.',
    'इन दवाओं के मेल से शरीर में संदेश पहुँचाने वाले रसायन सेरोटोनिन की मात्रा खतरनाक हद तक बढ़ सकती है।',
  )
  warn(
    'nitrate-pde5',
    'high',
    [
      withSalt('sildenafil', 'tadalafil', 'vardenafil'),
      withSalt('isosorbide mononitrate', 'isosorbide dinitrate', 'nitroglycerin', 'glyceryl trinitrate'),
    ],
    'https://www.nhs.uk/medicines/isosorbide-mononitrate-and-isosorbide-dinitrate/',
    'Dangerous blood pressure drop',
    'ब्लड प्रेशर बहुत गिर सकता है',
    'These medicines can lower blood pressure dangerously when used together.',
    'इन दवाओं को साथ लेने से ब्लड प्रेशर खतरनाक हद तक गिर सकता है।',
  )
  warn(
    'thyroid-absorption',
    'moderate',
    [
      withSalt('levothyroxine'),
      withSalt(
        'elemental calcium',
        'calcium carbonate',
        'calcium',
        'ferrous sulfate',
        'ferrous sulphate',
      ),
    ],
    'https://medlineplus.gov/druginfo/meds/a682461.html',
    'Check thyroid medicine timing',
    'थायरॉइड की दवा का समय जाँचें',
    'Calcium or iron taken close to thyroid medicine may block its absorption. Ask a pharmacist to check the spacing.',
    'थायरॉइड की दवा के आसपास कैल्शियम या आयरन लेने से उसका असर घट सकता है। फ़ार्मासिस्ट से समय का अंतर जाँचें।',
  )

  if (profile.age >= 65) {
    warn(
      'age-nsaid',
      'moderate',
      [pain],
      'https://www.healthinaging.org/a-z-topic/arthritis/care-treatment',
      'Painkiller review at age 65+',
      '65 वर्ष के बाद दर्द की दवा जाँचें',
      'Older adults taking these painkillers are more vulnerable to stomach bleeding and kidney problems.',
      'बुज़ुर्गों में इन दर्द की दवाओं से पेट में खून बहने और गुर्दों की परेशानी का खतरा ज़्यादा होता है।',
    )
    warn(
      'age-glimepiride',
      'moderate',
      [withSalt('glimepiride')],
      'https://medlineplus.gov/druginfo/meds/a696016.html',
      'Low blood sugar risk',
      'ब्लड शुगर कम होने का खतरा',
      'Glimepiride can make blood sugar drop too low. Older adults need a medication review.',
      'ग्लिमेपिराइड से ब्लड शुगर बहुत गिर सकती है। बुज़ुर्गों को डॉक्टर से दवा की जाँच करानी चाहिए।',
    )
    warn(
      'age-chlorpheniramine',
      'moderate',
      [withSalt('chlorpheniramine')],
      'https://medlineplus.gov/druginfo/meds/a682543.html',
      'Drowsiness in older adults',
      'बुज़ुर्गों में सुस्ती का खतरा',
      'This allergy medicine can cause drowsiness and may be unsuitable for older adults.',
      'एलर्जी की इस दवा से सुस्ती हो सकती है। यह बुज़ुर्गों के लिए अनुपयुक्त हो सकती है।',
    )
  }
  if (profile.age > 60)
    warn(
      'age-domperidone',
      'moderate',
      [withSalt('domperidone')],
      'https://www.gov.uk/drug-safety-update/domperidone-risks-of-cardiac-side-effects',
      'Heart rhythm risk after age 60',
      '60 वर्ष के बाद धड़कन का खतरा',
      'Domperidone has a higher risk of causing an irregular heartbeat after age 60.',
      '60 वर्ष के बाद डॉम्पेरिडोन से दिल की धड़कन अनियमित होने का खतरा बढ़ता है।',
    )
  if (profile.kidney) {
    warn(
      'kidney-nsaid',
      'high',
      [pain],
      kidneySource,
      'Kidney disease and pain relief',
      'गुर्दे की बीमारी में दर्द की दवा',
      'These painkillers can reduce blood flow to the kidneys and worsen kidney disease.',
      'दर्द की ये दवाएँ गुर्दों में खून का प्रवाह कम करके बीमारी बढ़ा सकती हैं।',
    )
    warn(
      'kidney-metformin',
      'high',
      [withSalt('metformin')],
      metforminSource,
      'Check kidney function',
      'गुर्दों की जाँच ज़रूरी है',
      'Metformin can build up if the kidneys filter poorly. Ask your doctor to review your kidney test results.',
      'गुर्दे ठीक से काम न करें तो मेटफ़ॉर्मिन शरीर में जमा हो सकती है। डॉक्टर को अपनी जाँच रिपोर्ट दिखाएँ।',
    )
  }
  if (profile.liver) {
    warn(
      'liver-paracetamol',
      'high',
      [withSalt('paracetamol')],
      adultLimits[0].source,
      'Liver disease and paracetamol',
      'लिवर की बीमारी और पैरासिटामोल',
      'The usual adult limit may be too high with liver disease. Ask your doctor to check the total.',
      'लिवर की बीमारी में सामान्य सीमा भी बहुत ज़्यादा हो सकती है। डॉक्टर से कुल खुराक जाँचें।',
    )
    warn(
      'liver-metformin',
      'high',
      [withSalt('metformin')],
      metforminSource,
      'Liver disease and metformin',
      'लिवर की बीमारी और मेटफ़ॉर्मिन',
      'Liver problems can increase the risk of a dangerous acid buildup while taking metformin.',
      'लिवर की बीमारी में मेटफ़ॉर्मिन लेने पर खून में तेज़ाब की मात्रा खतरनाक हद तक बढ़ सकती है।',
    )
  }
  if (profile.pregnant && profile.sex !== 'male') {
    warn(
      'pregnancy-warfarin',
      'high',
      [warfarin],
      'https://medlineplus.gov/druginfo/meds/a682277.html',
      'Warfarin in pregnancy',
      'गर्भावस्था में वारफ़रिन',
      'Warfarin may harm the baby. Contact your prescriber immediately to review the risks and benefits.',
      'वारफ़रिन से शिशु को नुकसान हो सकता है। इसके फ़ायदे और खतरे समझने के लिए तुरंत डॉक्टर से संपर्क करें।',
    )
    warn(
      'pregnancy-nsaid',
      'high',
      [pain],
      'https://www.fda.gov/drugs/drug-safety-and-availability/fda-recommends-avoiding-use-nsaids-pregnancy-20-weeks-or-later-because-they-can-result-low-amniotic',
      'Painkiller risk in pregnancy',
      'गर्भावस्था में दर्द की दवा का खतरा',
      'From about 20 weeks of pregnancy these painkillers can harm the baby’s kidneys. Contact your doctor.',
      'गर्भावस्था के लगभग 20 हफ़्ते बाद दर्द की इन दवाओं से शिशु के गुर्दों को नुकसान हो सकता है। डॉक्टर से संपर्क करें।',
    )
    warn(
      'pregnancy-bp',
      'high',
      [[...arb, ...ace]],
      'https://www.gov.uk/drug-safety-update/ace-inhibitors-and-angiotensin-ii-receptor-antagonists-not-for-use-in-pregnancy',
      'Blood pressure medicine in pregnancy',
      'गर्भावस्था में ब्लड प्रेशर की दवा',
      'These medicines can seriously harm the baby’s kidneys. Contact your prescriber immediately.',
      'इन दवाओं से शिशु के गुर्दों को गंभीर नुकसान हो सकता है। तुरंत डॉक्टर से संपर्क करें।',
    )
    warn(
      'pregnancy-atorvastatin',
      'high',
      [withSalt('atorvastatin')],
      'https://www.nhs.uk/medicines/atorvastatin/',
      'Atorvastatin in pregnancy',
      'गर्भावस्था में एटोरवास्टेटिन',
      'Atorvastatin is generally avoided during pregnancy because it may affect the baby’s development. Contact your doctor.',
      'एटोरवास्टेटिन शिशु के विकास पर असर डाल सकती है। गर्भावस्था में इसे लेने के बारे में डॉक्टर से संपर्क करें।',
    )
  }

  // Drug allergy cross-checks (exact salt or established allergy classes)
  const allergyClasses: [RegExp, string[]][] = [
    [/\bpenicillin\b|\bamox/i, ['amoxicillin', 'ampicillin', 'piperacillin', 'co-amoxiclav']],
    [/\bsulfa\b|\bsulfon/i, ['sulfamethoxazole', 'cotrimoxazole', 'glimepiride']],
    [/\bnsaid\b|\baspirin\b/i, [...nsaids, 'aspirin']],
  ]
  const seenAllergyIds = new Set<string>()
  for (const rawAllergy of profile.allergies ?? []) {
    const cleanAllergy = rawAllergy.trim()
    if (!cleanAllergy) continue
    const term = cleanAllergy.toLowerCase()
    const norm = key(cleanAllergy)
    const classSalts = allergyClasses
      .filter(([re]) => re.test(term) || re.test(norm))
      .flatMap(([, list]) => list)
    const matched = medicines.filter((m) =>
      m.brand.salts.some((s) => {
        const k = key(s.name)
        return (
          k.includes(term) ||
          term.includes(k) ||
          k.includes(norm) ||
          norm.includes(k) ||
          classSalts.includes(k)
        )
      }),
    )
    if (matched.length) {
      const fid = 'allergy-' + norm.replace(/[^a-z0-9]+/g, '-')
      if (seenAllergyIds.has(fid)) continue
      seenAllergyIds.add(fid)
      findings.push({
        id: fid,
        kind: 'profile',
        severity: 'high',
        medicineIds: ids(matched),
        source: 'https://www.fda.gov/drugs/resources-information-approved-drugs',
        title: `Allergy alert: ${cleanAllergy}`,
        titleHi: `एलर्जी चेतावनी: ${cleanAllergy}`,
        reason: `You listed a drug allergy to ${cleanAllergy}. Do not take these medicines without verifying ingredients with your doctor or pharmacist.`,
        reasonHi: `आपने ${cleanAllergy} से एलर्जी दर्ज की है। डॉक्टर या फ़ार्मासिस्ट से जाँच किए बिना ये दवाएँ न लें।`,
      })
    }
  }

  // Condition-linked medication screening (asthma / peptic ulcer / gastritis)
  const condText = (profile.conditions ?? []).join(' ').toLowerCase()
  if (/\b(?:asthma|copd|bronchospasm)\b/i.test(condText)) {
    warn(
      'condition-asthma-bb-nsaid',
      'high',
      [withSalt('propranolol', 'atenolol', 'metoprolol', ...nsaids, 'aspirin')],
      'https://www.nhs.uk/conditions/asthma/',
      'Breathing / asthma caution',
      'अस्थमा / सांस की सावधानी',
      'Some beta-blockers and painkillers (NSAIDs/aspirin) can trigger asthma symptoms. Confirm safe options with your doctor.',
      'कुछ बीटा-ब्लॉकर और दर्द निवारक (NSAIDs/एस्पिरिन) अस्थमा बढ़ा सकते हैं। डॉक्टर से सुरक्षित विकल्प पूछें।',
    )
  }
  if (/\b(?:ulcer|gastritis|gi bleed|gerd|acidity)\b/i.test(condText)) {
    warn(
      'condition-ulcer-nsaid',
      'high',
      [[...pain, ...aspirin]],
      'https://www.nhs.uk/conditions/stomach-ulcer/',
      'Stomach ulcer / gastritis risk',
      'पेट के छाले / गैस्ट्राइटिस का खतरा',
      'Painkillers like ibuprofen, diclofenac, aceclofenac or aspirin can irritate the stomach and cause bleeding.',
      'आइबुप्रोफ़ेन, डाइक्लोफ़ेनाक या एस्पिरिन पेट में जलन और रक्तस्राव बढ़ा सकती हैं। डॉक्टर से पूछें।',
    )
  }
  warn(
    'hyperkalemia-risk',
    'moderate',
    [[...arb, ...ace], withSalt('spironolactone', 'potassium', 'potassium chloride')],
    kidneySource,
    'High potassium risk',
    'पोटैशियम बढ़ने का खतरा',
    'Combining blood pressure medicines with potassium-sparing drugs can raise blood potassium levels.',
    'ब्लड प्रेशर की इन दवाओं को पोटैशियम बढ़ाने वाली दवा के साथ लेने से पोटैशियम अधिक हो सकता है।',
  )

  // Report-vs-Prescription Alignment & Timeline Checks (only run when lab report(s) are uploaded)
  if (reports.length > 0) {
    const hepatoprotective = withSalt('ursodeoxycholic acid', 'silymarin', 'lactulose', 'ornithine', 'adenosylmethionine')
    const prenatal = withSalt('folic acid', 'ferrous sulfate', 'ferrous ascorbate', 'progesterone', 'doxylamine', 'labetalol')
    const renalRisk = [...withSalt('metformin', 'spironolactone'), ...pain]
    const pregUnsafe = [...arb, ...ace, ...withSalt('atorvastatin'), ...warfarin, ...pain]

    for (const r of reports) {
      if (r.sex && profile.sex && profile.sex !== 'other' && r.sex !== profile.sex) {
        findings.push({
          id: 'mismatch-sex-' + r.id,
          kind: 'profile',
          severity: 'high',
          medicineIds: ids(medicines),
          title: 'Report and patient profile mismatch',
          titleHi: 'रिपोर्ट और मरीज़ की जानकारी मेल नहीं खाती',
          reason:
            `The uploaded report "${r.name}" lists sex as ${r.sex}, which differs from the patient profile (${profile.sex}). Verify whether the wrong person’s report was uploaded before relying on checks.`,
          reasonHi:
            `रिपोर्ट "${r.name}" में लिंग (${r.sex}) मरीज़ की प्रोफ़ाइल (${profile.sex}) से अलग है। जाँच करें कि कहीं गलत मरीज़ की रिपोर्ट तो अपलोड नहीं हुई।`,
        })
      }
      if (r.reportDate) {
        const parsedMs = Date.parse(r.reportDate)
        const ageDays = Number.isFinite(parsedMs) ? (now.getTime() - parsedMs) / 86_400_000 : 0
        if (ageDays > 90) {
          findings.push({
            id: 'timeline-report-' + r.id,
            kind: 'profile',
            severity: 'moderate',
            medicineIds: ids(medicines),
            title: `Outdated report timeline (${r.reportDate})`,
            titleHi: `पुरानी रिपोर्ट की तारीख़ (${r.reportDate})`,
            reason:
              `Report "${r.name}" is dated ${r.reportDate} (over 3 months old). Check with your doctor whether current prescriptions match your latest health status.`,
            reasonHi:
              `रिपोर्ट "${r.name}" की तारीख़ ${r.reportDate} (3 महीने से अधिक पुरानी) है। पुष्टि करें कि मौजूदा पर्चा ताज़ा स्थिति से मेल खाता है या नहीं।`,
          })
        }
      }
    }

    const reportText = reports
      .flatMap((r) => [r.name, ...(r.domains ?? []), ...r.conditions, ...r.findings])
      .join(' ')
    const reportKidneySevere =
      reports.some((r) => r.kidney || r.domains?.includes('dialysis')) ||
      /\b(?:dialysis|ha?emodialysis|kidney failure|renal failure|esrd|ckd)\b/i.test(reportText)
    const reportLiverSevere =
      reports.some((r) => r.liver) ||
      /\b(?:liver failure|cirrhosis|jaundice|ascites|hepatic|elevated sgpt)\b/i.test(reportText)
    const reportPregnancy =
      reports.some((r) => r.pregnant || r.domains?.includes('pregnancy')) ||
      /\b(?:pregnancy|pregnant|antenatal|obstetric|trimester|gestational)\b/i.test(reportText)

    if (reportKidneySevere && (renalRisk.length > 0 || hepatoprotective.length > 0 || prenatal.length > 0)) {
      const mismatched = [...new Set([...renalRisk, ...hepatoprotective, ...prenatal])]
      findings.push({
        id: 'mismatch-report-kidney',
        kind: 'profile',
        severity: 'high',
        medicineIds: ids(mismatched),
        source: kidneySource,
        title: 'Report and prescription may not align',
        titleHi: 'रिपोर्ट और पर्चा मेल नहीं खा सकते',
        reason:
          'Your kidney/dialysis report and these medicines may not align. Please talk to your doctor with both your report and prescription before taking them—only your doctor can confirm what is right for you.',
        reasonHi:
          'आपकी किडनी / डायलिसिस रिपोर्ट और ये दवाएँ मेल नहीं खाती दिख रहीं। लेने से पहले कृपया रिपोर्ट और पर्चा दोनों लेकर डॉक्टर से बात करें—सही दवा केवल आपके डॉक्टर ही तय कर सकते हैं।',
      })
    }

    if (reportPregnancy && (pregUnsafe.length > 0 || hepatoprotective.length > 0)) {
      const mismatched = [...new Set([...pregUnsafe, ...hepatoprotective])]
      findings.push({
        id: 'mismatch-report-pregnancy',
        kind: 'profile',
        severity: 'high',
        medicineIds: ids(mismatched),
        source: 'https://www.gov.uk/drug-safety-update/ace-inhibitors-and-angiotensin-ii-receptor-antagonists-not-for-use-in-pregnancy',
        title: 'Report and prescription may not align',
        titleHi: 'रिपोर्ट और पर्चा मेल नहीं खा सकते',
        reason:
          'Your pregnancy/antenatal report and this prescription may not align. Please talk to your doctor with both your report and prescription before taking these medicines—only your doctor can advise what is right for you.',
        reasonHi:
          'आपकी गर्भावस्था रिपोर्ट और यह पर्चा मेल नहीं खाते दिख रहे। लेने से पहले कृपया रिपोर्ट और पर्चा दोनों लेकर डॉक्टर से बात करें—सही सलाह केवल आपके डॉक्टर ही दे सकते हैं।',
      })
    }

    if (reportLiverSevere && (withSalt('paracetamol', 'atorvastatin', 'metformin').length > 0 || prenatal.length > 0)) {
      const liverMeds = [...withSalt('paracetamol', 'atorvastatin', 'metformin'), ...prenatal]
      findings.push({
        id: 'mismatch-report-liver',
        kind: 'profile',
        severity: 'high',
        medicineIds: ids(liverMeds),
        source: adultLimits[0].source,
        title: 'Report and prescription may not align',
        titleHi: 'रिपोर्ट और पर्चा मेल नहीं खा सकते',
        reason:
          'Your liver report and this prescription may not align. Please talk to your doctor with both your report and prescription before taking these medicines—only your doctor can confirm what is right for you.',
        reasonHi:
          'आपकी लिवर रिपोर्ट और यह पर्चा मेल नहीं खाते दिख रहे। लेने से पहले कृपया रिपोर्ट और पर्चा दोनों लेकर डॉक्टर से बात करें—सही दवा केवल आपके डॉक्टर ही तय कर सकते हैं।',
      })
    }
  }

  return findings
}

function safeHttps(url: string | undefined): URL | undefined {
  if (!url?.startsWith('https://')) return undefined
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

function hostMatches(url: string | undefined, domains: string[]) {
  const parsed = safeHttps(url)
  if (!parsed) return false
  return domains.some((d) => parsed.hostname === d || parsed.hostname.endsWith('.' + d))
}

function regulator(country: Country, finding: Finding, t: (en: string, hi: string) => string) {
  if (country === 'AU')
    return {
      label: t('Australia regulator (TGA)', 'ऑस्ट्रेलिया नियामक (TGA)'),
      url:
        finding.id === 'limit-paracetamol' || finding.id === 'liver-paracetamol'
          ? 'https://www.tga.gov.au/news/news-articles/recommended-paracetamol-doses'
          : 'https://www.tga.gov.au/products/medicines',
    }
  if (country === 'GB')
    return {
      label: t('UK regulator (MHRA / NHS)', 'यूके नियामक (MHRA / NHS)'),
      url: hostMatches(finding.source, ['gov.uk', 'nhs.uk', 'medicines.org.uk'])
        ? finding.source!
        : 'https://www.gov.uk/government/organisations/medicines-and-healthcare-products-regulatory-agency',
    }
  if (country === 'US')
    return {
      label: t('US reference (FDA / NIH)', 'यूएस संदर्भ (FDA / NIH)'),
      url: hostMatches(finding.source, ['fda.gov', 'medlineplus.gov', 'kidney.org'])
        ? finding.source!
        : 'https://www.fda.gov/drugs',
    }
  return {
    label: t('India regulator (CDSCO)', 'भारतीय नियामक (CDSCO)'),
    url: 'https://cdsco.gov.in/opencms/opencms/en/Home/',
  }
}

export function findingReferences(
  finding: Finding,
  medicines: Medicine[],
  country: Country = 'IN',
  t: (en: string, hi: string) => string = (en) => en,
) {
  const refs: { label: string; url: string }[] = []
  const seen = new Set<string>()
  const add = (label: string, url?: string) => {
    const parsed = safeHttps(url)
    if (!parsed || seen.has(parsed.href)) return
    seen.add(parsed.href)
    refs.push({ label, url: parsed.href })
  }
  const local = regulator(country, finding, t)
  add(local.label, local.url)
  for (const m of medicines) {
    add(m.brand.name + ' · ' + t('Product source', 'उत्पाद स्रोत'), m.brand.source)
    const origin = m.brand.origin ?? 'IN'
    if (origin !== country) {
      const foreign = regulator(origin, finding, t)
      add(foreign.label, foreign.url)
    }
  }
  add(t('Clinical reference', 'क्लिनिकल संदर्भ'), finding.source)
  return refs
}
