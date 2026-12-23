<template>
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <h1 class="page-title">Mods</h1>
                <p class="page-subtitle">
                    {{ mods.length }} installed · {{ enabledCount }} enabled · changes apply after a server restart
                </p>
            </div>
            <div v-if="tab === 'installed'" class="flex flex-wrap gap-2">
                <Button v-if="updates.length" :label="`Update all (${updates.length})`" icon="pi pi-arrow-circle-up"
                    :loading="!!updatingFile" @click="updateMods([...updates])" />
                <Button v-else-if="hasTracked" label="Check for updates" icon="pi pi-refresh" severity="secondary"
                    :loading="checking" @click="checkUpdates(true)" />
                <Uploader chooseLabel="Upload mods" :multiple="true" accept=".jar,.zip" path="data/mods" @upload="refresh" />
            </div>
        </div>

        <SelectButton v-model="tab" :options="tabs" optionLabel="label" optionValue="value" :allowEmpty="false" class="self-start" />

        <ModsBrowser v-if="tab === 'browse'" :installed="mods" @installed="refresh()" />

        <template v-else>
        <IconField v-if="mods.length > 5">
            <InputIcon class="pi pi-search" />
            <InputText v-model="search" placeholder="Search a mod" class="w-full" />
        </IconField>

        <div v-if="pending && !data" class="flex flex-col gap-2">
            <Skeleton v-for="i in 3" :key="i" height="4rem" />
        </div>
        <div v-else-if="filtered.length" class="flex flex-col gap-2">
            <ModsMod v-for="mod in filtered" :key="mod.file" :mod="mod" :update="updates.find(u => u.file === mod.file)"
                :updating="updatingFile === mod.file" :busy="!!updatingFile" @refresh="refresh()"
                @update="updateMods(updates.filter(u => u.file === mod.file))" />
        </div>
        <div v-else class="panel-card flex flex-col items-center gap-2 py-12 text-surface-400">
            <i class="pi pi-box text-3xl" />
            <p>{{ search ? 'No mod matches your search' : 'No mod installed yet. Browse mods or upload .jar / .zip files to get started.' }}</p>
            <Button v-if="!search" label="Browse mods" icon="pi pi-search" severity="secondary" class="mt-2" @click="tab = 'browse'" />
        </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import type { InstallResult, ModUpdate, UpdateCheck } from '~~/server/services/ModBrowserService'

const { data, refresh, pending } = await useApi('/api/mods/mods', { immediate: false })
export type Mod = NonNullable<typeof data.value>['installed'][number]

const tab = ref<'installed' | 'browse'>('installed')
const tabs = [
    { label: 'Installed', value: 'installed' },
    { label: 'Browse', value: 'browse' },
]

const search = ref('')
const mods = computed(() => data.value?.installed ?? [])
const enabledCount = computed(() => mods.value.filter(m => m.enabled).length)
const filtered = computed(() => {
    const q = search.value.trim().toLowerCase()
    return q ? mods.value.filter(m => m.name.toLowerCase().includes(q) || m.file.toLowerCase().includes(q)) : mods.value
})

// ---------- updates ----------

const toast = useToast()
const message = (error: any): string => error?.data?.statusMessage || 'Something went wrong'
/** Only mods installed from the browser have a known source */
const hasTracked = computed(() => mods.value.some(m => m.source))
const found = ref<ModUpdate[]>([])
// Ignore updates of mods deleted or switched to another version since the check
const updates = computed(() => found.value.filter(u =>
    mods.value.some(m => m.file === u.file && m.source?.projectId === u.projectId && m.source.versionId !== u.versionId)))
const checking = ref(false)
const updatingFile = ref<string | null>(null)

const checkUpdates = async (manual = false) => {
    checking.value = true
    try {
        const result = await $fetch<UpdateCheck>('/api/mods/browse/updates' as string)
        found.value = result.updates
        if (!manual) return
        for (const { title, reason } of result.failed) {
            toast.add({ severity: 'warn', summary: `Could not check ${title}`, detail: reason, life: 6000 })
        }
        if (!result.updates.length && !result.failed.length) {
            toast.add({ severity: 'success', summary: 'All mods are up to date', life: 3000 })
        }
    } catch (error) {
        if (manual) toast.add({ severity: 'error', summary: 'Update check failed', detail: message(error), life: 6000 })
    } finally {
        checking.value = false
    }
}

const updateMods = async (list: ModUpdate[]) => {
    const done: string[] = []
    for (const update of list) {
        updatingFile.value = update.file
        try {
            const { installed, warnings } = await $fetch<InstallResult>('/api/mods/browse/install' as string, {
                method: 'POST', body: { provider: update.provider, id: update.projectId, versionId: update.versionId },
            })
            done.push(...installed.map(i => `${i.title} ${i.version}`))
            for (const warning of warnings) toast.add({ severity: 'warn', summary: 'Warning', detail: warning, life: 10000 })
        } catch (error) {
            toast.add({ severity: 'error', summary: `Could not update ${update.file}`, detail: message(error), life: 8000 })
        }
        await refresh()
    }
    updatingFile.value = null
    if (done.length) {
        toast.add({ severity: 'success', summary: 'Mods updated', detail: `${done.join(', ')}. Restart the server to apply.`, life: 6000 })
    }
}

onMounted(async () => {
    await refresh()
    if (hasTracked.value) checkUpdates()
})
</script>
