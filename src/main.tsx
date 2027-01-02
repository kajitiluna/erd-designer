import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import DisplayLanguage from './components/i18n/DisplayLanguage'
import DisplayMessages from './components/i18n/DisplayMessages'

const displayLanguage = DisplayLanguage.current()
DisplayMessages.activate(displayLanguage)
document.documentElement.lang = displayLanguage

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
