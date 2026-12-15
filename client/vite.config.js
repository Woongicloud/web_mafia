import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 개발 중 소켓은 Node 서버(3000)로 프록시 → 같은 와이파이의 폰에서 http://<PC IP>:5173 으로 접속 가능
    proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true } },
  },
});
