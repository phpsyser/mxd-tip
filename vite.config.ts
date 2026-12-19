import { defaultClientConditions, defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const base = process.env.VITE_BASE ?? '/'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base,
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  worker: { format: 'es', rollupOptions: { output: { manualChunks: id => id.includes('commonjsHelpers') ? 'commonjs' : id.includes('/@techstark/opencv-js/') ? 'opencv' : undefined } } },
  build: {
    chunkSizeWarningLimit: 1200,
    ...(mode === 'validation' ? {
      outDir: 'dist-validation',
      rollupOptions: { input: { main: 'index.html', validation: 'validation.html', uiValidation: 'ui-validation.html', replayValidation: 'replay-validation.html' } },
    } : {}),
  },
  server: { port: 5173, strictPort: true, watch: { ignored: ['**/.reference/**', '**/public/catalog/**', '**/dist-validation/**', '**/validation-output/**'] } },
}))
