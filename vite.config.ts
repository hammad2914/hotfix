import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // Relative addresses, so the game also works in a folder of a website.
  base: './',
  // Each test plays whole outages, which is a few hundred thousand requests.
  test: { testTimeout: 60_000 },
})
