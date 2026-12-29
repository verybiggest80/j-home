import { createRoot } from 'react-dom/client'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'
import { App } from './App'
import { firebaseConfig } from './config'
import './ui/style.css'

const root = createRoot(document.getElementById('root')!)
try {
  const emulator = import.meta.env.MODE === 'emulator'
  const app = initializeApp(emulator ? { projectId: 'demo-jhome', apiKey: 'demo' } : firebaseConfig)
  const auth = getAuth(app)
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  if (emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  root.render(<App auth={auth} db={db} />)
} catch (e) {
  console.error(e)
  root.render(<main className="gate"><h1>Our Balance</h1><p>打不開，請確認網路後重新開啟。</p></main>)
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js')
