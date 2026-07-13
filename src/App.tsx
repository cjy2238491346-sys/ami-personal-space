import { Component, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type RefObject, type ReactNode } from 'react'
import Lanyard from './components/Lanyard/Lanyard'
import Noise from './components/Noise/Noise'
import SiteAudioDirector from './components/SiteAudioDirector/SiteAudioDirector'
import { playMechanicalTick, type SiteAudioScene } from './audio/siteAudio'
import './App.css'

const loadCursorEffects = () => import('./components/CursorEffects/CursorEffects')
const loadFaultyTerminal = () => import('./components/FaultyTerminal/FaultyTerminal')
const loadTavernGame = () => import('./components/Tavern/TavernGame')
const CursorEffects = lazy(loadCursorEffects)
const FaultyTerminal = lazy(loadFaultyTerminal)
const TavernGame = lazy(loadTavernGame)

class RenderErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children
  }
}

function DeferredCursorEffects() {
  return (
    <Suspense fallback={null}>
      <CursorEffects />
    </Suspense>
  )
}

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
    title: '个人简历',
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
    defaultPosition: { x: 300, y: 140 },
    size: { width: 760, height: 560 },
    sections: ['音乐舞台', '待上架唱片', '点歌标签'],
  },
  {
    id: 'contact',
    title: '联系方式',
    subtitle: 'contact',
    icon: assetPath('icon-contact.png'),
    defaultPosition: { x: 520, y: 170 },
    size: { width: 520, height: 390 },
    sections: ['邮箱', '社交平台', '留言'],
  },
  {
    id: 'computer',
    title: '我的电脑',
    subtitle: 'computer.exe',
    icon: assetPath('icon-brain.svg'),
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
  const standaloneWindow = window.open('about:blank', '_blank')

  if (!standaloneWindow) {
    return false
  }

  standaloneWindow.opener = null
  standaloneWindow.location.replace(url.toString())
  return true
}

function createBootText() {
  const glitchLength = 18 + Math.floor(Math.random() * 13)
  const glitchText = Array.from({ length: glitchLength }, () => {
    const glyphIndex = Math.floor(Math.random() * bootGlitchGlyphs.length)
    return bootGlitchGlyphs[glyphIndex]
  }).join('')

  return `${bootTextPrefix}${glitchText}`
}

function getProfileWindowBounds(desktopRect: DOMRect) {
  const width = clamp(desktopRect.width - 72, minWindowWidth, Math.min(1220, desktopRect.width - 40))
  const height = clamp(desktopRect.height - 76, 620, desktopRect.height - 40)

  return {
    height,
    width,
    x: clamp(32, 20, desktopRect.width - width - 20),
    y: clamp(28, 20, desktopRect.height - height - 20),
  }
}

function getModuleWindowBounds(id: WindowId, desktopRect: DOMRect) {
  if (id === 'profile') {
    return getProfileWindowBounds(desktopRect)
  }

  if (id === 'computer' || id === 'tavern') {
    const margin = desktopRect.width < 860 ? 12 : 20

    return {
      height: Math.max(420, desktopRect.height - margin * 2),
      width: Math.max(280, desktopRect.width - margin * 2),
      x: margin,
      y: margin,
    }
  }

  const compact = desktopRect.width < 860
  const leftMargin = compact ? 20 : 28
  const rightReserved = compact ? 20 : 178
  const bottomMargin = 28
  const availableWidth = Math.max(
    minWindowWidth,
    desktopRect.width - leftMargin - rightReserved,
  )
  const availableHeight = Math.max(
    minWindowHeight,
    desktopRect.height - bottomMargin - 28,
  )
  const preferred = {
    contact: { height: 560, width: 780, y: 48 },
  }[id]
  const width = clamp(preferred.width, minWindowWidth, availableWidth)
  const height = clamp(preferred.height, minWindowHeight, availableHeight)

  return {
    height,
    width,
    x: clamp(leftMargin, 20, desktopRect.width - width - 20),
    y: clamp(preferred.y, 20, desktopRect.height - height - 20),
  }
}

const resumeStats = [
  { value: '9.1W+', label: '海外社媒粉丝', detail: '参与海外社媒矩阵增长' },
  { value: '200W+', label: 'KOL合作曝光', detail: '协助 20W+ 粉丝级 KOL 合作' },
  { value: '2000', label: '产品 DAU', detail: '支持产品增长与用户运营' },
  { value: '1500+', label: 'Discord 成员', detail: '参与社区冷启动与用户互动' },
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

const resumeEducation = [
  {
    school: '布里斯托大学',
    meta: 'QS51 / 管理学（数字化和大数据）硕士',
    period: '2025.09-2026.09',
    detail: 'ThinkBig 奖学金、职业加速器奖学金',
  },
  {
    school: '北京林业大学',
    meta: '211 / 双一流 / 旅游管理本科',
    period: '2021.09-2025.06',
    detail: 'GPA 3.5/4.0，校级优秀实践团队、校级优秀团支书',
  },
]

const resumeProjects = [
  {
    name: 'Jovida 海外增长矩阵',
    tag: 'Growth / AIGC / KOL',
    summary: '围绕 Jovida 海外社媒账号，参与 Instagram / TikTok 内容矩阵运营，通过选题、脚本、发布、复盘和 KOL 合作提升品牌曝光。',
    role: '海外用户增长实习生',
    actions: ['内容选题与脚本', 'AIGC 视频制作', 'KOL 对接', 'SEO 内容协同'],
    result: '参与 20W+ 粉丝级 KOL 合作，总曝光突破 200W+。',
    metric: '200W+ 曝光',
    visual: 'growth',
  },
  {
    name: 'RPGGo 海外社区冷启动',
    tag: 'Community / SEO / Creator',
    summary: '参与 RPGGo 海外社区冷启动，围绕核心用户建立 Discord 社群，并通过 Twitter 内容和活动机制引导用户进入社区。',
    role: '社区运营 / 增长支持',
    actions: ['社群搭建', '内容运营', '用户互动', '活动策划'],
    result: 'Discord 成员突破 1500+，支持产品 DAU 增长至 2000。',
    metric: 'DAU 2000',
    visual: 'community',
  },
  {
    name: 'AI 绘画产品运营',
    tag: 'AI Product / Feedback / Commercialization',
    summary: '参与 AI 绘画产品的运营支持，围绕用户使用路径、功能反馈和商业化场景进行内容与产品策略优化。',
    role: '产品运营支持',
    actions: ['用户反馈整理', '竞品分析', '内容策略', '商业化场景研究'],
    result: '支持 AI 产品功能优化和市场落地。',
    metric: '产品落地',
    visual: 'product',
  },
]

const resumeStrengths = [
  {
    title: '海外增长',
    icon: 'growth',
    detail: '理解海外社媒、KOL 合作、SEO 内容和社区增长节奏，能围绕目标用户设计内容增长路径。',
    evidence: '9.1W+ 海外社媒粉丝 / 200W+ 合作曝光',
  },
  {
    title: 'AI 工作流',
    icon: 'workflow',
    detail: '能使用 AIGC 工具提升内容生产效率，并将 AI 能力接入运营、内容和产品场景。',
    evidence: 'AIGC 视频内容 / AI 绘画产品运营支持',
  },
  {
    title: '产品运营',
    icon: 'product',
    detail: '能从用户反馈、竞品分析和使用路径出发，支持产品功能优化和商业化落地。',
    evidence: 'AI 产品运营 / 用户反馈整理 / 商业化研究',
  },
  {
    title: '数据与研究',
    icon: 'data',
    detail: '具备基础数据分析和研究能力，能使用 Excel、SQL、Python 支持业务判断。',
    evidence: '旅游平台研究 / Web3 研究 / 数据分析项目',
  },
]

const resumeWorkflow = [
  {
    step: '01',
    title: '用户洞察',
    detail: '通过竞品研究、用户反馈和平台内容观察，判断目标用户的真实需求和内容偏好。',
  },
  {
    step: '02',
    title: '内容测试',
    detail: '围绕不同选题、脚本、封面和发布节奏进行小规模测试，找到更容易传播的内容方向。',
  },
  {
    step: '03',
    title: '渠道放大',
    detail: '结合 Instagram、TikTok、Twitter、Discord、SEO 和 KOL 合作，将有效内容放大到更多渠道。',
  },
  {
    step: '04',
    title: '数据复盘',
    detail: '通过曝光、点击、互动、转化、留存等指标判断内容和渠道表现，并持续优化增长策略。',
  },
]

const resumeContactLinks = [
  { label: '邮箱', value: 'beilinchenjingyang@163.com', href: 'mailto:beilinchenjingyang@163.com' },
  { label: '电话', value: '邮件沟通后提供', href: '' },
]

const sectionMotionItems =
  '.resume-result-card, .resume-strength-card, .resume-project-card, .resume-bio-card, .resume-timeline-item, .resume-method-card, .resume-contact-grid > *'

function getElements<T extends HTMLElement>(root: Element, selector: string) {
  return Array.from(root.querySelectorAll<T>(selector))
}

function useResumePortfolioMotion(resumeRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = resumeRef.current

    if (!root || typeof window === 'undefined') {
      return undefined
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReducedMotion) {
      return undefined
    }

    let cancelled = false
    let context: { revert: () => void } | null = null

    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(
      ([gsapModule, scrollTriggerModule]) => {
        if (cancelled) {
          return
        }

        const { gsap } = gsapModule
        const { ScrollTrigger } = scrollTriggerModule

        gsap.registerPlugin(ScrollTrigger)

        context = gsap.context(() => {
      ScrollTrigger.config({ ignoreMobileResize: true })
      const scrollContainer = root.closest<HTMLElement>('.profile-window-body')
      const usesNestedScroller =
        scrollContainer &&
        getComputedStyle(scrollContainer).overflowY !== 'visible' &&
        scrollContainer.scrollHeight > scrollContainer.clientHeight + 4
      const scrollTriggerScroller = usesNestedScroller ? scrollContainer : undefined

      const hero = root.querySelector<HTMLElement>('.resume-hero-profile')
      const heroTitle = hero?.querySelector<HTMLElement>('h1')
      const heroRole = hero?.querySelector<HTMLElement>('.resume-hero-role')
      const heroSubtitle = hero?.querySelector<HTMLElement>('.resume-hero-subtitle')
      const heroActions = hero ? getElements<HTMLElement>(hero, '.resume-hero-actions a') : []
      const heroTags = hero ? getElements<HTMLElement>(hero, '.resume-hero-tags span') : []
      const heroPanel = hero?.querySelector<HTMLElement>('.resume-lanyard-panel')
      const openingMask = hero?.querySelector<HTMLElement>('.resume-opening-mask')

      if (hero && heroTitle && heroRole && heroSubtitle && heroPanel && openingMask) {
        gsap.set(openingMask, { xPercent: 0, scaleX: 1, transformOrigin: 'left center' })
        gsap.set(heroTitle, {
          clipPath: 'inset(0 100% 0 0)',
          scaleX: 0.68,
          transformOrigin: 'left center',
          y: 92,
        })
        gsap.set([heroRole, heroSubtitle], { autoAlpha: 0, y: 46 })
        gsap.set(heroActions, { autoAlpha: 0, y: 34 })
        gsap.set(heroTags, { autoAlpha: 0, scale: 0.86, y: 24 })
        gsap.set(heroPanel, {
          autoAlpha: 1,
          clipPath: 'inset(0 0 0% 0 round 26px)',
          rotateZ: 0,
          scale: 1,
          y: 0,
        })

        gsap
          .timeline({ defaults: { ease: 'power4.out', force3D: true } })
          .to(openingMask, {
            duration: 1.25,
            ease: 'expo.inOut',
            xPercent: 112,
          })
          .to(
            heroTitle,
            {
              clipPath: 'inset(0 0% 0 0)',
              duration: 1.22,
              ease: 'expo.out',
              scaleX: 1,
              y: 0,
            },
            0.18,
          )
          .to(
            heroRole,
            {
              autoAlpha: 1,
              duration: 0.8,
              y: 0,
            },
            0.68,
          )
          .to(
            heroSubtitle,
            {
              autoAlpha: 1,
              duration: 0.95,
              y: 0,
            },
            0.88,
          )
          .to(
            heroActions,
            {
              autoAlpha: 1,
              duration: 0.78,
              stagger: 0.09,
              y: 0,
            },
            1.08,
          )
          .to(
            heroTags,
            {
              autoAlpha: 1,
              duration: 0.72,
              scale: 1,
              stagger: 0.055,
              y: 0,
            },
            1.2,
          )
      }

      const sections = getElements<HTMLElement>(root, '.resume-section, .resume-contact-section')

      sections.forEach((section, index) => {
        const englishTitle = section.querySelector<HTMLElement>('.resume-section-en')
        const heading = section.querySelector<HTMLElement>('.resume-section-heading, .resume-contact-heading')
        const headingText = heading ? getElements<HTMLElement>(heading, 'p, h2') : []
        const items = getElements<HTMLElement>(section, sectionMotionItems)
        const visuals = getElements<HTMLElement>(section, '.resume-project-visual, .pixel-portrait')
        const direction = index % 2 === 0 ? -1 : 1

        if (englishTitle) {
          gsap.set(englishTitle, {
            autoAlpha: 0,
            clipPath: direction < 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)',
            scaleX: 0.72,
            transformOrigin: direction < 0 ? 'left center' : 'right center',
            xPercent: 18 * direction,
          })
        }

        gsap.set(headingText, { autoAlpha: 0, y: 44 })
        gsap.set(items, {
          autoAlpha: 0,
          rotateX: 9,
          scale: 0.96,
          transformPerspective: 900,
          y: 68,
        })
        gsap.set(visuals, {
          clipPath: 'inset(0 0 100% 0)',
          scale: 1.08,
          transformOrigin: 'center bottom',
        })

        const timeline = gsap.timeline({
          defaults: { ease: 'power4.out', force3D: true },
          scrollTrigger: {
            end: 'bottom 40%',
            scroller: scrollTriggerScroller,
            start: 'top 78%',
            toggleActions: 'play none none reverse',
            trigger: section,
          },
        })

        if (englishTitle) {
          timeline.to(englishTitle, {
            autoAlpha: 1,
            clipPath: 'inset(0 0% 0 0%)',
            duration: 1.05,
            ease: 'expo.out',
            scaleX: 1,
            xPercent: 0,
          })
        }

        if (headingText.length) {
          timeline.to(
            headingText,
            {
              autoAlpha: 1,
              duration: 0.86,
              stagger: 0.12,
              y: 0,
            },
            englishTitle ? '-=0.52' : 0,
          )
        }

        if (visuals.length) {
          timeline.to(
            visuals,
            {
              clipPath: 'inset(0 0 0% 0)',
              duration: 1.08,
              scale: 1,
              stagger: 0.1,
            },
            '-=0.42',
          )
        }

        if (items.length) {
          timeline.to(
            items,
            {
              autoAlpha: 1,
              duration: 0.9,
              rotateX: 0,
              scale: 1,
              stagger: 0.11,
              y: 0,
            },
            visuals.length ? '-=0.76' : '-=0.38',
          )
        }

        visuals.forEach((visual) => {
          gsap.to(visual, {
            ease: 'none',
            scrollTrigger: {
              end: 'bottom top',
              scroller: scrollTriggerScroller,
              scrub: 0.8,
              start: 'top bottom',
              trigger: section,
            },
            yPercent: -7,
          })
        })
      })

      gsap.delayedCall(0.35, () => ScrollTrigger.refresh())
        }, root)
      },
    )

    return () => {
      cancelled = true
      context?.revert()
    }
  }, [resumeRef])
}

const contactChannels = [
  {
    label: 'Email',
    value: 'beilinchenjingyang@163.com',
    href: 'mailto:beilinchenjingyang@163.com',
    detail: '',
  },
  {
    label: 'Phone number',
    value: '请邮件联系',
    href: 'mailto:beilinchenjingyang@163.com',
    detail: '',
  },
]

const contactBrief = [
  '交朋友/交流爱好',
  '可聊实习、项目合作、作品集反馈',
  '如果你也在做一个需要被认真打磨的想法，欢迎发来线索',
]

type ComputerChatRole = 'assistant' | 'user'

type ComputerChatMessage = {
  id: string
  role: ComputerChatRole
  content: string
  createdAt: number
}

type ComputerChatApiMessage = {
  role: ComputerChatRole
  content: string
}

type ComputerChatApiResponse = {
  message?: {
    role?: ComputerChatRole
    content?: string
  }
  error?: string
  messageText?: string
}

const computerChatMaxMessages = 30
const computerChatMaxContextMessages = 10
const computerChatMaxUserLength = 800

const computerStarterText = [
  'ami_second_brain 已接入。',
  '怎么说呢，我大概是阿迷留在网页里的一个电子分身。',
  '你可以问我一些有点抽象的各种问题。',
].join('\n')

const computerSuggestedQuestions = [
  'describe ami',
  'aesthetic system',
  'career signal',
  'creative desire',
]

const computerTypewriterDelayMs = 30

function createComputerChatMessage(role: ComputerChatRole, content: string): ComputerChatMessage {
  return {
    content,
    createdAt: Date.now(),
    id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
  }
}

function createComputerStarterMessage() {
  return createComputerChatMessage('assistant', computerStarterText)
}

function formatComputerMessageTime(createdAt: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(createdAt)
}

function getComputerChatErrorMessage(status: number, fallback: string) {
  if (status === 402) {
    return fallback || '火山方舟额度暂时不可用。模型不是不想说话，是线路那边没放行。'
  }

  if (status === 503) {
    return fallback || '虚拟分身还没接上线：需要配置 ARK_API_KEY。'
  }

  if (status === 404) {
    return '本地页面还没有连上 /api/chat。部署到 Vercel 并配置 ARK_API_KEY 后，虚拟分身才会真正回话。'
  }

  if (status === 429) {
    return fallback || '火山方舟现在有点拥堵，像深夜唱片店门口排队。稍后再试一次。'
  }

  if (status === 400) {
    return fallback || '这条消息有点不对劲，换一种说法再试试。'
  }

  return fallback || '信号断了一下，虚拟分身暂时没接住这句话。'
}

function TypewriterText({
  enabled,
  onProgress,
  onTypingChange,
  text,
}: {
  enabled: boolean
  onProgress?: () => void
  onTypingChange?: (isTyping: boolean) => void
  text: string
}) {
  const characters = useMemo(() => Array.from(text), [text])
  const [visibleCount, setVisibleCount] = useState(() => (enabled ? 0 : characters.length))
  const onProgressRef = useRef(onProgress)
  const onTypingChangeRef = useRef(onTypingChange)

  useEffect(() => {
    onProgressRef.current = onProgress
  }, [onProgress])

  useEffect(() => {
    onTypingChangeRef.current = onTypingChange
  }, [onTypingChange])

  useEffect(() => {
    if (!enabled) {
      setVisibleCount(characters.length)
      return
    }

    if (characters.length === 0) {
      setVisibleCount(0)
      return
    }

    const chunkSize = characters.length > 520 ? 3 : characters.length > 260 ? 2 : 1

    setVisibleCount(0)

    const intervalId = window.setInterval(() => {
      setVisibleCount((currentCount) => {
        const nextCount = Math.min(characters.length, currentCount + chunkSize)

        if (nextCount >= characters.length) {
          window.clearInterval(intervalId)
        }

        return nextCount
      })
      onProgressRef.current?.()
      playMechanicalTick()
    }, computerTypewriterDelayMs)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [characters, enabled])

  const visibleText = enabled ? characters.slice(0, visibleCount).join('') : text
  const isTyping = enabled && visibleCount < characters.length

  useEffect(() => {
    onTypingChangeRef.current?.(isTyping)
  }, [isTyping])

  return (
    <p>
      {visibleText}
      {isTyping ? <span className="computer-type-caret"></span> : null}
    </p>
  )
}

function ModuleFrame({
  item,
  children,
  className = '',
  showHero = true,
}: {
  item: DesktopModule
  children: ReactNode
  className?: string
  showHero?: boolean
}) {
  return (
    <>
      {showHero ? (
        <div className="window-hero">
          <img src={item.icon} width="82" height="82" alt="" />
          <div>
            <p className="window-kicker">AMI / {item.subtitle}</p>
            <h2>{item.title}</h2>
          </div>
        </div>
      ) : null}

      <div className={`module-content ${className}`.trim()}>{children}</div>
    </>
  )
}

function TavernWindow({ item, large = false }: { item: DesktopModule; large?: boolean }) {
  return (
    <ModuleFrame item={item} showHero={false} className="tavern-content">
      <Suspense fallback={<div className="tavern-loading">LOADING TAVERN...</div>}>
        <TavernGame large={large} />
      </Suspense>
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
              {channel.detail ? <p>{channel.detail}</p> : null}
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
  const [messages, setMessages] = useState<ComputerChatMessage[]>(() => [createComputerStarterMessage()])
  const [inputValue, setInputValue] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [errorText, setErrorText] = useState('')
  const [typingMessageIds, setTypingMessageIds] = useState<string[]>([])
  const logRef = useRef<HTMLDivElement | null>(null)
  const isAvatarSpeaking = typingMessageIds.length > 0

  useEffect(() => {
    const stillAvatar = new Image()
    const speakingAvatar = new Image()

    stillAvatar.src = assetPath('ami-speaking-avatar-still.png')
    speakingAvatar.src = assetPath('ami-speaking-avatar.gif')
  }, [])

  const scrollComputerLogToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const logElement = logRef.current

    if (!logElement) {
      return
    }

    logElement.scrollTo({
      behavior,
      top: logElement.scrollHeight,
    })
  }

  useEffect(() => {
    scrollComputerLogToBottom('smooth')
  }, [isSending, messages])

  const updateComputerMessageTyping = (messageId: string, isTyping: boolean) => {
    setTypingMessageIds((currentIds) => {
      if (isTyping) {
        return currentIds.includes(messageId) ? currentIds : [...currentIds, messageId]
      }

      return currentIds.filter((currentId) => currentId !== messageId)
    })
  }

  const resetComputerChat = () => {
    setMessages([createComputerStarterMessage()])
    setTypingMessageIds([])
    setInputValue('')
    setErrorText('')
  }

  const submitComputerChat = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const nextInput = inputValue.trim()

    if (!nextInput) {
      setErrorText('空白信号无法发送。打几个字吧，哪怕只是“你好”。')
      return
    }

    if (nextInput.length > computerChatMaxUserLength) {
      setErrorText(`这条消息太长了，先压缩到 ${computerChatMaxUserLength} 字以内。`)
      return
    }

    const userMessage = createComputerChatMessage('user', nextInput)
    const nextMessages = [...messages, userMessage].slice(-computerChatMaxMessages)
    const apiMessages: ComputerChatApiMessage[] = nextMessages
      .map((message) => ({ content: message.content, role: message.role }))
      .slice(-computerChatMaxContextMessages)

    setMessages(nextMessages)
    setInputValue('')
    setErrorText('')
    setIsSending(true)

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 24000)

    try {
      const response = await fetch('/api/chat', {
        body: JSON.stringify({ messages: apiMessages }),
        headers: {
          'Content-Type': 'application/json',
        },
        method: 'POST',
        signal: controller.signal,
      })
      const payload = (await response.json().catch(() => null)) as ComputerChatApiResponse | null

      if (!response.ok) {
        throw new Error(getComputerChatErrorMessage(response.status, payload?.messageText ?? payload?.error ?? ''))
      }

      const assistantContent = payload?.message?.content?.trim()

      if (!assistantContent) {
        throw new Error('虚拟分身回了一段空白。它可能在雨天睡着了，稍后再试。')
      }

      setMessages((currentMessages) =>
        [...currentMessages, createComputerChatMessage('assistant', assistantContent)].slice(-computerChatMaxMessages),
      )
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? '等待超时了。聪明模型可能还在想，稍后再问一次。'
          : error instanceof Error
            ? error.message
            : '信号断了一下，虚拟分身暂时没接住这句话。'

      setErrorText(message)
      setMessages((currentMessages) =>
        [...currentMessages, createComputerChatMessage('assistant', `// ERROR\n${message}`)].slice(-computerChatMaxMessages),
      )
    } finally {
      window.clearTimeout(timeoutId)
      setIsSending(false)
    }
  }

  return (
    <ModuleFrame
      item={item}
      className={large ? 'module-content-large computer-content' : 'computer-content'}
      showHero={false}
    >
      <section className="computer-lite-shell" aria-label="阿迷的轻量第二大脑终端">
        <div className="computer-lite-bar" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
          <strong>ami-second-brain -- tty01</strong>
        </div>

        <section className="computer-lite-intro">
          <div className={`computer-lite-avatar-slot${isAvatarSpeaking ? ' is-speaking' : ''}`} aria-label="阿迷 ASCII 说话头像">
            <img
              className="computer-avatar-media"
              src={assetPath(isAvatarSpeaking ? 'ami-speaking-avatar.gif' : 'ami-speaking-avatar-still.png')}
              alt="阿迷 ASCII 头像"
              loading="eager"
              decoding="async"
            />
          </div>

          <div className="computer-lite-copy">
            <p>AMI SECOND BRAIN / REV.0.1</p>
            <h3>或许我已经电子永生了？</h3>
            <span>mechanical memory unit for a slow-burning human signal.</span>
            <ul>
              <li>读取：正在读取阿迷的脑电波信号</li>
              <li>缓存：DDDDDDdddddd……</li>
              <li>限制：仅输出可对话的精神切片</li>
            </ul>
            <div className="computer-lite-presets" aria-label="快速输入">
              {computerSuggestedQuestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => setInputValue(question)}
                  disabled={isSending}
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="computer-lite-dialogue" aria-label="对话框">
          <header className="computer-lite-dialogue-head">
            <span>dialogue_buffer.log</span>
            <button type="button" onClick={resetComputerChat}>
              clear
            </button>
          </header>

          <div className="computer-lite-log" aria-live="polite" ref={logRef}>
            {messages.map((message) => (
              <article className={`computer-lite-message is-${message.role}`} key={message.id}>
                <div className="computer-lite-meta">
                  <span>{message.role === 'assistant' ? 'ami@brain' : 'visitor'}</span>
                  <time dateTime={new Date(message.createdAt).toISOString()}>{formatComputerMessageTime(message.createdAt)}</time>
                </div>
                <TypewriterText
                  enabled={message.role === 'assistant'}
                  text={message.content}
                  onProgress={() => scrollComputerLogToBottom('auto')}
                  onTypingChange={(isTyping) => updateComputerMessageTyping(message.id, isTyping)}
                />
              </article>
            ))}

            {isSending ? (
              <article className="computer-lite-message is-assistant is-loading">
                <div className="computer-lite-meta">
                  <span>ami@brain</span>
                  <time>wait</time>
                </div>
                <p>searching memory tape<span className="computer-caret"></span></p>
              </article>
            ) : null}
          </div>

          <form className="computer-lite-input" onSubmit={submitComputerChat}>
            <label htmlFor="computer-chat-input">visitor input</label>
            <textarea
              id="computer-chat-input"
              value={inputValue}
              onChange={(event) => {
                setInputValue(event.target.value)
                setErrorText('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              placeholder="type something to ami's second brain..."
              maxLength={computerChatMaxUserLength}
              disabled={isSending}
            />
            <div className="computer-lite-actions">
              <span>{inputValue.length}/{computerChatMaxUserLength}</span>
              <button type="submit" disabled={isSending}>
                {isSending ? 'sending' : 'send'}
              </button>
            </div>
          </form>

          {errorText ? <p className="computer-lite-error">{errorText}</p> : null}
        </section>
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
        <DeferredCursorEffects />
      </main>
    )
  }

  if (item.id === 'computer') {
    return (
      <main className="standalone-shell computer-standalone">
        <section className="computer-standalone-page">
          <ModuleContent item={item} large />
        </section>
        <DeferredCursorEffects />
      </main>
    )
  }

  if (item.id === 'tavern') {
    return (
      <main className="standalone-shell tavern-standalone">
        <section className="tavern-standalone-page">
          <ModuleContent item={item} large />
        </section>
        <DeferredCursorEffects />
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
      <DeferredCursorEffects />
    </main>
  )
}

function PixelPortrait() {
  return (
    <div className="pixel-portrait" aria-label="陈境阳像素人物图" role="img">
      <svg className="growth-vector-svg" viewBox="0 0 220 360" aria-hidden="true" focusable="false">
        <rect className="growth-vector-frame" x="17" y="18" width="186" height="324" rx="30" />
        <path
          className="growth-vector-track"
          d="M51 291 C70 247 92 250 102 208 C113 159 143 157 158 123 C169 98 177 78 184 54"
        />
        <path
          className="growth-vector-pulse"
          d="M51 291 C70 247 92 250 102 208 C113 159 143 157 158 123 C169 98 177 78 184 54"
        />

        <g className="growth-funnel">
          <path className="growth-funnel-shell" d="M43 62 H144 L122 118 V171 L83 188 V118 Z" />
          <path className="growth-funnel-fill" d="M58 81 H130 L116 112 H73 Z" />
          <path className="growth-funnel-stem" d="M83 130 H122" />
        </g>

        <g className="growth-data-card growth-data-card-a">
          <rect x="56" y="211" width="98" height="58" rx="16" />
          <path d="M75 250 L91 235 L107 242 L132 222" />
          <circle cx="75" cy="250" r="5" />
          <circle cx="91" cy="235" r="5" />
          <circle cx="107" cy="242" r="5" />
          <circle cx="132" cy="222" r="5" />
        </g>

        <g className="growth-data-card growth-data-card-b">
          <rect x="104" y="136" width="72" height="58" rx="14" />
          <rect x="121" y="166" width="9" height="15" rx="3" />
          <rect x="136" y="155" width="9" height="26" rx="3" />
          <rect x="151" y="145" width="9" height="36" rx="3" />
        </g>

        <circle className="growth-node growth-node-a" cx="51" cy="291" r="15" />
        <circle className="growth-node growth-node-b" cx="102" cy="208" r="13" />
        <circle className="growth-node growth-node-c" cx="158" cy="123" r="13" />
        <circle className="growth-node growth-node-d" cx="184" cy="54" r="15" />

        <g className="growth-signal">
          <path d="M40 314 H112" />
          <path d="M40 328 H90" />
          <path d="M40 342 H135" />
        </g>
      </svg>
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

function ResumeStrengthCards() {
  return (
    <div className="resume-strength-grid">
      {resumeStrengths.map((strength) => (
        <article className="resume-strength-card" key={strength.title}>
          <AdvantageIcon type={strength.icon} />
          <h3>{strength.title}</h3>
          <p>{strength.detail}</p>
          <strong>{strength.evidence}</strong>
        </article>
      ))}
    </div>
  )
}

function ProfileResumePage({ standalone = false }: { standalone?: boolean }) {
  const resumeRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (standalone) {
      return
    }

    const scrollContainer = resumeRef.current?.closest<HTMLElement>('.profile-window-body')
    const usesNestedScroller =
      scrollContainer && getComputedStyle(scrollContainer).overflowY !== 'visible'

    if (usesNestedScroller) {
      scrollContainer.scrollTo({ top: 0 })
      return
    }

    window.scrollTo({ left: 0, top: 0 })
  }, [standalone])

  useResumePortfolioMotion(resumeRef)

  return (
    <article className={standalone ? 'resume-page resume-page-standalone' : 'resume-page'} ref={resumeRef}>
      <section className="resume-hero resume-hero-profile" id="resume-top" aria-label="个人简历首页">
        <span className="resume-opening-mask" aria-hidden="true"></span>
        <div className="resume-hero-copy">
          <h1>关于我自己</h1>
          <p className="resume-hero-role">海外增长 / AI 产品运营 / 内容策略</p>
          <p className="resume-hero-subtitle">
            我关注海外用户增长、AI 产品落地与内容增长闭环，曾参与海外社媒矩阵、KOL 合作、SEO 内容、Discord 社区冷启动和 AI 产品运营项目。
          </p>
          <div className="resume-hero-actions">
            <a className="resume-contact-button" href="#resume-projects">查看精选项目</a>
            <a className="resume-contact-button resume-contact-button-secondary" href="#resume-contact">联系我</a>
          </div>
          <div className="resume-hero-tags" aria-label="能力标签">
            <span>海外增长</span>
            <span>AI 产品运营</span>
            <span>KOL 合作</span>
            <span>SEO</span>
            <span>海外社区</span>
            <span>AIGC 工作流</span>
          </div>
        </div>

        <div className="resume-lanyard-panel" aria-label="可拖拽个人工牌">
          <Lanyard position={[0, 0, 30]} gravity={[0, -42, 0]} fov={22} transparent={false} />
        </div>
      </section>

      <section className="resume-section resume-results" id="resume-results">
        <div className="resume-section-heading">
          <span className="resume-section-en" aria-hidden="true">RESULT PROOF</span>
          <p>01 / 核心成果</p>
          <h2>用数据说明结果</h2>
        </div>
        <div className="resume-results-grid">
          {resumeStats.map((stat) => (
            <article className="resume-result-card" key={stat.label}>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
              <p>{stat.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="resume-section resume-strengths" id="resume-strengths">
        <div className="resume-section-heading">
          <span className="resume-section-en" aria-hidden="true">CAPABILITY MAP</span>
          <p>02 / 能力概览</p>
          <h2>我能把增长闭环落地</h2>
        </div>
        <ResumeStrengthCards />
      </section>

      <section className="resume-section resume-projects" id="resume-projects">
        <div className="resume-section-heading">
          <span className="resume-section-en" aria-hidden="true">SELECTED WORK</span>
          <p>03 / 精选项目</p>
          <h2>我的项目</h2>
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
                <dl className="resume-project-case">
                  <div>
                    <dt>我的角色</dt>
                    <dd>{project.role}</dd>
                  </div>
                  <div>
                    <dt>核心动作</dt>
                    <dd>{project.actions.join(' / ')}</dd>
                  </div>
                  <div>
                    <dt>项目结果</dt>
                    <dd>{project.result}</dd>
                  </div>
                </dl>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="resume-section resume-experience" id="resume-experience">
        <div className="resume-section-heading">
          <span className="resume-section-en" aria-hidden="true">EXPERIENCE ARC</span>
          <p>04 / 个人经历</p>
          <h2>从内容增长到产品落地</h2>
        </div>
        <div className="resume-bio-card">
          <PixelPortrait />
          <div className="resume-bio-copy">
            <h3>管理学背景，偏增长和 AI 产品运营</h3>
            <p>
              我具备海外社媒运营、KOL 合作、SEO 内容、社区冷启动和数据分析经验，能从用户洞察、内容测试、渠道放大到数据复盘构建完整增长闭环。
            </p>
            <div className="resume-education-list" aria-label="教育经历">
              <h4>教育经历</h4>
              {resumeEducation.map((education) => (
                <article className="resume-education-item" key={education.school}>
                  <div>
                    <strong>{education.school}</strong>
                    <span>{education.period}</span>
                  </div>
                  <p>{education.meta}</p>
                  <small>{education.detail}</small>
                </article>
              ))}
            </div>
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

      <section className="resume-section resume-method" id="resume-method">
        <div className="resume-section-heading">
          <span className="resume-section-en" aria-hidden="true">GROWTH SYSTEM</span>
          <p>05 / 增长工作流</p>
          <h2>我的增长方法论</h2>
        </div>
        <div className="resume-method-grid">
          {resumeWorkflow.map((item) => (
            <article className="resume-method-card" key={item.step}>
              <span>{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="resume-contact-section" id="resume-contact">
        <div className="resume-contact-heading">
          <span className="resume-section-en" aria-hidden="true">CONTACT SIGNAL</span>
          <p>06 / 联系方式</p>
          <h2>把增长想法接上线</h2>
          <p>
            我正在寻找海外增长、AI 产品运营、内容策略和用户增长相关机会。如果你想聊项目、岗位或作品集反馈，可以从这里找到我。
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
  const audioScene = useMemo<SiteAudioScene>(() => {
    if (standaloneModule?.id === 'tavern' || standaloneModule?.id === 'computer') {
      return standaloneModule.id
    }

    const soundWindow = windows.reduce<WindowState | null>((frontmost, item) => {
      if (!item.isOpen || (item.id !== 'tavern' && item.id !== 'computer')) return frontmost
      return !frontmost || item.zIndex > frontmost.zIndex ? item : frontmost
    }, null)

    return soundWindow?.id === 'tavern' || soundWindow?.id === 'computer'
      ? soundWindow.id
      : 'desktop'
  }, [standaloneModule, windows])

  function bringToFront(id: WindowId) {
    setWindows((current) => {
      const target = current.find((item) => item.id === id)
      const maxZIndex = current.reduce(
        (max, item) => Math.max(max, item.zIndex),
        zSeed.current,
      )

      if (!target || (target.isOpen && target.zIndex >= maxZIndex)) {
        return current
      }

      zSeed.current = maxZIndex + 1

      return current.map((item) =>
        item.id === id
          ? { ...item, isOpen: true, zIndex: zSeed.current }
          : item,
      )
    })
  }

  function openWindow(id: WindowId) {
    const desktopRect = desktopRef.current?.getBoundingClientRect()
    const nextBounds = desktopRect ? getModuleWindowBounds(id, desktopRect) : null
    const nextZIndex = zSeed.current + 1

    zSeed.current = nextZIndex

    if (id === 'profile') {
      window.scrollTo({ left: 0, top: 0 })
    }

    setWindows((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              ...(nextBounds ?? {}),
              isOpen: true,
              zIndex: nextZIndex,
            }
          : item,
      ),
    )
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

    event.stopPropagation()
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
    let frameId = 0
    let pendingPosition: { x: number; y: number } | null = null

    function flushPosition() {
      frameId = 0

      if (!pendingPosition) {
        return
      }

      const nextPosition = pendingPosition
      pendingPosition = null

      setWindows((current) =>
        current.map((item) =>
          item.id === activeDrag.id
            ? {
                ...item,
                x: nextPosition.x,
                y: nextPosition.y,
              }
            : item,
        ),
      )
    }

    function handlePointerMove(event: PointerEvent) {
      const nextX = activeDrag.originX + event.clientX - activeDrag.startX
      const nextY = activeDrag.originY + event.clientY - activeDrag.startY
      const maxX = activeDrag.desktopWidth - activeDrag.width - 20
      const maxY = activeDrag.desktopHeight - activeDrag.height - 20

      pendingPosition = {
        x: clamp(nextX, 20, maxX),
        y: clamp(nextY, 20, maxY),
      }

      if (!frameId) {
        frameId = window.requestAnimationFrame(flushPosition)
      }
    }

    function handlePointerUp() {
      if (frameId) {
        window.cancelAnimationFrame(frameId)
        flushPosition()
      }

      setDragState(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)

      if (frameId) {
        window.cancelAnimationFrame(frameId)
      }
    }
  }, [dragState])

  useEffect(() => {
    if (!resizeState) {
      return
    }

    const activeResize = resizeState
    let frameId = 0
    let pendingBounds:
      | { height: number; width: number; x: number; y: number }
      | null = null

    function flushBounds() {
      frameId = 0

      if (!pendingBounds) {
        return
      }

      const nextBounds = pendingBounds
      pendingBounds = null

      setWindows((current) =>
        current.map((item) =>
          item.id === activeResize.id
            ? {
                ...item,
                x: nextBounds.x,
                y: nextBounds.y,
                width: nextBounds.width,
                height: nextBounds.height,
              }
            : item,
        ),
      )
    }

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

      pendingBounds = {
        height: nextHeight,
        width: nextWidth,
        x: nextX,
        y: nextY,
      }

      if (!frameId) {
        frameId = window.requestAnimationFrame(flushBounds)
      }
    }

    function handlePointerUp() {
      if (frameId) {
        window.cancelAnimationFrame(frameId)
        flushBounds()
      }

      setResizeState(null)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)

      if (frameId) {
        window.cancelAnimationFrame(frameId)
      }
    }
  }, [resizeState])

  useEffect(() => {
    if (standaloneModule) {
      setIsBooting(false)
      return
    }

    void loadFaultyTerminal()
    void loadCursorEffects()
    const bootTimer = window.setTimeout(() => setIsBooting(false), bootDuration)

    return () => {
      clearTimeout(bootTimer)
    }
  }, [standaloneModule])

  if (standaloneModule) {
    return (
      <>
        <SiteAudioDirector scene={audioScene} />
        <StandalonePage item={standaloneModule} />
      </>
    )
  }

  return (
    <main className={`site-shell ${isBooting ? 'is-booting' : ''}`}>
      <section className="desktop-frame" aria-label="阿迷的个人空间桌面">
        <SiteAudioDirector scene={audioScene} />
        <div className="desktop" ref={desktopRef}>
          <RenderErrorBoundary
            fallback={
              <div
                className="desktop-terminal desktop-terminal-fallback"
                aria-hidden="true"
              />
            }
          >
            <Suspense
              fallback={
                <div
                  className="desktop-terminal desktop-terminal-fallback"
                  aria-hidden="true"
                />
              }
            >
              <FaultyTerminal
                className="desktop-terminal"
                scale={1.5}
                gridMul={terminalGridMul}
                digitSize={1}
                timeScale={0.3}
                pause={false}
                scanlineIntensity={0.3}
                glitchAmount={1}
                flickerAmount={1}
                noiseAmp={1}
                chromaticAberration={0}
                dither={0}
                curvature={0.12}
                tint="#3d43d5"
                mouseReact
                mouseStrength={0.1}
                pageLoadAnimation
                brightness={0.58}
              />
            </Suspense>
          </RenderErrorBoundary>

          <nav className="desktop-icons" aria-label="主页图标">
            {modules.map((item) => (
              <button
                className="desktop-icon"
                key={item.id}
                type="button"
                onClick={() => openWindow(item.id)}
                aria-label={`打开${item.title}`}
              >
                <img
                  src={item.icon}
                  width="88"
                  height="88"
                  alt=""
                />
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
                        onClick={() => {
                          if (openStandalonePage(windowState.id)) {
                            closeWindow(windowState.id)
                          }
                        }}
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
      <DeferredCursorEffects />
    </main>
  )
}

export default App
