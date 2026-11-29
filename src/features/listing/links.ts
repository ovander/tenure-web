// Signed links to archived photos (10 minutes, tenure-api): asked once per
// photo, and asked again when an image fails to load, its link having
// expired while the screen stayed open; once per expiry, so a photo that
// cannot be read never loops, and one that showed may expire again.
import { reactive } from 'vue'

export interface SignedLinks {
  // src is the photo's link once known.
  src: (id: string | undefined) => string | undefined
  // want asks for the link of a photo not asked yet.
  want: (id: string | undefined) => Promise<void>
  // failed asks again for the link of a photo whose image did not load.
  failed: (id: string | undefined) => Promise<void>
  // loaded says a photo's image showed: a later expiry may ask again.
  loaded: (id: string | undefined) => void
}

export function useSignedLinks(fetch: (id: string) => Promise<{ url: string }>): SignedLinks {
  const links = reactive<Record<string, string>>({})
  const retried = new Set<string>()
  async function ask(id: string): Promise<void> {
    links[id] = 'loading'
    try {
      links[id] = (await fetch(id)).url
    } catch {
      delete links[id]
    }
  }
  return {
    src: (id) => {
      const l = id ? links[id] : undefined
      return l && l !== 'loading' ? l : undefined
    },
    want: async (id) => {
      if (id && !links[id]) await ask(id)
    },
    failed: async (id) => {
      if (!id || retried.has(id) || links[id] === 'loading') return
      retried.add(id)
      await ask(id)
    },
    loaded: (id) => {
      if (id) retried.delete(id)
    },
  }
}
