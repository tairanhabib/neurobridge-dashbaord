import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  Brain,
  Clapperboard,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Stethoscope,
} from 'lucide-react'
import Anthropic from '@anthropic-ai/sdk'

const defaultDecode = {
  translation:
    'Live transcription will appear here. English translation and inferred markers update after each utterance.',
  markers: ['Anomia', 'Code-Switching', 'Paraphasic Error'],
  stressScore: 4,
  groundingExercise:
    '54321 grounding: name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste. Move slowly and exhale longer than you inhale.',
}

const LANG_OPTIONS = [
  { label: 'English (en-US)', value: 'en-US' },
  { label: 'Spanish (es-ES)', value: 'es-ES' },
  { label: 'Bengali (bn-IN)', value: 'bn-IN' },
]

export default function App() {
  const [listening, setListening] = useState(false)
  const [feedLines, setFeedLines] = useState([])
  const [interim, setInterim] = useState('')
  /** Full live transcript shown in the feed (final + interim). Updated on every speech result. */
  const [transcript, setTranscript] = useState('')
  const [decode, setDecode] = useState(defaultDecode)
  const [decodeLoading, setDecodeLoading] = useState(false)
  const [decodeError, setDecodeError] = useState(null)
  const recRef = useRef(null)
  /** Final-only text accumulated during the current mic session (for transcript + on stop). */
  const speechCommittedRef = useRef('')
  /** True while user wants live mic; used to auto-restart after browser `onend`. */
  const micShouldRunRef = useRef(false)
  const debounceRef = useRef(null)
  /** After "Run Simulation", skip auto-decode so Claude/API does not overwrite scripted demo state. */
  const skipAutoDecodeRef = useRef(false)

  const [lang, setLang] = useState(LANG_OPTIONS[0].value)

  // New state for Demo Mode
  const [demoMode, setDemoMode] = useState(false)

  const pushFinalLine = useCallback((text) => {
    const t = text.trim()
    if (!t) return
    setFeedLines((prev) => {
      const next = [...prev, { id: crypto.randomUUID(), text: t }]
      return next.slice(-24)
    })
    setInterim('')
  }, [])

  // Demo Mode: Simulated decode
  const runDemo = useCallback(() => {
    console.log('[NeuroBridge] runDemo: simulated mic session')
    setListening(true)
    setDecodeError(null)
    const line = 'Dónde está el... um... time-circle?'
    setFeedLines((prev) => [...prev, { id: crypto.randomUUID(), text: line }])
    setInterim('')
    setTranscript((prev) => (prev ? `${prev}\n${line}` : line))
    setDecodeLoading(true)
    setTimeout(() => {
      setDecode({
        translation: 'Where is the... um... time-circle?',
        markers: ['Anomia'],
        stressScore: 8,
        groundingExercise:
          '54321 grounding: name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste. Move slowly and exhale longer than you inhale.',
      })
      setDecodeLoading(false)
      setListening(false)
    }, 2000)
  }, [])

  const DEMO_TRANSCRIPT =
    'Doctor: ¿Qué usa para escribir? Patient: Necesito el... cómo se llama... no lápiz, el otro. Um, el time-circle—para la hora.'

  const runDecode = useCallback(async (fullText) => {
    if (!fullText.trim()) return
    setDecodeLoading(true)
    setDecodeError(null)
    try {
      const anthropic = new Anthropic({
        apiKey: import.meta.env.VITE_ANTHROPIC_API_KEY,
        dangerouslyAllowBrowser: true,
      })

      const SYSTEM_PROMPT = 
        'You are a Geriatric Neurologist translating native speech to English. Identify clinical dementia markers (Anomia, Circumlocution, Code-Switching). Return ONLY a valid JSON object matching this exact structure: {"translation": "string", "markers": ["string"], "stressScore": number (1-10), "groundingExercise": "string"}. Do not output any markdown formatting or extra text.';

      const msg = await anthropic.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 512,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: fullText,
          },
        ],
      })

      // Extract text from the response
      let data
      try {
        data = JSON.parse(msg.content[0]?.text)
      } catch (err) {
        throw new Error('Failed to parse response from Claude as JSON.', {
          cause: err,
        })
      }

      setDecode({
        translation: data.translation ?? defaultDecode.translation,
        markers: Array.isArray(data.markers) ? data.markers : defaultDecode.markers,
        stressScore:
          typeof data.stressScore === 'number'
            ? Math.min(10, Math.max(1, data.stressScore))
            : defaultDecode.stressScore,
        groundingExercise:
          data.stressScore >= 9
            ? 'CRISIS ALERT: High distress markers detected. Please pause AI use and initiate human clinical protocol.'
            : (data.groundingExercise ?? defaultDecode.groundingExercise),
      })
    } catch (e) {
      setDecodeError(e instanceof Error ? e.message : 'Decode error')
    } finally {
      setDecodeLoading(false)
    }
  }, [])

  useEffect(() => {
    if (demoMode || skipAutoDecodeRef.current) return
    const combined = [...feedLines.map((l) => l.text), interim].filter(Boolean).join('\n')
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (combined.trim()) runDecode(combined)
    }, 600)
    return () => clearTimeout(debounceRef.current)
  }, [feedLines, interim, runDecode, demoMode])

  const stopMicrophone = useCallback(() => {
    console.log('[NeuroBridge] stopMicrophone: stopping recognition')
    micShouldRunRef.current = false
    const r = recRef.current
    if (r) {
      try {
        r.stop()
        console.log('[Speech] stop: recognition.stop() succeeded')
      } catch (e) {
        console.log('[Speech] stop: recognition.stop() threw', e)
      }
      recRef.current = null
    } else {
      console.log('[NeuroBridge] stopMicrophone: no active recognition instance')
    }
    setListening(false)
    setInterim('')
    setTranscript((prev) => speechCommittedRef.current || prev)
  }, [])

  const runSimulation = useCallback(() => {
    stopMicrophone()
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    skipAutoDecodeRef.current = true
    speechCommittedRef.current = DEMO_TRANSCRIPT
    setListening(false)
    setInterim('')
    setTranscript(DEMO_TRANSCRIPT)
    setDecodeLoading(false)
    setDecodeError(null)
    setFeedLines([{ id: crypto.randomUUID(), text: DEMO_TRANSCRIPT }])
    setDecode({
      translation:
        'Doctor: What do you use to write? Patient: I need the… what\'s it called… not the pencil, the other one. Um, the time-circle—for telling time.',
      markers: ['Anomia', 'Code-Switching'],
      stressScore: 8,
      groundingExercise:
        '5-4-3-2-1: name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste. Pair with slow exhale-focused breathing for 2 minutes.',
    })
  }, [stopMicrophone])

  const startMicrophone = useCallback(() => {
    console.log('[NeuroBridge] startMicrophone: invoked', { demoMode, lang })

    if (demoMode) {
      console.log('[NeuroBridge] startMicrophone: demo mode — runDemo()')
      runDemo()
      return
    }

    skipAutoDecodeRef.current = false

    if (typeof window === 'undefined') {
      console.log('[NeuroBridge] startMicrophone: no window (SSR)')
      return
    }

    const RecognitionCtor =
      window.webkitSpeechRecognition || window.SpeechRecognition

    console.log('[Speech] ctor resolve', {
      hasWebkitSpeechRecognition: Boolean(window.webkitSpeechRecognition),
      hasSpeechRecognition: Boolean(window.SpeechRecognition),
      usingCtor: RecognitionCtor?.name || 'anonymous',
    })

    if (!RecognitionCtor) {
      const msg = 'Web Speech API is not available in this browser.'
      console.log('[Speech] error: no constructor', msg)
      setDecodeError(msg)
      return
    }

    stopMicrophone()

    const recognition = new RecognitionCtor()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = lang
    recognition.maxAlternatives = 1

    console.log('[Speech] instance configured', {
      continuous: recognition.continuous,
      interimResults: recognition.interimResults,
      lang: recognition.lang,
    })

    recognition.onstart = () => {
      console.log('[Speech] onstart: recognition session started')
    }

    recognition.onaudiostart = () => {
      console.log('[Speech] onaudiostart: capturing audio')
    }

    recognition.onsoundstart = () => {
      console.log('[Speech] onsoundstart')
    }

    recognition.onspeechstart = () => {
      console.log('[Speech] onspeechstart')
    }

    recognition.onresult = (event) => {
      console.log('[Speech] onresult', {
        resultIndex: event.resultIndex,
        resultsLength: event.results.length,
      })

      let interimPiece = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const piece = res[0]?.transcript ?? ''
        const confidence = res[0]?.confidence
        if (res.isFinal) {
          const t = piece.trim()
          console.log('[Speech] onresult: FINAL chunk', { t, confidence })
          if (t) {
            speechCommittedRef.current = speechCommittedRef.current
              ? `${speechCommittedRef.current}\n${t}`
              : t
            pushFinalLine(piece)
          }
        } else {
          interimPiece += piece
        }
      }

      const interimTrim = interimPiece.trim()
      setInterim(interimTrim)

      const combined = interimTrim
        ? `${speechCommittedRef.current}\n${interimTrim}`
        : speechCommittedRef.current

      console.log('[Speech] onresult: updating transcript UI', {
        committedLen: speechCommittedRef.current.length,
        interimLen: interimTrim.length,
        interimPreview: interimTrim.slice(0, 120),
      })
      setTranscript(combined)
    }

    recognition.onerror = (ev) => {
      console.log('[Speech] onerror', {
        error: ev.error,
        message: ev.message,
      })
      if (ev.error === 'aborted') {
        console.log('[Speech] onerror: aborted (ignored for UI)')
        return
      }
      if (
        ev.error === 'not-allowed' ||
        ev.error === 'service-not-allowed'
      ) {
        micShouldRunRef.current = false
        console.log('[Speech] onerror: permission / service blocked — stopping mic session')
      }
      if (ev.error === 'no-speech') {
        console.log('[Speech] onerror: no-speech (logged; continuous mode may recover)')
      }
      setDecodeError(ev.error || ev.message || 'Speech recognition error')
    }

    recognition.onend = () => {
      console.log('[Speech] onend: recognition ended', {
        stillCurrent: recRef.current === recognition,
        micShouldRun: micShouldRunRef.current,
      })
      if (recRef.current !== recognition) {
        console.log('[Speech] onend: stale instance — ignoring')
        return
      }
      if (!micShouldRunRef.current) {
        console.log('[Speech] onend: user stopped — tearing down')
        recRef.current = null
        setListening(false)
        setInterim('')
        setTranscript((prev) => speechCommittedRef.current || prev)
        return
      }
      try {
        console.log('[Speech] onend: auto-restarting (Chrome often ends segments even with continuous=true)')
        recognition.start()
      } catch (e) {
        console.log('[Speech] onend: auto-restart failed', e)
        micShouldRunRef.current = false
        recRef.current = null
        setListening(false)
        setInterim('')
        setTranscript((prev) => speechCommittedRef.current || prev)
      }
    }

    try {
      micShouldRunRef.current = true
      recognition.start()
      recRef.current = recognition
      setListening(true)
      setDecodeError(null)
      console.log('[Speech] recognition.start() called OK')
    } catch (e) {
      micShouldRunRef.current = false
      console.log('[Speech] recognition.start() threw', e)
      setDecodeError('Could not start microphone. Check permissions and HTTPS.')
    }
  }, [pushFinalLine, stopMicrophone, lang, demoMode, runDemo])

  useEffect(() => () => stopMicrophone(), [stopMicrophone])

  const stress = decode.stressScore
  const stressColor =
    stress <= 3
      ? 'from-emerald-500 to-teal-400'
      : stress <= 6
        ? 'from-amber-500 to-orange-400'
        : 'from-rose-500 to-red-400'

  // Ethical Guardrail for crisis color
  const crisis =
    typeof stress === 'number' && (stress === 9 || stress === 10)
  const summaryBgClass = crisis
    ? 'bg-gradient-to-br from-rose-900 to-red-900'
    : 'bg-slate-900/40'

  const transcriptFallback = [...feedLines.map((l) => l.text), interim]
    .filter(Boolean)
    .join('\n')
  const transcriptToShow = transcript.trim() ? transcript : transcriptFallback

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="relative z-30 overflow-visible border-b border-slate-800/80 bg-slate-900/50 px-4 py-4 backdrop-blur-md sm:px-6">
        <div className="mx-auto max-w-[1600px] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-lg shadow-cyan-500/20">
                <Brain className="h-5 w-5 text-white" aria-hidden />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  NeuroBridge
                </h1>
                <p className="text-xs text-slate-400">
                  Clinical language intelligence workspace
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 sm:gap-4">
              <div className="hidden items-center gap-2 rounded-full border border-slate-700/80 bg-slate-800/40 px-3 py-1.5 text-xs text-slate-400 lg:flex">
                <Radio className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden />
                Session live · Web Speech + optional Claude decode
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="lang-select"
                  className="hidden text-xs text-slate-300 sm:inline"
                >
                  Language
                </label>
                <select
                  id="lang-select"
                  value={lang}
                  onChange={(e) => setLang(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                >
                  {LANG_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="demo-toggle" className="text-xs text-slate-300" title="Simulated mic + decode">
                  Demo Mode
                </label>
                <input
                  id="demo-toggle"
                  type="checkbox"
                  checked={demoMode}
                  onChange={() => setDemoMode((d) => !d)}
                  className="h-4 w-4 rounded border-slate-600 accent-cyan-500"
                  aria-checked={demoMode}
                  aria-label="Toggle Demo Mode"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Run Simulation loads a scripted clinic transcript (no microphone). Use for demos and recording.
            </p>
            <button
              type="button"
              onClick={runSimulation}
              className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-amber-400/80 bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-base font-bold tracking-wide text-slate-950 shadow-lg shadow-amber-900/40 ring-2 ring-amber-300/30 transition hover:from-amber-400 hover:to-orange-400 hover:shadow-amber-500/25 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/50 active:scale-[0.99] sm:w-auto sm:min-w-[220px]"
            >
              <Clapperboard className="h-5 w-5 shrink-0" aria-hidden />
              Run Simulation
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 p-4 lg:flex-row lg:gap-0 lg:p-6">
        {/* Left — Live Clinic Feed */}
        <section className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-slate-900/40 lg:rounded-r-none lg:border-r-0">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-400" aria-hidden />
              <h2 className="text-sm font-semibold text-slate-100">Live Clinic Feed</h2>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                listening
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  : 'bg-slate-700/50 text-slate-400'
              }`}
            >
              {listening ? 'Listening' : 'Idle'}
            </span>
          </div>

          <div className="flex flex-1 flex-col gap-4 overflow-visible p-4">
            <button
              type="button"
              onClick={() => (listening ? stopMicrophone() : startMicrophone())}
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
                listening
                  ? 'bg-rose-600/90 text-white hover:bg-rose-500'
                  : 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-lg shadow-cyan-900/30 hover:from-cyan-500 hover:to-indigo-500'
              }`}
            >
              {listening ? (
                <>
                  <MicOff className="h-4 w-4" aria-hidden />
                  Stop microphone
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" aria-hidden />
                  Start microphone
                </>
              )}
            </button>

            <div className="min-h-[200px] flex-1 overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-950/50 p-3 font-mono text-sm leading-relaxed">
              {!transcriptToShow.trim() ? (
                <p className="text-slate-500">
                  Transcript appears here via <span className="text-slate-400">transcript</span> state
                  (live mic or simulation). Grant microphone access when prompted. Open the console to
                  see <span className="text-slate-400">[Speech]</span> logs.
                </p>
              ) : (
                <p className="whitespace-pre-wrap break-words text-slate-200">{transcriptToShow}</p>
              )}
            </div>

            {decodeError ? (
              <p className="text-xs text-amber-400" role="status">
                {decodeError}
              </p>
            ) : null}
          </div>
        </section>

        {/* Center — Clinical Decoder */}
        <section className="flex flex-[1.15] flex-col rounded-2xl border border-slate-800 bg-slate-900/40 lg:rounded-none lg:border-x-0">
          <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
            <Sparkles className="h-4 w-4 text-violet-400" aria-hidden />
            <h2 className="text-sm font-semibold text-slate-100">Clinical Decoder</h2>
            {decodeLoading ? (
              <span className="ml-auto text-[10px] font-medium uppercase tracking-wide text-violet-300">
                Updating…
              </span>
            ) : null}
          </div>
          <div className="flex flex-1 flex-col gap-5 p-4">
            <div>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                English translation
              </h3>
              <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm leading-relaxed text-slate-200">
                {decode.translation}
              </p>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                Neurological markers
              </h3>
              <ul className="list-disc space-y-2 pl-5 text-sm text-slate-300 marker:text-violet-400">
                {decode.markers.map((m, i) => (
                  <li key={`${m}-${i}`}>{m}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Right — Physician Summary */}
        <section
          className={`flex flex-1 flex-col rounded-2xl border border-slate-800 ${summaryBgClass} lg:rounded-l-none lg:border-l-0`}
        >
          <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
            <Stethoscope className="h-4 w-4 text-rose-400" aria-hidden />
            <h2 className="text-sm font-semibold text-slate-100">Physician Summary</h2>
          </div>
          <div className="flex flex-1 flex-col gap-6 p-4">
            <div>
              <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-slate-500">
                Inferred stress (1–10)
              </h3>
              <div className="flex items-end gap-4">
                <div
                  className={`flex h-24 w-24 items-center justify-center rounded-2xl bg-gradient-to-br text-3xl font-bold text-white shadow-xl ${stressColor}`}
                  aria-label={`Stress score ${stress} out of 10`}
                >
                  {stress}
                </div>
                <div className="flex-1 pb-1">
                  <div className="mb-1 flex justify-between text-[10px] uppercase text-slate-500">
                    <span>Low</span>
                    <span>High</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${stressColor}`}
                      style={{ width: `${(stress / 10) * 100}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    Derived from language cues only — not a vital sign or diagnostic instrument.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex-1">
              {crisis ? (
                <>
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-rose-600">
                    CRISIS ALERT
                  </h3>
                  <div className="rounded-xl border border-red-500/50 bg-red-950/50 p-4 text-sm leading-relaxed text-red-200 font-bold">
                    CRISIS ALERT: High distress markers detected. Please pause AI use and initiate human clinical protocol.
                  </div>
                </>
              ) : (
                <>
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                    Recommended CBT grounding
                  </h3>
                  <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-4 text-sm leading-relaxed text-rose-100/90">
                    {decode.groundingExercise}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
