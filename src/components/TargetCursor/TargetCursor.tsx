import { useCallback, useEffect, useMemo, useRef } from 'react'
import { gsap } from 'gsap'
import './TargetCursor.css'

type CornerPosition = {
  x: number
  y: number
}

type TargetCursorProps = {
  targetSelector?: string
  spinDuration?: number
  hideDefaultCursor?: boolean
  hoverDuration?: number
  parallaxOn?: boolean
  targetStrength?: number
  cursorColor?: string
  cursorColorOnTarget?: string
}

const getContainingBlock = (element: HTMLElement | null) => {
  let node = element?.parentElement ?? null

  while (node && node !== document.documentElement) {
    const style = getComputedStyle(node)

    if (
      style.transform !== 'none' ||
      style.perspective !== 'none' ||
      style.filter !== 'none' ||
      style.willChange.includes('transform') ||
      style.willChange.includes('perspective') ||
      style.willChange.includes('filter') ||
      /paint|layout|strict|content/.test(style.contain)
    ) {
      return node
    }

    node = node.parentElement
  }

  return null
}

const getContainingBlockOffset = (block: HTMLElement | null) => {
  if (!block) {
    return { x: 0, y: 0 }
  }

  const rect = block.getBoundingClientRect()
  return { x: rect.left + block.clientLeft, y: rect.top + block.clientTop }
}

function isMobileDevice() {
  const hasTouchScreen = 'ontouchstart' in window || navigator.maxTouchPoints > 0
  const isSmallScreen = window.innerWidth <= 768
  const userAgent = navigator.userAgent || navigator.vendor
  const mobileRegex = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini/i
  const isMobileUserAgent = mobileRegex.test(userAgent.toLowerCase())

  return (hasTouchScreen && isSmallScreen) || isMobileUserAgent
}

export default function TargetCursor({
  targetSelector = '.cursor-target',
  spinDuration = 2,
  hideDefaultCursor = true,
  hoverDuration = 0.2,
  parallaxOn = true,
  targetStrength = 1,
  cursorColor = '#ffffff',
  cursorColorOnTarget,
}: TargetCursorProps) {
  const cursorRef = useRef<HTMLDivElement | null>(null)
  const dotRef = useRef<HTMLDivElement | null>(null)
  const cornersRef = useRef<NodeListOf<HTMLDivElement> | null>(null)
  const spinTl = useRef<gsap.core.Timeline | null>(null)
  const containingBlockRef = useRef<HTMLElement | null>(null)
  const targetCornerPositionsRef = useRef<CornerPosition[] | null>(null)
  const tickerFnRef = useRef<(() => void) | null>(null)
  const activeStrengthRef = useRef({ current: 0 })

  const isMobile = useMemo(() => isMobileDevice(), [])
  const boundedTargetStrength = useMemo(
    () => Math.min(Math.max(targetStrength, 0.2), 1),
    [targetStrength],
  )
  const constants = useMemo(
    () => ({
      borderWidth: 3,
      cornerSize: 12,
    }),
    [],
  )

  const moveCursor = useCallback((x: number, y: number) => {
    if (!cursorRef.current) {
      return
    }

    const { x: offsetX, y: offsetY } = getContainingBlockOffset(
      containingBlockRef.current,
    )

    gsap.to(cursorRef.current, {
      x: x - offsetX,
      y: y - offsetY,
      duration: 0.1,
      ease: 'power3.out',
    })
  }, [])

  useEffect(() => {
    if (isMobile || !cursorRef.current) {
      return
    }

    const cursor = cursorRef.current
    const originalBodyCursor = document.body.style.cursor
    const originalDocumentCursor = document.documentElement.style.cursor

    if (hideDefaultCursor) {
      document.body.style.cursor = 'none'
      document.documentElement.style.cursor = 'none'
    }

    cornersRef.current = cursor.querySelectorAll('.target-cursor-corner')
    containingBlockRef.current = getContainingBlock(cursor)

    const activeStrength = activeStrengthRef.current
    const getOffset = () => getContainingBlockOffset(containingBlockRef.current)
    let activeTarget: HTMLElement | null = null
    let currentLeaveHandler: (() => void) | null = null
    let resumeTimeout = 0

    const cleanupTarget = (target: HTMLElement) => {
      if (currentLeaveHandler) {
        target.removeEventListener('mouseleave', currentLeaveHandler)
      }

      currentLeaveHandler = null
    }

    const initialOffset = getOffset()
    gsap.set(cursor, {
      xPercent: -50,
      yPercent: -50,
      x: window.innerWidth / 2 - initialOffset.x,
      y: window.innerHeight / 2 - initialOffset.y,
    })

    const createSpinTimeline = () => {
      if (spinTl.current) {
        spinTl.current.kill()
      }

      spinTl.current = gsap
        .timeline({ repeat: -1 })
        .to(cursor, { rotation: '+=360', duration: spinDuration, ease: 'none' })
    }

    createSpinTimeline()

    const tickerFn = () => {
      if (
        !targetCornerPositionsRef.current ||
        !cursorRef.current ||
        !cornersRef.current
      ) {
        return
      }

      const strength = activeStrength.current

      if (strength === 0) {
        return
      }

      const cursorX = Number(gsap.getProperty(cursorRef.current, 'x'))
      const cursorY = Number(gsap.getProperty(cursorRef.current, 'y'))
      const corners = Array.from(cornersRef.current)

      corners.forEach((corner, index) => {
        const currentX = Number(gsap.getProperty(corner, 'x'))
        const currentY = Number(gsap.getProperty(corner, 'y'))
        const targetX = targetCornerPositionsRef.current?.[index].x ?? 0
        const targetY = targetCornerPositionsRef.current?.[index].y ?? 0
        const finalX =
          currentX + ((targetX - cursorX) * boundedTargetStrength - currentX) * strength
        const finalY =
          currentY + ((targetY - cursorY) * boundedTargetStrength - currentY) * strength
        const duration = strength >= 0.99 ? (parallaxOn ? 0.2 : 0) : 0.05

        gsap.to(corner, {
          x: finalX,
          y: finalY,
          duration,
          ease: duration === 0 ? 'none' : 'power1.out',
          overwrite: 'auto',
        })
      })
    }

    tickerFnRef.current = tickerFn

    const moveHandler = (event: MouseEvent) => moveCursor(event.clientX, event.clientY)
    window.addEventListener('mousemove', moveHandler)

    const scrollHandler = () => {
      if (!activeTarget || !cursorRef.current) {
        return
      }

      const { x: offsetX, y: offsetY } = getOffset()
      const mouseX = Number(gsap.getProperty(cursorRef.current, 'x')) + offsetX
      const mouseY = Number(gsap.getProperty(cursorRef.current, 'y')) + offsetY
      const elementUnderMouse = document.elementFromPoint(mouseX, mouseY)
      const isStillOverTarget =
        elementUnderMouse &&
        (elementUnderMouse === activeTarget ||
          elementUnderMouse.closest(targetSelector) === activeTarget)

      if (!isStillOverTarget && currentLeaveHandler) {
        currentLeaveHandler()
      }
    }

    window.addEventListener('scroll', scrollHandler, { passive: true })

    const mouseDownHandler = () => {
      if (!dotRef.current) {
        return
      }

      gsap.to(dotRef.current, { scale: 0.7, duration: 0.3 })
      gsap.to(cursor, { scale: 0.9, duration: 0.2 })
    }

    const mouseUpHandler = () => {
      if (!dotRef.current) {
        return
      }

      gsap.to(dotRef.current, { scale: 1, duration: 0.3 })
      gsap.to(cursor, { scale: 1, duration: 0.2 })
    }

    window.addEventListener('mousedown', mouseDownHandler)
    window.addEventListener('mouseup', mouseUpHandler)

    const enterHandler = (event: MouseEvent) => {
      const directTarget = event.target

      if (!(directTarget instanceof HTMLElement)) {
        return
      }

      const allTargets: HTMLElement[] = []
      let current: HTMLElement | null = directTarget

      while (current && current !== document.body) {
        if (current.matches(targetSelector)) {
          allTargets.push(current)
        }

        current = current.parentElement
      }

      const target = allTargets[0] ?? null

      if (!target || !cursorRef.current || !cornersRef.current) {
        return
      }

      if (activeTarget === target) {
        return
      }

      if (activeTarget) {
        cleanupTarget(activeTarget)
      }

      if (resumeTimeout) {
        clearTimeout(resumeTimeout)
        resumeTimeout = 0
      }

      activeTarget = target
      const corners = Array.from(cornersRef.current)
      corners.forEach((corner) => gsap.killTweensOf(corner, 'x,y'))

      gsap.killTweensOf(cursorRef.current, 'rotation')
      spinTl.current?.pause()
      gsap.set(cursorRef.current, { rotation: 0 })

      if (cursorColorOnTarget) {
        gsap.to(corners, {
          borderColor: cursorColorOnTarget,
          duration: 0.15,
          ease: 'power2.out',
        })

        if (dotRef.current) {
          gsap.to(dotRef.current, {
            backgroundColor: cursorColorOnTarget,
            duration: 0.15,
            ease: 'power2.out',
          })
        }
      }

      const rect = target.getBoundingClientRect()
      const { borderWidth, cornerSize } = constants
      const { x: offsetX, y: offsetY } = getOffset()
      const cursorX = Number(gsap.getProperty(cursorRef.current, 'x'))
      const cursorY = Number(gsap.getProperty(cursorRef.current, 'y'))

      targetCornerPositionsRef.current = [
        { x: rect.left - borderWidth - offsetX, y: rect.top - borderWidth - offsetY },
        {
          x: rect.right + borderWidth - cornerSize - offsetX,
          y: rect.top - borderWidth - offsetY,
        },
        {
          x: rect.right + borderWidth - cornerSize - offsetX,
          y: rect.bottom + borderWidth - cornerSize - offsetY,
        },
        {
          x: rect.left - borderWidth - offsetX,
          y: rect.bottom + borderWidth - cornerSize - offsetY,
        },
      ]

      gsap.ticker.add(tickerFn)

      gsap.to(activeStrength, {
        current: 1,
        duration: hoverDuration,
        ease: 'power2.out',
      })

      corners.forEach((corner, index) => {
        gsap.to(corner, {
          x:
            ((targetCornerPositionsRef.current?.[index].x ?? 0) - cursorX) *
            boundedTargetStrength,
          y:
            ((targetCornerPositionsRef.current?.[index].y ?? 0) - cursorY) *
            boundedTargetStrength,
          duration: 0.2,
          ease: 'power2.out',
        })
      })

      const leaveHandler = () => {
        gsap.ticker.remove(tickerFn)
        targetCornerPositionsRef.current = null
        gsap.set(activeStrength, { current: 0, overwrite: true })
        activeTarget = null

        if (cursorColorOnTarget && cornersRef.current) {
          gsap.to(Array.from(cornersRef.current), {
            borderColor: cursorColor,
            duration: 0.15,
            ease: 'power2.out',
          })

          if (dotRef.current) {
            gsap.to(dotRef.current, {
              backgroundColor: cursorColor,
              duration: 0.15,
              ease: 'power2.out',
            })
          }
        }

        if (cornersRef.current) {
          const resetCorners = Array.from(cornersRef.current)
          gsap.killTweensOf(resetCorners, 'x,y')
          const { cornerSize } = constants
          const positions = [
            { x: -cornerSize * 1.5, y: -cornerSize * 1.5 },
            { x: cornerSize * 0.5, y: -cornerSize * 1.5 },
            { x: cornerSize * 0.5, y: cornerSize * 0.5 },
            { x: -cornerSize * 1.5, y: cornerSize * 0.5 },
          ]
          const timeline = gsap.timeline()

          resetCorners.forEach((corner, index) => {
            timeline.to(
              corner,
              {
                x: positions[index].x,
                y: positions[index].y,
                duration: 0.3,
                ease: 'power3.out',
              },
              0,
            )
          })
        }

        resumeTimeout = window.setTimeout(() => {
          if (!activeTarget && cursorRef.current && spinTl.current) {
            const currentRotation = Number(
              gsap.getProperty(cursorRef.current, 'rotation'),
            )
            const normalizedRotation = currentRotation % 360
            spinTl.current.kill()
            spinTl.current = gsap
              .timeline({ repeat: -1 })
              .to(cursorRef.current, {
                rotation: '+=360',
                duration: spinDuration,
                ease: 'none',
              })

            gsap.to(cursorRef.current, {
              rotation: normalizedRotation + 360,
              duration: spinDuration * (1 - normalizedRotation / 360),
              ease: 'none',
              onComplete: () => {
                spinTl.current?.restart()
              },
            })
          }

          resumeTimeout = 0
        }, 50)

        cleanupTarget(target)
      }

      currentLeaveHandler = leaveHandler
      target.addEventListener('mouseleave', leaveHandler)
    }

    window.addEventListener('mouseover', enterHandler, { passive: true })

    const resizeHandler = () => {
      containingBlockRef.current = getContainingBlock(cursor)
    }

    window.addEventListener('resize', resizeHandler)

    return () => {
      if (tickerFnRef.current) {
        gsap.ticker.remove(tickerFnRef.current)
      }

      window.removeEventListener('mousemove', moveHandler)
      window.removeEventListener('mouseover', enterHandler)
      window.removeEventListener('scroll', scrollHandler)
      window.removeEventListener('resize', resizeHandler)
      window.removeEventListener('mousedown', mouseDownHandler)
      window.removeEventListener('mouseup', mouseUpHandler)

      if (activeTarget) {
        cleanupTarget(activeTarget)
      }

      if (resumeTimeout) {
        clearTimeout(resumeTimeout)
      }

      spinTl.current?.kill()
      document.body.style.cursor = originalBodyCursor
      document.documentElement.style.cursor = originalDocumentCursor
      targetCornerPositionsRef.current = null
      activeStrength.current = 0
    }
  }, [
    constants,
    boundedTargetStrength,
    cursorColor,
    cursorColorOnTarget,
    hideDefaultCursor,
    hoverDuration,
    isMobile,
    moveCursor,
    parallaxOn,
    spinDuration,
    targetSelector,
  ])

  useEffect(() => {
    if (isMobile || !cursorRef.current || !spinTl.current) {
      return
    }

    if (spinTl.current.isActive()) {
      spinTl.current.kill()
      spinTl.current = gsap
        .timeline({ repeat: -1 })
        .to(cursorRef.current, {
          rotation: '+=360',
          duration: spinDuration,
          ease: 'none',
        })
    }
  }, [isMobile, spinDuration])

  if (isMobile) {
    return null
  }

  return (
    <div ref={cursorRef} className="target-cursor-wrapper" aria-hidden="true">
      <div
        ref={dotRef}
        className="target-cursor-dot"
        style={{ backgroundColor: cursorColor }}
      />
      <div className="target-cursor-corner corner-tl" style={{ borderColor: cursorColor }} />
      <div className="target-cursor-corner corner-tr" style={{ borderColor: cursorColor }} />
      <div className="target-cursor-corner corner-br" style={{ borderColor: cursorColor }} />
      <div className="target-cursor-corner corner-bl" style={{ borderColor: cursorColor }} />
    </div>
  )
}
