/**
 * English and Arabic (docs/goal-unit-page.md §3). Every UI string lives in UI, in both languages (a
 * test fails if one is missing). Phrases the engine writes (line labels, notes, the basis of a range)
 * are translated through PHRASES. Store product names stay exactly as the store writes them.
 *
 * Numbers: Western digits in both languages (how Egyptian finishing quotes and store prices are
 * written), always kept left-to-right inside Arabic text. Prices: "EGP 2,440,000" in English,
 * "2,440,000 ج.م" in Arabic.
 */
export type Lang = 'en' | 'ar'
export const LANGS: Lang[] = ['en', 'ar']
export const LANG_COOKIE = 'wright.lang'
export const dirOf = (l: Lang) => (l === 'ar' ? 'rtl' : 'ltr')

const en = {
  brand: 'Wright',
  switchLang: 'العربية',
  back: 'Back',
  close: 'Close',
  // Landing
  heroTitle: 'The honest plan for finishing your exact apartment.',
  heroSub: 'Every room, every decision, every piece — priced from real Egyptian stores. Then three contractors quote the same list.',
  findUnit: 'Find your unit',
  heroNote: 'Real products · Real prices · Your compound’s own floor plans',
  howTitle: 'How it works',
  how1Title: 'Pick your compound and unit',
  how1Body: 'We redrew the floor plans of real core-and-shell units.',
  how2Title: 'See every decision, priced',
  how2Body: 'Floors, paint, ceiling, AC, lights, furniture — each a real product with a link.',
  how3Title: 'Get three quotes on the same list',
  how3Body: 'Contractors price exactly what you saw. No surprises.',
  featured: 'Compounds with plans ready',
  unitTypes: '{n} unit types',
  oneUnitType: '1 unit type',
  // Picker
  pickTitle: 'Where is your apartment?',
  search: 'Search a compound or developer',
  allAreas: 'All areas',
  noResults: 'No compound matches. Tell us yours when you ask for quotes and we’ll add it.',
  handover: 'Handover',
  units: '{n} units',
  coreShell: 'Core & shell',
  // Compound
  chooseUnit: 'Choose your unit type',
  from: 'from',
  bedrooms: '{n} bedrooms',
  baths: '{n} baths',
  bua: '{n} m²',
  planFrom: 'Plan redrawn from {publisher}',
  // Unit
  tier_essential: 'Essential',
  tier_comfort: 'Comfort',
  tier_premium: 'Premium',
  tierLine_essential: 'Good porcelain, clean finishes, smart buys',
  tierLine_comfort: 'Large-format tiles, coves, better brands',
  tierLine_premium: 'Big slabs, designer paint, top brands',
  total: 'Total',
  range: 'With labour ranges: {low} – {high}',
  perM2: '{n} per m²',
  split_shell: 'Shell work',
  split_furniture: 'Furniture',
  split_lighting: 'Lighting',
  split_climate: 'AC & electrical',
  split_labour: 'Labour',
  rooms: 'Rooms',
  decisions: '{n} decisions',
  allPriced: '{n} decisions · all priced',
  notIncluded: 'Not in this plan yet: {rooms}. Ask the contractors to quote them.',
  approxPlan: 'Approximate — check against your contract plan.',
  pricesChecked: 'Prices checked: {list}',
  getQuotes: 'Get 3 quotes for my unit',
  share: 'Share',
  shared: 'Link copied',
  sharedPlan: 'A plan someone shared with you',
  yoursToo: 'Is this your unit too?',
  yoursTooBody: 'Start from this plan and make it yours — every swap is priced.',
  makeYours: 'Make it mine',
  shoppingList: 'Shopping list',
  sourceLabel: 'Source',
  // Room
  board: 'The board',
  toScale: 'To scale',
  fit: 'Will it fit?',
  group_shell: 'Shell work',
  group_furniture: 'Furniture',
  group_lighting: 'Lighting',
  group_touches: 'Finishing touches',
  group_labour: 'Labour',
  roomTotal: 'This room',
  swap: 'Swap',
  choose: 'Choose',
  chosen: 'Chosen',
  viewAtStore: 'View at {store}',
  inStock: 'In stock',
  showroom: 'Showroom order',
  quote: 'Priced on a quote',
  checkedOn: 'Checked {date}',
  options: '{n} options',
  qtyLine: '{qty} {unit} × {price}',
  labourBasis: 'Labour is a range until three contractors quote this exact list.',
  // List
  listTitle: 'Everything to buy',
  listSub: 'Grouped by store, with links. Prices as checked on the dates shown.',
  storeTotal: 'Store total',
  quoteThisList: 'Get 3 quotes on this list',
  receiptItems: '{n} items',
  receiptTotal: 'Total',
  receiptLabour: 'With labour as a range',
  scopeTitle: 'Contractor scope',
  scopeSub: 'What the contractors quote against: quantities and work.',
  print: 'Print or save as PDF',
  inRoom: 'in {room}',
  // Lead
  leadTitle: 'Get 3 quotes for your unit',
  leadSub: 'Three vetted contractors price this exact list. Free, and no obligation.',
  tr_decisions: 'decisions',
  tr_real: 'Real products',
  tr_stores: 'stores',
  hl_real: 'Every line a real product',
  hl_realSub: 'From {n} Egyptian stores, each with a link and the day its price was checked.',
  hl_quotes: 'Three contractors quote the same list',
  hl_quotesSub: 'Labour shows as a market range until they do.',
  hl_plan: "Your unit type's own plan",
  hl_planSub: 'Redrawn from {publisher}. Check it against your contract plan.',
  wallsIn: 'Walls in {colour}',
  stampChecked: 'Prices checked {date}',
  name: 'Your name',
  phone: 'Mobile number',
  phoneHint: 'Egyptian mobile, e.g. 010 1234 5678',
  compound: 'Compound',
  unit: 'Unit type',
  handoverMonth: 'Handover',
  alreadyHanded: 'Already handed over',
  tier: 'Finish level',
  send: 'Send my request',
  sending: 'Sending…',
  sent: 'Request received',
  sentBody: 'We’ll send you 3 quotes within 48 hours on WhatsApp.',
  leadError: 'That didn’t go through. Check your number and try again.',
  badPhone: 'Enter an Egyptian mobile number (11 digits, starting 01).',
  privacy: 'We use your number only to send your quotes.',
  // Units
  u_m2: 'm²', u_lm: 'm', u_L: 'L', u_piece: '', u_pair: 'pairs', u_job: '', u_point: 'points',
  // Details
  d_floor: '{area} m² + 7% for cuts',
  d_skirting: '{lm} m, cut 10 cm high from the floor tile',
  d_walls: '{area} m² of wall, two coats',
  d_colour: 'The shop mixes your paint to this Jotun shade · included in the paint',
  d_feature: 'The longest wall, {area} m²',
  d_ceiling: '{area} m² of ceiling',
  d_spots: '{n} lights',
  d_switches: '{switches} switches, {sockets} sockets',
  d_ac: '{units} × {hp} hp split unit',
  d_curtains: '{n} windows, {width} m wide',
  d_door: 'The room door, frame included',
  d_plants: '{n} plants',
  d_pieces: '{n} pieces',
  d_upto: 'Up to {cm} cm wide',
  d_labour: 'Market ranges until 3 contractors quote',
  // Fit
  f_sofaTable: 'Sofa to coffee table: {cm} cm',
  f_sofaTableTight: 'Sofa to coffee table: {cm} cm — tight; 40–50 cm is comfortable',
  f_walkway: 'Least room in front of a piece: {cm} cm, from the {a} to the {b}',
  f_walkwayTight: 'Only {cm} cm from the {a} to the {b} — tight; 60 cm lets you use it and pass',
  f_outside: 'The {a} does not fit inside the room',
  f_allFit: 'All {n} pieces fit at their real sizes',
  // Option ids
  o_none: 'No feature wall',
  o_painted: 'No gypsum: the slab, plastered and painted',
  'o_ceiling-essential': 'Flat gypsum ceiling',
  'o_ceiling-comfort': 'Gypsum drop with a light cove',
  'o_ceiling-premium': 'Stepped gypsum ceiling with a light cove',
  notFound: 'We couldn’t find that page.',
  home: 'Home',
  privacyLink: 'Privacy',
}

type Keys = keyof typeof en

const ar: Record<Keys, string> = {
  brand: 'رايت',
  switchLang: 'English',
  back: 'رجوع',
  close: 'إغلاق',
  heroTitle: 'خطة تشطيب صادقة لشقتك أنت بالظبط.',
  heroSub: 'كل أوضة، كل قرار، كل قطعة — بأسعار حقيقية من محلات في مصر. وبعدها 3 مقاولين يسعّروا نفس القائمة.',
  findUnit: 'دوّر على وحدتك',
  heroNote: 'منتجات حقيقية · أسعار حقيقية · مسقط وحدتك في الكمبوند',
  howTitle: 'إزاي بيشتغل',
  how1Title: 'اختار الكمبوند ونوع الوحدة',
  how1Body: 'رسمنا من جديد مساقط وحدات حقيقية بتتسلم نص تشطيب (كور آند شل).',
  how2Title: 'شوف كل قرار بسعره',
  how2Body: 'الأرضيات والنقاشة والجبس بورد والتكييف والإضاءة والعفش — كل حاجة منتج حقيقي ليه لينك.',
  how3Title: 'خد 3 عروض أسعار على نفس القائمة',
  how3Body: 'المقاولين يسعّروا اللي إنت شفته بالظبط. من غير مفاجآت.',
  featured: 'كمبوندات مساقطها جاهزة',
  unitTypes: '{n} أنواع وحدات',
  oneUnitType: 'نوع وحدة واحد',
  pickTitle: 'شقتك فين؟',
  search: 'دوّر على كمبوند أو مطوّر',
  allAreas: 'كل المناطق',
  noResults: 'مفيش كمبوند مطابق. قولنا على كمبوندك لما تطلب العروض وهنضيفه.',
  handover: 'الاستلام',
  units: '{n} وحدة',
  coreShell: 'نص تشطيب (كور آند شل)',
  chooseUnit: 'اختار نوع وحدتك',
  from: 'من',
  bedrooms: '{n} غرف نوم',
  baths: '{n} حمامات',
  bua: '{n} م²',
  planFrom: 'المسقط مرسوم من جديد عن {publisher}',
  tier_essential: 'أساسي',
  tier_comfort: 'مريح',
  tier_premium: 'فاخر',
  tierLine_essential: 'بورسلين كويس، تشطيب نضيف، اختيارات ذكية',
  tierLine_comfort: 'بلاط مقاسات كبيرة، كرانيش إضاءة، ماركات أحسن',
  tierLine_premium: 'بلاطات ضخمة، دهانات ديكورية، أعلى الماركات',
  total: 'الإجمالي',
  range: 'مع نطاق المصنعية: {low} – {high}',
  perM2: '{n} للمتر المربع',
  split_shell: 'أعمال التشطيب',
  split_furniture: 'العفش',
  split_lighting: 'الإضاءة',
  split_climate: 'التكييف والكهرباء',
  split_labour: 'المصنعية',
  rooms: 'الأوض',
  decisions: '{n} قرار',
  allPriced: '{n} قرار · كله متسعّر',
  notIncluded: 'لسه مش في الخطة: {rooms}. اطلب من المقاولين يسعّروها.',
  approxPlan: 'تقريبي — راجعه على مسقط العقد بتاعك.',
  pricesChecked: 'الأسعار متراجعة: {list}',
  getQuotes: 'اطلب 3 عروض أسعار لوحدتي',
  share: 'مشاركة',
  shared: 'اللينك اتنسخ',
  sharedPlan: 'خطة حد شاركها معاك',
  yoursToo: 'دي وحدتك إنت كمان؟',
  yoursTooBody: 'ابدأ من الخطة دي وخليها بتاعتك — كل تغيير بسعره.',
  makeYours: 'خليها بتاعتي',
  shoppingList: 'قائمة المشتريات',
  sourceLabel: 'المصدر',
  board: 'لوحة الأوضة',
  toScale: 'بالمقاس',
  fit: 'هتساع؟',
  group_shell: 'أعمال التشطيب',
  group_furniture: 'العفش',
  group_lighting: 'الإضاءة',
  group_touches: 'اللمسات الأخيرة',
  group_labour: 'المصنعية',
  roomTotal: 'الأوضة دي',
  swap: 'غيّر',
  choose: 'اختار',
  chosen: 'المختار',
  viewAtStore: 'شوفه عند {store}',
  inStock: 'متوفر',
  showroom: 'طلب من المعرض',
  quote: 'بالسعر من عرض المقاول',
  checkedOn: 'السعر متراجع {date}',
  options: '{n} اختيارات',
  qtyLine: '{qty} {unit} × {price}',
  labourBasis: 'المصنعية نطاق لحد ما 3 مقاولين يسعّروا القائمة دي بالظبط.',
  listTitle: 'كل اللي هتشتريه',
  listSub: 'متقسّم حسب المحل، باللينكات. الأسعار زي ما اتراجعت في التواريخ المكتوبة.',
  storeTotal: 'إجمالي المحل',
  quoteThisList: 'اطلب 3 عروض أسعار على القائمة دي',
  receiptItems: '{n} بند',
  receiptTotal: 'الإجمالي',
  receiptLabour: 'مع المصنعية كنطاق',
  scopeTitle: 'بنود المقاول',
  scopeSub: 'اللي المقاولين هيسعّروا عليه: الكميات والشغل.',
  print: 'اطبع أو احفظ PDF',
  inRoom: 'في {room}',
  leadTitle: 'اطلب 3 عروض أسعار لوحدتك',
  leadSub: '3 مقاولين متراجعين يسعّروا القائمة دي بالظبط. مجاناً ومن غير أي التزام.',
  tr_decisions: 'قرار',
  tr_real: 'منتجات حقيقية',
  tr_stores: 'محلات',
  hl_real: 'كل بند منتج حقيقي',
  hl_realSub: 'من {n} محلات في مصر، ولكل منتج لينك وتاريخ مراجعة سعره.',
  hl_quotes: '3 مقاولين يسعّروا نفس القائمة',
  hl_quotesSub: 'المصنعية بتظهر كنطاق سعر السوق لحد ما يسعّروا.',
  hl_plan: 'مسقط نوع وحدتك نفسه',
  hl_planSub: 'مرسوم من جديد عن {publisher}. راجعه على مسقط العقد بتاعك.',
  wallsIn: 'الحيطان بلون {colour}',
  stampChecked: 'الأسعار متراجعة {date}',
  name: 'اسمك',
  phone: 'رقم الموبايل',
  phoneHint: 'موبايل مصري، مثلاً 010 1234 5678',
  compound: 'الكمبوند',
  unit: 'نوع الوحدة',
  handoverMonth: 'الاستلام',
  alreadyHanded: 'اتسلمت خلاص',
  tier: 'مستوى التشطيب',
  send: 'ابعت طلبي',
  sending: 'بيتبعت…',
  sent: 'طلبك وصل',
  sentBody: 'هنبعتلك 3 عروض أسعار خلال 48 ساعة على واتساب.',
  leadError: 'الطلب ماوصلش. راجع رقمك وجرّب تاني.',
  badPhone: 'اكتب رقم موبايل مصري (11 رقم، بيبدأ بـ 01).',
  privacy: 'هنستخدم رقمك بس عشان نبعتلك العروض.',
  u_m2: 'م²', u_lm: 'م', u_L: 'لتر', u_piece: '', u_pair: 'جوز', u_job: '', u_point: 'نقطة',
  d_floor: '{area} م² + 7% هالك',
  d_skirting: '{lm} م، وزرة 10 سم مقصوصة من بلاط الأرضية',
  d_walls: '{area} م² حيطان، وشّين',
  d_colour: 'المحل بيضرب الدهان على درجة جوتن دي · داخل في سعر الدهان',
  d_feature: 'أطول حيطة، {area} م²',
  d_ceiling: '{area} م² سقف',
  d_spots: '{n} سبوت',
  d_switches: '{switches} مفتاح، {sockets} بريزة',
  d_ac: '{units} × تكييف سبليت {hp} حصان',
  d_curtains: '{n} شبابيك، عرض {width} م',
  d_door: 'باب الأوضة بالحلق',
  d_plants: '{n} نباتات',
  d_pieces: '{n} قطع',
  d_upto: 'لحد عرض {cm} سم',
  d_labour: 'نطاق السوق لحد ما 3 مقاولين يسعّروا',
  f_sofaTable: 'من الكنبة للترابيزة: {cm} سم',
  f_sofaTableTight: 'من الكنبة للترابيزة: {cm} سم — ضيقة؛ 40–50 سم مريحة',
  f_walkway: 'أقل مساحة قدام قطعة: {cm} سم، من {a} لحد {b}',
  f_walkwayTight: '{cm} سم بس من {a} لحد {b} — ضيقة؛ 60 سم تكفي تستعملها وتعدّي',
  f_outside: '{a} مش هيساع جوه الأوضة',
  f_allFit: 'الـ{n} قطع كلهم بيساعوا بمقاساتهم الحقيقية',
  o_none: 'من غير حيطة مميزة',
  o_painted: 'من غير جبس: السقف الخرسانة محارة ودهان',
  'o_ceiling-essential': 'سقف جبس بورد مستوي',
  'o_ceiling-comfort': 'سقف جبس بورد بنزلة وكرانيش إضاءة',
  'o_ceiling-premium': 'سقف جبس بورد مدرّج بكرانيش إضاءة',
  notFound: 'مش لاقيين الصفحة دي.',
  home: 'الرئيسية',
  privacyLink: 'الخصوصية',
}

export const UI: Record<Lang, Record<Keys, string>> = { en, ar }
export type UIKey = Keys

/** In Arabic, a number (or a price) is isolated left-to-right inside the sentence, so "155 م²" stays in order. */
const LRI = '⁦', PDI = '⁩'
export const iso = (lang: Lang, v: string | number) => (lang === 'ar' && /\d/.test(String(v)) && !String(v).startsWith(LRI) ? `${LRI}${v}${PDI}` : String(v))

export function t(lang: Lang, key: UIKey, vars: Record<string, string | number> = {}): string {
  return (UI[lang][key] ?? UI.en[key]).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? iso(lang, vars[k]!) : `{${k}}`))
}

/** What each decision is called (finishes by kind, furniture by slot). */
const KINDS: Record<string, [string, string]> = {
  floor: ['Floor', 'الأرضية'], skirting: ['Skirting', 'الوزرة'], walls: ['Wall paint', 'دهان الحيطان'], colour: ['Wall colour', 'لون الحيطان'],
  feature: ['Feature wall', 'حيطة مميزة'], ceiling: ['Ceiling', 'السقف'], spots: ['Ceiling lights', 'إضاءة السقف'], switches: ['Switches & sockets', 'المفاتيح والبرايز'],
  ac: ['Air-conditioning', 'التكييف'], plants: ['Plants', 'النباتات'], curtains: ['Curtains', 'الستاير'], door: ['Door', 'الباب'], labour: ['Labour', 'المصنعية'],
  sofa: ['Sofa', 'الكنبة'], lounge_chair: ['Lounge chair', 'كرسي استرخاء'], armchair: ['Armchair', 'فوتيه'], coffee_table: ['Coffee table', 'ترابيزة الوسط'],
  side_table: ['Side table', 'ترابيزة جانبية'], rug: ['Rug', 'السجادة'], dining_table: ['Dining table', 'ترابيزة السفرة'], dining_chair: ['Dining chair', 'كراسي السفرة'],
  sideboard: ['Sideboard', 'البوفيه'], pendant: ['Pendant', 'النجفة'], wall_art: ['Mirror or art', 'مراية أو لوحة'], media_unit: ['TV unit', 'وحدة التلفزيون'],
  floor_lamp: ['Floor lamp', 'أباجورة أرضية'], bed: ['Bed', 'السرير'], nightstand: ['Nightstand', 'الكومودينو'], wardrobe: ['Wardrobe', 'الدولاب'],
  dresser: ['Dresser', 'التسريحة'], desk: ['Desk', 'المكتب'], vanity: ['Vanity', 'وحدة الحوض'], bath_mirror: ['Mirror', 'المراية'], console: ['Console', 'الكونسول'],
  wall: ['Wall', 'الحيطة'],
}
export const KIND_IDS = Object.keys(KINDS)
export const kindLabel = (lang: Lang, kind: string) => (KINDS[kind] ?? [kind, kind])[lang === 'ar' ? 1 : 0]

/** Phrases the engine writes, in Arabic (English is the engine's own text). */
export const PHRASES: Record<string, string> = {
  'Floor tiles': 'بلاط الأرضية', 'Media unit': 'وحدة التلفزيون', 'Skirting strips': 'شرايح الوزرة', Paint: 'الدهان', 'Feature paint': 'دهان الحيطة المميزة', 'Ceiling paint': 'دهان السقف',
  'Gypsum ceiling, installed': 'سقف جبس بورد بالتركيب', 'LED strip for the light cove': 'شريط ليد للكرانيش', Downlights: 'سبوتات', 'Spot frames': 'براويز سبوت',
  'GU10 lamps': 'لمبات GU10', Switches: 'مفاتيح', Sockets: 'برايز', Curtains: 'ستاير', 'Interior door': 'باب داخلي',
  'Split AC, 1.5 hp': 'تكييف سبليت 1.5 حصان', 'Split AC, 2.25 hp': 'تكييف سبليت 2.25 حصان', 'Split AC, 3 hp': 'تكييف سبليت 3 حصان',
  'Tiling and skirting': 'تركيب البلاط والوزرة', 'Painting, putty and primer': 'نقاشة: معجون وبرايمر ودهان', 'Electrical: wiring, points and lights': 'كهرباء: تأسيس ونقاط وإضاءة',
  'AC installation, copper piping and drain': 'تركيب التكييف: مواسير نحاس وصرف',
  'Order at a Cleopatra showroom: the online shop shows it out of stock for Cairo.': 'اطلبه من معرض كليوباترا: المتجر الأونلاين بيقول إنه مش متوفر للقاهرة.',
  'Cut from the same tile as the floor': 'مقصوصة من نفس بلاط الأرضية', '1 m lengths': 'أطوال متر', 'One size up: cools faster, costs more': 'مقاس أكبر: بيبرّد أسرع وبيتكلف أكتر',
  'Two smaller units instead of one': 'وحدتين أصغر بدل واحدة', 'Rod not included': 'من غير الماسورة', 'Artificial: no watering, no light needed': 'صناعي: من غير ري ولا شمس', 'Plastering is in the labour': 'المحارة داخلة في المصنعية',
  'Installed per m², market range Oct 2026 (plain board at the low end, stepped ceiling with a light cove at the high end). Gypsum board has no online price in Egypt; replace with 3 contractor quotes.':
    'بالتركيب للمتر المربع، نطاق السوق أكتوبر 2026 (الجبس المستوي في الأول والمدرّج بالكرانيش في الآخر). ألواح الجبس بورد مالهاش سعر أونلاين في مصر؛ هيتبدل بعروض 3 مقاولين.',
  'Market rate, Oct 2026 — to be replaced by 3 contractor quotes for this unit.': 'سعر السوق أكتوبر 2026 — هيتبدل بعروض 3 مقاولين للوحدة دي.',
}

export function phrase(lang: Lang, s: string | undefined): string {
  if (!s) return ''
  if (lang === 'en') return s
  const cans = /^(\d+(?:\.\d+)?) L cans$/.exec(s)
  if (cans) return `علب ${cans[1]} لتر`
  return PHRASES[s] ?? (KINDS[Object.keys(KINDS).find((k) => KINDS[k]![0] === s) ?? ''] ?? [s, s])[1]
}

/** A room's name in the page's language: by its type, keeping the drawing's number. */
const ROOM_AR: Record<string, string> = {
  reception: 'الريسبشن', living: 'الليفنج', master: 'أوضة النوم الرئيسية', bedroom: 'أوضة نوم', kitchen: 'المطبخ', bath: 'الحمام', guest_wc: 'حمام الضيوف',
  entrance: 'المدخل', corridor: 'الطرقة', utility: 'أوضة اللبس',
}
export function roomName(lang: Lang, name: string, type: string): string {
  if (lang === 'en') return name
  if (/dining/i.test(name)) return /reception/i.test(name) ? 'الريسبشن والسفرة' : 'السفرة'
  if (/hall|lobby/i.test(name)) return 'الصالة'
  if (/master bath/i.test(name)) return 'حمام الرئيسية'
  const n = /(\d+)\s*$/.exec(name)?.[1]
  return `${ROOM_AR[type] ?? name}${n ? ` ${Number(n)}` : ''}`
}

export const egp = (n: number) => Math.round(n).toLocaleString('en-US')
export function money(lang: Lang, n: number): string {
  return lang === 'ar' ? `${iso(lang, egp(n))} ج.م` : `EGP ${egp(n)}`
}

/** Delivery and handover phrases from the compound data. */
const DELIVERY_AR: [RegExp, string][] = [
  [/^Ready to move$/, 'جاهزة للسكن'], [/^Delivered$/, 'اتسلمت'], [/^Phases delivered (.+)$/, 'مراحل اتسلمت $1'], [/^Delivered; later phases (.+)$/, 'اتسلمت؛ مراحل تانية $1'],
]
export function delivery(lang: Lang, s: string): string {
  if (lang === 'en') return s
  for (const [re, ar] of DELIVERY_AR) if (re.test(s)) return iso(lang, s.replace(re, ar))
  return iso(lang, s)
}
export const fmtNum = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 2 }))

export function pickLang(header: string | null | undefined, cookie: string | null | undefined, param?: string | null): Lang {
  if (param === 'ar' || param === 'en') return param
  if (cookie === 'ar' || cookie === 'en') return cookie
  return /^\s*ar\b/i.test(header ?? '') ? 'ar' : 'en'
}
