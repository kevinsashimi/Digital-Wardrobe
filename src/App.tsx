import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { AskWindow } from './ask'
import { tell, useNotice } from './notice'
import { watchQueue } from './queue'
import { go, useRoute } from './router'
import { WardrobeScreen } from './Wardrobe'
import { SortScreen } from './Sort'
import { GarmentScreen } from './GarmentScreen'
import { DuplicatesScreen } from './Items'
import { Nav } from './Nav'
import { DiaryScreen } from './Diary'
import { ChooseScreen } from './Finding'
import { DressScreen } from './Dress'
import { CreateScreen, OutfitScreen, OutfitsScreen } from './Outfits'
import { SharedScreen } from './Shared'
import { PairScreen } from './Pair'
import { SettingsScreen } from './Settings'
import { TagsScreen } from './Tags'
import { openStore, useStore } from './store'
import { tidyUnsaved } from './unsaved'
import { Catch, Trouble, Waiting } from './Trouble'
import { useWide } from './ui'
import { fetchNewest } from './update'
import { DayWindow } from './Wearing'

export function App() {
  const store = useStore()
  useEffect(() => {
    openStore()
    tidyUnsaved()
  }, [])
  const opened = store.is === 'ready' ? store.opened : 0
  useEffect(() => (opened ? watchQueue() : undefined), [opened])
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
      <NoticeBar />
      <UpdateBar />
      <DayWindow />
      <AskWindow />
    </>
  )
}

function Screen() {
  const [screen, id, view] = useRoute()
  const wide = useWide()
  const main = !screen || (screen === 'garment' && view !== 'edit') ? 'wardrobe' : screen === 'outfits' || screen === 'outfit' || (screen === 'dress' && (wide || id === 'show')) ? 'outfits' : screen === 'diary' ? 'diary' : null
  return (
    <>
      {main && <Nav on={main} />}
      {screen === 'garment' && id ? (
        <GarmentScreen key={id} id={id} view={view} />
      ) : screen === 'sort' ? (
        <SortScreen />
      ) : screen === 'shared' ? (
        <SharedScreen />
      ) : screen === 'pair' && id ? (
        <PairScreen code={id} />
      ) : screen === 'duplicates' ? (
        <DuplicatesScreen />
      ) : screen === 'outfits' ? (
        <OutfitsScreen />
      ) : screen === 'outfit' && id ? (
        <OutfitScreen key={id} id={id} />
      ) : screen === 'diary' ? (
        <DiaryScreen opened={id === 'day'} />
      ) : screen === 'dress' ? (
        <DressScreen part={id} />
      ) : screen === 'create' && id === 'worn' ? (
        <ChooseScreen key={view} day={view} />
      ) : screen === 'create' ? (
        <CreateScreen key={`${id}/${view}`} id={id} view={view} />
      ) : screen === 'tags' ? (
        <TagsScreen />
      ) : screen === 'settings' ? (
        <SettingsScreen />
      ) : (
        <WardrobeScreen />
      )}
    </>
  )
}

function NoticeBar() {
  const n = useNotice()
  const here = useRoute().join('/')
  // Not needed by someone who is already looking at the item, and in the way while making an outfit
  if (!n || (n.to && here.startsWith(n.to)) || here.startsWith('create')) return null
  return (
    <div className="update notice-bar" role="status">
      <span>{n.text}</span>
      <span className="acts">
        {(n.actions ?? [[n.action!, () => go(n.to!)] as const]).map(([label, act]) => (
          <button
            key={label}
            onClick={() => {
              tell(null)
              act()
            }}
          >
            {label}
          </button>
        ))}
      </span>
    </div>
  )
}

function UpdateBar() {
  const here = useRef<ServiceWorkerRegistration>(undefined)
  const [busy, setBusy] = useState(false)
  const {
    needRefresh: [ready],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_, registration) {
      if (!registration) return
      here.current = registration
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
      <span>{busy ? 'Getting the latest version.' : 'A new version is ready.'}</span>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await fetchNewest(here.current)
          updateServiceWorker(true) // starts the app again
          setTimeout(() => setBusy(false), 10_000) // only seen if that did not work
        }}
      >
        {busy ? 'Updating' : 'Update'}
      </button>
    </div>
  )
}
