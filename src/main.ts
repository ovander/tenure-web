import { createApp } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import Aura from '@primeuix/themes/aura'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import { router } from './app/router'
import { cspNonce } from './app/csp'
import { primevueLocale } from './app/primevueLocale'
import './main.css'
import 'primeicons/primeicons.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.use(PrimeVue, {
  theme: {
    preset: Aura,
    options: { darkModeSelector: false, cssLayer: { name: 'primevue', order: 'theme, base, primevue' } },
  },
  // PrimeVue writes its theme into <style> elements: they carry the nonce that
  // tenure's CSP allows (Q-W1).
  csp: { nonce: cspNonce() },
  ripple: false,
  locale: primevueLocale.fr,
  // A Select's combobox is a <span>, which <label for> does not name: point it
  // at its FormField's label instead (#180). An explicit aria-label wins.
  pt: {
    select: {
      label: ({ props }: { props: { inputId?: string; ariaLabel?: string; ariaLabelledby?: string } }) =>
        props.inputId && !props.ariaLabel && !props.ariaLabelledby ? { 'aria-labelledby': `${props.inputId}-label` } : {},
    },
  },
})
app.use(ToastService)
app.mount('#app')

if (import.meta.env.PROD) registerSW({ immediate: true })
