import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { AskWindow } from './ask'
import { watchQueue } from './queue'
import { isOnline } from './pretend'
import { cameFrom, currentTab, useClosing, useRoute } from './router'
import { WardrobeScreen } from './Wardrobe'
import { SortScreen } from './Sort'
import { GarmentScreen } from './GarmentScreen'
import { DuplicatesScreen } from './Items'
import { InPhotoScreen } from './InPhoto'
import { MatchScreen } from './Match'
import { watchMatching } from './matching'
import { DayEditScreen } from './DayEdit'
import { watchWorn } from './wornphoto'
import { Nav } from './Nav'
import { DiaryScreen } from './Diary'
import { CheckScreen } from './Check'
import { best } from './Board'
import { prepareCuts, tidyCuts } from './cuts'
import { db, emptyBin } from './db'
import { RecentlyDeletedScreen } from './RecentlyDeleted'
import { WishlistScreen } from './Wishlist'
import { ChooseScreen } from './Finding'
import { TodayScreen } from './Today'
import { CreateScreen, OutfitSheet, OutfitsScreen } from './Outfits'
import { SharedScreen } from './Shared'
import { PairScreen } from './Pair'
import { ProfileScreen } from './Profile'
import { SettingsScreen } from './Settings'
import { TagsScreen } from './Tags'
import { LookScreen, PlanScreen, TripScreen, TripsScreen } from './Trips'
import { openStore, useStore } from './store'
import { tidyUnsaved } from './unsaved'
import { Catch, Trouble, Waiting } from './Trouble'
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
  useEffect(() => (opened ? watchMatching() : undefined), [opened])
  useEffect(() => (opened ? watchWorn() : undefined), [opened])
  useEffect(() => {
    // Tried again the next time if it fails
    if (opened)
      emptyBin()
        .then(tidyCuts)
        .then(async () => prepareCuts(await db.garments.toArray(), best))
        .catch(() => {})
  }, [opened])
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
      <Closing />
      <DayWindow />
      <AskWindow />
    </>
  )
}

function Screen() {
  const route = useRoute()
  // An outfit is shown over the page it was opened from.
  const outfit = route[0] === 'outfit' ? route[1] : undefined
  const under = outfit ? (cameFrom(/^(outfit\/|create)/) ?? 'outfits') : route.join('/')
  const [first, second, view, more] = under.split('/')
  // Choosing several is the same page in another state, so it keeps its place, its search and its filter.
  const selecting = first === 'select'
  const screen = selecting ? { wishes: 'wishlist', outfits: 'outfits', bin: 'deleted' }[second ?? ''] : first
  const id = selecting ? undefined : second
  const main = !selecting && (!screen || ['today', 'wishlist', 'outfits', 'diary', 'trips', 'settings'].includes(screen) || (screen === 'garment' && view !== 'edit') || (screen === 'trip' && id !== 'new' && view !== 'edit'))
  return (
    <>
      {main && <Nav on={currentTab()} />}
      {screen === 'garment' && id ? (
        <GarmentScreen key={id} id={id} view={view} picture={more} />
      ) : screen === 'sort' ? (
        <SortScreen />
      ) : screen === 'match' && id ? (
        <MatchScreen key={id} id={id} view={view} />
      ) : screen === 'found' && id ? (
        <InPhotoScreen key={id} id={id} combining={view === 'combine'} />
      ) : screen === 'shared' ? (
        <SharedScreen />
      ) : screen === 'pair' && id ? (
        <PairScreen code={id} />
      ) : screen === 'duplicates' ? (
        <DuplicatesScreen />
      ) : screen === 'outfits' ? (
        <OutfitsScreen selecting={selecting} />
      ) : screen === 'worn' && id ? (
        <DayEditScreen key={id} id={id} see={view} />
      ) : screen === 'diary' ? (
        <DiaryScreen opened={id === 'day'} see={id === 'see' ? view : view === 'see' ? more : undefined} />
      ) : screen === 'today' ? (
        <TodayScreen />
      ) : screen === 'trips' ? (
        <TripsScreen />
      ) : screen === 'trip' && id === 'new' ? (
        <PlanScreen />
      ) : screen === 'trip' && id && view === 'edit' ? (
        <PlanScreen key={id} id={id} />
      ) : screen === 'trip' && id ? (
        <TripScreen key={id} id={id} part={view} />
      ) : screen === 'look' && id && view ? (
        <LookScreen key={view} id={id} look={view} see={more} />
      ) : screen === 'create' && (id === 'worn' || id === 'outfits') ? (
        <ChooseScreen key={`${id}/${view}/${more}`} what={id === 'worn' ? 'items' : 'outfits'} day={view} trip={more} />
      ) : screen === 'create' ? (
        <CreateScreen key={`${id}/${view}`} id={id} view={view} />
      ) : screen === 'tags' ? (
        <TagsScreen />
      ) : screen === 'wishlist' ? (
        <WishlistScreen selecting={selecting} />
      ) : screen === 'check' && id ? (
        <CheckScreen key={id} id={id} view={view} />
      ) : screen === 'deleted' ? (
        <RecentlyDeletedScreen selecting={selecting} />
      ) : screen === 'profile' ? (
        <ProfileScreen />
      ) : screen === 'settings' ? (
        <SettingsScreen part={id} />
      ) : (
        <WardrobeScreen selecting={selecting} />
      )}
      {outfit && <OutfitSheet key={outfit} id={outfit} under={under} />}
    </>
  )
}

/** At a main page, before the phone closes the app */
const Closing = () => (
  <div className="closing" role="status">
    {useClosing() && <span>Go back again to close</span>}
  </div>
)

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
        if (document.visibilityState === 'visible' && isOnline()) registration.update().catch(() => {})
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
