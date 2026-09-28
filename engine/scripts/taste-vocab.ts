/**
 * The taste vocabulary for the API (backend/data/taste_vocab.json): tokens with plain labels,
 * veto chips and lifestyle facts, so the interview model can only speak in terms the engine
 * understands. Rerun after changing the vocabulary; engine/test/intake.test.ts checks it is current.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tasteVocab } from '../src/taste/intake'

writeFileSync(join(import.meta.dirname, '../../backend/data/taste_vocab.json'), JSON.stringify(tasteVocab(), null, 1) + '\n')
