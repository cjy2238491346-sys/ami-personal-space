import React, {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import gsap from 'gsap'
import './CardSwap.css'

type CardProps = React.HTMLAttributes<HTMLDivElement> & {
  customClass?: string
}

type Slot = {
  x: number
  y: number
  z: number
  zIndex: number
}

type CardSwapProps = {
  width?: number | string
  height?: number | string
  cardDistance?: number
  verticalDistance?: number
  delay?: number
  pauseOnHover?: boolean
  onCardClick?: (idx: number) => void
  skewAmount?: number
  easing?: 'linear' | 'elastic'
  children: ReactNode
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ customClass, className, ...rest }, ref) => (
    <div ref={ref} {...rest} className={`card ${customClass ?? ''} ${className ?? ''}`.trim()} />
  ),
)

Card.displayName = 'Card'

const makeSlot = (i: number, distX: number, distY: number, total: number): Slot => ({
  x: i * distX,
  y: -i * distY,
  z: -i * distX * 1.5,
  zIndex: total - i,
})

const placeNow = (el: HTMLDivElement | null, slot: Slot, skew: number) => {
  if (!el) {
    return
  }

  gsap.set(el, {
    x: slot.x,
    y: slot.y,
    z: slot.z,
    xPercent: -50,
    yPercent: -50,
    skewY: skew,
    transformOrigin: 'center center',
    zIndex: slot.zIndex,
    force3D: true,
  })
}

export default function CardSwap({
  width = 500,
  height = 400,
  cardDistance = 60,
  verticalDistance = 70,
  delay = 5000,
  pauseOnHover = false,
  onCardClick,
  skewAmount = 6,
  easing = 'elastic',
  children,
}: CardSwapProps) {
  const config = useMemo(
    () =>
      easing === 'elastic'
        ? {
            ease: 'elastic.out(0.6,0.9)',
            durDrop: 2,
            durMove: 2,
            durReturn: 2,
            promoteOverlap: 0.9,
            returnDelay: 0.05,
          }
        : {
            ease: 'power1.inOut',
            durDrop: 0.8,
            durMove: 0.8,
            durReturn: 0.8,
            promoteOverlap: 0.45,
            returnDelay: 0.2,
          },
    [easing],
  )

  const childArr = useMemo(() => Children.toArray(children), [children])
  const refs = useMemo(
    () => childArr.map(() => React.createRef<HTMLDivElement>()),
    [childArr],
  )
  const order = useRef(Array.from({ length: childArr.length }, (_, i) => i))
  const tlRef = useRef<gsap.core.Timeline | null>(null)
  const intervalRef = useRef<number | undefined>(undefined)
  const container = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const total = refs.length
    refs.forEach((ref, i) =>
      placeNow(ref.current, makeSlot(i, cardDistance, verticalDistance, total), skewAmount),
    )

    const swap = () => {
      if (order.current.length < 2) {
        return
      }

      const [front, ...rest] = order.current
      const elFront = refs[front].current

      if (!elFront) {
        return
      }

      const timeline = gsap.timeline()
      tlRef.current = timeline

      timeline.to(elFront, {
        y: '+=500',
        duration: config.durDrop,
        ease: config.ease,
      })

      timeline.addLabel('promote', `-=${config.durDrop * config.promoteOverlap}`)
      rest.forEach((idx, i) => {
        const el = refs[idx].current
        const slot = makeSlot(i, cardDistance, verticalDistance, refs.length)

        if (!el) {
          return
        }

        timeline.set(el, { zIndex: slot.zIndex }, 'promote')
        timeline.to(
          el,
          {
            x: slot.x,
            y: slot.y,
            z: slot.z,
            duration: config.durMove,
            ease: config.ease,
          },
          `promote+=${i * 0.15}`,
        )
      })

      const backSlot = makeSlot(refs.length - 1, cardDistance, verticalDistance, refs.length)
      timeline.addLabel('return', `promote+=${config.durMove * config.returnDelay}`)
      timeline.call(() => gsap.set(elFront, { zIndex: backSlot.zIndex }), undefined, 'return')
      timeline.to(
        elFront,
        {
          x: backSlot.x,
          y: backSlot.y,
          z: backSlot.z,
          duration: config.durReturn,
          ease: config.ease,
        },
        'return',
      )

      timeline.call(() => {
        order.current = [...rest, front]
      })
    }

    swap()
    intervalRef.current = window.setInterval(swap, delay)

    if (!pauseOnHover || !container.current) {
      return () => {
        window.clearInterval(intervalRef.current)
        tlRef.current?.kill()
      }
    }

    const node = container.current
    const pause = () => {
      tlRef.current?.pause()
      window.clearInterval(intervalRef.current)
    }
    const resume = () => {
      tlRef.current?.play()
      intervalRef.current = window.setInterval(swap, delay)
    }

    node.addEventListener('mouseenter', pause)
    node.addEventListener('mouseleave', resume)

    return () => {
      node.removeEventListener('mouseenter', pause)
      node.removeEventListener('mouseleave', resume)
      window.clearInterval(intervalRef.current)
      tlRef.current?.kill()
    }
  }, [cardDistance, verticalDistance, delay, pauseOnHover, skewAmount, easing, refs, config])

  const rendered = childArr.map((child, i) =>
    isValidElement<CardProps>(child)
      ? cloneElement(child, {
          key: i,
          ref: refs[i],
          style: { width, height, ...(child.props.style ?? {}) },
          onClick: (event) => {
            child.props.onClick?.(event)
            onCardClick?.(i)
          },
        } as CardProps & React.RefAttributes<HTMLDivElement>)
      : child,
  )

  return (
    <div ref={container} className="card-swap-container" style={{ width, height }}>
      {rendered}
    </div>
  )
}
