import { useRef, useState } from 'react'
import { ask } from './ask'
import { addTag, db, deleteTag, liveGarments, renameTag, setTags } from './db'
import { TAG_LENGTH, cleanTag, tagKey, tagsOf, type Garment, type Tag } from './model'
import { useStored } from './store'
import { Chips, explain, toggle } from './ui'

/** Every tag the owner has made, with the number of items that have it */
export const useTags = (): Tag[] | undefined => useStored(async () => tagsOf(await liveGarments(), await db.tags.toArray()))

/** The tags of one item. The + makes a new one, which every other item can then have too. */
export function TagField({ g }: { g: Garment }) {
  const tags = useTags()
  const [adding, setAdding] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const mine = g.tags.map(tagKey)

  async function add() {
    const typed = input.current?.value ?? ''
    if (input.current) input.current.value = ''
    for (const t of typed.split(',')) await addTag(g.id, t)
  }

  return (
    <Chips
      label="Tags"
      options={(tags ?? []).map((t) => [t.key, t.name])}
      chosen={mine}
      onToggle={(k) => setTags(g.id, toggle(mine, k))}
      more={
        adding ? (
          <span className="tag-new">
            <input
              ref={input}
              autoFocus
              aria-label="New tag"
              placeholder="New tag"
              maxLength={TAG_LENGTH * 3}
              autoComplete="off"
              enterKeyHint="done"
              // Leaving the field keeps what was typed, like everywhere else on this page.
              onBlur={() => add().then(() => setAdding(false))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add()
                if (e.key === 'Escape') {
                  e.currentTarget.value = ''
                  setAdding(false)
                }
              }}
            />
            <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={add}>
              Add
            </button>
          </span>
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

const items = (n: number) => (n === 1 ? '1 item' : `${n} items`)

/** Renaming and deleting, for every item at once */
export function TagSettings() {
  const tags = useTags()
  const [editing, setEditing] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  if (!tags) return null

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

  return (
    <section>
      <h2>Tags</h2>
      {tags.length ? (
        <ul className="tag-list">
          {tags.map((t) => (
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
                <>
                  <span>
                    {t.name}
                    <small>{items(t.count)}</small>
                  </span>
                  <button className="link" aria-label={`Rename ${t.name}`} onClick={() => (setProblem(null), setEditing(t.key))}>
                    Rename
                  </button>
                  <button
                    className="link danger"
                    aria-label={`Delete ${t.name}`}
                    onClick={async () =>
                      (await ask({
                        title: `Delete the tag “${t.name}”?`,
                        text: t.count ? `It will be removed from ${items(t.count)}. The items themselves will stay.` : 'No item has it.',
                        yes: 'Delete',
                        danger: true,
                      })) && deleteTag(t.key)
                    }
                  >
                    Delete
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>You have no tags yet. Add them while editing an item, and filter by them in your wardrobe.</p>
      )}
      {problem && <p className="problem">{problem}</p>}
    </section>
  )
}
