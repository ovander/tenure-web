// Dialog is PrimeVue's dialog, except that it keeps the focus where the user
// already put it. At the end of its opening animation PrimeVue focuses the
// close button, wherever the focus is: a field clicked or typed into while
// the dialog opened lost its focus, and with it what the user was typing (a
// date picker empties its input on blur; tenure-web#131). The close button
// still takes the focus when the focus is outside the dialog.
import PrimeDialog from 'primevue/dialog'

type Base = { methods: { focus: (this: unknown) => void } }
const focusFirst = (PrimeDialog as unknown as Base).methods.focus

const Dialog = {
  name: 'Dialog',
  extends: PrimeDialog,
  methods: {
    focus(this: { container: HTMLElement | null }): void {
      const active = document.activeElement
      if (active && active !== document.body && this.container?.contains(active)) return
      focusFirst.call(this)
    },
  },
}

export default Dialog as unknown as typeof PrimeDialog
