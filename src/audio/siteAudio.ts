export type SiteAudioScene = 'desktop' | 'tavern' | 'computer'

export type UiSound =
  | 'click'
  | 'open'
  | 'close'
  | 'send'
  | 'drink'
  | 'pour'
  | 'shake'
  | 'serve'

type AudioState = {
  muted: boolean
  scene: SiteAudioScene
  unlocked: boolean
}

type ActiveTrack = {
  cancelled: boolean
  gain: GainNode
  source: AudioBufferSourceNode
}

const audioAsset = (name: string) => `${import.meta.env.BASE_URL}assets/audio/${name}`

const sceneTracks: Record<SiteAudioScene, string[]> = {
  desktop: [audioAsset('vintage-machine-rumble.mp3')],
  tavern: [
    audioAsset('jazz-blue-hour.mp3'),
    audioAsset('jazz-rain-window.mp3'),
    audioAsset('jazz-last-train.mp3'),
  ],
  computer: [audioAsset('future-roomtone.mp3')],
}

const sceneVolumes: Record<SiteAudioScene, number> = {
  desktop: 0.07,
  tavern: 0.22,
  computer: 0.09,
}

class SiteAudioEngine {
  private context: AudioContext | null = null
  private masterGain: GainNode | null = null
  private ambientBus: GainNode | null = null
  private sfxBus: GainNode | null = null
  private activeTrack: ActiveTrack | null = null
  private buffers = new Map<string, Promise<AudioBuffer>>()
  private listeners = new Set<(state: AudioState) => void>()
  private desiredScene: SiteAudioScene = 'desktop'
  private activeScene: SiteAudioScene | null = null
  private muted = false
  private unlocked = false
  private trackGeneration = 0
  private previousJazzIndex = -1
  private noiseBuffer: AudioBuffer | null = null
  private lastMechanicalTick = 0

  constructor() {
    try {
      this.muted = window.localStorage.getItem('ami-site-audio-muted-v1') === 'true'
    } catch {
      this.muted = false
    }
  }

  getState = (): AudioState => ({
    muted: this.muted,
    scene: this.desiredScene,
    unlocked: this.unlocked,
  })

  subscribe = (listener: (state: AudioState) => void) => {
    this.listeners.add(listener)
    listener(this.getState())
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit() {
    const state = this.getState()
    this.listeners.forEach((listener) => listener(state))
  }

  private ensureContext() {
    if (this.context || typeof window === 'undefined' || !window.AudioContext) return
    const context = new AudioContext({ latencyHint: 'interactive' })
    const masterGain = context.createGain()
    const ambientBus = context.createGain()
    const sfxBus = context.createGain()

    masterGain.gain.value = this.muted ? 0 : 1
    ambientBus.gain.value = 1
    sfxBus.gain.value = 1
    ambientBus.connect(masterGain)
    sfxBus.connect(masterGain)
    masterGain.connect(context.destination)

    this.context = context
    this.masterGain = masterGain
    this.ambientBus = ambientBus
    this.sfxBus = sfxBus
  }

  unlock = async () => {
    this.ensureContext()
    if (!this.context) return
    if (this.context.state !== 'running') await this.context.resume()
    if (!this.unlocked) {
      this.unlocked = true
      this.emit()
    }
    if (!this.activeTrack && !this.muted) void this.startScene(this.desiredScene)
  }

  setScene = (scene: SiteAudioScene) => {
    this.desiredScene = scene
    this.emit()
    if (this.unlocked && !this.muted) void this.startScene(scene)
  }

  setSuspended = (suspended: boolean) => {
    if (!this.context || !this.unlocked) return
    if (suspended && this.context.state === 'running') void this.context.suspend()
    if (!suspended && !this.muted && this.context.state === 'suspended') void this.context.resume()
  }

  toggleMuted = async () => {
    const wasUnlocked = this.unlocked
    await this.unlock()
    if (!wasUnlocked && !this.muted) {
      this.emit()
      return
    }
    this.muted = !this.muted
    try {
      window.localStorage.setItem('ami-site-audio-muted-v1', String(this.muted))
    } catch {
      // Private browsing can reject localStorage; sound still works for this visit.
    }

    if (this.context && this.masterGain) {
      const now = this.context.currentTime
      this.masterGain.gain.cancelScheduledValues(now)
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now)
      this.masterGain.gain.linearRampToValueAtTime(this.muted ? 0 : 1, now + 0.22)
    }

    if (!this.muted && !this.activeTrack) void this.startScene(this.desiredScene)
    this.emit()
  }

  private loadBuffer(url: string) {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const promise = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`Audio request failed: ${response.status}`)
        return response.arrayBuffer()
      })
      .then((bytes) => {
        if (!this.context) throw new Error('Audio context is unavailable')
        return this.context.decodeAudioData(bytes)
      })
    this.buffers.set(url, promise)
    return promise
  }

  private chooseTrack(scene: SiteAudioScene) {
    const tracks = sceneTracks[scene]
    if (scene !== 'tavern' || tracks.length < 2) return tracks[0]
    let nextIndex = Math.floor(Math.random() * tracks.length)
    if (nextIndex === this.previousJazzIndex) nextIndex = (nextIndex + 1) % tracks.length
    this.previousJazzIndex = nextIndex
    return tracks[nextIndex]
  }

  private startScene = async (scene: SiteAudioScene, forceNext = false) => {
    if (!this.context || !this.ambientBus || !this.unlocked || this.muted) return
    if (!forceNext && this.activeTrack && this.activeScene === scene) return
    const generation = ++this.trackGeneration
    const url = this.chooseTrack(scene)

    try {
      const buffer = await this.loadBuffer(url)
      if (generation !== this.trackGeneration || this.desiredScene !== scene || this.muted) return

      const context = this.context
      const gain = context.createGain()
      const source = context.createBufferSource()
      const previous = this.activeTrack
      const next: ActiveTrack = { cancelled: false, gain, source }
      const now = context.currentTime

      source.buffer = buffer
      source.loop = scene !== 'tavern'
      source.connect(gain)
      gain.connect(this.ambientBus)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(sceneVolumes[scene], now + 1.15)
      source.onended = () => {
        if (next.cancelled || this.activeTrack !== next || scene !== 'tavern') return
        this.activeTrack = null
        void this.startScene(scene, true)
      }
      source.start()
      this.activeTrack = next
      this.activeScene = scene

      if (previous) {
        previous.cancelled = true
        previous.gain.gain.cancelScheduledValues(now)
        previous.gain.gain.setValueAtTime(Math.max(0.0001, previous.gain.gain.value), now)
        previous.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9)
        window.setTimeout(() => {
          try {
            previous.source.stop()
          } catch {
            // The source may have reached its natural end during the crossfade.
          }
          previous.source.disconnect()
          previous.gain.disconnect()
        }, 980)
      }

      if (scene === 'tavern') {
        sceneTracks.tavern.forEach((track) => {
          if (track !== url) void this.loadBuffer(track).catch(() => undefined)
        })
      }
    } catch {
      // Sound is decorative. A failed file must never block the site.
    }
  }

  private tone(
    frequency: number,
    endFrequency: number,
    duration: number,
    level: number,
    type: OscillatorType = 'square',
    delay = 0,
  ) {
    if (!this.context || !this.sfxBus || this.muted || this.context.state !== 'running') return
    const now = this.context.currentTime + delay
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(level, now + Math.min(0.012, duration * 0.3))
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(gain)
    gain.connect(this.sfxBus)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  private getNoiseBuffer() {
    if (this.noiseBuffer || !this.context) return this.noiseBuffer
    const buffer = this.context.createBuffer(1, Math.round(this.context.sampleRate * 1.6), this.context.sampleRate)
    const channel = buffer.getChannelData(0)
    for (let index = 0; index < channel.length; index += 1) channel[index] = Math.random() * 2 - 1
    this.noiseBuffer = buffer
    return buffer
  }

  private noiseBurst(duration: number, frequency: number, level: number, delay = 0) {
    if (!this.context || !this.sfxBus || this.muted || this.context.state !== 'running') return
    const buffer = this.getNoiseBuffer()
    if (!buffer) return
    const now = this.context.currentTime + delay
    const source = this.context.createBufferSource()
    const filter = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    source.buffer = buffer
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 0.72
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(level, now + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.sfxBus)
    source.start(now, Math.random() * 0.5, Math.min(duration + 0.04, buffer.duration))
  }

  playUi = (sound: UiSound) => {
    if (!this.unlocked) return
    if (sound === 'click') this.tone(520, 360, 0.055, 0.038)
    if (sound === 'open') {
      this.tone(310, 420, 0.09, 0.038)
      this.tone(620, 760, 0.11, 0.026, 'square', 0.045)
    }
    if (sound === 'close') this.tone(540, 180, 0.13, 0.044)
    if (sound === 'send') {
      this.tone(680, 860, 0.07, 0.034)
      this.tone(980, 1180, 0.08, 0.026, 'sine', 0.055)
    }
    if (sound === 'drink') {
      this.tone(240, 150, 0.14, 0.032, 'sine')
      this.tone(360, 210, 0.12, 0.024, 'sine', 0.08)
    }
    if (sound === 'pour') {
      this.noiseBurst(0.72, 1_550, 0.052)
      this.tone(260, 120, 0.64, 0.018, 'sine')
    }
    if (sound === 'shake') {
      for (let index = 0; index < 8; index += 1) {
        this.noiseBurst(0.1, 1_900 + (index % 2) * 700, 0.048, index * 0.12)
      }
    }
    if (sound === 'serve') {
      this.tone(1_180, 1_260, 0.22, 0.03, 'sine')
      this.tone(1_760, 1_620, 0.28, 0.022, 'sine', 0.035)
    }
  }

  playMechanicalTick = () => {
    const now = performance.now()
    if (!this.unlocked || now - this.lastMechanicalTick < 44) return
    this.lastMechanicalTick = now
    const frequency = 560 + Math.random() * 260
    this.tone(frequency, frequency * 0.76, 0.035, 0.018, 'square')
    this.noiseBurst(0.026, 2_400 + Math.random() * 1_600, 0.012)
  }
}

export const siteAudio = new SiteAudioEngine()

export const playUiSound = (sound: UiSound) => siteAudio.playUi(sound)

export const playMechanicalTick = () => siteAudio.playMechanicalTick()
