/**
 * RefIndex — the factual text shadow of a reference image (W2.2). Written once by the
 * vision indexer at import, cached on the card, and used only for retrieval (plain term
 * matching) and prompt lines. Facts only: no mood keywords, no style labels, no weights —
 * the taste object is dead (see memory/feedback_no_taste_model).
 */
export interface RefIndex {
  /** One factual sentence, shown as the card's note. */
  caption: string
  /** Visible furniture/architectural elements, lowercase nouns. */
  objects: string[]
  /** Visible materials/finishes, lowercase. */
  materials: string[]
  /** 3–5 dominant colors as hex strings. */
  colors: string[]
  /** Room type when identifiable ("living room", …). */
  room?: string | null
}
