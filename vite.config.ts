import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { realpathSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = realpathSync(dirname(fileURLToPath(import.meta.url)))
const isGitHubPages = process.env.GITHUB_PAGES === 'true'

// https://vite.dev/config/
export default defineConfig({
  base: isGitHubPages ? '/ami-personal-space/' : '/',
  root: projectRoot,
  plugins: [react()],
})
