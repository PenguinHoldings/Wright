/** What a label on a plan says a room is for: English, Arabic and the franco spellings used in Egypt. */

const WORDS: [string, RegExp][] = [
  // Order matters: "master bath" is a bathroom, "living room" is not a bedroom.
  ['bathroom', /\b(bath\w*|wc|w\.c\.?|toilet|t\.?w\.?c|shower|powder|lavatory|washroom|ensuite|en-suite|hammam|hamam|7amam)\b|حمام|دورة مياه|تواليت/i],
  ['kitchen', /\b(kitchen\w*|kit\.?|pantry|matbakh|kuche|küche)\b|مطبخ|اوفيس|أوفيس/i],
  ['balcony', /\b(balcon\w*|terrace|terrasse|loggia|veranda|patio|deck|porch)\b|بلكون|شرف[ةه]|تراس|تيراس/i],
  ['garden', /\b(garden|yard|courtyard|lawn)\b|حديق[ةه]|جنين[ةه]/i],
  ['hallway', /\b(hall\w*|corridor|lobby|entr\w*|foyer|vestibule|passage|stair\w*|lift|elevator|landing|store|storage|closet|dressing|dress|wardrobe|w\.?i\.?c|laundry|utility|garage|shaft|duct|mudroom|linen|diele|flur)\b|طرق[ةه]|ممر|مدخل|سلم|مصعد|اسانسير|أسانسير|مخزن|دريسنج|غسيل|منور/i],
  ['office', /\b(office|study|library|workspace|den|maktab)\b|مكتب/i],
  ['bedroom', /\b(bed\w*|br\.?\s?\d*|master|guest room|kids?|children|nursery|maid|nanny|schlafzimmer|kinderzimmer|nom|noom)\b|نوم|ماستر|اطفال|أطفال|خادم[ةه]|مربي[ةه]/i],
  ['living', /\b(living|reception|salon|saloon|dining|family|lounge|sitting|great room|majlis|studio|wohnzimmer|esszimmer|sofra|resepshan)\b|ريسبشن|استقبال|صالون|صال[ةه]|معيش[ةه]|سفر[ةه]|ليفنج|مجلس/i],
]

export function categoryOf(label: string): string | null {
  // An open-plan label ("Kitchen + living") is a living space with a kitchen in it.
  const living = WORDS.find(([c]) => c === 'living')![1]
  if (/[+/&,]/.test(label) && living.test(label)) return 'living'
  return WORDS.find(([, re]) => re.test(label))?.[0] ?? null
}

/** Sizes, levels, areas and door marks sit inside rooms too, and are not names. */
export function looksLikeName(text: string): boolean {
  if (text.length > 48 || /[@=]/.test(text) || !/\p{L}{2}/u.test(text)) return false
  if (/^\s*[+±-]?\d/.test(text) && !categoryOf(text)) return false
  return !/^(ffl|sfl|area|scale|lvl|level|up|dn|down|h\s*=|[a-z]{1,2}[-.]?\d+)\b/i.test(text)
}

/** "LIVING ROOM" on a drawing reads as "Living room" in the app; mixed case is left alone. */
export function tidyName(text: string): string {
  const t = text.replace(/[\s:.,-]+$/, '').trim()
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t
}
