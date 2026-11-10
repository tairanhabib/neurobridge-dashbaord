# NeuroBridge

A clinical language workspace for immigrant dementia care.

When a patient with dementia speaks a language their clinician doesn't, an ordinary translator cleans up exactly the details a neurologist needs: the word-finding pauses, the made-up substitute words, the switches between languages. NeuroBridge translates the speech **and keeps those signals**.

![NeuroBridge dashboard showing a live transcript, its English translation with flagged markers, and a stress score](docs/screenshot.jpg)

## What it does

1. **Listens** — live transcription in English, Spanish, or Bengali using the browser's Web Speech API.
2. **Decodes** — Claude returns an English translation plus linguistic markers such as *anomia* (can't find a word), *circumlocution* (talking around it), and *code-switching*.
3. **Summarizes** — a 1–10 distress estimate from language cues, with a suggested grounding exercise.
4. **Steps aside** — at a score of 9 or above, a hard-coded crisis override replaces the AI suggestion with an instruction to switch to a human clinical protocol. That rule lives in code, not in the prompt, so the model cannot talk its way past it.

> Educational prototype. Not a medical device and not for clinical use.

## Try it in one minute

Needs Node 20+. No API key or microphone required.

```bash
npm install
npm run dev
```

Open http://localhost:5173 and press **Run Simulation** to load a scripted Spanish clinic exchange.

For live decoding with Claude, copy `.env.example` to `.env.local`, add your `ANTHROPIC_API_KEY`, and restart. Live microphone transcription needs Chrome or Edge. Without a key, the app still runs using a simple offline heuristic and labels its output as such.

## How it works

```
Browser (React)                         Vite dev server                  Anthropic API
 mic → Web Speech API → transcript ──►  POST /api/clinical-decode  ──►   Claude
 dashboard  ◄── { translation, markers, stressScore, groundingExercise } ◄──
```

| File | Role |
|---|---|
| [`src/App.jsx`](src/App.jsx) | The dashboard: microphone handling, debounced decode requests, crisis override |
| [`server/decode.js`](server/decode.js) | Prompt, Claude call, and validation of the model's reply |
| [`vite.config.js`](vite.config.js) | Mounts `decode.js` as `POST /api/clinical-decode` |

Design decisions worth knowing:

- **The API key stays on the server.** The browser only ever calls `/api/clinical-decode`.
- **Model output is treated as untrusted.** Every field is type-coerced and the score clamped to 1–10 before it reaches the UI.
- **It degrades instead of breaking.** No key, a network failure, or a malformed reply all fall back to the offline heuristic, and the UI says which source produced the result.
- **Only finished utterances are decoded**, 600 ms after the speaker pauses, and stale replies are cancelled, so the panel doesn't flicker or burn API calls on half-heard words.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the app with the decode endpoint |
| `npm test` | Unit tests for the decode validation and fallback |
| `npm run lint` | ESLint |
| `npm run build` | Production build of the front end |

## Limitations

- The decode endpoint runs inside Vite's dev/preview server. Hosting this publicly would mean moving `server/decode.js` into a serverless function and adding auth and rate limiting.
- The Web Speech API sends audio to the browser vendor's servers, which rules it out for real patient data.
- Markers and the stress score come from a language model reading text. They are prompts for a clinician's attention, not findings.

## Stack

React 19 · Vite · Tailwind CSS 4 · Anthropic SDK · Web Speech API
