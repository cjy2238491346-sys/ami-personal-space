import { useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import './Folder.css'

type FolderProps = {
  color?: string
  size?: number
  items?: ReactNode[]
  className?: string
}

type PaperOffset = {
  x: number
  y: number
}

type FolderStyle = CSSProperties & {
  '--folder-color': string
  '--folder-back-color': string
  '--paper-1': string
  '--paper-2': string
  '--paper-3': string
  '--paper-4': string
}

type PaperStyle = CSSProperties & {
  '--magnet-x'?: string
  '--magnet-y'?: string
}

const darkenColor = (hex: string, percent: number) => {
  let color = hex.startsWith('#') ? hex.slice(1) : hex

  if (color.length === 3) {
    color = color
      .split('')
      .map((char) => char + char)
      .join('')
  }

  const num = Number.parseInt(color, 16)
  const r = Math.max(0, Math.min(255, Math.floor(((num >> 16) & 0xff) * (1 - percent))))
  const g = Math.max(0, Math.min(255, Math.floor(((num >> 8) & 0xff) * (1 - percent))))
  const b = Math.max(0, Math.min(255, Math.floor((num & 0xff) * (1 - percent))))

  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`
}

export default function Folder({
  color = '#002FA7',
  size = 1,
  items = [],
  className = '',
}: FolderProps) {
  const maxItems = 4
  const papers = items.slice(0, maxItems)

  while (papers.length < maxItems) {
    papers.push(null)
  }

  const [open, setOpen] = useState(false)
  const [paperOffsets, setPaperOffsets] = useState<PaperOffset[]>(
    Array.from({ length: maxItems }, () => ({ x: 0, y: 0 })),
  )

  const folderStyle: FolderStyle = {
    '--folder-color': color,
    '--folder-back-color': darkenColor(color, 0.12),
    '--paper-1': '#ffffff',
    '--paper-2': '#d7ecff',
    '--paper-3': '#ffffff',
    '--paper-4': '#d7ecff',
  }

  const handleClick = () => {
    setOpen((current) => {
      if (current) {
        setPaperOffsets(Array.from({ length: maxItems }, () => ({ x: 0, y: 0 })))
      }

      return !current
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleClick()
    }
  }

  const handlePaperMouseMove = (event: MouseEvent<HTMLDivElement>, index: number) => {
    if (!open) {
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const offsetX = (event.clientX - centerX) * 0.12
    const offsetY = (event.clientY - centerY) * 0.12

    setPaperOffsets((current) => {
      const next = [...current]
      next[index] = { x: offsetX, y: offsetY }
      return next
    })
  }

  const handlePaperMouseLeave = (_event: MouseEvent<HTMLDivElement>, index: number) => {
    setPaperOffsets((current) => {
      const next = [...current]
      next[index] = { x: 0, y: 0 }
      return next
    })
  }

  const scaleStyle = { transform: `scale(${size})` }
  const folderClassName = `folder ${open ? 'open' : ''}`.trim()

  return (
    <div style={scaleStyle} className={className}>
      <div
        className={folderClassName}
        style={folderStyle}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="button"
        aria-expanded={open}
        aria-label={open ? '收起个人优势文件夹' : '打开个人优势文件夹'}
      >
        <div className="folder__back">
          {papers.map((item, index) => {
            const paperStyle: PaperStyle = open
              ? {
                  '--magnet-x': `${paperOffsets[index]?.x || 0}px`,
                  '--magnet-y': `${paperOffsets[index]?.y || 0}px`,
                }
              : {}

            return (
              <div
                key={index}
                className={`paper paper-${index + 1}`}
                onMouseMove={(event) => handlePaperMouseMove(event, index)}
                onMouseLeave={(event) => handlePaperMouseLeave(event, index)}
                style={paperStyle}
              >
                {item}
              </div>
            )
          })}
          <div className="folder__front"></div>
          <div className="folder__front right"></div>
        </div>
      </div>
    </div>
  )
}
