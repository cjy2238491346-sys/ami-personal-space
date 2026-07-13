type VercelRequest = {
  body?: unknown
  method?: string
}

type VercelResponse = {
  setHeader: (name: string, value: string) => void
  status: (statusCode: number) => VercelResponse
  json: (body: unknown) => void
}

type CocktailCue = 'speak' | 'pour' | 'shake' | 'serve'
type CocktailSource = 'catalog' | 'ai'

type CocktailIngredient = {
  id: string
  name: string
  amount: string
  cue: 'pour'
}

type CocktailScriptLine = {
  text: string
  cue: CocktailCue
  ingredientId?: string
}

type CocktailRecipe = {
  cocktail: {
    id: string
    name: string
    source: CocktailSource
    glass: string
    assetKey: string
  }
  ingredients: CocktailIngredient[]
  script: CocktailScriptLine[]
}

type RecipeDefinition = {
  id: string
  name: string
  aliases: string[]
  glass: string
  assetKey: string
  ingredients: Array<{ id: string; name: string; amount: string }>
  finish: string
}

type ArkResponsePayload = {
  output_text?: string
  output?: Array<{ content?: Array<{ text?: string }> }>
  choices?: Array<{ message?: { content?: string } }>
  error?: { code?: string; message?: string }
  message?: string
}

const defaultArkBaseUrl = 'https://ark.cn-beijing.volces.com/api/v3'
const defaultArkModel = 'deepseek-v3-2-251201'
const maxOrderLength = 120
const allowedAssetKeys = new Set([
  'martini',
  'rocks',
  'highball',
  'coupe',
  'margarita',
  'layered',
  'french-75',
  'moscow-mule',
  'beer-pint',
  'gimlet-nick-nora',
  'tiki-punch',
  'tequila-shot',
])

const catalog: RecipeDefinition[] = [
  {
    id: 'martini',
    name: 'Martini',
    aliases: ['martini', '马天尼', '干马天尼'],
    glass: 'martini',
    assetKey: 'martini',
    ingredients: [
      { id: 'gin', name: '金酒', amount: '60ml' },
      { id: 'vermouth', name: '干味美思', amount: '10ml' },
    ],
    finish: '搅拌到足够冷，再用橄榄收尾。',
  },
  {
    id: 'mojito',
    name: 'Mojito',
    aliases: ['mojito', '莫吉托'],
    glass: 'highball',
    assetKey: 'highball',
    ingredients: [
      { id: 'rum', name: '白朗姆', amount: '50ml' },
      { id: 'lime', name: '青柠汁', amount: '25ml' },
      { id: 'mint', name: '薄荷与糖浆', amount: '一小把' },
      { id: 'soda', name: '苏打水', amount: '加满' },
    ],
    finish: '轻轻搅匀，别把薄荷折腾得太累。',
  },
  {
    id: 'manhattan',
    name: 'Manhattan',
    aliases: ['manhattan', '曼哈顿'],
    glass: 'coupe',
    assetKey: 'coupe',
    ingredients: [
      { id: 'whiskey', name: '黑麦威士忌', amount: '60ml' },
      { id: 'sweet-vermouth', name: '甜味美思', amount: '30ml' },
      { id: 'bitters', name: '安格仕苦精', amount: '2 dash' },
    ],
    finish: '搅拌后滤进冰过的杯子，放一颗樱桃。',
  },
  {
    id: 'gin-tonic',
    name: 'Gin Tonic',
    aliases: ['gin tonic', 'gin & tonic', '金汤力', '杜松子酒汤力'],
    glass: 'highball',
    assetKey: 'highball',
    ingredients: [
      { id: 'gin', name: '金酒', amount: '45ml' },
      { id: 'tonic', name: '汤力水', amount: '120ml' },
    ],
    finish: '加冰和一片青柠，简单，但不是敷衍。',
  },
  {
    id: 'negroni',
    name: 'Negroni',
    aliases: ['negroni', '尼格罗尼'],
    glass: 'rocks',
    assetKey: 'rocks',
    ingredients: [
      { id: 'gin', name: '金酒', amount: '30ml' },
      { id: 'campari', name: '金巴利', amount: '30ml' },
      { id: 'sweet-vermouth', name: '甜味美思', amount: '30ml' },
    ],
    finish: '加冰搅拌，橙皮在上面留一点气味。',
  },
  {
    id: 'margarita',
    name: 'Margarita',
    aliases: ['margarita', '玛格丽特'],
    glass: 'margarita',
    assetKey: 'margarita',
    ingredients: [
      { id: 'tequila', name: '龙舌兰', amount: '50ml' },
      { id: 'triple-sec', name: '橙味利口酒', amount: '25ml' },
      { id: 'lime', name: '青柠汁', amount: '25ml' },
    ],
    finish: '摇匀后倒进盐边杯。酸一点，清醒一点。',
  },
  {
    id: 'old-fashioned',
    name: 'Old Fashioned',
    aliases: ['old fashioned', '古典', '古典鸡尾酒'],
    glass: 'rocks',
    assetKey: 'rocks',
    ingredients: [
      { id: 'bourbon', name: '波本威士忌', amount: '60ml' },
      { id: 'sugar', name: '糖浆', amount: '7ml' },
      { id: 'bitters', name: '安格仕苦精', amount: '2 dash' },
    ],
    finish: '加大冰块慢慢搅，最后挤一片橙皮。',
  },
  {
    id: 'tequila-sunrise',
    name: 'Tequila Sunrise',
    aliases: ['tequila sunrise', '龙舌兰日出', '日出'],
    glass: 'highball',
    assetKey: 'layered',
    ingredients: [
      { id: 'tequila', name: '龙舌兰', amount: '45ml' },
      { id: 'orange', name: '橙汁', amount: '90ml' },
      { id: 'grenadine', name: '红石榴糖浆', amount: '15ml' },
    ],
    finish: '糖浆最后贴着杯壁落下，让它自己形成日出。',
  },
  {
    id: 'whiskey-sour',
    name: 'Whiskey Sour',
    aliases: ['whiskey sour', '威士忌酸'],
    glass: 'coupe',
    assetKey: 'coupe',
    ingredients: [
      { id: 'whiskey', name: '波本威士忌', amount: '60ml' },
      { id: 'lemon', name: '柠檬汁', amount: '30ml' },
      { id: 'syrup', name: '糖浆', amount: '20ml' },
      { id: 'egg-white', name: '蛋清', amount: '20ml' },
    ],
    finish: '先干摇再加冰摇，泡沫才会安静地浮起来。',
  },
  {
    id: 'french-75',
    name: 'French 75',
    aliases: ['french 75', '法式 75', '法国 75'],
    glass: 'flute',
    assetKey: 'french-75',
    ingredients: [
      { id: 'gin', name: '金酒', amount: '30ml' },
      { id: 'lemon', name: '柠檬汁', amount: '15ml' },
      { id: 'syrup', name: '糖浆', amount: '10ml' },
      { id: 'sparkling', name: '起泡酒', amount: '60ml' },
    ],
    finish: '前三样摇匀，再补起泡酒。别把气泡摇没了。',
  },
  {
    id: 'moscow-mule',
    name: 'Moscow Mule',
    aliases: ['moscow mule', '莫斯科骡子', '莫斯科之骡'],
    glass: 'mug',
    assetKey: 'moscow-mule',
    ingredients: [
      { id: 'vodka', name: '伏特加', amount: '50ml' },
      { id: 'lime', name: '青柠汁', amount: '15ml' },
      { id: 'ginger-beer', name: '姜汁啤酒', amount: '100ml' },
    ],
    finish: '加满冰，轻轻搅匀。铜杯会把冷意留久一点。',
  },
  {
    id: 'gimlet',
    name: 'Gimlet',
    aliases: ['gimlet', '琴蕾', '吉姆雷特'],
    glass: 'nick-nora',
    assetKey: 'gimlet-nick-nora',
    ingredients: [
      { id: 'gin', name: '金酒', amount: '60ml' },
      { id: 'lime-cordial', name: '青柠糖浆', amount: '30ml' },
    ],
    finish: '摇到杯壁起雾，再滤进去。',
  },
  {
    id: 'beer',
    name: 'Cold Beer',
    aliases: ['beer', '啤酒', '来杯啤酒'],
    glass: 'pint',
    assetKey: 'beer-pint',
    ingredients: [{ id: 'beer', name: '冰啤酒', amount: '一整杯' }],
    finish: '泡沫留两指高。今晚先别想太多。',
  },
  {
    id: 'tequila-shot',
    name: 'Tequila Shot',
    aliases: ['tequila shot', '龙舌兰 shot', '龙舌兰一口杯'],
    glass: 'shot',
    assetKey: 'tequila-shot',
    ingredients: [{ id: 'tequila', name: '龙舌兰', amount: '30ml' }],
    finish: '盐和青柠放旁边。喝快不等于人生也要快。',
  },
  {
    id: 'blue-nojito',
    name: 'Blue Nojito',
    aliases: ['nojito', '无酒精', '无酒精莫吉托', '不含酒精', 'mocktail'],
    glass: 'tiki',
    assetKey: 'tiki-punch',
    ingredients: [
      { id: 'lime', name: '青柠汁', amount: '25ml' },
      { id: 'mint', name: '薄荷糖浆', amount: '15ml' },
      { id: 'tonic', name: '汤力水', amount: '120ml' },
    ],
    finish: '加冰和薄荷。没有酒精，也不代表没有夜晚。',
  },
]

const aiInstructions = `你是阿迷的小酒馆酒谱检索单元。用户会点一杯酒。
只返回一个 JSON 对象，不要 Markdown，不要解释，不要输出思考过程。
结构必须是：
{"name":"酒名","glass":"martini|rocks|highball|coupe|margarita|flute|mug|pint|nick-nora|tiki|shot","assetKey":"martini|rocks|highball|coupe|margarita|layered|french-75|moscow-mule|beer-pint|gimlet-nick-nora|tiki-punch|tequila-shot","ingredients":[{"name":"原料","amount":"用量"}],"finish":"一句简短做法"}
配方要合理、简短、最多 6 种原料。不要声称实时联网搜索。遇到危险、自制蒸馏或不明确的化学品时，改为无酒精柑橘特调。`

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'house-special'
}

function normalizeOrder(value: string) {
  return value.toLowerCase().replace(/[，。！？,.!?]/g, ' ').replace(/\s+/g, ' ').trim()
}

function parseBody(body: unknown) {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as { order?: unknown }
    } catch {
      return { order: body }
    }
  }

  return body && typeof body === 'object' ? (body as { order?: unknown }) : {}
}

function findCatalogRecipe(order: string) {
  const normalized = normalizeOrder(order)

  return catalog.find((recipe) =>
    recipe.aliases.some((alias) => normalized.includes(alias.toLowerCase())),
  )
}

function buildRecipe(definition: RecipeDefinition, source: CocktailSource): CocktailRecipe {
  const ingredients = definition.ingredients.map((ingredient) => ({
    ...ingredient,
    cue: 'pour' as const,
  }))

  return {
    cocktail: {
      id: definition.id,
      name: definition.name,
      source,
      glass: definition.glass,
      assetKey: definition.assetKey,
    },
    ingredients,
    script: [
      {
        text: `好，来一杯 ${definition.name}。稍等，我给你调。`,
        cue: 'speak',
      },
      ...ingredients.map((ingredient) => ({
        text: `我先加 ${ingredient.amount} ${ingredient.name}。`,
        cue: 'pour' as const,
        ingredientId: ingredient.id,
      })),
      {
        text: definition.finish,
        cue: 'shake',
      },
      {
        text: '好了，放这儿了。慢慢喝。',
        cue: 'serve',
      },
    ],
  }
}

function extractText(payload: ArkResponsePayload | null) {
  if (!payload) return ''
  if (payload.output_text?.trim()) return payload.output_text.trim()

  const outputText = payload.output
    ?.flatMap((item) => item.content ?? [])
    .map((item) => item.text ?? '')
    .filter(Boolean)
    .join('\n')
    .trim()

  return outputText || payload.choices?.[0]?.message?.content?.trim() || ''
}

function parseAiRecipe(text: string): RecipeDefinition | null {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')

  if (start < 0 || end <= start) return null

  try {
    const value = JSON.parse(cleaned.slice(start, end + 1)) as {
      name?: unknown
      glass?: unknown
      assetKey?: unknown
      ingredients?: unknown
      finish?: unknown
    }

    if (typeof value.name !== 'string' || !Array.isArray(value.ingredients)) return null

    const ingredients = value.ingredients
      .slice(0, 6)
      .map((ingredient, index) => {
        if (!ingredient || typeof ingredient !== 'object') return null
        const record = ingredient as { name?: unknown; amount?: unknown }
        if (typeof record.name !== 'string' || typeof record.amount !== 'string') return null

        return {
          id: `${slugify(record.name)}-${index + 1}`,
          name: record.name.slice(0, 32),
          amount: record.amount.slice(0, 24),
        }
      })
      .filter((ingredient): ingredient is NonNullable<typeof ingredient> => Boolean(ingredient))

    if (!ingredients.length) return null

    const requestedAsset = typeof value.assetKey === 'string' ? value.assetKey : ''
    const assetKey = allowedAssetKeys.has(requestedAsset) ? requestedAsset : 'rocks'

    return {
      id: slugify(value.name),
      name: value.name.slice(0, 48),
      aliases: [],
      glass: typeof value.glass === 'string' ? value.glass.slice(0, 24) : 'rocks',
      assetKey,
      ingredients,
      finish:
        typeof value.finish === 'string'
          ? value.finish.slice(0, 120)
          : '把它摇到足够冷，再安静地倒出来。',
    }
  } catch {
    return null
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'no-store')

  if (request.method !== 'POST') {
    response.status(405).json({ error: 'METHOD_NOT_ALLOWED', messageText: '直接告诉我想喝什么就行。' })
    return
  }

  const body = parseBody(request.body)
  const order = typeof body.order === 'string' ? body.order.trim() : ''

  if (!order) {
    response.status(400).json({ error: 'EMPTY_ORDER', messageText: '先告诉我你想喝什么。' })
    return
  }

  if (order.length > maxOrderLength) {
    response.status(400).json({
      error: 'ORDER_TOO_LONG',
      messageText: `点单控制在 ${maxOrderLength} 个字以内。酒单不是意识流小说。`,
    })
    return
  }

  const catalogRecipe = findCatalogRecipe(order)

  if (catalogRecipe) {
    response.status(200).json(buildRecipe(catalogRecipe, 'catalog'))
    return
  }

  const apiKey = process.env.TAVERN_ARK_API_KEY || process.env.ARK_API_KEY || process.env.VOLCENGINE_API_KEY

  if (!apiKey) {
    response.status(503).json({
      error: 'ARK_KEY_MISSING',
      messageText: '这杯我暂时查不到。要不先从下面的酒单里挑一杯？',
    })
    return
  }

  const baseUrl = (process.env.TAVERN_ARK_BASE_URL || process.env.ARK_BASE_URL || defaultArkBaseUrl).replace(/\/$/, '')
  const model = process.env.TAVERN_ARK_MODEL || process.env.ARK_MODEL || defaultArkModel

  try {
    const arkResponse = await fetchWithTimeout(
      `${baseUrl}/responses`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          input: [
            {
              role: 'user',
              content: [{ type: 'input_text', text: `客人点单：${order}` }],
            },
          ],
          instructions: aiInstructions,
          max_output_tokens: 700,
          stream: false,
          temperature: 0.28,
          top_p: 0.8,
        }),
      },
      16000,
    )

    const payload = (await arkResponse.json().catch(() => null)) as ArkResponsePayload | null

    if (!arkResponse.ok) {
      response.status(arkResponse.status).json({
        error: payload?.error?.code || 'ARK_API_ERROR',
        messageText: '刚才没查清。先点一杯经典款，或者换个名字再说一次。',
      })
      return
    }

    const generated = parseAiRecipe(extractText(payload))

    if (!generated) {
      response.status(503).json({
        error: 'INVALID_RECIPE',
        messageText: '这个名字我没认出来。你换个叫法，我再找找。',
      })
      return
    }

    response.status(200).json(buildRecipe(generated, 'ai'))
  } catch (error) {
    response.status(503).json({
      error: 'ARK_CONNECTION_ERROR',
      messageText:
        error instanceof Error && error.name === 'AbortError'
          ? '这杯查得有点久。我们先换一杯？'
          : '刚才信号断了一下。你再点一次，我重新看看。',
    })
  }
}
