<template>
    <div class="panel-card !py-3 flex items-center gap-4 transition-opacity" :class="{ 'opacity-60': !mod.enabled }">
        <div class="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center"
            :class="mod.enabled ? 'bg-sky-500/10 text-sky-300' : 'bg-white/5 text-surface-500'">
            <img v-if="mod.source?.icon" :src="mod.source.icon" alt="" loading="lazy" referrerpolicy="no-referrer"
                class="w-full h-full rounded-lg object-cover">
            <i v-else class="pi pi-box" />
        </div>
        <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
                <span class="font-medium text-surface-0 truncate">{{ mod.source?.title || mod.name }}</span>
                <Tag v-if="mod.source?.version || mod.version" :value="mod.source?.version || mod.version" severity="secondary" class="!text-xs" />
            </div>
            <div class="text-xs text-surface-500 truncate font-mono">{{ mod.file }}</div>
        </div>
        <div class="flex items-center gap-1">
            <Button v-if="update" v-tooltip.top="update.compatible ? 'Update available' : 'Not listed for your Hytale version, it may not load'"
                :label="update.version" icon="pi pi-arrow-circle-up" size="small" :severity="update.compatible ? 'info' : 'warn'"
                :loading="updating" :disabled="busy" class="max-w-40 mr-1" :pt="{ label: { class: 'truncate' } }"
                :aria-label="`Update to ${update.version}`" @click="emit('update')" />
            <a v-if="mod.source" :href="mod.source.url" target="_blank" rel="noopener noreferrer">
                <Button v-tooltip.top="`Open on ${mod.source.provider === 'curseforge' ? 'CurseForge' : 'Modtale'}`"
                    icon="pi pi-external-link" severity="secondary" text rounded />
            </a>
            <Button v-if="mod.directoryConfig" v-tooltip.top="'Edit configuration'" icon="pi pi-cog" severity="secondary"
                text rounded @click="visible = true" />
            <Button v-tooltip.top="'Delete'" icon="pi pi-trash" severity="danger" text rounded :disabled="busy" @click="confirmDelete()" />
            <ToggleSwitch v-tooltip.top="mod.enabled ? 'Disable' : 'Enable'" :modelValue="mod.enabled" :disabled="busy" class="ml-2"
                @update:modelValue="toggleMod()" />
        </div>
    </div>

    <Dialog v-model:visible="visible" modal :header="`${mod.name} configuration`" :style="{ width: '80%', height: '80%' }">
        <FileTree :initialPath="`/mods/${mod.directoryConfig}`" />
    </Dialog>
</template>

<script setup lang="ts">
import type { Mod } from '~/pages/mods.vue'
import type { ModUpdate } from '~~/server/services/ModBrowserService'

const props = defineProps<{
    mod: Mod
    update?: ModUpdate
    /** This mod is being updated */
    updating?: boolean
    /** Any mod is being updated */
    busy?: boolean
}>()

const emit = defineEmits<{
    (e: 'refresh'): void
    (e: 'update'): void
}>()

const visible = ref(false)
const confirm = useConfirm()
const toast = useToast()

const showError = (summary: string, error: any) =>
    toast.add({ severity: 'error', summary, detail: error?.data?.statusMessage || 'Something went wrong', life: 8000 })

const toggleMod = async () => {
    try {
        await $fetch('/api/mods/toggle', { method: 'PATCH', body: { modFile: props.mod.file } })
    } catch (error) {
        showError(`Could not ${props.mod.enabled ? 'disable' : 'enable'} ${props.mod.file}`, error)
    }
    emit('refresh')
}

const confirmDelete = () => {
    confirm.require({
        message: `Delete ${props.mod.file}? Its configuration folder is kept. Restart the server to apply.`,
        header: 'Delete mod',
        icon: 'pi pi-exclamation-triangle',
        rejectProps: { label: 'Cancel', severity: 'secondary', outlined: true },
        acceptProps: { label: 'Delete', severity: 'danger' },
        accept: async () => {
            try {
                await $fetch('/api/mods/mod', { method: 'DELETE', body: { modFile: props.mod.file } })
                toast.add({ severity: 'success', summary: 'Mod deleted', detail: `${props.mod.file} was removed. Restart the server to unload it.`, life: 6000 })
            } catch (error) {
                showError(`Could not delete ${props.mod.file}`, error)
            }
            emit('refresh')
        },
    })
}
</script>
