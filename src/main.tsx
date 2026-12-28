import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { WorkspaceProvider } from './workspace/workspace'
import './index.css'
registerSW({immediate:true})
createRoot(document.getElementById('root')!).render(<StrictMode><WorkspaceProvider><HashRouter><App/></HashRouter></WorkspaceProvider></StrictMode>)
