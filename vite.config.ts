import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { realpathSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = realpathSync(dirname(fileURLToPath(import.meta.url)))
const isGitHubPages = process.env.GITHUB_PAGES === 'true'

type LocalVercelRequest = {
  body?: unknown
  method?: string
}

type LocalVercelResponse = {
  end: () => void
  json: (body: unknown) => void
  setHeader: (name: string, value: string) => void
  status: (statusCode: number) => LocalVercelResponse
}

type ApiHandler = (request: LocalVercelRequest, response: LocalVercelResponse) => Promise<void>

const localApiRoutes = {
  '/api/chat': '/api/chat.ts',
  '/api/tavern-cocktail': '/api/tavern-cocktail.ts',
} as const

function readJsonBody(request: IncomingMessage) {
  return new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = []

    request.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })

    request.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()

      if (!text) {
        resolve(undefined)
        return
      }

      try {
        resolve(JSON.parse(text))
      } catch {
        resolve(text)
      }
    })

    request.on('error', reject)
  })
}

function createLocalVercelResponse(response: ServerResponse): LocalVercelResponse {
  let statusCode = 200

  const adapter: LocalVercelResponse = {
    end: () => {
      response.statusCode = statusCode
      response.end()
    },
    json: (body: unknown) => {
      response.statusCode = statusCode
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.end(JSON.stringify(body))
    },
    setHeader: (name: string, value: string) => {
      response.setHeader(name, value)
    },
    status: (nextStatusCode: number) => {
      statusCode = nextStatusCode
      return adapter
    },
  }

  return adapter
}

function localVercelApiPlugin(): Plugin {
  return {
    configureServer(server) {
      for (const [route, modulePath] of Object.entries(localApiRoutes)) {
        server.middlewares.use(route, async (request, response, next) => {
          try {
            const body = await readJsonBody(request)
            const module = (await server.ssrLoadModule(modulePath)) as { default: ApiHandler }

            await module.default(
              {
                body,
                method: request.method,
              },
              createLocalVercelResponse(response),
            )
          } catch (error) {
            server.ssrFixStacktrace(error as Error)
            next(error)
          }
        })
      }
    },
    name: 'local-vercel-api',
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, projectRoot, '')

  for (const [key, value] of Object.entries(env)) {
    process.env[key] ??= value
  }

  return {
    base: isGitHubPages ? '/ami-personal-space/' : '/',
    root: projectRoot,
    plugins: [react(), localVercelApiPlugin()],
  }
})
