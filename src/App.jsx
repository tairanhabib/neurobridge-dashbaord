import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  Brain,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Stethoscope,
} from 'lucide-react'

const defaultDecode = {
  translation:
    'Live transcription will appear here. English translation and inferred markers update after each utterance.',
  markers: ['Anomia', 'Code-Switching', 'Paraphasic Error'],
  stressScore: 4,
  groundingExercise:
    '54321 grounding: name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste. Move slowly and exhale longer than you inhale.',
}

function getSpeechRecognition() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

export default function App() {
  const [listening, setListening] = useState(false)
  const [feedLines, setFeedLines] = useState([])
  const [interim, setInterim] = useState('')
  const [decode, setDecode] = useState(defaultDecode)
  const [decodeLoading, setDecodeLoading] = useState(false)
  const [decodeError, setDecodeError] = useState(null)
  const recRef = useRef(null)
  const debounceRef = useRef(null)

  const pushFinalLine = useCallback((text) => {
    const t = text.trim()
    if (!t) return
    setFeedLines((prev) => {
      const next = [...prev, { id: crypto.randomUUID(), text: t }]
      return next.slice(-24)
    })
    setInterim('')
  }, [])

  const runDecode = useCallback(async (fullText) => {
    if (!fullText.trim()) return
    setDecodeLoading(true)
    setDecodeError(null)
    try {
      const res = await fetch('/api/clinical-decode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: fullText }),
      })
      if (!res.ok) throw new Error(`Decode failed (${res.status})`)
      const data = await res.json()
      setDecode({
        translation: data.translation ?? defaultDecode.translation,
        markers: Array.isArray(data.markers) ? data.markers : defaultDecode.markers,
        stressScore:
          typeof data.stressScore === 'number'
            ? Math.min(10, Math.max(1, data.stressScore))
            : defaultDecode.stressScore,
        groundingExercise:
          data.groundingExercise ?? defaultDecode.groundingExercise,
      })
    } catch (e) {
      setDecodeError(e instanceof Error ? e.message : 'Decode error')
    } finally {
      setDecodeLoading(false)
    }
  }, [])

  useEffect(() => {
    const combined = [...feedLines.map((l) => l.text), interim].filter(Boolean).join('\n')
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (combined.trim()) runDecode(combined)
    }, 600)
    return () => clearTimeout(debounceRef.current)
  }, [feedLines, interim, runDecode])

  const stopRecognition = useCallback(() => {
    const r = recRef.current
    if (r) {
      try {
        r.stop()
      } catch {
        /* ignore */
      }
      recRef.current = null
    }
    setListening(false)
    setInterim('')
  }, [])

  const startRecognition = useCallback(() => {
    const SR = getSpeechRecognition()
    if (!SR) {
      setDecodeError('Web Speech API is not available in this browser.')
      return
    }

    stopRecognition()

    const recognition = new SR()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    recognition.onresult = (event) => {
      let interimPiece = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i]
        const piece = res[0]?.transcript ?? ''
        if (res.isFinal) pushFinalLine(piece)
        else interimPiece += piece
      }
      setInterim(interimPiece.trim())
    }

    recognition.onerror = (ev) => {
      if (ev.error === 'aborted' || ev.error === 'no-speech') return
      setDecodeError(ev.error || 'Speech recognition error')
    }

    recognition.onend = () => {
      if (recRef.current === recognition) {
        recRef.current = null
        setListening(false)
      }
    }

    try {
      recognition.start()
      recRef.current = recognition
      setListening(true)
      setDecodeError(null)
    } catch {
      setDecodeError('Could not start microphone. Check permissions.')
    }
  }, [pushFinalLine, stopRecognition])

  useEffect(() => () => stopRecognition(), [stopRecognition])

  const stress = decode.stressScore
  const stressColor =
    stress <= 3
      ? 'from-emerald-500 to-teal-400'
      : stress <= 6
        ? 'from-amber-500 to-orange-400'
        : 'from-rose-500 to-red-400'

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="border-b border-slate-800/80 bg-slate-900/50 backdrop-blur-md px-6 py-4">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-lg shadow-cyan-500/20">
              <Brain className="h-5 w-5 text-white" aria-hidden />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-white">
                NeuroBridge
              </h1>
              <p className="text-xs text-slate-400">Clinical language intelligence workspace</p>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-slate-700/80 bg-slate-800/40 px-3 py-1.5 text-xs text-slate-400 sm:flex">
            <Radio className="h-3.5 w-3.5 text-cyan-400" aria-hidden />
            Session live · Web Speech + optional Claude decode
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

          <div className="flex flex-1 flex-col gap-4 p-4">
            <button
              type="button"
              onClick={() => (listening ? stopRecognition() : startRecognition())}
              className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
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
              {feedLines.length === 0 && !interim ? (
                <p className="text-slate-500">
                  Transcript lines stream here. Grant microphone access when prompted.
                </p>
              ) : (
                <ul className="space-y-2 text-slate-300">
                  {feedLines.map((line) => (
                    <li key={line.id} className="border-l-2 border-cyan-500/40 pl-3">
                      {line.text}
                    </li>
                  ))}
                  {interim ? (
                    <li className="border-l-2 border-amber-500/50 pl-3 text-slate-400 italic">
                      {interim}
                    </li>
                  ) : null}
                </ul>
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
        <section className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-slate-900/40 lg:rounded-l-none lg:border-l-0">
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
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                Recommended CBT grounding
              </h3>
              <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-4 text-sm leading-relaxed text-rose-100/90">
                {decode.groundingExercise}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
