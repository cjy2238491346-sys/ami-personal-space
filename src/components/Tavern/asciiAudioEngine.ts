import { MathUtils, PerspectiveCamera, Vector3 } from 'three'

export const VISUALIZER_MODES = ['ORBIT', 'TUNNEL', 'WAVE', 'SIGNAL'] as const

export type VisualizerMode = (typeof VISUALIZER_MODES)[number]

export type VisualizerTelemetry = {
  mode: VisualizerMode
  low: number
  mid: number
  high: number
  energy: number
  bpm: number
  fps: number
  live: boolean
}

type EngineOptions = {
  canvas: HTMLCanvasElement
  getAnalyser: () => AnalyserNode | null
  getIsLive: () => boolean
  onTelemetry?: (telemetry: VisualizerTelemetry) => void
}

type AudioFrame = {
  low: number
  mid: number
  high: number
  energy: number
  waveform: number
  beat: boolean
  bpm: number
}

type Particle = {
  position: Vector3
  velocity: Vector3
  phase: number
  seed: number
  layer: number
  glyph: number
}

export type AsciiAudioEngine = {
  setMode: (mode: VisualizerMode) => void
  burst: () => void
  destroy: () => void
}

const GLYPHS = ['.', ':', ';', '+', '*', '#', '@', '0', '1'] as const
const BRAND_BLUE = '#002FA7'
const WHITE = '#FFFFFF'
const BLACK = '#000000'

const clamp01 = (value: number) => MathUtils.clamp(value, 0, 1)

function seeded(index: number, salt = 0) {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

function smoothValue(current: number, next: number, attack = 0.34, release = 0.08) {
  return MathUtils.lerp(current, next, next > current ? attack : release)
}

function median(values: number[]) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

export function createAsciiAudioEngine({
  canvas,
  getAnalyser,
  getIsLive,
  onTelemetry,
}: EngineOptions): AsciiAudioEngine | null {
  const context = canvas.getContext('2d', { alpha: false, desynchronized: true })
  if (!context) return null

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const camera = new PerspectiveCamera(56, 1, 0.1, 40)
  const origin = new Vector3(0, 0, 0)
  const target = new Vector3()
  const projected = new Vector3()
  const pointerWorld = new Vector3()
  const particles: Particle[] = []
  const beatIntervals: number[] = []

  let width = 1
  let height = 1
  let dpr = 1
  let frameRequest = 0
  let destroyed = false
  let modeIndex = 0
  let lastManualMode = 0
  let lastAutoMode = performance.now()
  let lastFrame = performance.now()
  let lastPaint = 0
  let lastTelemetry = 0
  let frameCounter = 0
  let fpsWindowStart = performance.now()
  let fps = 0
  let shock = 0
  let burstEnergy = 0
  let lastBeat = 0
  let beatAverage = 0.16
  let beatCount = 0
  let frequencyData = new Uint8Array(0)
  let waveformData = new Uint8Array(0)
  let peakLow = 0.18
  let peakMid = 0.18
  let peakHigh = 0.18
  let smoothedLow = 0
  let smoothedMid = 0
  let smoothedHigh = 0
  let smoothedEnergy = 0
  let smoothedWaveform = 0
  let pointerDown = false
  let pointerInside = false
  const pointer = { x: 0, y: 0 }
  const easedPointer = { x: 0, y: 0 }

  const project = (point: Vector3) => {
    projected.copy(point).project(camera)
    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (-projected.y * 0.5 + 0.5) * height,
      visible: projected.z > -1 && projected.z < 1,
    }
  }

  const createParticles = () => {
    const targetCount = Math.round(
      MathUtils.clamp(
        (width * height) / (reducedMotion ? 2300 : 1300),
        reducedMotion ? 190 : 300,
        reducedMotion ? 380 : 740,
      ),
    )

    while (particles.length < targetCount) {
      const index = particles.length
      particles.push({
        position: new Vector3(
          (seeded(index, 1) - 0.5) * 4,
          (seeded(index, 2) - 0.5) * 3,
          (seeded(index, 3) - 0.5) * 4,
        ),
        velocity: new Vector3(),
        phase: seeded(index, 4) * Math.PI * 2,
        seed: seeded(index, 5),
        layer: Math.floor(seeded(index, 6) * 6),
        glyph: Math.floor(seeded(index, 7) * GLYPHS.length),
      })
    }

    if (particles.length > targetCount) particles.length = targetCount
  }

  const resize = () => {
    const rect = canvas.getBoundingClientRect()
    width = Math.max(1, canvas.clientWidth || rect.width)
    height = Math.max(1, canvas.clientHeight || rect.height)
    dpr = Math.min(window.devicePixelRatio || 1, reducedMotion ? 1.25 : 1.75)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.fillStyle = BLACK
    context.fillRect(0, 0, width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    createParticles()
  }

  const averageBand = (
    data: Uint8Array,
    analyser: AnalyserNode,
    fromFrequency: number,
    toFrequency: number,
  ) => {
    const nyquist = analyser.context.sampleRate / 2
    const first = Math.max(0, Math.floor((fromFrequency / nyquist) * data.length))
    const last = Math.min(data.length - 1, Math.ceil((toFrequency / nyquist) * data.length))
    if (last <= first) return 0

    let total = 0
    let weight = 0
    for (let index = first; index <= last; index += 1) {
      const normalized = data[index] / 255
      const emphasis = 0.7 + ((index - first) / Math.max(1, last - first)) * 0.3
      total += normalized * normalized * emphasis
      weight += emphasis
    }
    return Math.sqrt(total / Math.max(1, weight))
  }

  const analyse = (now: number): AudioFrame => {
    const analyser = getAnalyser()
    const isLive = getIsLive() && Boolean(analyser)
    let low = 0
    let mid = 0
    let high = 0
    let waveform = 0

    if (isLive && analyser) {
      if (frequencyData.length !== analyser.frequencyBinCount) {
        frequencyData = new Uint8Array(analyser.frequencyBinCount)
        waveformData = new Uint8Array(analyser.fftSize)
      }

      analyser.getByteFrequencyData(frequencyData)
      analyser.getByteTimeDomainData(waveformData)
      const rawLow = averageBand(frequencyData, analyser, 30, 180)
      const rawMid = averageBand(frequencyData, analyser, 180, 2400)
      const rawHigh = averageBand(frequencyData, analyser, 2400, 12000)

      peakLow = Math.max(rawLow, peakLow * 0.996, 0.08)
      peakMid = Math.max(rawMid, peakMid * 0.996, 0.08)
      peakHigh = Math.max(rawHigh, peakHigh * 0.996, 0.08)
      low = clamp01(rawLow / peakLow)
      mid = clamp01(rawMid / peakMid)
      high = clamp01(rawHigh / peakHigh)

      let waveTotal = 0
      for (let index = 0; index < waveformData.length; index += 2) {
        const value = (waveformData[index] - 128) / 128
        waveTotal += value * value
      }
      waveform = clamp01(Math.sqrt(waveTotal / Math.max(1, waveformData.length / 2)) * 2.4)
    } else {
      const time = now * 0.001
      low = 0.08 + Math.sin(time * 0.63) * 0.025
      mid = 0.07 + Math.sin(time * 0.91 + 1.8) * 0.02
      high = 0.055 + Math.sin(time * 1.37 + 3.1) * 0.015
      waveform = 0.04
    }

    smoothedLow = smoothValue(smoothedLow, low, 0.42, 0.075)
    smoothedMid = smoothValue(smoothedMid, mid, 0.3, 0.09)
    smoothedHigh = smoothValue(smoothedHigh, high, 0.36, 0.12)
    smoothedWaveform = smoothValue(smoothedWaveform, waveform, 0.42, 0.1)
    const energy = clamp01(smoothedLow * 0.46 + smoothedMid * 0.36 + smoothedHigh * 0.18)
    smoothedEnergy = smoothValue(smoothedEnergy, energy, 0.34, 0.08)

    beatAverage = MathUtils.lerp(beatAverage, smoothedLow, 0.026)
    const isBeat = isLive
      && smoothedLow > Math.max(0.34, beatAverage * 1.28)
      && now - lastBeat > 185

    if (isBeat) {
      if (lastBeat > 0) {
        const interval = now - lastBeat
        if (interval >= 300 && interval <= 1100) {
          beatIntervals.push(interval)
          if (beatIntervals.length > 10) beatIntervals.shift()
        }
      }
      lastBeat = now
      shock = 1
      burstEnergy = Math.max(burstEnergy, 0.58 + smoothedLow * 0.42)
      beatCount += 1
    }

    const bpmInterval = median(beatIntervals)
    const bpm = bpmInterval > 0 ? Math.round(MathUtils.clamp(60000 / bpmInterval, 55, 190)) : 0

    return {
      low: smoothedLow,
      mid: smoothedMid,
      high: smoothedHigh,
      energy: smoothedEnergy,
      waveform: smoothedWaveform,
      beat: isBeat,
      bpm,
    }
  }

  const setParticleTarget = (
    particle: Particle,
    index: number,
    time: number,
    frame: AudioFrame,
  ) => {
    const mode = VISUALIZER_MODES[modeIndex]
    const count = Math.max(1, particles.length)
    const normalizedIndex = index / count

    if (mode === 'ORBIT') {
      const angle = particle.phase + time * (0.18 + particle.seed * 0.13)
      const radius = 1.45 + particle.layer * 0.32 + frame.low * 0.78
      target.set(
        Math.cos(angle) * radius,
        Math.sin(angle * (1 + (particle.layer % 2) * 0.5)) * (0.7 + frame.mid * 0.44),
        Math.sin(angle * 2 + particle.seed * 4) * (0.55 + particle.layer * 0.11),
      )
    } else if (mode === 'TUNNEL') {
      const travel = (particle.seed + time * (0.085 + frame.low * 0.08)) % 1
      const angle = particle.phase + time * 0.14
      const radius = 0.18 + travel * (2.2 + frame.mid * 0.55)
      target.set(
        Math.cos(angle) * radius,
        Math.sin(angle) * radius * 0.7,
        -4.3 + travel * 7.2,
      )
    } else if (mode === 'WAVE') {
      const columns = Math.max(12, Math.floor(Math.sqrt(count * 1.65)))
      const rows = Math.ceil(count / columns)
      const column = index % columns
      const row = Math.floor(index / columns)
      const x = (column / Math.max(1, columns - 1) - 0.5) * 6.4
      const z = (row / Math.max(1, rows - 1) - 0.5) * 5.5
      const wave = Math.sin(x * 1.65 + time * 1.15 + particle.phase) * (0.14 + frame.mid * 0.48)
        + Math.cos(z * 1.25 - time * 0.72) * (0.09 + frame.high * 0.24)
      target.set(x, wave - 0.48 + z * 0.16, z)
    } else {
      const branch = index % 2 === 0 ? 1 : -1
      const y = (normalizedIndex - 0.5) * 5.5
      const angle = normalizedIndex * Math.PI * 13 + time * 0.62 + branch * Math.PI
      const radius = 0.62 + frame.mid * 0.46 + (particle.layer % 3) * 0.08
      target.set(
        Math.cos(angle) * radius * branch,
        y,
        Math.sin(angle) * (0.75 + frame.high * 0.42),
      )
    }

    const radialScale = 1 + shock * (0.08 + particle.seed * 0.12) + burstEnergy * 0.12
    target.multiplyScalar(radialScale)

    if (pointerInside) {
      const parallax = 0.08 + particle.seed * 0.09
      target.x += easedPointer.x * parallax * (1 + frame.mid)
      target.y += easedPointer.y * parallax * (1 + frame.high)
    }

    if (pointerDown) {
      const attraction = 0.13 + frame.energy * 0.16
      target.lerp(pointerWorld, attraction * (0.45 + particle.seed * 0.55))
    }
  }

  const drawAsciiGrid = (time: number, frame: AudioFrame) => {
    context.save()
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = "8px 'Courier New', monospace"
    context.fillStyle = BRAND_BLUE
    context.globalAlpha = 0.32 + frame.energy * 0.18

    for (let z = -3.5; z <= 3.5; z += 0.7) {
      for (let x = -3.5; x <= 3.5; x += 0.7) {
        const y = -2.2 + Math.sin(x * 1.7 + z + time * 0.3) * frame.low * 0.06
        const screen = project(target.set(x, y, z))
        if (screen.visible && screen.x > 0 && screen.x < width && screen.y > 0 && screen.y < height) {
          context.fillText((Math.round((x + z) * 10) & 1) === 0 ? '.' : '+', screen.x, screen.y)
        }
      }
    }
    context.restore()
  }

  const drawWaveformHalo = (frame: AudioFrame, time: number) => {
    const analyser = getAnalyser()
    const hasWaveform = getIsLive() && analyser && waveformData.length > 0
    const points = reducedMotion ? 32 : 56
    const radius = Math.min(width, height) * (0.13 + frame.low * 0.018)
    const centerX = width * (0.5 + easedPointer.x * 0.018)
    const centerY = height * (0.49 + easedPointer.y * 0.018)

    context.save()
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    for (let index = 0; index < points; index += 1) {
      const angle = (index / points) * Math.PI * 2 + time * 0.04
      const waveIndex = hasWaveform
        ? Math.floor((index / points) * waveformData.length)
        : 0
      const wave = hasWaveform
        ? ((waveformData[waveIndex] - 128) / 128) * 22
        : Math.sin(angle * 4 + time) * 2
      const localRadius = radius + wave * (0.4 + frame.waveform)
      const x = centerX + Math.cos(angle) * localRadius
      const y = centerY + Math.sin(angle) * localRadius * 0.56
      const bright = index % 7 === 0 || frame.high > 0.72
      context.fillStyle = bright ? WHITE : BRAND_BLUE
      context.globalAlpha = bright ? 0.62 : 0.34
      context.font = `${bright ? 10 : 8}px 'Courier New', monospace`
      context.fillText(bright ? '+' : '.', x, y)
    }
    context.restore()
  }

  const drawParticles = (time: number, delta: number, frame: AudioFrame) => {
    easedPointer.x = MathUtils.lerp(easedPointer.x, pointer.x, 0.055)
    easedPointer.y = MathUtils.lerp(easedPointer.y, pointer.y, 0.055)
    camera.position.set(easedPointer.x * 0.48, easedPointer.y * 0.28, 6.25)
    camera.lookAt(origin)
    camera.updateMatrixWorld()

    pointerWorld.set(easedPointer.x, easedPointer.y, 0.15).unproject(camera)
    const rayDirection = pointerWorld.sub(camera.position).normalize()
    const distance = -camera.position.z / Math.min(-0.001, rayDirection.z)
    pointerWorld.copy(camera.position).add(rayDirection.multiplyScalar(distance))

    context.save()
    context.textAlign = 'center'
    context.textBaseline = 'middle'

    particles.forEach((particle, index) => {
      setParticleTarget(particle, index, time, frame)
      const spring = (0.028 + frame.energy * 0.018) * Math.min(1.8, delta * 60)
      particle.velocity.addScaledVector(target.sub(particle.position), spring)
      particle.velocity.multiplyScalar(Math.pow(0.84, delta * 60))
      particle.position.addScaledVector(particle.velocity, Math.min(1.7, delta * 60))

      const screen = project(particle.position)
      if (!screen.visible || screen.x < -20 || screen.x > width + 20 || screen.y < -20 || screen.y > height + 20) {
        return
      }

      const depth = clamp01((particle.position.z + 4.5) / 8)
      const brilliance = clamp01(frame.high * 0.72 + frame.energy * 0.3 + particle.seed * 0.2)
      const glyphOffset = Math.floor(brilliance * (GLYPHS.length - 1))
      const glyph = GLYPHS[(particle.glyph + glyphOffset) % GLYPHS.length]
      const fontSize = depth > 0.72 ? 17 : depth > 0.45 ? 14 : depth > 0.2 ? 12 : 10
      const white = brilliance > 0.58
        || (depth > 0.63 && particle.seed > 0.82)
        || (frame.beat && particle.seed > 0.52)
      context.font = `${fontSize}px 'Courier New', monospace`
      context.fillStyle = white ? WHITE : BRAND_BLUE
      context.globalAlpha = clamp01(0.38 + depth * 0.48 + brilliance * 0.35)
      context.fillText(glyph, screen.x, screen.y)

      if (depth > 0.62 && frame.energy > 0.3) {
        context.globalAlpha *= 0.26
        context.fillText('.', screen.x - particle.velocity.x * 11, screen.y + particle.velocity.y * 8)
      }
    })
    context.restore()
  }

  const drawShockwave = () => {
    if (shock <= 0.02 && burstEnergy <= 0.02) return
    const amount = Math.max(shock, burstEnergy)
    const count = reducedMotion ? 26 : 44
    const radius = Math.min(width, height) * (0.08 + (1 - amount) * 0.34)
    context.save()
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = "10px 'Courier New', monospace"
    context.fillStyle = amount > 0.64 ? WHITE : BRAND_BLUE
    context.globalAlpha = amount * 0.6
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2
      context.fillText(index % 5 === 0 ? '*' : '+', width / 2 + Math.cos(angle) * radius, height / 2 + Math.sin(angle) * radius * 0.55)
    }
    context.restore()
  }

  const maybeChangeMode = (now: number, frame: AudioFrame) => {
    const manualLock = now - lastManualMode < 12000
    const beatSwitch = frame.beat && beatCount > 0 && beatCount % 16 === 0
    const timedSwitch = now - lastAutoMode > 15000
    if (!manualLock && (beatSwitch || timedSwitch)) {
      modeIndex = (modeIndex + 1) % VISUALIZER_MODES.length
      lastAutoMode = now
      shock = 1
    }
  }

  const paint = (now: number) => {
    if (destroyed) return
    frameRequest = window.requestAnimationFrame(paint)
    if (document.hidden) return

    const targetInterval = reducedMotion ? 50 : 1000 / 30
    if (now - lastPaint < targetInterval) return
    const delta = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000))
    lastFrame = now
    lastPaint = now
    const frame = analyse(now)
    maybeChangeMode(now, frame)

    context.fillStyle = getIsLive() ? 'rgba(0, 0, 0, 0.74)' : 'rgba(0, 0, 0, 0.9)'
    context.fillRect(0, 0, width, height)
    const time = now * 0.001
    drawAsciiGrid(time, frame)
    drawWaveformHalo(frame, time)
    drawParticles(time, delta, frame)
    drawShockwave()

    shock *= 0.88
    burstEnergy *= 0.91
    frameCounter += 1
    if (now - fpsWindowStart >= 1000) {
      fps = Math.round((frameCounter * 1000) / (now - fpsWindowStart))
      frameCounter = 0
      fpsWindowStart = now
    }

    if (onTelemetry && now - lastTelemetry > 180) {
      lastTelemetry = now
      onTelemetry({
        mode: VISUALIZER_MODES[modeIndex],
        low: frame.low,
        mid: frame.mid,
        high: frame.high,
        energy: frame.energy,
        bpm: frame.bpm,
        fps,
        live: getIsLive(),
      })
    }
  }

  const updatePointer = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    pointer.x = MathUtils.clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1)
    pointer.y = MathUtils.clamp(-(((event.clientY - rect.top) / rect.height) * 2 - 1), -1, 1)
    pointerInside = true
  }

  const onPointerEnter = (event: PointerEvent) => updatePointer(event)
  const onPointerMove = (event: PointerEvent) => updatePointer(event)
  const onPointerLeave = () => {
    pointerInside = false
    pointerDown = false
    pointer.x = 0
    pointer.y = 0
  }
  const onPointerDown = (event: PointerEvent) => {
    updatePointer(event)
    pointerDown = true
    canvas.setPointerCapture?.(event.pointerId)
    burstEnergy = 0.8
  }
  const onPointerUp = (event: PointerEvent) => {
    pointerDown = false
    shock = 1
    burstEnergy = 1
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  }

  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  canvas.addEventListener('pointerenter', onPointerEnter)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  resize()
  frameRequest = window.requestAnimationFrame(paint)

  return {
    setMode(mode) {
      const nextIndex = VISUALIZER_MODES.indexOf(mode)
      if (nextIndex < 0 || nextIndex === modeIndex) return
      modeIndex = nextIndex
      lastManualMode = performance.now()
      shock = 1
      burstEnergy = 0.72
    },
    burst() {
      shock = 1
      burstEnergy = 1
    },
    destroy() {
      destroyed = true
      window.cancelAnimationFrame(frameRequest)
      resizeObserver.disconnect()
      canvas.removeEventListener('pointerenter', onPointerEnter)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
    },
  }
}
