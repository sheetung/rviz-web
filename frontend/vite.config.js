import { defineConfig } from 'vite'
import { webAccess } from './server/access.js'
import { bindWebSocketLifetime } from './server/websocket.js'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { readFileSync } from 'node:fs'

const frontendPackage = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const frontendVersion = frontendPackage.version || '0.0.0+unknown'

// Only the launcher reads .env. Expose the fallback workspace, not ROS paths or permissions.
const access = process.env.WEB_ACCESS || 'local'
const management = 'http://127.0.0.1:8000'
const native = 'http://127.0.0.1:' + (process.env.CLOUDTRACE_BENCHMARK_PORT || '8082')
const web = {
  host: access === 'lan' ? '0.0.0.0' : '127.0.0.1',
  port: Number(process.env.WEB_PORT || 3000),
  strictPort: true,
  cors: false,
  proxy: {
    '/health': { target: management },
    '/api/v2/ros': { target: native },
    '/ws/v2/ros': { target: native, ws: true, configure: bindWebSocketLifetime },
    '/api': { target: management }
  }
}

export default defineConfig({
  envDir: false,
  define: {
    'import.meta.env.VITE_FRONTEND_VERSION': JSON.stringify(frontendVersion),
    'import.meta.env.VITE_DEFAULT_WORKSPACE': JSON.stringify(process.env.DEFAULT_WORKSPACE || 'default.cloudtrace')
  },
  plugins: [
    webAccess(access),
    vue(),
    AutoImport({
      resolvers: [ElementPlusResolver()],
      imports: ['vue', 'vue-router', 'pinia']
    }),
    Components({
      resolvers: [ElementPlusResolver()]
    })
  ],
  server: {
    ...web,
    watch: {
      usePolling: process.env.CHOKIDAR_USEPOLLING === 'true',
      interval: Number(process.env.CHOKIDAR_INTERVAL || 500)
    }
  },
  preview: web,
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('/three/')) return 'three'
          if (id.includes('/element-plus/') || id.includes('/@element-plus/')) return 'element'
          if (
            id.includes('/vue/') ||
            id.includes('/vue-router/') ||
            id.includes('/pinia/') ||
            id.includes('/@vue/')
          ) {
            return 'vue'
          }
          return undefined
        }
      }
    }
  }
})
