import { useEffect, useState } from 'react'
import { siteAudio, type SiteAudioScene, type UiSound } from '../../audio/siteAudio'
import './SiteAudioDirector.css'

function getInteractionSound(target: EventTarget | null): UiSound | null {
  if (!(target instanceof Element)) return null
  const control = target.closest('button, a, [role="button"]')
  if (!control) return null
  if (control.matches(':disabled, [aria-disabled="true"]')) return null
  if (control.matches('.desktop-icon, .tavern-phone')) return 'open'
  if (control.matches('.window-close')) return 'close'
  if (control.matches('.window-maximize')) return 'open'
  if (control.matches('.tavern-served-drink')) return 'drink'
  if (control.matches('button[type="submit"], .module-primary-link')) return 'send'
  return 'click'
}

export default function SiteAudioDirector({ scene }: { scene: SiteAudioScene }) {
  const [state, setState] = useState(siteAudio.getState)

  useEffect(() => siteAudio.subscribe(setState), [])

  useEffect(() => {
    siteAudio.setScene(scene)
  }, [scene])

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.site-audio-toggle')) return
      const sound = getInteractionSound(event.target)
      void siteAudio.unlock().then(() => {
        if (sound) siteAudio.playUi(sound)
      })
    }
    const handleKeyDown = () => void siteAudio.unlock()
    const handleVisibility = () => siteAudio.setSuspended(document.hidden)

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown, { capture: true })
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown, { capture: true })
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const soundEnabled = state.unlocked && !state.muted
  const label = soundEnabled ? '关闭网页声音' : '开启网页声音'

  return (
    <button
      className={`site-audio-toggle ${soundEnabled ? 'is-unlocked' : 'is-muted'}`}
      type="button"
      aria-label={label}
      aria-pressed={soundEnabled}
      title={label}
      onClick={() => void siteAudio.toggleMuted()}
    >
      <span className="site-audio-speaker" aria-hidden="true" />
      <span className="site-audio-meter" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <strong>SND</strong>
    </button>
  )
}
