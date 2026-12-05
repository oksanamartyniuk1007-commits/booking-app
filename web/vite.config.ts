import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // Під час розробки запити /api йдуть на локальний сервер
    proxy: { '/api': 'http://localhost:3000' },
  },
})
