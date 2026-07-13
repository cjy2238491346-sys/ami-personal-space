import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react'
import { playMechanicalTick, playUiSound } from '../../audio/siteAudio'
import PhoneVisualizer from './PhoneVisualizer'
import './TavernGame.css'

type TavernPhase =
  | 'welcome'
  | 'idle'
  | 'fetching'
  | 'speaking'
  | 'pouring'
  | 'shaking'
  | 'serving'
  | 'drinkReady'
  | 'drinking'
  | 'empty'

type CocktailCue = 'speak' | 'pour' | 'shake' | 'serve'

type CocktailRecipe = {
  cocktail: {
    id: string
    name: string
    source: 'catalog' | 'ai'
    glass: string
    assetKey: string
  }
  ingredients: Array<{
    id: string
    name: string
    amount: string
    cue: 'pour'
  }>
  script: Array<{
    text: string
    cue: CocktailCue
    ingredientId?: string
  }>
}

type TavernMessage = {
  id: string
  role: 'bartender' | 'visitor' | 'system'
  text: string
}

type ServedDrink = {
  assetKey: string
  name: string
  sips: number
}

type FlipProperties = CSSProperties & {
  '--flip-x': string
  '--flip-y': string
  '--flip-scale-x': string
  '--flip-scale-y': string
}

const asset = (name: string) => `${import.meta.env.BASE_URL}assets/tavern/${name}`

const bartenderSprites = {
  idle: asset('bartender-idle.webp'),
  pour: asset('bartender-pour.gif'),
  shake: asset('bartender-shake.gif'),
  talk: asset('bartender-talk.gif'),
}

const cocktailAssets: Record<string, string> = {
  'beer-pint': asset('beer-pint.webp'),
  coupe: asset('coupe.webp'),
  'french-75': asset('french-75.webp'),
  'gimlet-nick-nora': asset('gimlet-nick-nora.webp'),
  highball: asset('highball.webp'),
  layered: asset('layered.webp'),
  margarita: asset('margarita.webp'),
  martini: asset('martini.webp'),
  'moscow-mule': asset('moscow-mule.webp'),
  rocks: asset('rocks.webp'),
  'tequila-shot': asset('tequila-shot.webp'),
  'tiki-punch': asset('tiki-punch.webp'),
}

const presets = [
  { label: 'Martini', order: 'Martini', assetKey: 'martini' },
  { label: 'Mojito', order: 'Mojito', assetKey: 'highball' },
  { label: 'Manhattan', order: 'Manhattan', assetKey: 'coupe' },
  { label: 'Negroni', order: 'Negroni', assetKey: 'rocks' },
  { label: 'Margarita', order: 'Margarita', assetKey: 'margarita' },
  { label: 'Sunrise', order: 'Tequila Sunrise', assetKey: 'layered' },
  { label: 'French 75', order: 'French 75', assetKey: 'french-75' },
  { label: 'Moscow Mule', order: 'Moscow Mule', assetKey: 'moscow-mule' },
  { label: 'Gimlet', order: 'Gimlet', assetKey: 'gimlet-nick-nora' },
  { label: 'Nojito', order: '无酒精 Nojito', assetKey: 'tiki-punch' },
  { label: 'Cold Beer', order: 'Cold Beer', assetKey: 'beer-pint' },
  { label: 'Tequila', order: 'Tequila Shot', assetKey: 'tequila-shot' },
] as const
const sleep = (duration: number) => new Promise((resolve) => window.setTimeout(resolve, duration))

function createMessage(role: TavernMessage['role'], text: string): TavernMessage {
  return {
    id: `${role}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    role,
    text,
  }
}

// Kept temporarily as a source reference while the new Three.js projection engine settles.
function LegacyPhoneVisualizer({ onClose, style }: { onClose: () => void; style: FlipProperties }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const statusRef = useRef<'idle' | 'requesting' | 'live' | 'denied'>('idle')
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const activeRef = useRef(true)
  const inputRequestRef = useRef(0)
  const [status, setStatus] = useState<'idle' | 'requesting' | 'live' | 'denied'>('idle')
  const [sourceLabel, setSourceLabel] = useState('SELECT SYSTEM AUDIO OR MIC')

  const releaseAudio = () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    mediaStreamRef.current = null
    analyserRef.current = null
    void audioContextRef.current?.close()
    audioContextRef.current = null
  }

  const attachStream = async (stream: MediaStream, label: string, requestId: number) => {
    if (!activeRef.current || inputRequestRef.current !== requestId) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    releaseAudio()
    const audioContext = new AudioContext()
    await audioContext.resume()
    if (!activeRef.current || inputRequestRef.current !== requestId) {
      stream.getTracks().forEach((track) => track.stop())
      void audioContext.close()
      return
    }
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 1024
    analyser.minDecibels = -92
    analyser.maxDecibels = -12
    analyser.smoothingTimeConstant = 0.72
    audioContext.createMediaStreamSource(stream).connect(analyser)
    mediaStreamRef.current = stream
    audioContextRef.current = audioContext
    analyserRef.current = analyser
    stream.getAudioTracks().forEach((track) => {
      track.addEventListener(
        'ended',
        () => {
          if (mediaStreamRef.current !== stream) return
          releaseAudio()
          statusRef.current = 'idle'
          setSourceLabel('INPUT ENDED / SELECT AGAIN')
          setStatus('idle')
        },
        { once: true },
      )
    })
    statusRef.current = 'live'
    setSourceLabel(label)
    setStatus('live')
  }

  const startSystemAudio = async () => {
    const requestId = inputRequestRef.current + 1
    inputRequestRef.current = requestId
    releaseAudio()
    statusRef.current = 'requesting'
    setStatus('requesting')
    setSourceLabel('SELECT A TAB / SCREEN + ENABLE SHARE AUDIO')

    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('DISPLAY_AUDIO_UNAVAILABLE')
      const captureOptions = {
        audio: true,
        video: true,
        systemAudio: 'include',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions & {
        systemAudio: 'include'
        surfaceSwitching: 'include'
      }
      const stream = await navigator.mediaDevices.getDisplayMedia(captureOptions)

      if (!stream.getAudioTracks().length) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('NO_SHARED_AUDIO_TRACK')
      }

      await attachStream(stream, 'SYSTEM / TAB AUDIO', requestId)
    } catch (error) {
      if (!activeRef.current || inputRequestRef.current !== requestId) return
      statusRef.current = 'denied'
      setSourceLabel(
        error instanceof Error && error.message === 'NO_SHARED_AUDIO_TRACK'
          ? 'NO AUDIO TRACK / ENABLE SHARE AUDIO'
          : 'SYSTEM AUDIO NOT SHARED',
      )
      setStatus('denied')
    }
  }

  const startMicrophone = async () => {
    const requestId = inputRequestRef.current + 1
    inputRequestRef.current = requestId
    releaseAudio()
    statusRef.current = 'requesting'
    setStatus('requesting')
    setSourceLabel('REQUESTING MICROPHONE')

    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('MICROPHONE_UNAVAILABLE')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      await attachStream(stream, 'MICROPHONE', requestId)
    } catch {
      if (!activeRef.current || inputRequestRef.current !== requestId) return
      statusRef.current = 'denied'
      setSourceLabel('MICROPHONE UNAVAILABLE')
      setStatus('denied')
    }
  }

  useEffect(() => {
    let animationFrame = 0
    let frequencyData: Uint8Array<ArrayBuffer> | null = null
    let waveformData: Uint8Array<ArrayBuffer> | null = null
    let lastFrame = 0
    let lastBeat = 0
    let beatCount = 0
    let shockwave = 0
    let sceneIndex = 0
    let sceneChangedAt = 0
    let adaptivePeak = 0.18
    const energyHistory: number[] = []
    const bandEnvelope = { low: 0, mid: 0, high: 0 }
    let particles: Array<{
      x: number
      y: number
      vx: number
      vy: number
      phase: number
      radius: number
      depth: number
      z: number
      size: number
      glyph: number
    }> = []
    const pointer = { active: false, down: false, x: 0, y: 0, previousX: 0, previousY: 0, speed: 0 }

    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')

    if (!canvas || !context) return undefined

    const resize = () => {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.max(220, Math.min(420, Math.round((width * height) / 1500)))
      particles = Array.from({ length: count }, (_, index) => ({
        x: width / 2 + (Math.random() - 0.5) * width * 0.7,
        y: height / 2 + (Math.random() - 0.5) * height * 0.55,
        vx: 0,
        vy: 0,
        phase: Math.random() * Math.PI * 2,
        radius: 0.18 + Math.random() * 0.82,
        depth: Math.random() * 2 - 1,
        z: Math.random(),
        size: 0.72 + ((index * 17) % 10) / 10,
        glyph: index % 8,
      }))
    }

    const handlePointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.previousX = pointer.x
      pointer.previousY = pointer.y
      pointer.active = true
      pointer.x = (event.clientX - rect.left) * (canvas.clientWidth / Math.max(1, rect.width))
      pointer.y = (event.clientY - rect.top) * (canvas.clientHeight / Math.max(1, rect.height))
      pointer.speed = Math.min(24, Math.hypot(pointer.x - pointer.previousX, pointer.y - pointer.previousY))
    }

    const handlePointerLeave = () => {
      pointer.active = false
      pointer.down = false
    }

    const handlePointerDown = (event: PointerEvent) => {
      handlePointerMove(event)
      pointer.down = true
      shockwave = 1
    }

    const handlePointerUp = () => {
      pointer.down = false
    }

    const draw = (time: number) => {
      animationFrame = window.requestAnimationFrame(draw)
      if (time - lastFrame < 33) return
      lastFrame = time

      const width = canvas.clientWidth
      const height = canvas.clientHeight
      context.fillStyle = '#000000'
      context.fillRect(0, 0, width, height)
      context.font = `${Math.max(8, Math.min(13, width / 92))}px "Courier New", monospace`
      context.textAlign = 'center'
      context.textBaseline = 'middle'

      const characters = ['.', ':', '+', '*', '#', '@', '0', '1']
      const sceneNames = ['ORBIT', 'WAVE', 'TUNNEL', 'SIGNAL']

      const analyser = analyserRef.current

      if (analyser) {
        if (!frequencyData || frequencyData.length !== analyser.frequencyBinCount) {
          frequencyData = new Uint8Array(analyser.frequencyBinCount)
          waveformData = new Uint8Array(analyser.frequencyBinCount)
        }
        analyser.getByteFrequencyData(frequencyData)
        analyser.getByteTimeDomainData(waveformData!)
      } else {
        frequencyData = null
        waveformData = null
      }

      const averageBand = (start: number, end: number, fallback: number) => {
        if (!frequencyData) return fallback
        const safeEnd = Math.min(end, frequencyData.length)
        let sum = 0
        for (let index = start; index < safeEnd; index += 1) sum += frequencyData[index]
        return sum / Math.max(1, safeEnd - start) / 255
      }

      const rawLow = averageBand(1, 26, 0.16 + Math.sin(time * 0.002) * 0.035)
      const rawMid = averageBand(26, 142, 0.12 + Math.sin(time * 0.0014 + 2) * 0.025)
      const rawHigh = averageBand(142, 380, 0.08 + Math.sin(time * 0.0028 + 4) * 0.018)
      const rawEnergy = (rawLow * 1.3 + rawMid + rawHigh * 0.7) / 3
      adaptivePeak = frequencyData ? Math.max(rawEnergy, adaptivePeak * 0.994) : 0.18
      const adaptiveGain = frequencyData
        ? Math.min(3.2, Math.max(1, 0.5 / Math.max(0.08, adaptivePeak)))
        : 1
      const normalizedLow = Math.min(1, rawLow * adaptiveGain)
      const normalizedMid = Math.min(1, rawMid * adaptiveGain)
      const normalizedHigh = Math.min(1, rawHigh * adaptiveGain)
      const normalizedEnergy = (normalizedLow * 1.3 + normalizedMid + normalizedHigh * 0.7) / 3
      bandEnvelope.low += (normalizedLow - bandEnvelope.low) * (normalizedLow > bandEnvelope.low ? 0.56 : 0.12)
      bandEnvelope.mid += (normalizedMid - bandEnvelope.mid) * (normalizedMid > bandEnvelope.mid ? 0.42 : 0.1)
      bandEnvelope.high += (normalizedHigh - bandEnvelope.high) * (normalizedHigh > bandEnvelope.high ? 0.48 : 0.14)

      const historyAverage = energyHistory.length
        ? energyHistory.reduce((sum, value) => sum + value, 0) / energyHistory.length
        : normalizedEnergy
      const isBeat = Boolean(
        frequencyData
        && normalizedEnergy > Math.max(0.07, historyAverage * 1.22)
        && time - lastBeat > 160,
      )
      energyHistory.push(normalizedEnergy)
      if (energyHistory.length > 36) energyHistory.shift()

      if (isBeat) {
        lastBeat = time
        beatCount += 1
        shockwave = 1
        if (beatCount % 8 === 0) {
          sceneIndex = (sceneIndex + 1) % sceneNames.length
          sceneChangedAt = time
        }
      }

      if (time - sceneChangedAt > 12000) {
        sceneIndex = (sceneIndex + 1) % sceneNames.length
        sceneChangedAt = time
      }

      const low = bandEnvelope.low
      const mid = bandEnvelope.mid
      const high = bandEnvelope.high
      const energy = (low * 1.2 + mid + high * 0.8) / 3
      const cameraX = pointer.active ? (pointer.x - width / 2) * 0.07 : 0
      const cameraY = pointer.active ? (pointer.y - height / 2) * 0.04 : 0
      const centerX = width / 2 + cameraX
      const centerY = height / 2 + 12 + cameraY
      const baseRadius = Math.min(width, height) * (0.31 + low * 0.12)

      context.fillStyle = '#002fa7'
      context.globalAlpha = 0.18 + mid * 0.18
      const horizonY = height * 0.58 + cameraY * 0.4
      for (let lane = -8; lane <= 8; lane += 1) {
        for (let step = 1; step <= 12; step += 1) {
          const depth = step / 12
          const spread = depth * depth
          const gridX = centerX + lane * width * 0.055 * spread
          const gridY = horizonY + spread * height * 0.42
          context.fillText(step % 3 === 0 ? '+' : '.', gridX, gridY)
        }
      }
      context.globalAlpha = 1

      if (shockwave > 0.02) {
        const radius = (1 - shockwave) * Math.min(width, height) * 0.48 + 18
        const steps = 42
        context.fillStyle = shockwave > 0.72 ? '#ffffff' : '#002fa7'
        context.globalAlpha = shockwave * 0.9
        for (let index = 0; index < steps; index += 1) {
          const angle = (index / steps) * Math.PI * 2
          context.fillText(index % 3 === 0 ? '+' : '.', centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius * 0.58)
        }
        context.globalAlpha = 1
        shockwave *= 0.84
      }

      for (let index = 0; index < particles.length; index += 1) {
        const particle = particles[index]
        const oldX = particle.x
        const oldY = particle.y
        const band = frequencyData?.[Math.floor((index / particles.length) * frequencyData.length)] ?? 34
        const bandEnergy = band / 255
        const normalizedIndex = index / Math.max(1, particles.length - 1)
        const orbit = particle.phase + time * (0.00018 + mid * 0.00042)
        particle.z -= 0.0035 + energy * 0.013
        if (particle.z <= 0) {
          particle.z = 1
          particle.vx *= 0.35
          particle.vy *= 0.35
        }
        const near = 1 - particle.z
        const perspectiveScale = 0.24 + near * 1.42
        let targetX = centerX
        let targetY = centerY

        if (sceneIndex === 0) {
          const ringAngle = normalizedIndex * Math.PI * 10 + time * 0.00032
          const projectedRadius = baseRadius * particle.radius * (0.5 + perspectiveScale * 0.54)
          targetX += Math.cos(orbit) * projectedRadius + Math.cos(ringAngle) * baseRadius * 0.16
          targetY += Math.sin(orbit) * projectedRadius * (0.44 + mid * 0.24)
            + Math.sin(ringAngle) * baseRadius * 0.12
        } else if (sceneIndex === 1) {
          const lineX = width * 0.08 + normalizedIndex * width * 0.84
          targetX = centerX + (lineX - centerX) * (0.48 + perspectiveScale * 0.54)
          targetY += Math.sin(normalizedIndex * 20 + time * 0.0022 + particle.depth) * height
            * (0.055 + mid * 0.13) * perspectiveScale
          targetY += (bandEnergy - 0.35) * height * 0.2 * perspectiveScale
        } else if (sceneIndex === 2) {
          const tunnelAngle = particle.phase + particle.depth * 2.4 + time * 0.00028
          const tunnelRadius = Math.min(width, height) * (0.035 + near * near * 0.62)
          targetX += Math.cos(tunnelAngle) * tunnelRadius
          targetY += Math.sin(tunnelAngle) * tunnelRadius * 0.62
        } else {
          const helixAngle = normalizedIndex * Math.PI * 12 + time * 0.00085
          const helixScale = 0.38 + perspectiveScale * 0.62
          targetX += Math.cos(helixAngle) * baseRadius * 0.68 * helixScale
          targetY = height * 0.13 + normalizedIndex * height * 0.74
            + Math.sin(helixAngle) * baseRadius * 0.16 * helixScale
        }

        particle.vx += (targetX - particle.x) * (0.006 + mid * 0.01)
        particle.vy += (targetY - particle.y) * (0.006 + mid * 0.01)

        if (isBeat) {
          const centerDx = particle.x - centerX
          const centerDy = particle.y - centerY
          const centerDistance = Math.max(1, Math.hypot(centerDx, centerDy))
          particle.vx += (centerDx / centerDistance) * (1.8 + low * 5)
          particle.vy += (centerDy / centerDistance) * (1.8 + low * 5)
        }

        if (pointer.active) {
          const pointerDx = particle.x - pointer.x
          const pointerDy = particle.y - pointer.y
          const pointerDistance = Math.max(1, Math.hypot(pointerDx, pointerDy))

          if (pointerDistance < 190) {
            const falloff = 1 - pointerDistance / 190
            const radialForce = (pointer.down ? -0.42 : 0.18) * falloff
            const swirlForce = (0.12 + pointer.speed * 0.009) * falloff
            particle.vx += (pointerDx / pointerDistance) * radialForce - (pointerDy / pointerDistance) * swirlForce
            particle.vy += (pointerDy / pointerDistance) * radialForce + (pointerDx / pointerDistance) * swirlForce
          }
        }

        const speedLimit = 2.2 + energy * 5.2 + (isBeat ? 5 : 0)
        const speed = Math.hypot(particle.vx, particle.vy)
        if (speed > speedLimit) {
          particle.vx = (particle.vx / speed) * speedLimit
          particle.vy = (particle.vy / speed) * speedLimit
        }

        particle.vx *= 0.91
        particle.vy *= 0.91
        particle.x += particle.vx
        particle.y += particle.vy

        context.beginPath()
        context.moveTo(oldX, oldY)
        context.lineTo(particle.x, particle.y)
        context.strokeStyle = near > 0.7
          ? `rgba(255,255,255,${0.12 + near * 0.22})`
          : `rgba(0,47,167,${0.22 + near * 0.3})`
        context.lineWidth = near > 0.78 ? 1.5 : 1
        context.stroke()

        const glyphIndex = Math.min(
          characters.length - 1,
          Math.floor((bandEnergy + high * 0.9 + near * 0.7) * characters.length + particle.glyph)
            % characters.length,
        )
        context.fillStyle = near > 0.62 || ((isBeat || high > 0.26) && index % 5 === 0)
          ? '#ffffff'
          : '#002fa7'
        context.globalAlpha = Math.min(1, 0.2 + near * 0.68 + particle.size * 0.08 + energy * 0.58)
        context.fillText(characters[glyphIndex], particle.x, particle.y)
      }

      context.globalAlpha = 1

      const waveformRadius = baseRadius * (0.62 + low * 0.3)
      const waveformSteps = 72
      context.fillStyle = '#002fa7'
      context.globalAlpha = 0.48 + high * 0.42
      for (let index = 0; index < waveformSteps; index += 1) {
        const angle = (index / waveformSteps) * Math.PI * 2 - Math.PI / 2
        const sample = waveformData?.[Math.floor((index / waveformSteps) * waveformData.length)] ?? 128
        const amplitude = Math.abs(sample - 128) / 128
        const radius = waveformRadius + amplitude * 54
        context.fillText(index % 4 === 0 ? '|' : '.', centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius * 0.58)
      }
      context.globalAlpha = 1

      if (pointer.active) {
        context.strokeStyle = '#ffffff'
        context.setLineDash([3, 5])
        const pointerSize = pointer.down ? 24 : 15
        context.strokeRect(pointer.x - pointerSize, pointer.y - pointerSize, pointerSize * 2, pointerSize * 2)
        context.setLineDash([])
      }

      context.textAlign = 'left'
      context.fillStyle = '#ffffff'
      context.fillText('AMI RHYTHM PARTICLE FIELD / LOCAL INPUT', 18, 24)
      context.fillStyle = '#002fa7'
      context.fillText(
        statusRef.current === 'live'
          ? `INPUT: LIVE / ${sceneNames[sceneIndex]} / L ${Math.round(low * 99).toString().padStart(2, '0')} M ${Math.round(mid * 99).toString().padStart(2, '0')} H ${Math.round(high * 99).toString().padStart(2, '0')}`
          : `STATIC SIGNAL / ${sceneNames[sceneIndex]} / MOVE + HOLD POINTER`,
        18,
        48,
      )
    }

    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    window.addEventListener('resize', resize)
    canvas.addEventListener('pointermove', handlePointerMove)
    canvas.addEventListener('pointerleave', handlePointerLeave)
    canvas.addEventListener('pointerdown', handlePointerDown)
    canvas.addEventListener('pointerup', handlePointerUp)
    canvas.addEventListener('pointercancel', handlePointerLeave)
    animationFrame = window.requestAnimationFrame(draw)

    return () => {
      activeRef.current = false
      inputRequestRef.current += 1
      window.cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointermove', handlePointerMove)
      canvas.removeEventListener('pointerleave', handlePointerLeave)
      canvas.removeEventListener('pointerdown', handlePointerDown)
      canvas.removeEventListener('pointerup', handlePointerUp)
      canvas.removeEventListener('pointercancel', handlePointerLeave)
      releaseAudio()
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="tavern-phone-modal" style={style} role="dialog" aria-modal="true" aria-label="ASCII 音乐可视化">
      <header>
        <span>PHONE://AUDIO_VISUALIZER</span>
        <nav className="tavern-phone-inputs" aria-label="选择音频输入">
          <button className="cursor-target" type="button" disabled={status === 'requesting'} onClick={() => void startSystemAudio()} title="捕获标签页或系统共享音频">SYSTEM AUDIO</button>
          <button className="cursor-target" type="button" disabled={status === 'requesting'} onClick={() => void startMicrophone()} title="使用麦克风输入">MIC</button>
          <button className="cursor-target" type="button" onClick={onClose} aria-label="关闭音乐可视化">CLOSE [X]</button>
        </nav>
      </header>
      <canvas ref={canvasRef} aria-label="音频输入 ASCII 粒子可视化" />
      <footer>
        <span role="status" aria-live="polite">{status === 'requesting' ? sourceLabel : status === 'live' ? `SOURCE: ${sourceLabel} / LOCAL ANALYSIS` : status === 'denied' ? `${sourceLabel} / STATIC SIGNAL` : sourceLabel}</span>
        <span>ESC TO CLOSE</span>
      </footer>
    </div>
  )
}

void LegacyPhoneVisualizer

export default function TavernGame({ large = false }: { large?: boolean }) {
  const gameRef = useRef<HTMLElement>(null)
  const phoneRef = useRef<HTMLButtonElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const runTokenRef = useRef(0)
  const drinkTimerRef = useRef<number | null>(null)
  const [phase, setPhase] = useState<TavernPhase>('welcome')
  const [showWelcome, setShowWelcome] = useState(true)
  const [messages, setMessages] = useState<TavernMessage[]>([])
  const [orderValue, setOrderValue] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [servedDrink, setServedDrink] = useState<ServedDrink | null>(null)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [phoneFlip, setPhoneFlip] = useState<FlipProperties>({
    '--flip-x': '0px',
    '--flip-y': '0px',
    '--flip-scale-x': '0.12',
    '--flip-scale-y': '0.12',
  })

  const busy = ['fetching', 'speaking', 'pouring', 'shaking', 'serving'].includes(phase)
  const bartenderSprite = useMemo(() => {
    if (phase === 'pouring') return bartenderSprites.pour
    if (phase === 'shaking') return bartenderSprites.shake
    if (isTyping) return bartenderSprites.talk
    return bartenderSprites.idle
  }, [isTyping, phase])

  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [messages, phase])

  useEffect(() => () => {
    runTokenRef.current += 1
    if (drinkTimerRef.current) window.clearTimeout(drinkTimerRef.current)
  }, [])

  const appendBartenderLine = async (text: string, token: number) => {
    const message = createMessage('bartender', '')
    setMessages((current) => [...current, message])
    setPhase('speaking')
    setIsTyping(true)

    for (let index = 2; index <= text.length + 1; index += 2) {
      if (runTokenRef.current !== token) return false
      const visibleText = text.slice(0, Math.min(index, text.length))
      setMessages((current) =>
        current.map((item) => (item.id === message.id ? { ...item, text: visibleText } : item)),
      )
      playMechanicalTick()
      await sleep(26)
    }

    if (runTokenRef.current !== token) return false
    setIsTyping(false)
    return true
  }

  const playRecipe = async (recipe: CocktailRecipe, token: number) => {
    setServedDrink(null)

    for (const line of recipe.script) {
      const completed = await appendBartenderLine(line.text, token)
      if (!completed) return

      if (line.cue === 'pour') {
        setPhase('pouring')
        playUiSound('pour')
        await sleep(920)
      }

      if (line.cue === 'shake') {
        setPhase('shaking')
        playUiSound('shake')
        await sleep(1400)
      }

      if (line.cue === 'serve') {
        setPhase('serving')
        playUiSound('serve')
        setServedDrink({
          assetKey: cocktailAssets[recipe.cocktail.assetKey] ? recipe.cocktail.assetKey : 'rocks',
          name: recipe.cocktail.name,
          sips: 0,
        })
        await sleep(520)
      }

      if (runTokenRef.current !== token) return
    }

    setPhase('drinkReady')
  }

  const startOrder = async (rawOrder: string) => {
    const order = rawOrder.trim()
    if (!order || busy) return

    const token = runTokenRef.current + 1
    runTokenRef.current = token
    setMessages((current) => [...current, createMessage('visitor', order)])
    setOrderValue('')
    setServedDrink(null)
    setPhase('fetching')

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 18000)

    try {
      const response = await fetch('/api/tavern-cocktail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order }),
        signal: controller.signal,
      })
      const payload = (await response.json().catch(() => null)) as (CocktailRecipe & { messageText?: string }) | null

      if (!response.ok || !payload?.cocktail || !payload.script) {
        throw new Error(payload?.messageText || '这张配方我没看懂。换一杯试试？')
      }

      await playRecipe(payload, token)
    } catch (error) {
      if (runTokenRef.current !== token) return
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? '这杯我查得有点久。要不先从下面的酒单里挑一杯？'
          : error instanceof Error
            ? error.message
            : '刚才没听清。你再说一遍想喝什么？'
      await appendBartenderLine(message, token)
      setPhase('idle')
    } finally {
      window.clearTimeout(timeout)
      if (runTokenRef.current === token) setIsTyping(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void startOrder(orderValue)
  }

  const dismissWelcome = () => {
    setShowWelcome(false)
    setPhase('idle')
    setMessages([
      createMessage('bartender', '晚上好。想喝什么？拿不准的话，我也可以随便给你挑一杯。'),
    ])
  }

  const clearRound = () => {
    runTokenRef.current += 1
    setIsTyping(false)
    setServedDrink(null)
    setPhase('idle')
    setMessages([createMessage('bartender', '好，重新来。你想喝什么？')])
  }

  const drink = () => {
    if (!servedDrink || phase === 'empty' || phase === 'drinking') return
    const nextSips = Math.min(4, servedDrink.sips + 1)
    setServedDrink({ ...servedDrink, sips: nextSips })
    setPhase(nextSips === 4 ? 'empty' : 'drinking')

    drinkTimerRef.current = window.setTimeout(() => {
      if (nextSips === 4) {
        setServedDrink(null)
        setMessages((current) => [...current, createMessage('bartender', '喝完了？还想坐会儿，还是再来一杯？')])
        setPhase('idle')
      } else {
        setPhase('drinkReady')
      }
    }, nextSips === 4 ? 620 : 240)
  }

  const openPhone = () => {
    const rect = phoneRef.current?.getBoundingClientRect()
    if (rect) {
      const targetWidth = Math.max(320, window.innerWidth * 0.86)
      const targetHeight = Math.max(280, window.innerHeight * 0.8)
      setPhoneFlip({
        '--flip-x': `${rect.left + rect.width / 2 - window.innerWidth / 2}px`,
        '--flip-y': `${rect.top + rect.height / 2 - window.innerHeight / 2}px`,
        '--flip-scale-x': `${Math.max(0.04, rect.width / targetWidth)}`,
        '--flip-scale-y': `${Math.max(0.04, rect.height / targetHeight)}`,
      })
    }
    setPhoneOpen(true)
  }

  return (
    <section className={`tavern-game phase-${phase} ${large ? 'is-large' : ''}`} ref={gameRef} aria-label="阿迷的小酒馆互动游戏">
      <div className="tavern-stage">
        <section className="tavern-bartender-zone" aria-label="酒保工作区">
          <div className="tavern-portrait-frame">
            <img key={bartenderSprite} src={bartenderSprite} alt="阿迷的小酒馆酒保" draggable="false" />
            {isTyping ? <span className="tavern-speech-led">VOICE</span> : null}
          </div>
        </section>

        <section className="tavern-backbar" aria-label="酒架和调酒区">
          <div className="tavern-shelf-frame">
            <img src={asset('environment.webp')} alt="阿迷的小酒馆像素吧台" draggable="false" />
          </div>
        </section>

        <div className="tavern-counter-foreground" aria-hidden="true" />

        <div className="tavern-counter">
          {servedDrink ? (
            <button
              className={`tavern-served-drink cursor-target ${phase === 'empty' ? 'is-empty' : ''}`}
              type="button"
              onClick={drink}
              disabled={phase === 'drinking'}
              aria-label={`喝一口 ${servedDrink.name}，已喝 ${servedDrink.sips} 口`}
            >
              <span className="tavern-drink-art">
                <img className="tavern-drink-outline" src={cocktailAssets[servedDrink.assetKey]} alt="" />
                <img className="tavern-drink-liquid" src={cocktailAssets[servedDrink.assetKey]} alt={servedDrink.name} style={{ clipPath: `inset(${servedDrink.sips * 25}% 0 0 0)` }} />
              </span>
              <strong>{servedDrink.sips < 4 ? `${4 - servedDrink.sips}/4` : 'EMPTY'}</strong>
            </button>
          ) : null}
          <button className="tavern-phone cursor-target" ref={phoneRef} type="button" onClick={openPhone} aria-label="打开手机音乐可视化">
            <img src={asset('phone.webp')} alt="吧台上的手机" />
          </button>
        </div>

        <section className="tavern-dialogue" aria-label="酒保对话框">
          <div className="tavern-dialogue-log" ref={logRef} aria-live="polite">
            {messages.map((message) => (
              <article className={`tavern-line is-${message.role}`} key={message.id}>
                <span>{message.role === 'bartender' ? 'bartender' : message.role}</span>
                <p>{message.text}{isTyping && message.id === messages.at(-1)?.id ? <i aria-hidden="true" /> : null}</p>
              </article>
            ))}
            {phase === 'fetching' ? (
              <article className="tavern-line is-system is-loading">
                <span>bartender</span>
                <p>我找一下<span aria-hidden="true">...</span></p>
              </article>
            ) : null}
          </div>
          <form className="tavern-order-form" onSubmit={handleSubmit}>
            <label htmlFor="tavern-order">WHAT DO YOU WANT TO DRINK?</label>
            <div className="tavern-order-entry">
              <input
                id="tavern-order"
                value={orderValue}
                onChange={(event) => setOrderValue(event.target.value.slice(0, 120))}
                placeholder="例如：我想喝一杯 Manhattan"
                disabled={busy || showWelcome}
                autoComplete="off"
              />
              <div className="tavern-order-actions">
                <button className="cursor-target" type="submit" disabled={busy || !orderValue.trim()}>SEND</button>
                <button className="cursor-target" type="button" onClick={clearRound}>CLEAR</button>
              </div>
            </div>
          </form>
          <div className="tavern-presets" aria-label="快捷酒单">
            {presets.map((preset) => (
              <button
                className="cursor-target"
                key={preset.order}
                type="button"
                onClick={() => void startOrder(preset.order)}
                disabled={busy || showWelcome}
                title={`点一杯 ${preset.label}`}
              >
                <img src={cocktailAssets[preset.assetKey]} alt="" aria-hidden="true" />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </section>

      </div>

      {showWelcome ? (
        <div className="tavern-welcome-backdrop">
          <div className="tavern-welcome" role="dialog" aria-modal="true" aria-labelledby="tavern-welcome-title">
            <span>AMI / NIGHT SHIFT</span>
            <h2 id="tavern-welcome-title">欢迎来到阿迷的小酒馆</h2>
            <p>晚上好。想喝一杯就点，想安静坐会儿也行。</p>
            <button type="button" onClick={dismissWelcome} autoFocus>ENTER TAVERN</button>
          </div>
        </div>
      ) : null}

      {phoneOpen ? <PhoneVisualizer style={phoneFlip} onClose={() => setPhoneOpen(false)} /> : null}
    </section>
  )
}
