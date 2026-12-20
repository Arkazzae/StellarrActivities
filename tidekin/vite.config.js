import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // Dedicated Stellarr origins load self-hosted fonts but reject data: fonts.
  build: { target: 'es2022', assetsInlineLimit: 0 },
})
