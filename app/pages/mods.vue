<template>
    <div class="flex flex-col gap-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <h1 class="page-title">Mods</h1>
                <p class="page-subtitle">
                    {{ mods.length }} installed · {{ enabledCount }} enabled · changes apply after a server restart
                </p>
            </div>
            <Uploader v-if="tab === 'installed'" chooseLabel="Upload mods" :multiple="true" accept=".jar,.zip" path="data/mods" @upload="refresh" />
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
            <ModsMod v-for="mod in filtered" :key="mod.file" :mod="mod" @refresh="refresh()" />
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

onMounted(() => refresh())
</script>
