import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { decodeTranscript } from './server/decode.js'

const MAX_BODY_BYTES = 20_000

// POST /api/clinical-decode { transcript } -> decode JSON.
// shortcut: the API lives in Vite's dev/preview server, so there is no separate backend to run.
// Move server/decode.js behind a real serverless function before hosting this publicly.
function clinicalDecodePlugin(apiKey) {
  const attach = (server) => {
    server.middlewares.use('/api/clinical-decode', async (req, res, next) => {
      if (req.method !== 'POST') return next()
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > MAX_BODY_BYTES) {
          res.statusCode = 413
          return res.end()
        }
      }
      let transcript
      try {
        transcript = String(JSON.parse(raw || '{}').transcript ?? '')
      } catch {
        res.statusCode = 400
        return res.end()
      }
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(await decodeTranscript(transcript, apiKey)))
    })
  }
  return { name: 'neurobridge-clinical-decode', configureServer: attach, configurePreviewServer: attach }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // '' prefix: read ANTHROPIC_API_KEY (no VITE_ prefix, so it is never bundled into client code)
  const env = loadEnv(mode, process.cwd(), '')
  return { plugins: [tailwindcss(), react(), clinicalDecodePlugin(env.ANTHROPIC_API_KEY)] }
})
