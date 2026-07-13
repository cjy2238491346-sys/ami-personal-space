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
  if (typeof window === 'undefined') {
    return false
  }

  const hasTouchScreen = 'ontouchstart' in window || navigator.maxTouchPoints > 0
  const isSmallScreen = window.innerWidth <= 768
  const userAgent = navigator.userAgent || ''
  const mobileRegex = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini/i

  return (hasTouchScreen && isSmallScreen) || mobileRegex.test(userAgent.toLowerCase())
}

export default function TargetCursor({
  targetSelector = '.cursor-target',
  spinDuration = 2,
  hideDefaultCursor = true,
  hoverDuration = 0.2,
  parallaxOn = true,
  cursorColor = '#ffffff',
  cursorColorOnTarget,
}: TargetCursorProps) {
  const cursorRef = useRef<HTMLDivElement | null>(null)
  const cornersRef = useRef<NodeListOf<HTMLDivElement> | null>(null)
  const spinTl = useRef<gsap.core.Timeline | null>(null)
  const dotRef = useRef<HTMLDivElement | null>(null)
  const containingBlockRef = useRef<HTMLElement | null>(null)
  const targetCornerPositionsRef = useRef<CornerPosition[] | null>(null)
  const tickerFnRef = useRef<(() => void) | null>(null)
  const activeStrengthRef = useRef({ current: 0 })
  const offsetRef = useRef({ x: 0, y: 0 })
  const quickToXRef = useRef<((value: number) => void) | null>(null)
  const quickToYRef = useRef<((value: number) => void) | null>(null)

  const isMobile = useMemo(() => isMobileDevice(), [])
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

    const { x: offsetX, y: offsetY } = offsetRef.current
    const nextX = x - offsetX
    const nextY = y - offsetY

    if (quickToXRef.current && quickToYRef.current) {
      quickToXRef.current(nextX)
      quickToYRef.current(nextY)
      return
    }

    gsap.set(cursorRef.current, { x: nextX, y: nextY })
  }, [])

  useEffect(() => {
    if (isMobile || !cursorRef.current) {
      return undefined
    }

    const cursor = cursorRef.current
    const originalBodyCursor = document.body.style.cursor
    const originalDocumentCursor = document.documentElement.style.cursor
    const customCursorClassName = 'custom-cursor-enabled'

    if (hideDefaultCursor) {
      document.body.style.cursor = 'none'
      document.documentElement.style.cursor = 'none'
      document.documentElement.classList.add(customCursorClassName)
    }

    cornersRef.current = cursor.querySelectorAll('.target-cursor-corner')
    containingBlockRef.current = getContainingBlock(cursor)

    const activeStrength = activeStrengthRef.current
    const refreshOffset = () => {
      offsetRef.current = getContainingBlockOffset(containingBlockRef.current)
      return offsetRef.current
    }
    const getOffset = () => offsetRef.current
    let activeTarget: HTMLElement | null = null
    let currentLeaveHandler: (() => void) | null = null
    let resumeTimeout = 0

    quickToXRef.current = gsap.quickTo(cursor, 'x', {
      duration: 0.08,
      ease: 'power3.out',
    })
    quickToYRef.current = gsap.quickTo(cursor, 'y', {
      duration: 0.08,
      ease: 'power3.out',
    })

    const cleanupTarget = (target: HTMLElement) => {
      if (currentLeaveHandler) {
        target.removeEventListener('mouseleave', currentLeaveHandler)
      }

      currentLeaveHandler = null
    }

    const initialOffset = refreshOffset()
    gsap.set(cursor, {
      x: window.innerWidth / 2 - initialOffset.x,
      xPercent: -50,
      y: window.innerHeight / 2 - initialOffset.y,
      yPercent: -50,
    })

    const createSpinTimeline = () => {
      spinTl.current?.kill()
      spinTl.current = gsap
        .timeline({ repeat: -1 })
        .to(cursor, { duration: spinDuration, ease: 'none', rotation: '+=360' })
    }

    createSpinTimeline()

    const tickerFn = () => {
      if (!targetCornerPositionsRef.current || !cursorRef.current || !cornersRef.current) {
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
        const targetPosition = targetCornerPositionsRef.current?.[index]

        if (!targetPosition) {
          return
        }

        const targetX = targetPosition.x - cursorX
        const targetY = targetPosition.y - cursorY
        const finalX = currentX + (targetX - currentX) * strength
        const finalY = currentY + (targetY - currentY) * strength
        const duration = strength >= 0.99 ? (parallaxOn ? 0.2 : 0) : 0.05

        if (duration === 0) {
          gsap.set(corner, { x: finalX, y: finalY })
          return
        }

        gsap.to(corner, {
          duration,
          ease: 'power1.out',
          overwrite: 'auto',
          x: finalX,
          y: finalY,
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

      refreshOffset()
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

      gsap.to(dotRef.current, { duration: 0.3, overwrite: 'auto', scale: 0.7 })
      gsap.to(cursor, { duration: 0.2, overwrite: 'auto', scale: 0.9 })
    }

    const mouseUpHandler = () => {
      if (!dotRef.current) {
        return
      }

      gsap.to(dotRef.current, { duration: 0.3, overwrite: 'auto', scale: 1 })
      gsap.to(cursor, { duration: 0.2, overwrite: 'auto', scale: 1 })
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
        const targetPosition = targetCornerPositionsRef.current?.[index]

        if (!targetPosition) {
          return
        }

        gsap.to(corner, {
          duration: 0.2,
          ease: 'power2.out',
          x: targetPosition.x - cursorX,
          y: targetPosition.y - cursorY,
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
                duration: 0.3,
                ease: 'power3.out',
                x: positions[index].x,
                y: positions[index].y,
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
                duration: spinDuration,
                ease: 'none',
                rotation: '+=360',
              })

            gsap.to(cursorRef.current, {
              duration: spinDuration * (1 - normalizedRotation / 360),
              ease: 'none',
              onComplete: () => {
                spinTl.current?.restart()
              },
              rotation: normalizedRotation + 360,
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

    const detachedTargetObserver = new MutationObserver(() => {
      if (activeTarget && !activeTarget.isConnected && currentLeaveHandler) {
        currentLeaveHandler()
      }
    })

    detachedTargetObserver.observe(document.body, {
      childList: true,
      subtree: true,
    })

    const resizeHandler = () => {
      containingBlockRef.current = getContainingBlock(cursor)
      refreshOffset()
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
      detachedTargetObserver.disconnect()

      if (resumeTimeout) {
        clearTimeout(resumeTimeout)
      }

      if (activeTarget) {
        cleanupTarget(activeTarget)
      }

      spinTl.current?.kill()
      quickToXRef.current = null
      quickToYRef.current = null
      document.body.style.cursor = originalBodyCursor
      document.documentElement.style.cursor = originalDocumentCursor
      document.documentElement.classList.remove(customCursorClassName)
      targetCornerPositionsRef.current = null
      activeStrength.current = 0
    }
  }, [
    constants,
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
    if (isMobile || !cursorRef.current || !spinTl.current || !spinTl.current.isActive()) {
      return
    }

    spinTl.current.kill()
    spinTl.current = gsap
      .timeline({ repeat: -1 })
      .to(cursorRef.current, {
        duration: spinDuration,
        ease: 'none',
        rotation: '+=360',
      })
  }, [spinDuration, isMobile])

  if (isMobile) {
    return null
  }

  return (
    <div className="target-cursor-wrapper" ref={cursorRef}>
      <div
        className="target-cursor-dot"
        ref={dotRef}
        style={{ backgroundColor: cursorColor }}
      />
      <div className="target-cursor-corner corner-tl" style={{ borderColor: cursorColor }} />
      <div className="target-cursor-corner corner-tr" style={{ borderColor: cursorColor }} />
      <div className="target-cursor-corner corner-br" style={{ borderColor: cursorColor }} />
      <div className="target-cursor-corner corner-bl" style={{ borderColor: cursorColor }} />
    </div>
  )
}
