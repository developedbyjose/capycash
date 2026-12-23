import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({plugins:[react(),tailwindcss(),VitePWA({registerType:'autoUpdate',includeAssets:['icon-16.png','icon-32.png','icon-64.png','icon-128.png','icon-180.png'],manifest:{name:'CapyCash',short_name:'CapyCash',description:'Your friendly bills and payments companion.',theme_color:'#16664c',background_color:'#f6f8fa',display:'standalone',start_url:'/',icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'},{src:'/icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]},workbox:{globPatterns:['**/*.{js,css,html,svg,png,webp,woff2}'],navigateFallback:'index.html',cleanupOutdatedCaches:true}})]})
