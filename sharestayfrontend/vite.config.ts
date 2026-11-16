import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// 카카오맵 JS 키가 없으면 SDK 스크립트 태그를 빼서 깨진 요청을 막습니다.
// (지도 컴포넌트는 window.kakao 가 없으면 "지도를 불러올 수 없습니다"로 처리)
function kakaoSdk(key: string | undefined): Plugin {
  return {
    name: 'kakao-sdk',
    transformIndexHtml(html) {
      if (key && key.trim()) return html
      return html.replace(/\s*<script[^>]*dapi\.kakao\.com[^>]*><\/script>/, '')
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), kakaoSdk(env.VITE_KAKAO_JS_KEY)],
  }
})
