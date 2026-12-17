<template>
    <div class="min-h-screen flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_#13233d,_#0b0f17_60%)]">
        <form class="panel-card w-full max-w-sm flex flex-col gap-5 p-8" @submit.prevent="login">
            <div class="flex flex-col items-center gap-3">
                <img src="/logo-h.png" alt="Hytale Panel" class="w-16 h-16 object-contain">
                <div class="text-center">
                    <h1 class="text-xl font-semibold text-surface-0">Hytale Panel</h1>
                    <p class="text-sm text-surface-400">Enter the panel password</p>
                </div>
            </div>
            <Password v-model="password" :feedback="false" toggleMask fluid autofocus placeholder="Password"
                :invalid="failed" @input="failed = false" />
            <Message v-if="failed" severity="error" size="small" variant="simple">Wrong password</Message>
            <Button type="submit" label="Unlock" icon="pi pi-lock-open" :loading="isLoading" :disabled="!password" />
        </form>
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    layout: 'unauth',
})

const password = ref('')
const failed = ref(false)
const isLoading = ref(false)
const authStore = useAuthStore()

onMounted(() => {
    if (authStore.token) navigateTo('/')
})

const login = async () => {
    isLoading.value = true
    try {
        if (await authStore.login(password.value)) {
            await navigateTo('/')
        } else {
            failed.value = true
        }
    } finally {
        isLoading.value = false
    }
}
</script>
