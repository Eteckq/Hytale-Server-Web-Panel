<template>
    <div class="flex flex-col gap-4">
        <div class="flex flex-wrap gap-3">
            <SelectButton v-model="providerId" :options="providers" optionLabel="name" optionValue="id" :allowEmpty="false" />
            <IconField class="flex-1 min-w-48">
                <InputIcon class="pi pi-search" />
                <InputText v-model="query" :disabled="!ready" placeholder="Search mods" class="w-full" />
            </IconField>
            <Select v-model="sort" :options="sorts" optionLabel="label" optionValue="value" :disabled="!ready" />
        </div>

        <Message v-if="provider?.setupHint" severity="info" icon="pi pi-key">
            {{ provider.setupHint }}
        </Message>

        <Message v-else-if="error" severity="error">
            <div class="flex items-center gap-3">
                {{ error }}
                <Button label="Retry" size="small" severity="secondary" @click="load()" />
            </div>
        </Message>

        <div v-else-if="loading && !mods.length" class="flex flex-col gap-2">
            <Skeleton v-for="i in 5" :key="i" height="5rem" />
        </div>

        <template v-else-if="mods.length">
            <div class="flex flex-col gap-2 transition-opacity" :class="{ 'opacity-50': loading }">
                <div v-for="mod in mods" :key="mod.id" class="panel-card !py-3 flex items-center gap-4">
                    <div class="w-12 h-12 shrink-0 rounded-lg overflow-hidden flex items-center justify-center bg-white/5 text-surface-500">
                        <img v-if="mod.icon" :src="mod.icon" alt="" loading="lazy" referrerpolicy="no-referrer" class="w-full h-full object-cover">
                        <i v-else class="pi pi-box" />
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex items-baseline gap-2 min-w-0">
                            <a :href="mod.url" target="_blank" rel="noopener noreferrer"
                                class="font-medium text-surface-0 hover:text-sky-300 truncate">{{ mod.title }}</a>
                            <span class="text-xs text-surface-500 truncate">by {{ mod.author }}</span>
                        </div>
                        <p class="text-sm text-surface-400 line-clamp-2">{{ mod.summary }}</p>
                        <div class="text-xs text-surface-500 mt-1">
                            {{ mod.downloads.toLocaleString() }} downloads · updated {{ formatDate(mod.updatedAt) }}
                        </div>
                    </div>
                    <div class="flex flex-col sm:flex-row items-center gap-1 shrink-0">
                        <Tag v-if="sourceOf(mod)" severity="success" icon="pi pi-check" :value="sourceOf(mod)!.version" />
                        <Button v-else label="Install" icon="pi pi-download" size="small" :loading="installing === mod.id"
                            :disabled="!!installing" @click="install(mod)" />
                        <Button v-tooltip.top="'Choose a version'" aria-label="Choose a version" icon="pi pi-list"
                            severity="secondary" text rounded @click="openVersions(mod)" />
                    </div>
                </div>
            </div>
            <Paginator v-if="total > pageSize" :first="page * pageSize" :rows="pageSize" :totalRecords="total"
                template="PrevPageLink CurrentPageReport NextPageLink" @page="page = $event.page" />
        </template>

        <div v-else-if="ready && !loading" class="panel-card flex flex-col items-center gap-2 py-12 text-surface-400">
            <i class="pi pi-search text-3xl" />
            <p>No mod found</p>
        </div>

        <Dialog v-model:visible="versionsVisible" modal :header="selected?.title" :style="{ width: '40rem', maxWidth: '95vw' }">
            <div v-if="versionsLoading" class="flex flex-col gap-2">
                <Skeleton v-for="i in 3" :key="i" height="3.5rem" />
            </div>
            <Message v-else-if="versionsError" severity="error">{{ versionsError }}</Message>
            <p v-else-if="!versions.length" class="text-surface-400">No installable version published.</p>
            <ul v-else class="flex flex-col divide-y divide-white/5">
                <li v-for="version in versions" :key="version.id" class="flex items-center gap-3 py-3">
                    <div class="flex-1 min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="font-medium text-surface-0 break-all">{{ version.name }}</span>
                            <Tag v-if="version.channel !== 'release'" :value="version.channel" severity="warn" />
                            <Tag v-if="version.compatible" :value="`Made for ${serverVersion}`" severity="success" />
                        </div>
                        <div class="text-xs text-surface-500 mt-0.5">
                            {{ formatDate(version.date) }}<template v-if="version.gameVersions.length"> · Hytale {{ formatGameVersions(version.gameVersions) }}</template>
                        </div>
                        <div v-if="version.dependencies.length" class="text-xs text-surface-400 mt-0.5">
                            Requires {{ version.dependencies.map(d => d.title).join(', ') }}
                        </div>
                    </div>
                    <Tag v-if="selected && sourceOf(selected)?.versionId === version.id" severity="success" icon="pi pi-check" value="Installed" />
                    <Button v-else-if="version.downloadable" :label="selected && sourceOf(selected) ? 'Switch' : 'Install'" size="small"
                        severity="secondary" :loading="installing === version.id" :disabled="!!installing"
                        @click="install(selected!, version.id)" />
                    <a v-else :href="selected!.url" target="_blank" rel="noopener noreferrer"
                        class="text-xs text-sky-300">Website only</a>
                </li>
            </ul>
        </Dialog>
    </div>
</template>

<script setup lang="ts">
import type { Mod } from '~/pages/mods.vue'
import type { InstallResult } from '~~/server/services/ModBrowserService'
import type { ModSort, ProviderId, RemoteMod, RemoteVersion, SearchResult } from '~~/server/services/providers/types'

const props = defineProps<{
    installed: Mod[]
}>()

const emit = defineEmits<{
    (e: 'installed'): void
}>()

const toast = useToast()
const message = (error: any): string => error?.data?.statusMessage || error?.statusMessage || 'Something went wrong'
const formatDate = (date: string) => new Date(date).toLocaleDateString()
const formatGameVersions = (list: string[]) => list.length > 3 ? `${list.slice(0, 3).join(', ')} +${list.length - 3}` : list.join(', ')

const sourceOf = (mod: RemoteMod) =>
    props.installed.find(m => m.source?.provider === mod.provider && m.source.projectId === mod.id)?.source

// ---------- search ----------

const providers = ref<{ id: ProviderId, name: string, setupHint: string | null }[]>([])
const providerId = ref<ProviderId>()
const provider = computed(() => providers.value.find(p => p.id === providerId.value))
const ready = computed(() => !!provider.value && !provider.value.setupHint)

const sorts: { label: string, value: ModSort }[] = [
    { label: 'Most downloaded', value: 'downloads' },
    { label: 'Recently updated', value: 'updated' },
    { label: 'Relevance', value: 'relevance' },
]
const query = ref('')
const sort = ref<ModSort>('downloads')
const page = ref(0)
const mods = ref<RemoteMod[]>([])
const total = ref(0)
const pageSize = ref(20)
const loading = ref(false)
const error = ref('')

let lastRequest = 0
const load = async () => {
    const request = ++lastRequest // ignore answers that arrive after a newer search
    if (!ready.value) return
    loading.value = true
    error.value = ''
    try {
        const result = await $fetch<SearchResult & { pageSize: number }>('/api/mods/browse/search' as string, {
            query: { provider: providerId.value, q: query.value, sort: sort.value, page: page.value },
        })
        if (request !== lastRequest) return
        mods.value = result.mods
        total.value = result.total
        pageSize.value = result.pageSize
    } catch (e) {
        if (request === lastRequest) error.value = message(e)
    } finally {
        if (request === lastRequest) loading.value = false
    }
}

const reload = () => {
    if (page.value === 0) load()
    else page.value = 0 // triggers the page watcher
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(query, () => {
    clearTimeout(debounce)
    debounce = setTimeout(reload, 400)
})
watch(sort, reload)
watch(page, load)
watch(providerId, () => {
    mods.value = []
    total.value = 0
    error.value = ''
    loading.value = false
    reload()
})
onUnmounted(() => clearTimeout(debounce))

onMounted(async () => {
    try {
        providers.value = await $fetch<typeof providers.value>('/api/mods/browse/providers' as string)
        providerId.value = (providers.value.find(p => !p.setupHint) ?? providers.value[0])?.id
    } catch (e) {
        error.value = message(e)
    }
})

// ---------- versions ----------

type Version = RemoteVersion & { compatible: boolean }
const selected = ref<RemoteMod | null>(null)
const versionsVisible = ref(false)
const versionsLoading = ref(false)
const versionsError = ref('')
const versions = ref<Version[]>([])
const serverVersion = ref<string | null>(null)

const openVersions = async (mod: RemoteMod) => {
    selected.value = mod
    versions.value = []
    versionsError.value = ''
    versionsVisible.value = true
    versionsLoading.value = true
    try {
        const result = await $fetch<{ serverVersion: string | null, versions: Version[] }>('/api/mods/browse/versions' as string, {
            query: { provider: mod.provider, id: mod.id },
        })
        if (selected.value !== mod) return
        versions.value = result.versions
        serverVersion.value = result.serverVersion
    } catch (e) {
        if (selected.value === mod) versionsError.value = message(e)
    } finally {
        if (selected.value === mod) versionsLoading.value = false
    }
}

// ---------- install ----------

const installing = ref<string | null>(null)

const install = async (mod: RemoteMod, versionId?: string) => {
    installing.value = versionId ?? mod.id
    try {
        const result = await $fetch<InstallResult>('/api/mods/browse/install' as string, {
            method: 'POST', body: { provider: mod.provider, id: mod.id, versionId },
        })
        toast.add({
            severity: 'success', summary: `${mod.title} installed`,
            detail: `${result.installed.map(i => `${i.title} ${i.version}`).join(', ')}. Restart the server to apply.`, life: 6000,
        })
        for (const warning of result.warnings) toast.add({ severity: 'warn', summary: 'Warning', detail: warning, life: 10000 })
        versionsVisible.value = false
    } catch (e) {
        toast.add({ severity: 'error', summary: `Could not install ${mod.title}`, detail: message(e), life: 8000 })
    } finally {
        installing.value = null
        emit('installed') // also after a failure: dependencies may have been installed
    }
}
</script>
