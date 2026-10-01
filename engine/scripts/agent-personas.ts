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
]
