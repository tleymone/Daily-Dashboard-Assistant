// Strip both credentials before rendering, even if a widget is hidden.
const fragment = new URLSearchParams(location.hash.slice(1))
if (fragment.has('notesKey') || fragment.has('calendarKey')) {
  fragment.delete('notesKey')
  fragment.delete('calendarKey')
  const remaining = fragment.toString()
  history.replaceState(history.state, '', location.pathname + location.search + (remaining ? `#${remaining}` : ''))
}


try {
  localStorage.removeItem('dashboard.notes.key')
  localStorage.removeItem('dashboard.calendar.key')
} catch { /* Storage may be disabled. */ }

const base64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)))

async function browserIdentity() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('workshop-access', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('devices')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    const candidate = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
    return await new Promise<CryptoKeyPair>((resolve,reject) => {
      const tx = db.transaction('devices','readwrite')
      const store = tx.objectStore('devices')
      const request = store.get('identity')
      request.onsuccess = () => {
        if (!request.result) store.add(candidate,'identity')
      }
      tx.oncomplete = () => resolve(request.result ?? candidate)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export async function connectDevice(setLanguage: (language: string) => void): Promise<string> {
  const {publicKey, privateKey} = await browserIdentity()
  const device = base64(await crypto.subtle.exportKey('raw', publicKey))
  const headers = {'X-Device': device}
  const challenge = await fetch('/api/v1/challenge', {method:'POST', headers, redirect:'error'})
  const {unpaired, nonce, language} = await challenge.json()
  setLanguage(language)
  if (challenge.status === 403 && /^[a-f0-9]{24}$/.test(unpaired)) return unpaired
  if (!challenge.ok || !nonce) throw Error('Challenge failed')
  const signature = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,new TextEncoder().encode(nonce))
  const response = await fetch('/api/v1/login', {
    method:'POST', redirect:'error',
    headers:{...headers,'X-Nonce':nonce,'X-Signature':base64(signature)}
  })
  if (response.status !== 204) throw Error('Access denied')
  return ''
}
