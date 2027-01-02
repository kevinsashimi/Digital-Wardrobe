import { useId, useRef, useState } from 'react'
import { ask, choose, type Option } from './ask'
import { db, deleteTag, liveGarments, renameTag } from './db'
import { TAG_LENGTH, cleanTag, tagKey, tagsOf, type Garment, type Tag } from './model'
import { back, go } from './router'
import { useStored } from './store'
import { Waiting } from './Trouble'
import { Bar, Chips, explain, toggle } from './ui'
import { showTag } from './Wardrobe'

/** Every tag the owner has made, with the number of items that have it */
export const useTags = (): Tag[] | undefined => useStored(async () => tagsOf(await liveGarments(), await db.tags.toArray()))

/** So many are offered at once besides those that are chosen. The rest is a tap or a few letters away. */
const FEW = 8
export const mostUsed = (tags: Tag[]) => [...tags].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, FEW)

const addName = (names: string[], name: string) => (names.some((n) => tagKey(n) === tagKey(name)) ? names : [...names, name])

/** The tags of one item. The + makes a new one, or finds one that is not shown. */
export function TagField({ g, change }: { g: Garment; change: (work: (names: string[]) => string[]) => void }) {
  const tags = useTags()
  const [adding, setAdding] = useState(false)
  // What is shown once stays, so that nothing jumps away from under the finger.
  const shown = useRef<Set<string>>(null)
  const typed = useRef(new Map<string, string>())
  const mine = g.tags.map(tagKey)
  if (tags && !shown.current) shown.current = new Set(mostUsed(tags.filter((t) => !mine.includes(t.key))).map((t) => t.key))
  mine.forEach((k) => shown.current?.add(k))
  // One that was typed just now may not be saved yet. It stays on offer when it is taken off again.
  g.tags.forEach((t) => typed.current.has(tagKey(t)) || typed.current.set(tagKey(t), t))
  const known = [...(tags ?? []), ...[...typed.current.values()].filter((t) => !tags?.some((x) => x.key === tagKey(t))).map((name): Tag => ({ key: tagKey(name), name, count: 0 }))].sort((a, b) => a.name.localeCompare(b.name))
  const nameOf = (key: string) => known.find((t) => t.key === key)?.name ?? key

  return (
    <Chips
      label="Tags"
      options={known.filter((t) => shown.current?.has(t.key)).map((t) => [t.key, t.name])}
      chosen={mine}
      onToggle={(k) => change((names) => toggle(names.map(tagKey), k).map((x) => names.find((n) => tagKey(n) === x) ?? nameOf(x)))}
      more={
        adding ? (
          <NewTag known={(tags ?? []).filter((t) => !mine.includes(t.key))} add={(typed) => change((names) => addName(names, known.find((t) => t.key === tagKey(typed))?.name ?? cleanTag(typed)))} onClose={() => setAdding(false)} />
        ) : (
          <button type="button" className="tag-plus" aria-label="Add a tag" onClick={() => setAdding(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        )
      }
    />
  )
}

function NewTag({ known, add, onClose }: { known: Tag[]; add: (name: string) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [marked, setMarked] = useState(-1)
  const list = useId()
  // Several can be typed with commas. Offers go with the last one.
  const typed = tagKey(text.split(',').pop()!)
  const offers = mostUsed(known.filter((t) => t.key.includes(typed)))

  const write = (value: string) => {
    setText(value)
    setMarked(-1)
  }
  function addAll(names: string[]) {
    write('')
    names.filter(tagKey).forEach(add)
  }
  const take = (t: Tag) => addAll([...text.split(',').slice(0, -1), t.name])

  return (
    <span className="tag-new">
      <input
        autoFocus
        role="combobox"
        aria-label="New tag"
        aria-expanded={offers.length > 0}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={marked >= 0 ? `${list}-${marked}` : undefined}
        placeholder="New tag"
        value={text}
        maxLength={TAG_LENGTH * 3}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => write(e.target.value)}
        // Leaving the field keeps what was typed, like everywhere else on this page.
        onBlur={() => (addAll(text.split(',')), onClose())}
        onKeyDown={(e) => {
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && offers.length) {
            e.preventDefault()
            setMarked((marked + (e.key === 'ArrowDown' ? 1 : marked < 0 ? 0 : -1) + offers.length) % offers.length)
          } else if (e.key === 'Enter') {
            if (offers[marked]) take(offers[marked])
            else addAll(text.split(','))
          } else if (e.key === 'Escape') {
            e.preventDefault() // only the field, not the window it is in
            write('')
            onClose()
          }
        }}
      />
      <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => addAll(text.split(','))}>
        Add
      </button>
      {offers.length > 0 && (
        <ul id={list} role="listbox" aria-label="Tags you have made">
          {offers.map((t, i) => (
            <li key={t.key} id={`${list}-${i}`} role="option" aria-selected={i === marked} onPointerDown={(e) => e.preventDefault()} onClick={() => take(t)}>
              {t.name}
              <span>{items(t.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}

const items = (n: number) => (n === 1 ? '1 item' : `${n} items`)

export function TagSettings() {
  const tags = useTags()
  if (!tags) return null
  return (
    <section>
      <h2>Tags</h2>
      {tags.length ? (
        <>
          <button className="btn" onClick={() => go('tags')}>
            Manage tags ({tags.length})
          </button>
          <p>Rename or delete your tags.</p>
        </>
      ) : (
        <p>You have no tags yet. Add them on the page of an item, and filter by them in your wardrobe.</p>
      )}
    </section>
  )
}

type Order = 'name' | 'used'
let lastOrder: Order = 'name'

/** All tags on a page of their own, so that Settings stays short */
export function TagsScreen() {
  const tags = useTags()
  const [order, setOrder] = useState(lastOrder)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const leave = () => back('settings')
  if (!tags) return <Waiting title="Tags" onBack={leave} />

  const wanted = tagKey(search)
  const list = tags.filter((t) => t.key.includes(wanted))
  if (order === 'used') list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  async function rename(t: Tag, typed: string) {
    const name = cleanTag(typed)
    setProblem(null)
    if (!name) return setProblem('A tag needs a name.')
    const other = tags!.find((x) => x.key === tagKey(name) && x.key !== t.key)
    if (other && !(await ask({ title: `Combine with “${other.name}”?`, text: `That tag exists already. ${items(t.count)} with “${t.name}” will get it instead.`, yes: 'Combine' }))) return
    try {
      await renameTag(t.key, other?.name ?? name)
      setEditing(null)
    } catch (e) {
      setProblem(explain(e))
    }
  }

  async function menu(t: Tag) {
    const options: Option<'show' | 'rename' | 'delete'>[] = [
      { value: 'rename', label: 'Rename' },
      { value: 'delete', label: 'Delete', danger: true },
    ]
    if (t.count) options.unshift({ value: 'show', label: 'Show items' })
    const chosen = await choose(t.name, options)
    setProblem(null)
    if (chosen === 'show') {
      showTag(t.key)
      go('')
    }
    if (chosen === 'rename') setEditing(t.key)
    if (chosen !== 'delete') return
    const sure = await ask({
      title: `Delete the tag “${t.name}”?`,
      text: t.count ? `It will be removed from ${items(t.count)}. The items themselves will stay.` : 'No item has it.',
      yes: 'Delete',
      danger: true,
    })
    if (sure) await deleteTag(t.key)
  }

  return (
    <>
      <Bar title="Tags" onBack={leave} />
      <main className="tags-page">
        {!tags.length && <p>You have no tags yet. Add them on the page of an item, and filter by them in your wardrobe.</p>}
        {tags.length > 10 && (
          <input type="search" aria-label="Search tags" placeholder="Search tags" value={search} autoComplete="off" onChange={(e) => setSearch(e.target.value)} />
        )}
        {tags.length > 1 && (
          <Chips
            label="Sort by"
            options={[
              ['name', 'Name'],
              ['used', 'Most used'],
            ]}
            chosen={[order]}
            onToggle={(o) => setOrder((lastOrder = o))}
          />
        )}
        {problem && <p className="problem">{problem}</p>}
        <ul className="tag-list">
          {list.map((t) => (
            <li key={t.key}>
              {editing === t.key ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    rename(t, String(new FormData(e.currentTarget).get('name')))
                  }}
                >
                  <input name="name" autoFocus aria-label={`New name for ${t.name}`} defaultValue={t.name} maxLength={TAG_LENGTH} autoComplete="off" />
                  <button className="link">Save</button>
                  <button type="button" className="link" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <button onClick={() => menu(t)}>
                  <span>{t.name}</span>
                  <small>{items(t.count)}</small>
                </button>
              )}
            </li>
          ))}
        </ul>
        {tags.length > 0 && !list.length && <p>No tag matches your search.</p>}
      </main>
    </>
  )
}
