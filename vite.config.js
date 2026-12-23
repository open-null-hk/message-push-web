import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/message-push-web/',
  plugins: [vue()],
})
