import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { strict: true, deny: ['.env*', '.git/**', 'private/**', 'server/**', 'scripts/**', '**/private/**', '**/server/**', '**/scripts/**'] },
    proxy: { '/api': 'http://127.0.0.1:4173' },
  },
})
