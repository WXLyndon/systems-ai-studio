import { defineConfig, loadEnv, type ServerOptions } from 'vite'
import react from '@vitejs/plugin-react'

function development(mode: string): ServerOptions {
  const { STUDIO_DEV_API_PORT: port } = loadEnv(mode, false, 'STUDIO_DEV_API_PORT')
  if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('请用 npm run dev 同时启动开发服务器和独立学习库。')
  }
  const target = 'http://127.0.0.1:' + port
  return {
    host: '127.0.0.1', port: 5173, strictPort: true, cors: false,
    fs: { strict: 'extended', allow: ['index.html', 'frontend', 'content', 'node_modules', 'public'] },
    watch: { ignored: ['**/local/**', '**/datasets/**', '**/checkpoints/**', '**/.venv/**'] },
    proxy: {
      '/api/': {
        target, changeOrigin: true,
        // Validate the browser-facing pair before translating it to the API origin.
        bypass(req) {
          const { host, origin } = req.headers
          const localPort = req.socket.localPort
          if (host !== '127.0.0.1:' + localPort && host !== 'localhost:' + localPort) return false
          if (origin !== undefined) {
            if (origin !== 'http://' + host) return false
            req.headers.origin = target
          }
        },
      },
    },
  }
}

export default defineConfig(({ command, mode, isPreview }) => ({
  plugins: [react()],
  server: command === 'serve' && !isPreview ? development(mode) : undefined,
}))
