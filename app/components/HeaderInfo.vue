<template>
    <section class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="panel-card">
            <div class="stat-label"><i class="pi pi-power-off" /> Status</div>
            <div class="flex items-center gap-2 mt-2">
                <span class="relative flex w-2.5 h-2.5">
                    <span v-if="running" class="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping" :class="statusInfo.dot" />
                    <span class="relative inline-flex w-2.5 h-2.5 rounded-full" :class="statusInfo.dot" />
                </span>
                <span class="stat-value">{{ !data ? '…' : statusInfo.label }}</span>
            </div>
            <div class="stat-hint">{{ uptime }}</div>
        </div>

        <div class="panel-card">
            <div class="stat-label"><i class="pi pi-microchip" /> CPU</div>
            <div class="stat-value mt-2">{{ stats?.cpu_percent != null ? `${stats.cpu_percent.toFixed(0)}%` : '—' }}</div>
            <ProgressBar :value="Math.min(stats?.cpu_percent ?? 0, 100)" :showValue="false" class="!h-1.5 mt-3" />
        </div>

        <div class="panel-card">
            <div class="stat-label"><i class="pi pi-server" /> Memory</div>
            <div class="stat-value mt-2">
                {{ stats?.memory_mb != null ? formatMb(stats.memory_mb) : '—' }}
                <span v-if="stats?.memory_limit_mb" class="text-sm font-normal text-surface-500">/ {{ formatMb(stats.memory_limit_mb) }}</span>
            </div>
            <ProgressBar :value="stats?.memory_percent ?? 0" :showValue="false" class="!h-1.5 mt-3" />
        </div>

        <div class="panel-card">
            <div class="stat-label"><i class="pi pi-tag" /> Version</div>
            <div class="stat-value mt-2">{{ data?.version.installed || '—' }}</div>
            <NuxtLink v-if="data?.version.updateAvailable" to="/settings">
                <Tag severity="warn" icon="pi pi-arrow-circle-up" :value="`${data.version.latest} available`" class="mt-2" />
            </NuxtLink>
            <div v-else class="stat-hint">
                {{ data?.version.patchline }}<span v-if="data?.status.port"> · port {{ data.status.port }}/udp</span>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
import type { PanelResponseData } from '~~/server/api/panel.get'

const props = defineProps<{
    data: PanelResponseData | undefined | null
}>()

const running = computed(() => !!props.data?.status.running)

const statusInfo = computed(() => {
    if (!running.value) return { label: 'Offline', dot: 'bg-red-500' }
    switch (props.data?.stage) {
        case 'online': return { label: 'Online', dot: 'bg-emerald-400' }
        case 'error': return { label: 'Error', dot: 'bg-red-500' }
        case 'stopping': return { label: 'Stopping', dot: 'bg-amber-400' }
        case 'auth': return { label: 'Login needed', dot: 'bg-amber-400' }
        case 'starting': return { label: 'Starting', dot: 'bg-amber-400' }
        default: return { label: 'Installing', dot: 'bg-sky-400' }
    }
})
const stats = computed(() => {
    const s = props.data?.stats
    return s && !('error' in s) ? s : null
})

const formatMb = (mb: number) => mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`

const uptime = computed(() => {
    const startedAt = props.data?.status.started_at
    if (!running.value || !startedAt) return props.data?.status.status ?? ''
    const minutes = Math.floor((Date.now() - new Date(startedAt).getTime()) / 60000)
    if (minutes < 60) return `Up for ${minutes} min`
    const hours = Math.floor(minutes / 60)
    return hours < 24 ? `Up for ${hours} h ${minutes % 60} min` : `Up for ${Math.floor(hours / 24)} d ${hours % 24} h`
})
</script>

<style scoped>
.stat-label {
    @apply flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-surface-400;
}

.stat-value {
    @apply text-2xl font-semibold text-surface-0;
}

.stat-hint {
    @apply text-xs text-surface-500 mt-2;
}
</style>
