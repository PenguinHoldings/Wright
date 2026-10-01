/**
 * Three clients for testing the designer agent: distinct lives and tastes, each with the brief a
 * designer would have written and the evidence the intake would have gathered.
 */
import type { Evidence } from '../src/taste'

export interface Client { id: string; name: string; brief: string; evidence: Evidence[]; vetoes: string[]; lifestyle: string[]; seats?: number; owned?: string[]; budget?: number }

const said = (token: string, sign: 1 | -1, strength: number, quote: string): Evidence => ({ kind: 'said', token, sign, strength, quote })

export const CLIENTS: Client[] = [
  {
    id: 'laila', name: 'Laila', vetoes: ['grey', 'gold'], lifestyle: ['kids', 'formal_guests'], seats: 12, owned: ['sideboard'], budget: 450000,
    brief: `Sun-washed calm, your grandmother's Zamalek warmth. You kept coming back to sun through tall windows, old wooden doors, things a little worn but warm. Linen, pale oak, a touch of terracotta, never grey, never gold. Friday lunch is twelve of you; your husband also receives formal guests, so the reception must be gracious without feeling stiff. Two young children. Teta's walnut sideboard comes with you.`,
    evidence: [said('lightness:+', 1, 1, 'sun through tall windows'), said('temperature:+', 1, 1, 'so warm'), said('wood_tone:pale', 1, 0.7, 'pale oak'), said('textiles:linen', 1, 0.7, 'linen'), said('accent:terracotta', 1, 0.35, 'terracotta'), said('neutral:grey', -1, 1, 'never grey'), said('formality:+', 1, 0.35, 'gracious')],
  },
  {
    id: 'nour', name: 'Nour and Karim', vetoes: ['pattern', 'gloss'], lifestyle: ['wfh'], seats: 6, budget: 450000,
    brief: `A quiet, almost bare home. You are both architects who work from home, read a lot and host rarely — a few close friends for dinner. You love Japanese calm: pale and mid oak, black steel details, plaster walls, low furniture, very few things, every one of them good. You hate clutter, pattern and anything shiny. The reception should feel like a gallery you live in.`,
    evidence: [said('density:-', 1, 1, 'almost bare'), said('ornament:-', 1, 1, 'very few things'), said('wood_tone:pale', 1, 0.7, 'pale oak'), said('metal:black', 1, 0.7, 'black steel'), said('weight:-', 1, 0.35, 'low furniture'), said('pattern:+', -1, 1, 'hate pattern'), said('sheen:-', 1, 1, 'nothing shiny'), said('formality:-', 1, 0.35, 'host rarely')],
  },
  {
    id: 'mostafa', name: 'the Mostafa family', vetoes: ['rattan'], lifestyle: ['extended', 'formal_guests'], seats: 12, budget: 450000,
    brief: `A grand, classic salon for a large extended family that receives guests every week. Symmetry, dark wood, brass, rich deep colours — emerald or deep blue — velvet and good marble. It should feel established and generous, the room people remember, never flashy or cheap. Dining for twelve is essential. You dislike rattan and anything that looks temporary.`,
    evidence: [said('formality:+', 1, 1, 'grand, classic salon'), said('symmetry:+', 1, 1, 'symmetry'), said('wood_tone:dark', 1, 1, 'dark wood'), said('metal:brass', 1, 0.7, 'brass'), said('saturation:+', 1, 0.7, 'rich deep colours'), said('accent:green', 1, 0.7, 'emerald'), said('textiles:velvet', 1, 0.7, 'velvet'), said('stone:marble', 1, 0.7, 'good marble'), said('lightness:-', 1, 0.35, 'established')],
  },
  {
    id: 'farida', name: 'Farida', vetoes: ['grey'], lifestyle: [], seats: 4, budget: 350000,
    brief: `Your first flat of your own, and you want it to feel like you: colour, records, friends on the floor at midnight. Mid-century lines — teak and walnut, slim tapered legs, a low long sofa in rust or mustard, a proper place for the turntable and four hundred records. You'd rather have one great chair than a matching set. You eat at a small round table or on the sofa. Nothing beige-on-beige, nothing that looks like a hotel.`,
    evidence: [said('saturation:+', 1, 1, 'colour'), said('wood_tone:dark', 1, 0.7, 'teak and walnut'), said('weight:-', 1, 0.7, 'slim tapered legs'), said('formality:-', 1, 1, 'friends on the floor'), said('symmetry:+', -1, 0.7, 'one great chair, not a matching set'), said('temperature:+', 1, 0.7, 'rust or mustard')],
  },
  {
    id: 'hassan', name: 'Hassan and Magda', vetoes: ['gloss'], lifestyle: ['extended', 'kids'], seats: 8, budget: 400000,
    brief: `Retired, back from thirty years in Alexandria, and you miss the sea. White walls, blue and white stripes, bleached wood, wicker, cotton slipcovers you can wash — a house by the water even though it's in a compound. Five grandchildren every Friday, so nothing precious. Hassan plays backgammon every evening and wants a proper table for it by the window. Deep, comfortable seating you can fall asleep in.`,
    evidence: [said('lightness:+', 1, 1, 'white walls'), said('temperature:+', -1, 0.7, 'the sea, blue and white'), said('wood_tone:pale', 1, 0.7, 'bleached wood'), said('formality:-', 1, 1, 'nothing precious'), said('pattern:+', 1, 0.7, 'stripes'), said('weight:+', 1, 0.35, 'deep seating')],
  },
  {
    id: 'dina', name: 'Dina', vetoes: ['gloss'], lifestyle: [], seats: 8, budget: 450000,
    brief: `A collector's room, dark and full. You own forty years of Egyptian modern painting, khayamiya panels, brass trays, books in three languages, and you want every wall working. Deep walls — aubergine, ink or oxblood — so the pictures glow. Pattern on pattern: kilims over each other, embroidered cushions, a carved mashrabiya screen. Low lamps, no ceiling light. People should sit close and talk until late. You hate empty walls and anything that looks new.`,
    evidence: [said('density:+', 1, 1, 'dark and full'), said('ornament:+', 1, 1, 'pattern on pattern'), said('lightness:-', 1, 1, 'deep walls'), said('saturation:+', 1, 1, 'aubergine, ink or oxblood'), said('pattern:+', 1, 1, 'kilims over each other'), said('metal:brass', 1, 0.7, 'brass trays'), said('wood_tone:dark', 1, 0.7, 'carved mashrabiya')],
  },
]
