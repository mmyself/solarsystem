import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(() => {
  const useHttps = process.env.VITE_HTTPS === 'true';
  return {
    plugins: useHttps ? [basicSsl()] : [],
    server: {
      host: true,
      port: 5173,
    },
    preview: {
      host: true,
      port: 4173,
    },
    build: {
      chunkSizeWarningLimit: 650,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/three')) return 'vendor-three';
            if (id.includes('node_modules/astronomy-engine')) return 'vendor-astro';
            if (
              id.includes('src/scene/interstellarScene') ||
              id.includes('src/scene/milkyWay3D') ||
              id.includes('src/scene/extragalacticScene') ||
              id.includes('src/scene/cosmicWebScene') ||
              id.includes('src/scene/cosmicWebMath') ||
              id.includes('src/scene/geltingDikeScene') ||
              id.includes('src/scene/marsSurfaceScene') ||
              id.includes('src/scene/cometScene')
            ) {
              return 'chunk-scenes';
            }
            return undefined;
          },
        },
      },
    },
  };
});
