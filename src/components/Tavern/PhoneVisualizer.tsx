import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import {
  VISUALIZER_MODES,
  createAsciiAudioEngine,
  type AsciiAudioEngine,
  type VisualizerMode,
  type VisualizerTelemetry,
} from './asciiAudioEngine'
import './PhoneVisualizer.css'

type VisualizerStatus = 'idle' | 'requesting' | 'live' | 'denied'

export type PhoneVisualizerStyle = CSSProperties & {
  '--flip-x': string
  '--flip-y': string
  '--flip-scale-x': string
  '--flip-scale-y': string
}

const EMPTY_TELEMETRY: VisualizerTelemetry = {
  mode: 'ORBIT',
  low: 0,
  mid: 0,
  high: 0,
  energy: 0,
  bpm: 0,
  fps: 0,
  live: false,
}

const level = (value: number) => `${Math.round(Math.max(0.025, value) * 100)}%`

export default function PhoneVisualizer({
  onClose,
  style,
}: {
  onClose: () => void
  style: PhoneVisualizerStyle
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<AsciiAudioEngine | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const requestRef = useRef(0)
  const mountedRef = useRef(true)
  const statusRef = useRef<VisualizerStatus>('idle')
  const [status, setStatus] = useState<VisualizerStatus>('idle')
  const [notice, setNotice] = useState('SELECT SYSTEM AUDIO OR MIC')
  const [source, setSource] = useState('LOCAL INPUT')
  const [telemetry, setTelemetry] = useState<VisualizerTelemetry>(EMPTY_TELEMETRY)

  const updateStatus = useCallback((nextStatus: VisualizerStatus) => {
    statusRef.current = nextStatus
    if (mountedRef.current) setStatus(nextStatus)
  }, [])

  const releaseAudio = useCallback(() => {
    requestRef.current += 1
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    mediaStreamRef.current = null
    analyserRef.current?.disconnect()
    analyserRef.current = null
    const context = audioContextRef.current
    audioContextRef.current = null
    if (context && context.state !== 'closed') void context.close()
  }, [])

  const attachStream = useCallback(async (
    stream: MediaStream,
    label: string,
    requestId: number,
  ) => {
    if (!mountedRef.current || requestId !== requestRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }

    if (stream.getAudioTracks().length === 0) {
      stream.getTracks().forEach((track) => track.stop())
      throw new Error('NO_AUDIO_TRACK')
    }

    const AudioContextClass = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) throw new Error('AUDIO_CONTEXT_UNAVAILABLE')

    const context = new AudioContextClass({ latencyHint: 'interactive' })
    const analyser = context.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.68
    analyser.minDecibels = -92
    analyser.maxDecibels = -16
    context.createMediaStreamSource(stream).connect(analyser)
    if (context.state === 'suspended') await context.resume()

    if (!mountedRef.current || requestId !== requestRef.current) {
      stream.getTracks().forEach((track) => track.stop())
      void context.close()
      return
    }

    mediaStreamRef.current = stream
    audioContextRef.current = context
    analyserRef.current = analyser
    setSource(label)
    setNotice('SIGNAL LOCKED / MOVE + HOLD POINTER')
    updateStatus('live')
    engineRef.current?.burst()

    stream.getAudioTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        if (!mountedRef.current || mediaStreamRef.current !== stream) return
        releaseAudio()
        updateStatus('idle')
        setSource('LOCAL INPUT')
        setNotice('SIGNAL ENDED / SELECT INPUT')
      }, { once: true })
    })
  }, [releaseAudio, updateStatus])

  const startSystemAudio = useCallback(async () => {
    releaseAudio()
    const requestId = requestRef.current
    updateStatus('requesting')
    setSource('SYSTEM AUDIO')
    setNotice('SELECT TAB OR SCREEN + ENABLE SHARE AUDIO')

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
        systemAudio: 'include',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions & {
        systemAudio: 'include'
        surfaceSwitching: 'include'
      })
      await attachStream(stream, 'SYSTEM AUDIO', requestId)
    } catch (error) {
      if (!mountedRef.current || requestId !== requestRef.current) return
      updateStatus('denied')
      setSource('SYSTEM AUDIO')
      setNotice(error instanceof Error && error.message === 'NO_AUDIO_TRACK'
        ? 'NO AUDIO TRACK / ENABLE SHARE AUDIO'
        : 'CAPTURE CANCELLED / TRY AGAIN')
    }
  }, [attachStream, releaseAudio, updateStatus])

  const startMicrophone = useCallback(async () => {
    releaseAudio()
    const requestId = requestRef.current
    updateStatus('requesting')
    setSource('MIC')
    setNotice('REQUESTING MICROPHONE')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })
      await attachStream(stream, 'MIC', requestId)
    } catch {
      if (!mountedRef.current || requestId !== requestRef.current) return
      updateStatus('denied')
      setSource('MIC')
      setNotice('MIC BLOCKED / CHECK BROWSER PERMISSION')
    }
  }, [attachStream, releaseAudio, updateStatus])

  const selectMode = (mode: VisualizerMode) => {
    engineRef.current?.setMode(mode)
    setTelemetry((current) => ({ ...current, mode }))
  }

  useEffect(() => {
    mountedRef.current = true
    const canvas = canvasRef.current
    if (!canvas) return undefined

    engineRef.current = createAsciiAudioEngine({
      canvas,
      getAnalyser: () => analyserRef.current,
      getIsLive: () => statusRef.current === 'live',
      onTelemetry: (nextTelemetry) => {
        if (mountedRef.current) setTelemetry(nextTelemetry)
      },
    })

    return () => {
      engineRef.current?.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => () => {
    mountedRef.current = false
    releaseAudio()
  }, [releaseAudio])

  const statusCode = status === 'live'
    ? 'LIVE'
    : status === 'requesting'
      ? 'SYNC'
      : status === 'denied'
        ? 'ERR'
        : 'STBY'

  return (
    <section
      className={`signal-phone-modal signal-status-${status}`}
      style={style}
      role="dialog"
      aria-modal="true"
      aria-label="AMI ASCII music visualizer"
    >
      <header className="signal-phone-bar">
        <div className="signal-phone-brand" aria-label="AMI signal visualizer">
          <span>AMI//SIGNAL</span>
          <strong>ASCII FIELD 02</strong>
        </div>
        <div className="signal-phone-inputs">
          <button
            className="cursor-target"
            type="button"
            onClick={startSystemAudio}
            aria-pressed={status === 'live' && source === 'SYSTEM AUDIO'}
          >
            SYSTEM AUDIO
          </button>
          <button
            className="cursor-target"
            type="button"
            onClick={startMicrophone}
            aria-pressed={status === 'live' && source === 'MIC'}
          >
            MIC
          </button>
          <button
            className="signal-phone-close cursor-target"
            type="button"
            onClick={onClose}
            aria-label="Close visualizer"
          >
            ×
          </button>
        </div>
      </header>

      <div className="signal-visualizer-screen">
        <canvas ref={canvasRef} aria-label="Interactive audio-reactive ASCII particle field" />
        <div className="signal-visualizer-hud" aria-hidden="true">
          <div>
            <span>{telemetry.mode}.FIELD</span>
            <strong>{source}</strong>
          </div>
          <b>{statusCode}</b>
        </div>
        <div className="signal-visualizer-levels" aria-hidden="true">
          <span><i style={{ width: level(telemetry.low) }} /></span>
          <span><i style={{ width: level(telemetry.mid) }} /></span>
          <span><i style={{ width: level(telemetry.high) }} /></span>
        </div>
        <p className="signal-visualizer-notice">{notice}</p>
      </div>

      <footer className="signal-phone-footer">
        <div className="signal-mode-switcher" aria-label="Visualizer scene">
          {VISUALIZER_MODES.map((mode) => (
            <button
              className="cursor-target"
              type="button"
              key={mode}
              aria-pressed={telemetry.mode === mode}
              onClick={() => selectMode(mode)}
            >
              {mode}
            </button>
          ))}
        </div>
        <div className="signal-telemetry" aria-label="Audio telemetry">
          <span>L {Math.round(telemetry.low * 99).toString().padStart(2, '0')}</span>
          <span>M {Math.round(telemetry.mid * 99).toString().padStart(2, '0')}</span>
          <span>H {Math.round(telemetry.high * 99).toString().padStart(2, '0')}</span>
          <span>{telemetry.bpm > 0 ? `${telemetry.bpm} BPM` : `${telemetry.fps || '--'} FPS`}</span>
        </div>
      </footer>
    </section>
  )
}
