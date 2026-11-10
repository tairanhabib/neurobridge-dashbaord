import test from 'node:test'
import assert from 'node:assert/strict'
import { clampStress, decodeTranscript, heuristicDecode, normalize } from './decode.js'

test('clampStress keeps scores in 1-10 and survives junk', () => {
  assert.equal(clampStress(0), 1)
  assert.equal(clampStress(42), 10)
  assert.equal(clampStress('7.4'), 7)
  assert.equal(clampStress('high'), 5)
})

test('without an API key the heuristic answers and labels itself', async () => {
  const out = await decodeTranscript('Dónde está el... um... time-circle?', undefined)
  assert.equal(out.source, 'heuristic')
  assert.ok(out.markers.includes('Filled pauses'))
  assert.ok(out.stressScore >= 1 && out.stressScore <= 10)
})

test('normalize coerces malformed model output instead of trusting it', () => {
  const out = normalize({ translation: 5, markers: 'Anomia', stressScore: 99 }, 'hola')
  assert.equal(out.translation, '5')
  assert.deepEqual(out.markers, heuristicDecode('hola').markers)
  assert.equal(out.stressScore, 10)
})
