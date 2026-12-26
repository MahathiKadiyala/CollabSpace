import process from 'node:process'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'production') {
    const apiUrl = process.env.VITE_API_URL || loadEnv(mode, process.cwd(), '').VITE_API_URL
    let parsedApiUrl

    try {
      parsedApiUrl = new URL(apiUrl)
    } catch {
      throw new Error('Production builds require VITE_API_URL to be an HTTPS API origin.')
    }

    if (
      parsedApiUrl.protocol !== 'https:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(parsedApiUrl.hostname) ||
      parsedApiUrl.pathname !== '/' ||
      parsedApiUrl.search ||
      parsedApiUrl.hash ||
      parsedApiUrl.username ||
      parsedApiUrl.password
    ) {
      throw new Error('Production builds require VITE_API_URL to be an HTTPS API origin.')
    }
  }

  return {
    plugins: [react()],
    test: {
      environment: 'jsdom',
    },
  }
})
