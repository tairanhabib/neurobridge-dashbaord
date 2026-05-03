import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import Anthropic from '@anthropic-ai/sdk'

function clampStress(n) {
  const x = Number(n)
  if (!Number.isFinite(x)) return 5
  return Math.min(10, Math.max(1, Math.round(x)))
}

function attachClinicalDecodeMiddleware(server) {
  server.middlewares.use(async (req, res, next) => {
    if (req.method !== 'POST' || !req.url?.startsWith('/api/clinical-decode')) {
      return next()
    }

    const raw = await new Promise((resolve, reject) => {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      req.on('error', reject)
    })
    let transcript = ''
    try {
      transcript = JSON.parse(raw || '{}').transcript ?? ''
    } catch {
      transcript = ''
    }

    const fallback = () => ({
      translation:
        transcript.trim() ||
        'No transcript yet. Start the microphone to capture clinic speech.',
      markers: [
        'Offline heuristic mode (set ANTHROPIC_API_KEY for model-backed markers)',
        transcript.length > 80 ? 'Extended Utterance Length' : 'Brief Utterance',
        /um|uh|er\b/i.test(transcript) ? 'Filled Pauses' : 'Low Filled-Pause Density',
      ],
      stressScore: Math.min(
        10,
        Math.max(1, 3 + Math.min(7, Math.floor(transcript.length / 45))),
      ),
      groundingExercise:
        'Box breathing: inhale 4s, hold 4s, exhale 4s, hold 4s. Repeat 4 cycles while labeling sensations without judgment.',
    })

    const key = process.env.ANTHROPIC_API_KEY
    if (!key) {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(fallback()))
      return
    }

    try {
      const client = new Anthropic({ apiKey: key })
      const message = await client.messages.create({
        model: 'claude-3-5-haiku-20241022',
        max_tokens: 1024,
        messages: [
          {
            role: 'user',
            content: `You are a clinical language assistant for a neurology-oriented dashboard (educational UI, not a medical device).

Transcript (may be non-English or mixed):
"""
${transcript}
"""

Return ONLY valid JSON with this exact shape (no markdown):
{
  "translation": string (clear English paraphrase/translation of what was said),
  "markers": string[] (3-6 short neurological/linguistic observation labels like "Anomia", "Code-Switching", "Paraphasic Error", "Telegraphic Speech", "Word-Finding Pause" — infer cautiously from text only),
  "stressScore": integer 1-10 (clinician-facing stress estimate from language cues only),
  "groundingExercise": string (one concise evidence-informed CBT-style grounding instruction, e.g. 5-4-3-2-1 or paced breathing)
}`,
          },
        ],
      })

      const textBlock = message.content.find((b) => b.type === 'text')
      const text = textBlock?.type === 'text' ? textBlock.text.trim() : '{}'
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : {}

      const payload = {
        translation: String(parsed.translation ?? fallback().translation),
        markers: Array.isArray(parsed.markers)
          ? parsed.markers.map(String).slice(0, 8)
          : fallback().markers,
        stressScore: clampStress(parsed.stressScore),
        groundingExercise: String(
          parsed.groundingExercise ?? fallback().groundingExercise,
        ),
      }

      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(payload))
    } catch {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(fallback()))
    }
  })
}

function clinicalDecodePlugin() {
  return {
    name: 'neurobridge-clinical-decode',
    configureServer: attachClinicalDecodeMiddleware,
    configurePreviewServer: attachClinicalDecodeMiddleware,
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [tailwindcss(), react(), clinicalDecodePlugin()],
})
