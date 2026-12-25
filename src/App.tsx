import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useRoute } from './router'
import { WardrobeScreen } from './Wardrobe'
import { SortScreen } from './Sort'
import { GarmentScreen } from './GarmentScreen'
import { SharedScreen } from './Shared'
import { SettingsScreen } from './Settings'
import { openStore, useStore } from './store'
import { Catch, Trouble, Waiting } from './Trouble'

export function App() {
  const store = useStore()
  useEffect(() => {
    openStore()
  }, [])
  return (
    <>
      <Catch>
        {store.is === 'ready' ? (
          <Screen />
        ) : store.is === 'failed' ? (
          <Trouble error={store.error} onRetry={openStore} />
        ) : (
          <Waiting title="Wardrobe" patient />
        )}
      </Catch>
      <UpdateBar />
    </>
  )
}

function Screen() {
  const [screen, id] = useRoute()
  return (
    <>
      {screen === 'garment' && id ? (
        <GarmentScreen key={id} id={id} />
      ) : screen === 'sort' ? (
        <SortScreen />
      ) : screen === 'shared' ? (
        <SharedScreen />
      ) : screen === 'settings' ? (
        <SettingsScreen />
      ) : (
        <WardrobeScreen />
      )}
    </>
  )
}

function UpdateBar() {
  const {
    needRefresh: [ready],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_, registration) {
      if (!registration) return
      // An installed app can stay open for days, so look again whenever it comes back into view.
      const look = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) registration.update().catch(() => {})
      }
      document.addEventListener('visibilitychange', look)
      addEventListener('online', look)
    },
  })
  useEffect(() => {
    document.documentElement.classList.toggle('has-update', ready)
  }, [ready])
  if (!ready) return null
  return (
    <div className="update" role="status">
      <span>A new version is ready.</span>
      <button onClick={() => updateServiceWorker(true)}>Update</button>
    </div>
  )
}
