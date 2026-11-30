import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Dialog from './Dialog'

// The dialog's own focus step, the one PrimeVue runs when its opening
// animation ends (onAfterEnter).
type Focusable = { focus: () => void }

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

async function open(): Promise<{ dialog: Focusable; field: HTMLInputElement; outside: HTMLButtonElement }> {
  const outside = document.createElement('button')
  document.body.appendChild(outside)
  const Host = defineComponent({
    setup: () => () => h(Dialog, { visible: true, header: 'Nouvel emprunt', modal: true }, { default: () => h('input', { id: 'field' }) }),
  })
  wrapper = mount(Host, { attachTo: document.body, global: { plugins: [PrimeVue] } })
  const dialog = wrapper.findComponent(Dialog).vm as unknown as Focusable
  await nextTick()
  await flushPromises()
  const field = document.getElementById('field') as HTMLInputElement
  return { dialog, field, outside }
}

describe('Dialog', () => {
  it('keeps the focus on a field the user is typing into when it finishes opening (#131)', async () => {
    const { dialog, field } = await open()
    field.focus()
    expect(document.activeElement).toBe(field)
    dialog.focus()
    expect(document.activeElement).toBe(field)
  })
  it('still focuses its close button when the focus is outside it', async () => {
    const { dialog, outside } = await open()
    outside.focus()
    dialog.focus()
    const active = document.activeElement as HTMLElement
    expect(active).not.toBe(outside)
    expect(active.getAttribute('aria-label')).toBe('Close')
  })
})
