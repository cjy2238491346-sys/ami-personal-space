import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type CSSProperties,
} from 'react'
import './Lanyard.css'

type Vector3Tuple = [number, number, number]

type LanyardProps = {
  position?: Vector3Tuple
  gravity?: Vector3Tuple
  fov?: number
  transparent?: boolean
}

type StageSize = {
  width: number
  height: number
}

type BadgePosition = {
  x: number
  y: number
}

type DragState = {
  pointerId: number
  offsetX: number
  offsetY: number
}

type LanyardStyle = CSSProperties & {
  '--lanyard-avatar-url': string
}

const initialStage: StageSize = { width: 1000, height: 700 }
const initialPosition: BadgePosition = { x: 580, y: 410 }

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

export default function Lanyard({ position, gravity, fov, transparent }: LanyardProps) {
  void position
  void gravity
  void fov
  void transparent

  const stageRef = useRef<HTMLDivElement | null>(null)
  const measuredRef = useRef(false)
  const dragRef = useRef<DragState | null>(null)
  const [stage, setStage] = useState<StageSize>(initialStage)
  const [badge, setBadge] = useState<BadgePosition>(initialPosition)
  const [cursorOffset, setCursorOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const stageElement = stageRef.current

    if (!stageElement) {
      return undefined
    }

    const updateStage = () => {
      const rect = stageElement.getBoundingClientRect()
      const nextStage = {
        width: Math.max(320, rect.width),
        height: Math.max(420, rect.height),
      }

      setStage(nextStage)
      setBadge((current) => {
        const fallback = {
          x: nextStage.width * 0.56,
          y: nextStage.height * 0.58,
        }

        const nextPosition = measuredRef.current ? current : fallback
        measuredRef.current = true

        return {
          x: clamp(nextPosition.x, nextStage.width * 0.18, nextStage.width * 0.82),
          y: clamp(nextPosition.y, nextStage.height * 0.34, nextStage.height * 0.78),
        }
      })
    }

    updateStage()

    const observer = new ResizeObserver(updateStage)
    observer.observe(stageElement)

    return () => observer.disconnect()
  }, [])

  const bandPaths = useMemo(() => {
    const anchorX = stage.width / 2
    const anchorY = -34
    const badgeWidth = clamp(stage.width * 0.27, 260, 390)
    const badgeHeight = badgeWidth / 0.72
    const visualBadgeX = badge.x + cursorOffset.x
    const visualBadgeY = badge.y + cursorOffset.y
    const connectorY = visualBadgeY - badgeHeight * 0.42
    const connectorHalfWidth = badgeWidth * 0.09
    const controlY = stage.height * 0.16
    const sway = (visualBadgeX - anchorX) * 0.18

    return {
      left: `M ${anchorX - 42} ${anchorY} C ${anchorX - 82} ${controlY}, ${
        visualBadgeX - 126 - sway
      } ${connectorY - 88}, ${visualBadgeX - connectorHalfWidth} ${connectorY}`,
      right: `M ${anchorX + 42} ${anchorY} C ${anchorX + 82} ${controlY}, ${
        visualBadgeX + 126 - sway
      } ${connectorY - 88}, ${visualBadgeX + connectorHalfWidth} ${connectorY}`,
    }
  }, [badge.x, badge.y, cursorOffset.x, cursorOffset.y, stage.height, stage.width])

  const tilt = clamp(
    ((badge.x - stage.width / 2) / stage.width) * 24 + cursorOffset.x * 0.16,
    -14,
    14,
  )
  const badgeStyle = {
    left: `${badge.x}px`,
    top: `${badge.y}px`,
    transform: `translate(-50%, -50%) translate(${cursorOffset.x}px, ${cursorOffset.y}px) rotate(${tilt}deg)`,
  }
  const wrapperStyle: LanyardStyle = {
    '--lanyard-avatar-url': `url("${import.meta.env.BASE_URL}assets/avatar-original.jpg")`,
  }

  const moveBadge = useCallback(
    (clientX: number, clientY: number) => {
      const stageElement = stageRef.current
      const drag = dragRef.current

      if (!stageElement || !drag) {
        return
      }

      const rect = stageElement.getBoundingClientRect()
      const nextX = clientX - rect.left - drag.offsetX
      const nextY = clientY - rect.top - drag.offsetY

      setBadge({
        x: clamp(nextX, stage.width * 0.15, stage.width * 0.85),
        y: clamp(nextY, stage.height * 0.3, stage.height * 0.82),
      })
    },
    [stage.height, stage.width],
  )

  useEffect(() => {
    if (!dragging) {
      return undefined
    }

    const handleMouseMove = (event: globalThis.MouseEvent) => {
      moveBadge(event.clientX, event.clientY)
    }

    const handleMouseUp = () => {
      dragRef.current = null
      setDragging(false)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [dragging, moveBadge])

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    const stageElement = stageRef.current

    if (!stageElement) {
      return
    }

    const rect = stageElement.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left - badge.x,
      offsetY: event.clientY - rect.top - badge.y,
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) {
      return
    }

    moveBadge(event.clientX, event.clientY)
  }

  function handlePointerEnd(event: PointerEvent<HTMLButtonElement>) {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    setDragging(false)
  }

  function handleMouseDown(event: MouseEvent<HTMLButtonElement>) {
    const stageElement = stageRef.current

    if (!stageElement) {
      return
    }

    const rect = stageElement.getBoundingClientRect()
    dragRef.current = {
      pointerId: -1,
      offsetX: event.clientX - rect.left - badge.x,
      offsetY: event.clientY - rect.top - badge.y,
    }

    setDragging(true)
  }

  function handleStageMouseMove(event: MouseEvent<HTMLDivElement>) {
    if (dragging) {
      return
    }

    const stageElement = stageRef.current

    if (!stageElement) {
      return
    }

    const rect = stageElement.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width - 0.5
    const y = (event.clientY - rect.top) / rect.height - 0.5

    setCursorOffset({
      x: clamp(x * 28, -16, 16),
      y: clamp(y * 20, -12, 12),
    })
  }

  function handleStageMouseLeave() {
    setCursorOffset({ x: 0, y: 0 })
  }

  return (
    <div
      className="lanyard-wrapper"
      ref={stageRef}
      style={wrapperStyle}
      onMouseMove={handleStageMouseMove}
      onMouseLeave={handleStageMouseLeave}
    >
      <svg className="lanyard-band" viewBox={`0 0 ${stage.width} ${stage.height}`} aria-hidden="true">
        <path className="lanyard-band-shadow" d={bandPaths.left} />
        <path className="lanyard-band-shadow" d={bandPaths.right} />
        <path className="lanyard-band-blue" d={bandPaths.left} />
        <path className="lanyard-band-blue" d={bandPaths.right} />
        <path className="lanyard-band-white" d={bandPaths.left} />
        <path className="lanyard-band-white" d={bandPaths.right} />
      </svg>

      <button
        type="button"
        className={`lanyard-badge${dragging ? ' is-dragging' : ''}`}
        style={badgeStyle}
        aria-label="拖拽陈境阳的个人工牌"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onMouseDown={handleMouseDown}
        onDragStart={(event) => event.preventDefault()}
      >
        <span className="lanyard-hole" aria-hidden="true" />
          <span className="lanyard-card">
            <span className="lanyard-card-header">
            <span>个人工牌</span>
            <span>AI 运营</span>
          </span>
          <span className="lanyard-card-main">
            <span className="lanyard-avatar" aria-label="陈境阳像素粒子头像" role="img"></span>
            <span className="lanyard-name">陈境阳</span>
            <span className="lanyard-role">海外增长 / 产品运营</span>
            <span className="lanyard-tags">
              <span>内容增长</span>
              <span>搜索优化</span>
              <span>产品运营</span>
            </span>
          </span>
          <span className="lanyard-card-footer">beilinchenjingyang@163.com</span>
        </span>
      </button>
    </div>
  )
}
