import { describe, expect, it } from 'vitest'

// Every Select has an accessible name (ANO-05, ANO-11, #184): an aria-label,
// an aria-labelledby, a FormField of the same id, or a label whose id is
// `<inputId>-label`, the one the pass-through of src/main.ts names it after.
// Without one, PrimeVue names the combobox after its selected value.
const sources = import.meta.glob('/src/**/*.vue', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

function unnamedSelects(file: string, src: string): string[] {
  const bad: string[] = []
  for (const m of src.matchAll(/<Select\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const attrs = m[1] ?? ''
    if (/\baria-label(ledby)?=/.test(attrs) || /:aria-label(ledby)?=/.test(attrs)) continue
    const line = src.slice(0, m.index).split('\n').length
    const dynamic = /:input-id="([^"]+)"/.exec(attrs)
    const fixed = /(?<![:\w-])input-id="([^"]+)"/.exec(attrs)
    const id = fixed?.[1] ?? dynamic?.[1]
    if (!id) {
      bad.push(`${file}:${line} has no input-id`)
      continue
    }
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // An id names one control: a second one would borrow the first one's label.
    if (src.split(`input-id="${id}"`).length > 2) {
      bad.push(`${file}:${line} ${id} is not unique`)
      continue
    }
    const inFormField = new RegExp(`<FormField\\b[^>]*:?\\bid="${esc}"`).test(src)
    const labelled = fixed && new RegExp(`\\bid="${esc}-label"`).test(src)
    if (!inFormField && !labelled) bad.push(`${file}:${line} ${id}`)
  }
  return bad
}

describe('Select labels', () => {
  it('finds an unlabelled Select and accepts the labelled forms', () => {
    expect(unnamedSelects('a.vue', '<label for="x">X</label><Select input-id="x" />')).toEqual(['a.vue:1 x'])
    expect(unnamedSelects('a.vue', '<label id="x-label" for="x">X</label><Select input-id="x" />')).toEqual([])
    expect(unnamedSelects('a.vue', '<FormField id="x" label="X"><Select input-id="x" /></FormField>')).toEqual([])
    expect(unnamedSelects('a.vue', '<Select :aria-label="t(\'k\')" />')).toEqual([])
    expect(unnamedSelects('a.vue', '<Select v-model="v" />')).toEqual(['a.vue:1 has no input-id'])
    // A '>' inside an attribute value does not end the tag (Graphify, #185).
    // A FormField elsewhere in the file does not name a Select of the same id: two are refused (Graphify, #185).
    expect(unnamedSelects('a.vue', '<FormField id="x" label="X"><Select input-id="x" /></FormField>\n<Select input-id="x" />')).toEqual(['a.vue:1 x is not unique', 'a.vue:2 x is not unique'])
    expect(unnamedSelects('a.vue', '<FormField id="x" label="X"><Select @change="(v) => go(v)" input-id="x" /></FormField>')).toEqual([])
  })
  it('names every Select of the app', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
    expect(Object.entries(sources).flatMap(([f, s]) => unnamedSelects(f, s))).toEqual([])
  })
})
