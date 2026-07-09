import { useEffect, useRef, useState, type CSSProperties } from 'react'
import TargetCursor from '../TargetCursor/TargetCursor'
import './CursorEffects.css'

type BurstParticle = {
  id: number
  x: number
  y: number
  dx: number
  dy: number
  size: number
}

type BurstStyle = CSSProperties & {
  '--burst-x': string
  '--burst-y': string
  '--burst-dx': string
  '--burst-dy': string
  '--burst-size': string
}

export default function CursorEffects() {
  const [particles, setParticles] = useState<BurstParticle[]>([])
  const idRef = useRef(0)
  const lastBurstAtRef = useRef(0)
  const timeoutsRef = useRef<number[]>([])

  useEffect(() => {
    const finePointer = window.matchMedia('(pointer: fine)')

    if (!finePointer.matches) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.button !== 0) {
        return
      }

      const now = performance.now()

      if (now - lastBurstAtRef.current < 80) {
        return
      }

      lastBurstAtRef.current = now

      const maxParticles = 42
      const particleCount = 7
      const nextParticles = Array.from({ length: particleCount }, (_, index) => {
        const angle = (Math.PI * 2 * index) / particleCount + Math.random() * 0.3
        const distance = 22 + Math.random() * 30

        return {
          id: idRef.current++,
          x: event.clientX,
          y: event.clientY,
          dx: Math.cos(angle) * distance,
          dy: Math.sin(angle) * distance,
          size: 4 + Math.random() * 4,
        }
      })

      setParticles((current) => [...current, ...nextParticles].slice(-maxParticles))

      const cleanupTimeout = window.setTimeout(() => {
        const ids = new Set(nextParticles.map((particle) => particle.id))
        setParticles((current) =>
          current.filter((particle) => !ids.has(particle.id)),
        )
      }, 640)

      timeoutsRef.current.push(cleanupTimeout)
    }

    window.addEventListener('pointerdown', handlePointerDown, { passive: true })

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      timeoutsRef.current.forEach((timeout) => clearTimeout(timeout))
      timeoutsRef.current = []
    }
  }, [])

  return (
    <>
      <TargetCursor
        spinDuration={3.8}
        hideDefaultCursor
        parallaxOn={false}
        targetSelector=".cursor-target"
        cursorColor="#ffffff"
        cursorColorOnTarget="#002FA7"
      />

      {particles.map((particle) => {
        const style: BurstStyle = {
          '--burst-x': `${particle.x}px`,
          '--burst-y': `${particle.y}px`,
          '--burst-dx': `${particle.dx}px`,
          '--burst-dy': `${particle.dy}px`,
          '--burst-size': `${particle.size}px`,
        }

        return (
          <span
            aria-hidden="true"
            className="cursor-burst-particle"
            key={particle.id}
            style={style}
          />
        )
      })}
    </>
  )
}
