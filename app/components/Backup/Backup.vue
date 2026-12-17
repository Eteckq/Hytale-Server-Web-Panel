<template>
    <div class="panel-card flex items-center gap-4">
        <div class="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center bg-sky-500/10 text-sky-300">
            <i class="pi pi-database" />
        </div>
        <div class="flex-1 min-w-0">
            <div class="font-medium text-surface-0 truncate font-mono text-sm">{{ backup.name }}</div>
            <div class="text-xs text-surface-500 mt-0.5">
                {{ backup.date }} · {{ Math.max(1, Math.round(backup.size / 1024 / 1024)) }} MB
            </div>
        </div>
        <div class="flex gap-1">
            <Button v-tooltip.top="'Download'" icon="pi pi-download" severity="secondary" text rounded
                @click="downloadBackup(backup.name)" />
            <Button v-tooltip.top="'Restore'" icon="pi pi-undo" severity="warn" text rounded
                @click="confirmRestoreBackup(backup.name)" />
            <Button v-tooltip.top="'Delete'" icon="pi pi-trash" severity="danger" text rounded
                @click="confirmDeleteBackup(backup.name)" />
        </div>
    </div>
    <Dialog v-model:visible="restoring" modal header="Restoring backup" :closable="false" :closeOnEscape="false">
        <div class="flex justify-center items-center overflow-hidden">
            <ProgressSpinner />
        </div>
    </Dialog>
</template>

<script setup lang="ts">
const toast = useToast();
const confirm = useConfirm();
const emit = defineEmits<{
    (e: 'refresh'): void
}>()
const props = defineProps<{
    backup: any
}>()

const restoring = ref(false)

const downloadBackup = async (backupName: string) => {
    window.open(`/api/backups/download?backupName=${encodeURIComponent(backupName)}`, '_blank')
}

const confirmDeleteBackup = async (backupName: string) => {
    confirm.require({
        message: 'Are you sure you want to delete this backup?',
        header: 'Confirmation',
        icon: 'pi pi-exclamation-triangle',
        rejectProps: {
            label: 'Cancel',
            severity: 'secondary',
            outlined: true
        },
        acceptProps: {
            label: 'Delete'
        },
        accept: () => {
            deleteBackup(backupName)
        }
    })
}

const deleteBackup = async (backupName: string) => {
    await $fetch('/api/backups/backup', {
        method: 'DELETE',
        body: { backupName: backupName }
    })
    toast.add({ severity: 'info', summary: 'Success', detail: 'Backup deleted', life: 3000 })
    emit('refresh')
}

const confirmRestoreBackup = async (backupName: string) => {
    confirm.require({
        message: 'Are you sure you want to restore this backup? Your current server data will be erased by this backup',
        header: 'Confirmation',
        icon: 'pi pi-exclamation-triangle',
        rejectProps: {
            label: 'Cancel',
            severity: 'secondary',
            outlined: true
        },
        acceptProps: {
            label: 'Restore'
        },
        accept: () => {
            restoreBackup(backupName)
        }
    })
}

const restoreBackup = async (backupName: string) => {
    restoring.value = true
    await $fetch('/api/backups/restore', {
        method: 'POST',
        body: { backupName: backupName }
    }).then(() => {
        toast.add({ severity: 'info', summary: 'Success', detail: 'Backup restored', life: 3000 })
        emit('refresh')
    }).catch(() => {
        restoring.value = false
        toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to restore backup', life: 3000 })
    }).finally(() => {
        restoring.value = false
    })
}
</script>