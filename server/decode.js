// Turns a clinic transcript into { translation, markers, stressScore, groundingExercise, source }.
// Runs on the server so the Anthropic API key never reaches the browser.
import Anthropic from '@anthropic-ai/sdk'

export const CRISIS_THRESHOLD = 9

const SYSTEM_PROMPT = `You are a clinical language assistant for a neurology-oriented dashboard (an educational prototype, not a medical device).
You receive a transcript that may be non-English or mixed-language.

Return ONLY valid JSON with this exact shape (no markdown):
{
  "translation": string (clear English translation of what was said),
  "markers": string[] (0-6 short linguistic observation labels such as "Anomia", "Circumlocution", "Code-Switching", "Paraphasic Error", "Word-Finding Pause"; infer cautiously from the text only),
  "stressScore": integer 1-10 (clinician-facing distress estimate from language cues only),
  "groundingExercise": string (one concise grounding instruction, e.g. 5-4-3-2-1 or paced breathing)
}`

export function clampStress(n) {
  const x = Number(n)
  if (!Number.isFinite(x)) return 5
  return Math.min(10, Math.max(1, Math.round(x)))
}

// No-key / API-failure path: keeps the app usable offline and says clearly that it is not the model.
export function heuristicDecode(transcript) {
  return {
    source: 'heuristic',
    translation: transcript.trim(),
    markers: [
      transcript.length > 80 ? 'Extended utterance' : 'Brief utterance',
      /\b(um+|uh+|er+|eh+|este)\b/i.test(transcript) ? 'Filled pauses' : 'Few filled pauses',
    ],
    stressScore: clampStress(3 + Math.floor(transcript.length / 45)),
    groundingExercise:
      'Box breathing: inhale 4s, hold 4s, exhale 4s, hold 4s. Repeat 4 cycles.',
  }
}

// Model output is untrusted: coerce every field and fall back per-field.
export function normalize(parsed, transcript) {
  const fb = heuristicDecode(transcript)
  return {
    source: 'claude',
    translation: String(parsed?.translation ?? fb.translation),
    markers: Array.isArray(parsed?.markers) ? parsed.markers.map(String).slice(0, 8) : fb.markers,
    stressScore: clampStress(parsed?.stressScore),
    groundingExercise: String(parsed?.groundingExercise ?? fb.groundingExercise),
  }
}

export async function decodeTranscript(transcript, apiKey) {
  if (!apiKey) return heuristicDecode(transcript)
  try {
    const client = new Anthropic({ apiKey })
    const message = await client.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 8000,
      output_config: { effort: 'low' },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: transcript }],
    })
    if (message.stop_reason === 'refusal') throw new Error('model declined the request')
    const text = message.content.find((b) => b.type === 'text')?.text ?? ''
    const json = text.match(/\{[\s\S]*\}/)
    if (!json) throw new Error('model returned no JSON')
    return normalize(JSON.parse(json[0]), transcript)
  } catch (err) {
    console.error('[clinical-decode] falling back to heuristic:', err.message)
    return heuristicDecode(transcript)
  }
}
