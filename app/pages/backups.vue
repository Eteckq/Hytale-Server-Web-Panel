<template>
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <h1 class="page-title">Backups</h1>
                <p class="page-subtitle">Snapshots of your world, mods and configuration</p>
            </div>
            <div class="flex gap-2">
                <Uploader chooseLabel="Import .zip" :multiple="false" accept=".zip" path="backups" @upload="refresh" />
                <Button icon="pi pi-plus" label="Create backup" :loading="creating" @click="createBackup" />
            </div>
        </div>

        <Message severity="secondary" icon="pi pi-info-circle">
            To import an existing world, zip the folder containing <code>universe/</code>, <code>mods/</code> and the
            <code>*.json</code> files, import it here, then restore it.
        </Message>

        <div v-if="pending && !data" class="grid md:grid-cols-2 gap-4">
            <Skeleton v-for="i in 2" :key="i" height="7rem" />
        </div>
        <div v-else-if="data?.backups.length" class="grid md:grid-cols-2 gap-4">
            <Backup v-for="backup in data.backups" :key="backup.name" :backup="backup" @refresh="refresh()" />
        </div>
        <div v-else class="panel-card flex flex-col items-center gap-2 py-12 text-surface-400">
            <i class="pi pi-history text-3xl" />
            <p>No backup yet</p>
        </div>
    </div>
</template>

<script setup lang="ts">
const toast = useToast()
const { data, refresh, pending } = await useApi('/api/backups/backups', { immediate: false })
onMounted(() => refresh())

const creating = ref(false)
const createBackup = async () => {
    creating.value = true
    try {
        await $fetch('/api/backups/create', { method: 'POST' })
        toast.add({ severity: 'success', summary: 'Backup created', life: 3000 })
        refresh()
    } catch {
        toast.add({ severity: 'error', summary: 'Backup failed', life: 5000 })
    } finally {
        creating.value = false
    }
}
</script>
