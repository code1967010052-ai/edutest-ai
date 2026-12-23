import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import LegalPage, { getLegalPageKind } from './components/LegalPages.jsx'
import './index.css'

const legalKind = typeof window !== 'undefined' ? getLegalPageKind(window.location.pathname) : null

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {legalKind ? <LegalPage kind={legalKind} /> : <App />}
  </React.StrictMode>,
)
