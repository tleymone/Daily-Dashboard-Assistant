import { connectDevice } from './access'
import { messages, isLanguage } from './i18n'
import { readPreferences } from './preferences'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource-variable/nunito-sans'
import './index.css'

const root = createRoot(document.getElementById('root')!)
let language = readPreferences().language ?? 'fr'
let busy = false
let timer: number
async function check() {
  if (busy) return
  busy = true
  clearTimeout(timer)
  let delay = 15000
  try {
    const id = await connectDevice(value => {
      language = readPreferences().language ?? (isLanguage(value) ? value : 'fr')
      document.documentElement.lang = language
    })
    if (id) {
      root.render(<section role="status"><p>{messages[language].approval}</p><code>{id}</code></section>)
      return
    }
    delay = 4 * 3600000
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  } catch {
    root.render(<p role="alert">{messages[language].accessError}</p>)
  } finally {
    busy = false
    timer = window.setTimeout(check, delay)
  }
}
window.addEventListener('device-denied', check)
void check()
