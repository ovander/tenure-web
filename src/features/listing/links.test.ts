import { describe, expect, it } from 'vitest'
import { useSignedLinks } from './links'

describe('useSignedLinks', () => {
  it('asks once, then again once when the image fails (an expired link)', async () => {
    let n = 0
    const l = useSignedLinks(async (id) => ({ url: `https://archive/${id}?v=${++n}` }))
    await l.want('p1')
    await l.want('p1')
    expect(l.src('p1')).toBe('https://archive/p1?v=1')
    await l.failed('p1')
    expect(l.src('p1')).toBe('https://archive/p1?v=2')
    // A photo that cannot be read never loops.
    await l.failed('p1')
    expect(n).toBe(2)
    // Once its image showed, a later expiry asks again (Graphify, #130).
    l.loaded('p1')
    await l.failed('p1')
    expect(n).toBe(3)
  })
  it('forgets a link it could not get, to ask again later', async () => {
    let fail = true
    const l = useSignedLinks(async (id) => {
      if (fail) throw new Error('down')
      return { url: id }
    })
    await l.want('p1')
    expect(l.src('p1')).toBeUndefined()
    fail = false
    await l.want('p1')
    expect(l.src('p1')).toBe('p1')
  })
})
