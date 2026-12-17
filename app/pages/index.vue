<template>
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <h1 class="page-title">Dashboard</h1>
                <p class="page-subtitle">{{ data?.status.name || 'Hytale server' }}</p>
            </div>
            <ActionButtons :running="data?.status.running" @refresh="onAction" />
        </div>

        <Message v-if="data?.version.downloaderAuth === 'expired'" severity="warn" icon="pi pi-key">
            The Hytale account login has expired: version checks and updates are paused.
            <NuxtLink to="/settings" class="underline font-medium">Log in again from Settings</NuxtLink>.
        </Message>

        <ServerProgress ref="progressRef" @done="refresh" />

        <HeaderInfo :data="data" />

        <div>
            <Console @executeCommand="execute" />
            <CommandLine :running="data?.status.running" @execute="execute" />
        </div>
    </div>
</template>

<script setup lang="ts">
const toast = useToast()
const { data, refresh } = await useApi('/api/panel', { immediate: false })

// Keep status and stats fresh while the dashboard is open
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
    refresh()
    timer = setInterval(() => refresh(), 5000)
})
onUnmounted(() => clearInterval(timer))

const progressRef = ref<{ refresh: () => void } | null>(null)
const onAction = () => {
    refresh()
    progressRef.value?.refresh()
}

const execute = async (command: string) => {
    const result = await $fetch<{ success: boolean, message: string }>('/api/server/execute', {
        method: 'POST',
        body: { command },
    }).catch(() => null)
    if (!result?.success) {
        toast.add({ severity: 'error', summary: 'Command failed', detail: result?.message || command, life: 3000 })
    }
}
</script>
