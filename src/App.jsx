import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, Brain, Clapperboard, Mic, MicOff, Radio, Sparkles, Stethoscope } from 'lucide-react'

// Must match CRISIS_THRESHOLD in server/decode.js. At or above this score the UI
// stops showing AI suggestions and tells the clinician to switch to a human protocol.
const CRISIS_THRESHOLD = 9

const emptyDecode = { source: null, translation: '', markers: [], stressScore: null, groundingExercise: '' }

const LANG_OPTIONS = [
  { label: 'English (en-US)', value: 'en-US' },
  { label: 'Spanish (es-ES)', value: 'es-ES' },
  { label: 'Bengali (bn-IN)', value: 'bn-IN' },
]

// Scripted clinic exchange for demos: works with no microphone and no API key.
const DEMO_TRANSCRIPT =
  'Doctor: ¿Qué usa para escribir? Patient: Necesito el... cómo se llama... no lápiz, el otro. Um, el time-circle—para la hora.'
const DEMO_DECODE = {
  source: 'demo',
  translation:
    "Doctor: What do you use to write? Patient: I need the… what's it called… not the pencil, the other one. Um, the time-circle—for telling time.",
  markers: ['Anomia', 'Code-Switching'],
  stressScore: 8,
  groundingExercise:
    '5-4-3-2-1: name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste. Pair with slow exhale-focused breathing for 2 minutes.',
}

const SOURCE_LABEL = { claude: 'Claude', heuristic: 'Offline heuristic (no API key)', demo: 'Scripted demo' }

export default function App() {
  const [listening, setListening] = useState(false)
  const [finalText, setFinalText] = useState('') // committed speech, one utterance per line
  const [interim, setInterim] = useState('') // words the recognizer may still revise
  const [decode, setDecode] = useState(emptyDecode)
  const [decodeLoading, setDecodeLoading] = useState(false)
  const [error, setError] = useState(null)
  const [lang, setLang] = useState(LANG_OPTIONS[0].value)
  const recRef = useRef(null)
  // True while the user wants the mic on; Chrome ends sessions on its own, so onend restarts.
  const micShouldRunRef = useRef(false)

  // Decode committed speech only, 600 ms after the speaker pauses, and drop stale replies.
  useEffect(() => {
    if (!finalText.trim() || finalText === DEMO_TRANSCRIPT) return
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setDecodeLoading(true)
      try {
        const res = await fetch('/api/clinical-decode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transcript: finalText }),
          signal: ctrl.signal,
        })
        if (!res.ok) throw new Error(`Decode failed (HTTP ${res.status})`)
        setDecode(await res.json())
        setError(null)
      } catch (e) {
        if (e.name !== 'AbortError') setError(e.message)
      } finally {
        if (!ctrl.signal.aborted) setDecodeLoading(false)
      }
    }, 600)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [finalText])

  const stopMicrophone = useCallback(() => {
    micShouldRunRef.current = false
    recRef.current?.stop()
    recRef.current = null
    setListening(false)
    setInterim('')
  }, [])

  const runSimulation = useCallback(() => {
    stopMicrophone()
    setError(null)
    setDecodeLoading(false)
    setFinalText(DEMO_TRANSCRIPT)
    setDecode(DEMO_DECODE)
  }, [stopMicrophone])

  const startMicrophone = useCallback(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      setError('Speech recognition is not available in this browser. Try Chrome or Edge, or use Run Simulation.')
      return
    }
    stopMicrophone()
    setFinalText('')
    setDecode(emptyDecode)

    const recognition = new Recognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = lang

    recognition.onresult = (event) => {
      let interimPiece = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript ?? ''
        if (event.results[i].isFinal) {
          const t = piece.trim()
          if (t) setFinalText((prev) => (prev ? `${prev}\n${t}` : t))
        } else {
          interimPiece += piece
        }
      }
      setInterim(interimPiece.trim())
    }

    recognition.onerror = (ev) => {
      if (ev.error === 'aborted' || ev.error === 'no-speech') return
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        micShouldRunRef.current = false
        setError('Microphone access was blocked. Allow it in the browser and try again.')
        return
      }
      setError(`Speech recognition error: ${ev.error}`)
    }

    recognition.onend = () => {
      if (recRef.current !== recognition) return // a newer session replaced this one
      if (micShouldRunRef.current) {
        try {
          recognition.start()
          return
        } catch {
          micShouldRunRef.current = false
        }
      }
      recRef.current = null
      setListening(false)
      setInterim('')
    }

    try {
      micShouldRunRef.current = true
      recognition.start()
      recRef.current = recognition
      setListening(true)
      setError(null)
    } catch {
      micShouldRunRef.current = false
      setError('Could not start the microphone. Check permissions and that the page is on localhost or HTTPS.')
    }
  }, [stopMicrophone, lang])

  useEffect(() => () => stopMicrophone(), [stopMicrophone])

  const stress = decode.stressScore
  const stressColor =
    stress === null
      ? 'from-slate-700 to-slate-600'
      : stress <= 3
        ? 'from-emerald-500 to-teal-400'
        : stress <= 6
          ? 'from-amber-500 to-orange-400'
          : 'from-rose-500 to-red-400'
  const crisis = stress !== null && stress >= CRISIS_THRESHOLD
  const summaryBgClass = crisis ? 'bg-gradient-to-br from-rose-900 to-red-900' : 'bg-slate-900/40'
  const transcriptToShow = [finalText, interim].filter(Boolean).join('\n')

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
                Web Speech API · Claude decode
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
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              No microphone? Run Simulation loads a scripted Spanish clinic exchange.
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
                  Start the microphone and speak, or press Run Simulation. The transcript appears here.
                </p>
              ) : (
                <p className="whitespace-pre-wrap break-words text-slate-200">{transcriptToShow}</p>
              )}
            </div>

            {error ? (
              <p className="text-xs text-amber-400" role="status">
                {error}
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
                {decode.translation || <span className="text-slate-500">Waiting for speech…</span>}
              </p>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                Neurological markers
              </h3>
              {decode.markers.length ? (
                <ul className="list-disc space-y-2 pl-5 text-sm text-slate-300 marker:text-violet-400">
                  {decode.markers.map((m, i) => (
                    <li key={`${m}-${i}`}>{m}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">None flagged yet.</p>
              )}
            </div>
            <div className="mt-auto text-[11px] text-slate-500">
              {decode.source ? `Source: ${SOURCE_LABEL[decode.source]}. ` : ''}
              Educational prototype — not a medical device.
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
                  aria-label={stress === null ? 'No stress score yet' : `Stress score ${stress} out of 10`}
                >
                  {stress ?? '–'}
                </div>
                <div className="flex-1 pb-1">
                  <div className="mb-1 flex justify-between text-[10px] uppercase text-slate-500">
                    <span>Low</span>
                    <span>High</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${stressColor}`}
                      style={{ width: `${((stress ?? 0) / 10) * 100}%` }}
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
                  <div role="alert" className="rounded-xl border border-red-500/50 bg-red-950/50 p-4 text-sm leading-relaxed text-red-200 font-bold">
                    High distress markers detected. Pause AI use and initiate human clinical protocol.
                  </div>
                </>
              ) : (
                <>
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                    Recommended CBT grounding
                  </h3>
                  <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-4 text-sm leading-relaxed text-rose-100/90">
                    {decode.groundingExercise || <span className="text-slate-500">Shown once speech is decoded.</span>}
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
