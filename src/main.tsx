import './fonts.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { App } from './App'
import { setupWeb } from './device'

setupWeb()

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user" transition={{ type: 'spring', duration: 0.45, bounce: 0.18 }}>
    <App />
  </MotionConfig>,
)
