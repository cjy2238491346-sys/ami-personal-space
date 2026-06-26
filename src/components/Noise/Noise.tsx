import { useEffect, useRef } from 'react'
import './Noise.css'

type NoiseProps = {
  patternSize?: number
  patternScaleX?: number
  patternScaleY?: number
  patternRefreshInterval?: number
  patternAlpha?: number
}

export default function Noise({
  patternSize = 250,
  patternScaleX = 1,
  patternScaleY = 1,
  patternRefreshInterval = 2,
  patternAlpha = 15,
}: NoiseProps) {
  const grainRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = grainRef.current

    if (!canvas) {
      return
    }

    const context = canvas.getContext('2d', { alpha: true })

    if (!context) {
      return
    }

    let animationId = 0
    let lastDrawTime = 0
    const canvasSize = Math.max(128, Math.min(512, Math.round(patternSize * 2)))
    const refreshEveryMs = Math.max(50, patternRefreshInterval * (1000 / 24))

    const resize = () => {
      canvas.width = canvasSize
      canvas.height = canvasSize
      canvas.style.width = '100vw'
      canvas.style.height = '100vh'
      canvas.style.transform = `scale(${patternScaleX}, ${patternScaleY})`
      canvas.style.transformOrigin = 'center'
    }

    const imageData = context.createImageData(canvasSize, canvasSize)
    const { data } = imageData

    const drawGrain = () => {
      for (let index = 0; index < data.length; index += 4) {
        const value = Math.random() * 255
        data[index] = value
        data[index + 1] = value
        data[index + 2] = value
        data[index + 3] = patternAlpha
      }

      context.putImageData(imageData, 0, 0)
    }

    const loop = (time: number) => {
      if (time - lastDrawTime >= refreshEveryMs) {
        drawGrain()
        lastDrawTime = time
      }

      animationId = window.requestAnimationFrame(loop)
    }

    window.addEventListener('resize', resize)
    resize()
    drawGrain()
    animationId = window.requestAnimationFrame(loop)

    return () => {
      window.removeEventListener('resize', resize)
      window.cancelAnimationFrame(animationId)
    }
  }, [
    patternAlpha,
    patternRefreshInterval,
    patternScaleX,
    patternScaleY,
    patternSize,
  ])

  return (
    <canvas
      className="noise-overlay"
      ref={grainRef}
      style={{ imageRendering: 'pixelated' }}
    />
  )
}
