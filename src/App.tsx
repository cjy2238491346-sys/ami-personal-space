import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import CardSwap, { Card } from './components/CardSwap/CardSwap'
import CursorEffects from './components/CursorEffects/CursorEffects'
import Folder from './components/Folder/Folder'
import FaultyTerminal from './components/FaultyTerminal/FaultyTerminal'
import Noise from './components/Noise/Noise'
import './App.css'

const Lanyard = lazy(() => import('./components/Lanyard/Lanyard'))

type WindowId = 'profile' | 'tavern' | 'contact' | 'computer'

type DesktopModule = {
  id: WindowId
  title: string
  subtitle: string
  icon: string
  defaultPosition: {
    x: number
    y: number
  }
  size: {
    width: number
    height: number
  }
  sections: string[]
}

type WindowState = {
  id: WindowId
  isOpen: boolean
  x: number
  y: number
  width: number
  height: number
  zIndex: number
}

type DragState = {
  id: WindowId
  startX: number
  startY: number
  originX: number
  originY: number
  width: number
  height: number
  desktopWidth: number
  desktopHeight: number
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

type ResizeState = {
  id: WindowId
  direction: ResizeDirection
  startX: number
  startY: number
  originX: number
  originY: number
  originWidth: number
  originHeight: number
  desktopWidth: number
  desktopHeight: number
}

const assetPath = (fileName: string) => `${import.meta.env.BASE_URL}assets/${fileName}`

const modules: DesktopModule[] = [
  {
    id: 'profile',
    title: '个人介绍',
    subtitle: 'profile.exe',
    icon: assetPath('icon-profile.png'),
    defaultPosition: { x: 76, y: 62 },
    size: { width: 980, height: 660 },
    sections: ['基础信息', '自我描述', '关键词'],
  },
  {
    id: 'tavern',
    title: '阿迷的小酒馆',
    subtitle: 'tavern.exe',
    icon: assetPath('icon-tavern.png'),
    defaultPosition: { x: 340, y: 220 },
    size: { width: 620, height: 460 },
    sections: ['菜单板', '吧台记录', '收藏角'],
  },
  {
    id: 'contact',
    title: '联系方式',
    subtitle: 'contact.exe',
    icon: assetPath('icon-contact.png'),
    defaultPosition: { x: 520, y: 170 },
    size: { width: 520, height: 390 },
    sections: ['邮箱', '社交平台', '留言'],
  },
  {
    id: 'computer',
    title: '我的电脑',
    subtitle: 'computer.exe',
    icon: assetPath('icon-computer.png'),
    defaultPosition: { x: 700, y: 270 },
    size: { width: 590, height: 420 },
    sections: ['设备档案', '常用工具', '文件夹'],
  },
]

const moduleMap = modules.reduce(
  (result, item) => {
    result[item.id] = item
    return result
  },
  {} as Record<WindowId, DesktopModule>,
)

const terminalGridMul: [number, number] = [2, 1]
const bootTextPrefix = '正在启动阿迷的个人空间'
const bootGlitchGlyphs = [
  '#',
  '*',
  '%',
  '=',
  '+',
  '?',
  '/',
  '\\',
  '|',
  '~',
  '^',
  '(',
  ')',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'o',
  'p',
  'q',
  'r',
  's',
  't',
  'u',
  'v',
  'w',
  'x',
  'y',
  'z',
]
const bootDuration = 4800
const bootTypewriterSpeed = 58
const resizeDirections: ResizeDirection[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const minWindowWidth = 360
const minWindowHeight = 300

const initialWindows = modules.map((item, index) => ({
  id: item.id,
  isOpen: false,
  x: item.defaultPosition.x,
  y: item.defaultPosition.y,
  width: item.size.width,
  height: item.size.height,
  zIndex: 20 + index,
}))

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function isWindowId(value: string | null): value is WindowId {
  return value === 'profile' || value === 'tavern' || value === 'contact' || value === 'computer'
}

function getStandaloneModule() {
  const params = new URLSearchParams(window.location.search)
  const space = params.get('space')

  return isWindowId(space) ? moduleMap[space] : null
}

function openStandalonePage(id: WindowId) {
  const url = new URL(window.location.href)
  url.searchParams.set('space', id)
  window.open(url.toString(), '_blank', 'noopener,noreferrer')
}

function createBootText() {
  const glitchLength = 18 + Math.floor(Math.random() * 13)
  const glitchText = Array.from({ length: glitchLength }, () => {
    const glyphIndex = Math.floor(Math.random() * bootGlitchGlyphs.length)
    return bootGlitchGlyphs[glyphIndex]
  }).join('')

  return `${bootTextPrefix}${glitchText}`
}

const resumeStats = [
  { value: '200W+', label: 'KOL合作曝光' },
  { value: '9.1W', label: '海外社媒粉丝' },
  { value: '20%+', label: '付费转化提升' },
  { value: 'IELTS 7.0', label: '英语工作能力' },
]

const resumeTimeline = [
  {
    period: '2026.01-2026.06',
    role: '海外用户增长',
    company: '北京维塔流动科技有限公司',
    points: ['Jovida 海外 Instagram/TikTok 矩阵运营', '20+ 万粉 KOL 合作，总曝光突破 200W+', 'AIGC 视频与 SEO 内容增长闭环'],
  },
  {
    period: '2024.07-2025.01',
    role: '海外用户增长',
    company: '幻世生成(北京)科技有限公司',
    points: ['RPGGo 海外社区冷启动与内容运营', '平台 DAU 2000，周新增 300+', 'Twitter 9.1W 粉丝，Discord 1500+ 成员'],
  },
  {
    period: '2024.04-2024.07',
    role: '产品运营',
    company: '网易有道信息技术（北京）有限公司',
    points: ['参与有道博闻素养内容策划', '推进电视端内容上架与版权合作', '统筹研学项目线路、执行与复盘'],
  },
  {
    period: '2023.07-2023.10',
    role: '产品运营',
    company: '上海楚进创越信息科技有限公司',
    points: ['AI 绘画产品商业落地', '收集 Bad Case 与用户反馈', '推动模型生成效果迭代'],
  },
]

const resumeProjects = [
  {
    name: 'Jovida 海外增长矩阵',
    tag: 'Growth / AIGC / KOL',
    summary: '从选题、脚本、发布到复盘，搭建海外社媒增长闭环，并用 AIGC 视频提升宣发效率。',
    metric: '200W+ 曝光',
    visual: 'growth',
  },
  {
    name: 'RPGGo 海外社区冷启动',
    tag: 'Community / SEO / Creator',
    summary: '围绕创作者、玩家和 AI 爱好者建立海外内容阵地，推动社区活跃和付费转化。',
    metric: 'DAU 2000',
    visual: 'community',
  },
  {
    name: '旅游平台创新研究',
    tag: 'Research / Python / SQL',
    summary: '担任研究组长和一作，使用 Python、SQL 处理数据，产出 Web3.0 旅游平台论文。',
    metric: '一作发表',
    visual: 'research',
  },
]

const resumeStrengths = [
  {
    title: '海外增长',
    icon: 'growth',
    detail: '理解海外社媒、KOL、SEO 与社区运营，能把曝光、转化和复盘串成完整链路。',
  },
  {
    title: 'AI 工作流',
    icon: 'workflow',
    detail: '熟练使用 ChatGPT、Claude、Codex、可灵、即梦、海螺 AI，把生成式 AI 融入内容生产。',
  },
  {
    title: '产品运营',
    icon: 'product',
    detail: '有内容策划、渠道管理、项目执行和数据复盘经验，能把想法推进到落地。',
  },
  {
    title: '数据与研究',
    icon: 'data',
    detail: '具备 Python、SQL、Excel、信息管理和市场调研能力，能从数据里提炼业务建议。',
  },
]

const resumeContactLinks = [
  { label: '邮箱', value: 'beilinchenjingyang@163.com', href: 'mailto:beilinchenjingyang@163.com' },
  { label: '电话', value: '189-3430-6709', href: 'tel:18934306709' },
]

const tavernMenu = [
  {
    name: '增长气泡水',
    description: '把海外社媒选题、KOL 合作和复盘表装进一杯清爽的执行流。',
    meta: 'Growth',
  },
  {
    name: 'AIGC 特调',
    description: '脚本、分镜、素材和 SEO 灵感快速混合，适合需要立刻开跑的内容项目。',
    meta: 'AIGC',
  },
  {
    name: '社区热可可',
    description: '适合创作者、玩家和早期用户，重点是让讨论自然升温。',
    meta: 'Community',
  },
]

const tavernRecords = [
  'Jovida 海外矩阵：从选题到发布复盘，累计曝光突破 200W+。',
  'RPGGo 冷启动：Twitter 9.1W 粉丝，Discord 1500+ 成员。',
  '把 Bad Case、用户反馈和竞品观察整理成下一轮产品优化线索。',
]

const tavernShelf = ['AI 产品', '海外增长', '内容运营', '游戏社区', '旅行研究', '像素审美']

const contactChannels = [
  {
    label: 'Email',
    value: 'beilinchenjingyang@163.com',
    href: 'mailto:beilinchenjingyang@163.com',
    detail: '适合项目合作、作品集交流和正式沟通。',
  },
  {
    label: 'Phone',
    value: '189-3430-6709',
    href: 'tel:18934306709',
    detail: '适合需要快速确认时间线和合作方式的场景。',
  },
]

const contactBrief = [
  '海外增长 / 内容运营 / AI 产品方向',
  '可聊实习、项目合作、作品集反馈',
  '如果你也在做一个需要被认真打磨的想法，欢迎发来线索',
]

const computerDevices = [
  { label: 'OS', value: 'Creative Ops' },
  { label: 'CPU', value: 'Research + Execution' },
  { label: 'RAM', value: 'Bilingual Workflow' },
  { label: 'GPU', value: 'AIGC Production' },
]

const computerTools = [
  'ChatGPT / Claude / Codex',
  'Python / SQL / Excel',
  'Notion / 飞书 / Google Workspace',
  'Canva / 即梦 / 可灵 / 海螺 AI',
]

const computerFiles = [
  { name: 'growth-playbook.md', size: '海外增长方法论' },
  { name: 'community-map.csv', size: '用户与社群观察' },
  { name: 'ai-video-pipeline.fig', size: 'AIGC 内容流程' },
  { name: 'research-notes.pdf', size: '市场与产品研究' },
]

function ModuleFrame({
  item,
  children,
  className = '',
}: {
  item: DesktopModule
  children: ReactNode
  className?: string
}) {
  return (
    <>
      <div className="window-hero">
        <img src={item.icon} width="82" height="82" alt="" />
        <div>
          <p className="window-kicker">AMI / {item.subtitle}</p>
          <h2>{item.title}</h2>
        </div>
      </div>

      <div className={`module-content ${className}`.trim()}>{children}</div>
    </>
  )
}

function TavernWindow({ item, large = false }: { item: DesktopModule; large?: boolean }) {
  return (
    <ModuleFrame item={item} className={large ? 'module-content-large tavern-content' : 'tavern-content'}>
      <section className="module-panel tavern-menu-panel">
        <div className="module-panel-heading">
          <p>MENU BOARD</p>
          <h3>今日供应</h3>
        </div>
        <div className="tavern-menu-list">
          {tavernMenu.map((drink) => (
            <article className="tavern-menu-item" key={drink.name}>
              <span>{drink.meta}</span>
              <h4>{drink.name}</h4>
              <p>{drink.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="module-panel tavern-record-panel">
        <div className="module-panel-heading">
          <p>COUNTER LOG</p>
          <h3>吧台记录</h3>
        </div>
        <ol className="tavern-record-list">
          {tavernRecords.map((record) => (
            <li key={record}>{record}</li>
          ))}
        </ol>
      </section>

      <section className="module-panel tavern-shelf-panel">
        <div className="module-panel-heading">
          <p>COLLECTION</p>
          <h3>收藏角</h3>
        </div>
        <div className="module-chip-list">
          {tavernShelf.map((itemName) => (
            <span key={itemName}>{itemName}</span>
          ))}
        </div>
      </section>
    </ModuleFrame>
  )
}

function ContactWindow({ item, large = false }: { item: DesktopModule; large?: boolean }) {
  return (
    <ModuleFrame item={item} className={large ? 'module-content-large contact-content' : 'contact-content'}>
      <section className="module-panel contact-channel-panel">
        <div className="module-panel-heading">
          <p>DIRECT LINE</p>
          <h3>找到阿迷</h3>
        </div>
        <div className="contact-channel-list">
          {contactChannels.map((channel) => (
            <a className="contact-channel-card" href={channel.href} key={channel.label}>
              <span>{channel.label}</span>
              <strong>{channel.value}</strong>
              <p>{channel.detail}</p>
            </a>
          ))}
        </div>
      </section>

      <section className="module-panel contact-note-panel">
        <div className="module-panel-heading">
          <p>MESSAGE</p>
          <h3>来信暗号</h3>
        </div>
        <ul className="contact-brief-list">
          {contactBrief.map((itemName) => (
            <li key={itemName}>{itemName}</li>
          ))}
        </ul>
        <a className="module-primary-link" href="mailto:beilinchenjingyang@163.com?subject=%E4%BD%A0%E5%A5%BD%EF%BC%8C%E6%83%B3%E5%92%8C%E9%98%BF%E8%BF%B7%E8%81%8A%E8%81%8A">
          写邮件
        </a>
      </section>
    </ModuleFrame>
  )
}

function ComputerWindow({ item, large = false }: { item: DesktopModule; large?: boolean }) {
  return (
    <ModuleFrame item={item} className={large ? 'module-content-large computer-content' : 'computer-content'}>
      <section className="module-panel computer-device-panel">
        <div className="module-panel-heading">
          <p>DEVICE PROFILE</p>
          <h3>设备档案</h3>
        </div>
        <div className="computer-device-grid">
          {computerDevices.map((device) => (
            <div className="computer-device-item" key={device.label}>
              <span>{device.label}</span>
              <strong>{device.value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="module-panel computer-tools-panel">
        <div className="module-panel-heading">
          <p>TOOLBAR</p>
          <h3>常用工具</h3>
        </div>
        <div className="module-chip-list">
          {computerTools.map((tool) => (
            <span key={tool}>{tool}</span>
          ))}
        </div>
      </section>

      <section className="module-panel computer-files-panel">
        <div className="module-panel-heading">
          <p>FILES</p>
          <h3>文件夹</h3>
        </div>
        <div className="computer-file-list">
          {computerFiles.map((file) => (
            <article className="computer-file-row" key={file.name}>
              <span aria-hidden="true"></span>
              <div>
                <strong>{file.name}</strong>
                <p>{file.size}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </ModuleFrame>
  )
}

function ModulePlaceholder({ item, large = false }: { item: DesktopModule; large?: boolean }) {
  return (
    <ModuleFrame item={item}>
      <div className={large ? 'placeholder-grid standalone-grid' : 'placeholder-grid'}>
        {item.sections.map((section) => (
          <section className="placeholder-card" key={section}>
            <h3>{section}</h3>
            <div className="placeholder-lines" aria-hidden="true">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </section>
        ))}
      </div>
    </ModuleFrame>
  )
}

function ModuleContent({ item, large = false }: { item: DesktopModule; large?: boolean }) {
  if (item.id === 'profile') {
    return <ProfileResumePage />
  }

  if (item.id === 'tavern') {
    return <TavernWindow item={item} large={large} />
  }

  if (item.id === 'contact') {
    return <ContactWindow item={item} large={large} />
  }

  if (item.id === 'computer') {
    return <ComputerWindow item={item} large={large} />
  }

  return <ModulePlaceholder item={item} large={large} />
}

function StandalonePage({ item }: { item: DesktopModule }) {
  if (item.id === 'profile') {
    return (
      <main className="standalone-shell resume-standalone">
        <ProfileResumePage standalone />
        <CursorEffects />
      </main>
    )
  }

  return (
    <main className="standalone-shell">
      <section className="standalone-page">
        <header className="standalone-header">
          <img src={item.icon} width="72" height="72" alt="" />
          <div>
            <p>{item.subtitle}</p>
            <h1>{item.title}</h1>
          </div>
        </header>
        <ModuleContent item={item} large />
      </section>
      <CursorEffects />
    </main>
  )
}

function PixelPortrait() {
  return (
    <div className="pixel-portrait" aria-label="陈境阳像素人物图" role="img">
      <span className="portrait-pixel hair-a"></span>
      <span className="portrait-pixel hair-b"></span>
      <span className="portrait-pixel face"></span>
      <span className="portrait-pixel eye-left"></span>
      <span className="portrait-pixel eye-right"></span>
      <span className="portrait-pixel jacket"></span>
      <span className="portrait-pixel screen"></span>
    </div>
  )
}

function ProjectVisual({ type }: { type: string }) {
  return (
    <div className={`resume-project-visual visual-${type}`} aria-hidden="true">
      <span></span>
      <span></span>
      <span></span>
      <span></span>
      <span></span>
    </div>
  )
}

function AdvantageIcon({ type }: { type: string }) {
  return (
    <span className={`advantage-icon icon-${type}`} aria-hidden="true">
      <span></span>
      <span></span>
      <span></span>
    </span>
  )
}

function AdvantageFolder() {
  const items = resumeStrengths.map((strength) => (
    <article className="advantage-paper" key={strength.title}>
      <AdvantageIcon type={strength.icon} />
      <h3>{strength.title}</h3>
      <p>{strength.detail}</p>
    </article>
  ))

  return (
    <div className="resume-folder-stage">
      <Folder color="#002FA7" items={items} className="resume-folder" />
    </div>
  )
}

function ProfileResumePage({ standalone = false }: { standalone?: boolean }) {
  return (
    <article className={standalone ? 'resume-page resume-page-standalone' : 'resume-page'}>
      <section className="resume-hero resume-hero-lanyard-only" id="resume-top" aria-label="可拖拽个人工牌首页">
        <div className="resume-lanyard-stage">
          <Suspense fallback={<div className="lanyard-loading">ID CARD LOADING</div>}>
            <Lanyard position={[0, 0, 30]} gravity={[0, -42, 0]} fov={22} transparent={false} />
          </Suspense>
        </div>
      </section>

      <section className="resume-section resume-experience" id="resume-experience">
        <div className="resume-section-heading">
          <p>01 / 个人经历</p>
          <h2>个人经历</h2>
        </div>
        <div className="resume-experience-layout">
          <div className="resume-bio-card">
            <PixelPortrait />
            <div>
              <h3>从内容增长到 AI 产品落地</h3>
              <p>
                我关注海外用户增长、AI 应用和产品运营。过去的实习与项目里，我做过海外社媒矩阵、KOL 合作、SEO 博客、社区冷启动、AI 绘画产品运营，也用数据分析和用户洞察支持业务决策。
              </p>
            </div>
          </div>

          <div className="resume-stats">
            <CardSwap
              width="100%"
              height={300}
              cardDistance={38}
              verticalDistance={44}
              delay={4200}
              pauseOnHover
              skewAmount={3}
              easing="linear"
            >
              {resumeStats.map((stat) => (
                <Card customClass="resume-stat-card" key={stat.label}>
                  <strong>{stat.value}</strong>
                  <span>{stat.label}</span>
                </Card>
              ))}
            </CardSwap>
          </div>
        </div>

        <div className="resume-timeline">
          {resumeTimeline.map((item) => (
            <article className="resume-timeline-item" key={`${item.company}-${item.period}`}>
              <p>{item.period}</p>
              <h3>{item.role}</h3>
              <strong>{item.company}</strong>
              <ul>
                {item.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="resume-section resume-projects" id="resume-projects">
        <div className="resume-section-heading">
          <p>02 / 精选项目</p>
          <h2>精选项目</h2>
        </div>
        <div className="resume-project-grid">
          {resumeProjects.map((project) => (
            <article className="resume-project-card" key={project.name}>
              <ProjectVisual type={project.visual} />
              <div>
                <p>{project.tag}</p>
                <h3>{project.name}</h3>
                <span>{project.metric}</span>
                <p>{project.summary}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="resume-section resume-strengths" id="resume-strengths">
        <div className="resume-section-heading">
          <p>03 / 个人优势</p>
          <h2>个人优势</h2>
        </div>
        <AdvantageFolder />
      </section>

      <section className="resume-contact-section" id="resume-contact">
        <div>
          <p>04 / 联系方式</p>
          <h2>把增长想法接上线</h2>
          <p>
            如果你想聊海外增长、AI 产品、内容运营或一个需要被认真打磨的项目，可以从这里找到我。
          </p>
        </div>
        <div className="resume-contact-grid">
          {resumeContactLinks.map((link) =>
            link.href ? (
              <a href={link.href} key={link.label}>
                <span>{link.label}</span>
                <strong>{link.value}</strong>
              </a>
            ) : (
              <div key={link.label}>
                <span>{link.label}</span>
                <strong>{link.value}</strong>
              </div>
            ),
          )}
        </div>
      </section>
    </article>
  )
}

function BootOverlay() {
  const [bootText] = useState(createBootText)
  const [visibleLength, setVisibleLength] = useState(0)

  useEffect(() => {
    const typingTimer = window.setInterval(() => {
      setVisibleLength((current) => {
        if (current >= bootText.length) {
          window.clearInterval(typingTimer)
          return current
        }

        return current + 1
      })
    }, bootTypewriterSpeed)

    return () => window.clearInterval(typingTimer)
  }, [bootText])

  const visibleText = bootText.slice(0, visibleLength)

  return (
    <div className="boot-overlay" role="status" aria-live="polite">
      <Noise
        patternSize={250}
        patternScaleX={1}
        patternScaleY={1}
        patternRefreshInterval={2}
        patternAlpha={22}
      />
      <section className="boot-terminal" aria-label="正在启动">
        <h1 className="boot-typewriter">
          <span>{visibleText}</span>
          <span className="boot-caret" aria-hidden="true"></span>
        </h1>
        <div className="boot-progress" aria-hidden="true">
          <span></span>
        </div>
      </section>
      <div className="boot-flash" aria-hidden="true"></div>
    </div>
  )
}

function App() {
  const standaloneModule = useMemo(() => getStandaloneModule(), [])
  const desktopRef = useRef<HTMLDivElement>(null)
  const zSeed = useRef(40)
  const [windows, setWindows] = useState<WindowState[]>(initialWindows)
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [resizeState, setResizeState] = useState<ResizeState | null>(null)
  const [isBooting, setIsBooting] = useState(true)

  function bringToFront(id: WindowId) {
    zSeed.current += 1
    const nextZIndex = zSeed.current

    setWindows((current) =>
      current.map((item) =>
        item.id === id ? { ...item, isOpen: true, zIndex: nextZIndex } : item,
      ),
    )
  }

  function openWindow(id: WindowId) {
    bringToFront(id)
  }

  function closeWindow(id: WindowId) {
    setWindows((current) =>
      current.map((item) =>
        item.id === id ? { ...item, isOpen: false } : item,
      ),
    )
  }

  function startDrag(
    event: React.PointerEvent<HTMLDivElement>,
    windowState: WindowState,
  ) {
    const desktopRect = desktopRef.current?.getBoundingClientRect()

    if (!desktopRect) {
      return
    }

    bringToFront(windowState.id)
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragState({
      id: windowState.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: windowState.x,
      originY: windowState.y,
      width: windowState.width,
      height: windowState.height,
      desktopWidth: desktopRect.width,
      desktopHeight: desktopRect.height,
    })
  }

  function startResize(
    event: React.PointerEvent<HTMLSpanElement>,
    windowState: WindowState,
    direction: ResizeDirection,
  ) {
    const desktopRect = desktopRef.current?.getBoundingClientRect()

    if (!desktopRect) {
      return
    }

    bringToFront(windowState.id)
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setResizeState({
      id: windowState.id,
      direction,
      startX: event.clientX,
      startY: event.clientY,
      originX: windowState.x,
      originY: windowState.y,
      originWidth: windowState.width,
      originHeight: windowState.height,
      desktopWidth: desktopRect.width,
      desktopHeight: desktopRect.height,
    })
  }

  useEffect(() => {
    if (!dragState) {
      return
    }

    const activeDrag = dragState

    function handlePointerMove(event: PointerEvent) {
      const nextX = activeDrag.originX + event.clientX - activeDrag.startX
      const nextY = activeDrag.originY + event.clientY - activeDrag.startY
      const maxX = activeDrag.desktopWidth - activeDrag.width - 20
      const maxY = activeDrag.desktopHeight - activeDrag.height - 20

      setWindows((current) =>
        current.map((item) =>
          item.id === activeDrag.id
            ? {
                ...item,
                x: clamp(nextX, 20, maxX),
                y: clamp(nextY, 20, maxY),
              }
            : item,
        ),
      )
    }

    function handlePointerUp() {
      setDragState(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [dragState])

  useEffect(() => {
    if (!resizeState) {
      return
    }

    const activeResize = resizeState

    function handlePointerMove(event: PointerEvent) {
      const deltaX = event.clientX - activeResize.startX
      const deltaY = event.clientY - activeResize.startY
      const originRight = activeResize.originX + activeResize.originWidth
      const originBottom = activeResize.originY + activeResize.originHeight
      const maxRight = activeResize.desktopWidth - 20
      const maxBottom = activeResize.desktopHeight - 20
      let nextX = activeResize.originX
      let nextY = activeResize.originY
      let nextWidth = activeResize.originWidth
      let nextHeight = activeResize.originHeight

      if (activeResize.direction.includes('e')) {
        nextWidth = clamp(
          activeResize.originWidth + deltaX,
          minWindowWidth,
          maxRight - activeResize.originX,
        )
      }

      if (activeResize.direction.includes('s')) {
        nextHeight = clamp(
          activeResize.originHeight + deltaY,
          minWindowHeight,
          maxBottom - activeResize.originY,
        )
      }

      if (activeResize.direction.includes('w')) {
        nextX = clamp(
          activeResize.originX + deltaX,
          20,
          originRight - minWindowWidth,
        )
        nextWidth = originRight - nextX
      }

      if (activeResize.direction.includes('n')) {
        nextY = clamp(
          activeResize.originY + deltaY,
          20,
          originBottom - minWindowHeight,
        )
        nextHeight = originBottom - nextY
      }

      setWindows((current) =>
        current.map((item) =>
          item.id === activeResize.id
            ? {
                ...item,
                x: nextX,
                y: nextY,
                width: nextWidth,
                height: nextHeight,
              }
            : item,
        ),
      )
    }

    function handlePointerUp() {
      setResizeState(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [resizeState])

  useEffect(() => {
    if (standaloneModule) {
      setIsBooting(false)
      return
    }

    const bootTimer = window.setTimeout(() => setIsBooting(false), bootDuration)

    return () => clearTimeout(bootTimer)
  }, [standaloneModule])

  if (standaloneModule) {
    return <StandalonePage item={standaloneModule} />
  }

  return (
    <main className={`site-shell ${isBooting ? 'is-booting' : ''}`}>
      <section className="desktop-frame" aria-label="阿迷的个人空间桌面">
        <div className="desktop" ref={desktopRef}>
          <FaultyTerminal
            className="desktop-terminal"
            scale={1.8}
            gridMul={terminalGridMul}
            digitSize={1.7}
            timeScale={0.4}
            pause={false}
            scanlineIntensity={0.4}
            glitchAmount={1}
            flickerAmount={1}
            noiseAmp={0.8}
            chromaticAberration={0}
            dither={0}
            curvature={0.13}
            tint="#4049a9"
            mouseReact
            mouseStrength={0.2}
            pageLoadAnimation={false}
            brightness={0.7}
          />

          <nav className="desktop-icons" aria-label="主页图标">
            {modules.map((item) => (
              <button
                className="desktop-icon cursor-target"
                key={item.id}
                type="button"
                onClick={() => openWindow(item.id)}
                aria-label={`打开${item.title}`}
              >
                <img src={item.icon} width="88" height="88" alt="" />
                <span>{item.title}</span>
              </button>
            ))}
          </nav>

          <section className="window-layer" aria-live="polite">
            {windows.map((windowState) => {
              const item = moduleMap[windowState.id]

              if (!windowState.isOpen) {
                return null
              }

              return (
                <article
                  className={`desktop-window window-${windowState.id}`}
                  key={windowState.id}
                  style={{
                    left: windowState.x,
                    top: windowState.y,
                    width: windowState.width,
                    height: windowState.height,
                    zIndex: windowState.zIndex,
                  }}
                  onPointerDown={() => bringToFront(windowState.id)}
                >
                  <div
                    className="window-titlebar"
                    onPointerDown={(event) => startDrag(event, windowState)}
                  >
                    <div className="window-controls" aria-hidden="true">
                      <span></span>
                      <span></span>
                      <span></span>
                    </div>
                    <div className="window-title">
                      <strong>{item.title}</strong>
                      <span>{item.subtitle}</span>
                    </div>
                    <div className="window-actions">
                      <button
                        className="window-maximize"
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => openStandalonePage(windowState.id)}
                        aria-label={`独立打开${item.title}`}
                        title="独立打开"
                      >
                        □
                      </button>
                      <button
                        className="window-close"
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => closeWindow(windowState.id)}
                        aria-label={`关闭${item.title}`}
                      >
                        X
                      </button>
                    </div>
                  </div>

                  <div
                    className={
                      windowState.id === 'profile'
                        ? 'window-body profile-window-body'
                        : 'window-body'
                    }
                  >
                    <ModuleContent item={item} />
                  </div>

                  {resizeDirections.map((direction) => (
                    <span
                      aria-hidden="true"
                      className={`window-resize-zone resize-${direction}`}
                      key={direction}
                      onPointerDown={(event) =>
                        startResize(event, windowState, direction)
                      }
                    ></span>
                  ))}
                </article>
              )
            })}
          </section>
        </div>
      </section>
      {isBooting ? <BootOverlay /> : null}
      {!isBooting ? <CursorEffects /> : null}
    </main>
  )
}

export default App
