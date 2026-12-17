<template>
    <div class="flex gap-2">
        <Button icon="pi pi-play" label="Start" severity="success" :disabled="running || busy" :loading="startFetch.pending.value" @click="run(startFetch)" />
        <Button icon="pi pi-refresh" label="Restart" severity="secondary" :disabled="!running || busy" :loading="restartFetch.pending.value" @click="run(restartFetch)" />
        <Button icon="pi pi-stop" label="Stop" severity="danger" outlined :disabled="!running || busy" :loading="stopFetch.pending.value" @click="run(stopFetch)" />
    </div>
</template>

<script setup lang="ts">
const emit = defineEmits<{
    (e: 'refresh'): void
}>()

const props = defineProps<{
    running: boolean | undefined
}>()

const startFetch = await useApi('/api/server/start', { method: 'POST', immediate: false })
const stopFetch = await useApi('/api/server/stop', { method: 'POST', immediate: false })
const restartFetch = await useApi('/api/server/restart', { method: 'POST', immediate: false })

const busy = computed(() => props.running === undefined
    || startFetch.pending.value || stopFetch.pending.value || restartFetch.pending.value)

const run = async (req: { execute: () => Promise<void> }) => {
    await req.execute()
    emit('refresh')
}
</script>
