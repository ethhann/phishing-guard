import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 使用相對路徑 './'，確保本地預覽與 GitHub Pages 子路徑部署皆可正常載入資源
export default defineConfig({
  plugins: [react()],
  base: './',
})
