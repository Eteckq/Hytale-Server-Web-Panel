<template>
    <div class="flex flex-col gap-6">
        <div>
            <h1 class="page-title">Settings</h1>
            <p class="page-subtitle">Server version and updates</p>
        </div>

        <div class="panel-card flex flex-col gap-5 max-w-2xl">
            <div class="flex items-center justify-between">
                <h2 class="font-semibold text-surface-0">Server version</h2>
                <Tag v-if="isupToDate" severity="success" icon="pi pi-check" value="Up to date" />
                <Tag v-else-if="data?.lastVersion.version" severity="warn" icon="pi pi-arrow-circle-up" value="Update available" />
            </div>

            <div class="grid grid-cols-3 gap-4">
                <div>
                    <div class="setting-label">Installed</div>
                    <div class="setting-value">{{ data?.installedVersion || '—' }}</div>
                </div>
                <div>
                    <div class="setting-label">Latest</div>
                    <div class="setting-value flex items-center gap-1">
                        {{ data?.lastVersion.version || '—' }}
                        <Button icon="pi pi-refresh" text rounded size="small" :loading="refreshLastVersionReq.pending.value"
                            v-tooltip.top="data?.lastVersion.timestamp ? `Checked at ${new Date(data.lastVersion.timestamp).toLocaleString()}` : 'Not checked yet'"
                            @click="refreshLastVersion()" />
                    </div>
                </div>
                <div>
                    <div class="setting-label">Patchline</div>
                    <div class="setting-value flex items-center gap-1">
                        {{ data?.patchline }}
                        <i class="pi pi-info-circle text-xs text-surface-500"
                            v-tooltip.top="'Change the HYTALE_PATCHLINE environment variable and restart the manager'" />
                    </div>
                </div>
            </div>

            <Message v-if="data?.downloaderAuth === 'expired' || data?.downloaderAuth === 'missing'" severity="warn" icon="pi pi-key">
                {{ data.downloaderAuth === 'expired' ? 'The Hytale account login has expired.' : 'No Hytale account is logged in.' }}
                Click the button below, then authorize the device from the Dashboard console to log in again.
            </Message>

            <p class="text-xs text-surface-500">
                The latest version is checked automatically every few hours. Updating stops the server, re-downloads the
                server files (worlds, mods and configs are kept) and starts it again.
            </p>

            <Button :loading="pending" :label="updateAvailable ? 'Update server' : 'Reinstall server'"
                :icon="updateAvailable ? 'pi pi-download' : 'pi pi-replay'" :severity="updateAvailable ? 'warn' : 'secondary'"
                @click="confirmDeleteServer()" />
        </div>

        <ServerProgress ref="progressRef" class="max-w-2xl" @done="refresh" />
    </div>
</template>

<style scoped>
.setting-label {
    @apply text-xs uppercase tracking-wider text-surface-500;
}

.setting-value {
    @apply mt-1 text-lg font-semibold text-surface-0 font-mono;
}
</style>

<script setup lang="ts">
const toast = useToast()
const confirm = useConfirm()
const { data, refresh, pending } = await useApi('/api/settings/settings', { immediate: false })
const refreshLastVersionReq = await useApi('/api/settings/refresh-version', { immediate: false })

onMounted(async () => {
    refresh()
})

const updateAvailable = computed(() => !!data.value?.lastVersion.version && !isupToDate.value)

const isupToDate = computed(() => {
    const last = data.value?.lastVersion.version
    return !!last && last == data.value?.installedVersion
})


const confirmDeleteServer = async () => {
    confirm.require({
        message: 'Are you sure you want to reinstall the server ? Only server files will be deleted & re-installed. Doing a backup before is recommended.',
        header: 'Confirmation',
        icon: 'pi pi-exclamation-triangle',
        rejectProps: {
            label: 'Cancel',
            severity: 'secondary',
            outlined: true
        },
        acceptProps: {
            label: 'Reinstall'
        },
        accept: () => {
            reinstallServer()
        }
    })
}
const progressRef = ref<{ refresh: () => void } | null>(null)

async function reinstallServer() {
    progressRef.value?.refresh()
    const result = await $fetch('/api/settings/server', { method: "DELETE" })
    progressRef.value?.refresh()
    toast.add({
        severity: 'info', summary: 'Success', detail: 'Server has been deleted. Hytale server has been started to download it again', life: 3000
    })
}

const refreshLastVersion = async () => {
    await refreshLastVersionReq.refresh()
    toast.add({
        severity: 'info', summary: 'Success', detail: 'Last version has been refreshed', life: 3000
    })
    await refresh()
}
</script>