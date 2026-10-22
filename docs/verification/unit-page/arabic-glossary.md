# Arabic glossary — the words the app uses

The unit pages are written in Egyptian Arabic as owners, contractors and store staff say it, not in
translated Modern Standard Arabic. One word per idea, used everywhere. The copy lives in
`app/lib/i18n.ts` (`UI.ar`, `PHRASES`, `KINDS`); a test fails when a string exists in one language and
not the other (`app/lib/i18n.test.ts`).

**Rules**
- Digits are Western (0–9), the same as prices on Egyptian store sites and in contracts. Numbers,
  prices, sizes and phone numbers are wrapped as left-to-right runs inside the Arabic sentence.
- Prices read `2,440,000 ج.م` (number first, then ج.م). English reads `EGP 2,440,000`.
- Store product names stay as the store writes them (usually English: "Fenomastic My Home Matt",
  "LINANÄS 3-seat sofa"). Compound and developer names are written the way they're marketed in Arabic.
- Egyptian forms over formal ones: إنت، دي، اللي، لحد، مش، كده.

## Delivery state and the job

| English | In the app | Notes |
|---|---|---|
| Core and shell | نص تشطيب (كور آند شل) | What owners and brokers say; the English term in brackets is how listings print it |
| Finishing (the job) | تشطيب | |
| Fully finished | متشطبة بالكامل | |
| Handover | الاستلام | "Handover: 2027" → الاستلام: 2027 |
| Contractor | مقاول / المقاولين | |
| Labour | المصنعية | The trade word for workmanship cost; never "عمالة" |
| Quote | عرض سعر / يسعّروا | "3 contractors price this exact list" → 3 مقاولين يسعّروا القائمة دي بالظبط |
| Contractor scope | بنود المقاول | The list of work and quantities a contractor quotes against |
| Market range | نطاق السوق | Labelled with its basis: نطاق السوق أكتوبر 2026 |

## Shell work

| English | In the app | Notes |
|---|---|---|
| Floor tiles | بلاط الأرضية | بلاط is the general word; the product name says porcelain or ceramic |
| Porcelain | بورسلين | Used in tier descriptions (بورسلين كويس) |
| Ceramic | سيراميك | For ceramic products; the stores' own names are kept |
| Skirting | وزرة | "10 cm skirting cut from the floor tile" → وزرة 10 سم مقصوصة من بلاط الأرضية |
| Plaster (render) | محارة | Included in labour: المحارة داخلة في المصنعية |
| Painting (the trade) | نقاشة | نقاشة: معجون وبرايمر ودهان |
| Putty / primer / paint | معجون / برايمر / دهان | |
| Wall paint | دهان الحيطان | |
| Feature wall | حيطة مميزة | حيطة, the spoken form, not حائط |
| Gypsum board ceiling | سقف جبس بورد | Flat: مستوي · dropped edge with cove: بنزلة وكرانيش إضاءة · stepped: مدرّج |
| Cove lighting | كرانيش إضاءة | LED strip for the cove: شريط ليد للكرانيش |
| Ceiling lights / spots | سبوتات / إضاءة السقف | Frames for spots: براويز سبوت |
| Switches and sockets | المفاتيح والبرايز | برايز, not مقابس |
| Electrical | الكهربا | |
| Air-conditioning | التكييف | "1.5 hp split AC" → تكييف سبليت 1.5 حصان (horsepower is how ACs are sold in Egypt) |
| AC installation | تركيب التكييف: مواسير نحاس وصرف | Copper pipes and drain |
| Curtains | الستاير | |
| Door | الباب | |

## Rooms

| English | In the app |
|---|---|
| Reception | الريسبشن |
| Living room | الليفنج |
| Master bedroom | أوضة النوم الرئيسية |
| Bedroom | أوضة نوم |
| Entrance | المدخل |
| Corridor | الطرقة |
| Kitchen / bathroom / guest toilet | المطبخ / الحمام / حمام الضيوف |
| Dressing room | أوضة اللبس |

Inside the flat it's أوضة, the spoken word. A unit's bedroom count follows listing style, the way
Nawy and brokers print it: 3 غرف نوم، غرفتين نوم (not the formal dual غرفتا). ريسبشن and ليفنج because that's how Egyptian plans and brokers name
the two living spaces.

## Furniture and finishing touches

| English | In the app | English | In the app |
|---|---|---|---|
| Sofa | الكنبة | Bed | السرير |
| Armchair | فوتيه | Nightstand | الكومودينو |
| Coffee table | ترابيزة الوسط | Wardrobe | الدولاب |
| Side table | ترابيزة جانبية | Dresser | التسريحة |
| Dining table / chairs | ترابيزة السفرة / كراسي السفرة | Desk | المكتب |
| Sideboard | البوفيه | Console | الكونسول |
| TV unit | وحدة التلفزيون | Rug | السجادة |
| Pendant | النجفة | Floor lamp | أباجورة أرضية |
| Mirror or art | مراية أو لوحة | Plants | النباتات |

## Words we avoid

| Avoid | Use | Why |
|---|---|---|
| غرفة (for a room in the flat) | أوضة | Nobody says غرفة about their own flat; listing counts keep غرف نوم |
| حائط | حيطة | Same |
| عمالة | مصنعية | عمالة means the workers, not the cost of the work |
| مقابس كهربائية | برايز | Store and electrician word |
| تكييف هواء بقدرة | تكييف سبليت … حصان | ACs are sold by horsepower |
| Arabic-Indic digits (٢٬٤٤٠) | 2,440 | Stores, contracts and phones use Western digits |
