<script setup lang="ts">
import Dialog from '@/components/Dialog'
import Button from 'primevue/button'
import { login, loginURL } from '@/api/client'
import { useSession } from '@/stores/session'
import { t } from '@/i18n'

const s = useSession()
// Signing in again in another tab keeps this page, and what was typed in it.
function relogin(): void {
  window.open(loginURL({ returnTo: '/' }), '_blank', 'noopener')
  s.sessionEnded = false
}
</script>

<template>
  <Dialog v-model:visible="s.stepUpPending" modal :header="t('stepUp.title')" class="w-[28rem]" data-test="step-up">
    <p class="mb-6 text-sm leading-6">{{ t('stepUp.body') }}</p>
    <div class="flex justify-end gap-2">
      <Button :label="t('stepUp.cancel')" severity="secondary" text @click="s.stepUpPending = false" />
      <Button :label="t('stepUp.confirm')" icon="pi pi-shield" autofocus @click="login({ stepUp: true })" />
    </div>
  </Dialog>
  <Dialog v-model:visible="s.sessionEnded" modal :header="t('sessionEnded.title')" class="w-[28rem]" data-test="session-ended">
    <p class="mb-6 text-sm leading-6">{{ t('sessionEnded.body') }}</p>
    <div class="flex justify-end gap-2">
      <Button :label="t('stepUp.cancel')" severity="secondary" text @click="s.sessionEnded = false" />
      <Button :label="t('sessionEnded.relogin')" icon="pi pi-sign-in" autofocus data-test="relogin" @click="relogin" />
    </div>
  </Dialog>
  <Dialog v-model:visible="s.mfaRequired" modal :header="t('mfa.title')" class="w-[28rem]" data-test="mfa-required">
    <p class="mb-6 text-sm leading-6">{{ t('mfa.body') }}</p>
    <div class="flex justify-end gap-2">
      <Button :label="t('stepUp.cancel')" severity="secondary" text @click="s.mfaRequired = false" />
      <!-- One interactive element: the link itself, styled as a button. -->
      <Button
        v-if="s.accountSecurityUrl"
        as="a"
        :href="s.accountSecurityUrl"
        target="_blank"
        rel="noopener noreferrer"
        :label="t('mfa.link')"
        icon="pi pi-external-link"
        data-test="mfa-link"
      />
    </div>
  </Dialog>
</template>
