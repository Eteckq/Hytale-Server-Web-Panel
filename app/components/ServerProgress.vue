<template>
    <Transition name="fade">
        <section v-if="visible && progress" class="panel-card flex flex-col gap-4"
            :class="{ '!border-red-500/30': progress.stage === 'error', '!border-emerald-500/30': progress.stage === 'online' }">
            <div class="flex items-center gap-3">
                <i :class="current.icon" class="text-lg" />
                <div class="flex-1">
                    <div class="font-semibold text-surface-0">{{ current.title }}</div>
                    <div class="text-xs text-surface-400">{{ progress.message || current.hint }}</div>
                </div>
                <span v-if="progress.stage === 'downloading' && progress.percent != null"
                    class="text-lg font-semibold font-mono text-sky-300">{{ progress.percent.toFixed(0) }}%</span>
            </div>

            <ProgressBar v-if="progress.stage === 'downloading' && progress.percent != null"
                :value="progress.percent" :showValue="false" class="!h-2" />
            <ProgressBar v-else-if="active && progress.stage !== 'auth' && progress.stage !== 'error'"
                mode="indeterminate" class="!h-2" />
            <div v-if="progress.detail" class="text-xs font-mono text-surface-500 -mt-2">{{ progress.detail }}</div>

            <div v-if="progress.stage === 'auth' && progress.auth" class="flex flex-wrap items-center gap-3">
                <a :href="progress.auth.url" target="_blank" rel="noopener">
                    <Button icon="pi pi-external-link" :label="`Authorize device · ${progress.auth.code}`" />
                </a>
                <span class="text-xs text-surface-400">The download starts as soon as you log in.</span>
            </div>

            <ol class="flex items-center gap-2 text-xs">
                <li v-for="(step, i) in steps" :key="step" class="flex items-center gap-2 flex-1">
                    <span class="w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[10px] font-semibold"
                        :class="i < currentStep ? 'bg-emerald-500/20 text-emerald-300'
                            : i === currentStep ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50'
                                : 'bg-white/5 text-surface-500'">
                        <i v-if="i < currentStep" class="pi pi-check !text-[10px]" />
                        <template v-else>{{ i + 1 }}</template>
                    </span>
                    <span :class="i === currentStep ? 'text-surface-0' : 'text-surface-500'">{{ step }}</span>
                    <span v-if="i < steps.length - 1" class="flex-1 h-px bg-white/10" />
                </li>
            </ol>
        </section>
    </Transition>
</template>

<script setup lang="ts">
import type { Flow, Progress, Stage } from '~~/server/services/ProgressService'

const emit = defineEmits<{
    (e: 'done'): void
}>()

const props = withDefaults(defineProps<{
    /** Keep the card visible even when nothing is happening */
    alwaysVisible?: boolean
}>(), { alwaysVisible: false })

const FLOW_STEPS: Record<Flow, string[]> = {
    install: ['Stop', 'Download', 'Extract', 'Start', 'Online'],
    reset: ['Stop', 'Backup', 'Reset', 'Start', 'Online'],
}
// Step index of each stage in a world reset (other stages keep their install index)
const RESET_STEP: Partial<Record<Stage, number>> = { backup: 1, resetting: 2, preparing: 3, starting: 3 }
const STAGE_INFO: Record<Stage, { title: string, hint: string, icon: string, step: number }> = {
    offline: { title: 'Server offline', hint: 'Start the server to bring it online', icon: 'pi pi-power-off text-surface-400', step: 0 },
    stopping: { title: 'Stopping the server', hint: 'Saving the world and shutting down…', icon: 'pi pi-spin pi-spinner text-sky-300', step: 0 },
    preparing: { title: 'Preparing', hint: 'Updating the downloader and checking server files…', icon: 'pi pi-spin pi-spinner text-sky-300', step: 1 },
    auth: { title: 'Hytale login required', hint: 'Authorize this device with your Hytale account', icon: 'pi pi-key text-amber-300', step: 1 },
    downloading: { title: 'Downloading server files', hint: 'Fetching the latest Hytale server…', icon: 'pi pi-download text-sky-300', step: 1 },
    extracting: { title: 'Extracting', hint: 'Unpacking the server files…', icon: 'pi pi-spin pi-spinner text-sky-300', step: 2 },
    starting: { title: 'Starting the server', hint: 'Loading assets and worlds…', icon: 'pi pi-spin pi-spinner text-sky-300', step: 3 },
    online: { title: 'Server online', hint: 'Everything is up and running', icon: 'pi pi-check-circle text-emerald-400', step: 5 },
    error: { title: 'Something went wrong', hint: 'Check the console for details', icon: 'pi pi-times-circle text-red-400', step: -1 },
    backup: { title: 'Creating a backup', hint: 'Saving the current world before deleting it…', icon: 'pi pi-spin pi-spinner text-sky-300', step: 1 },
    resetting: { title: 'Resetting the world', hint: 'Deleting the current world…', icon: 'pi pi-spin pi-spinner text-sky-300', step: 2 },
}
const ACTIVE = new Set<Stage>(['stopping', 'backup', 'resetting', 'preparing', 'auth', 'downloading', 'extracting', 'starting', 'error'])

const progress = ref<Progress | null>(null)
const lastActiveAt = ref(0)

const active = computed(() => !!progress.value && ACTIVE.has(progress.value.stage))
const current = computed(() => STAGE_INFO[progress.value?.stage ?? 'offline'])
const flow = computed<Flow>(() => progress.value?.flow ?? 'install')
const steps = computed(() => FLOW_STEPS[flow.value])
const currentStep = computed(() => {
    const stage = progress.value?.stage ?? 'offline'
    return (flow.value === 'reset' ? RESET_STEP[stage] : undefined) ?? current.value.step
})
// Show while something happens, and a few seconds after it finished
const visible = computed(() => props.alwaysVisible || active.value || Date.now() - lastActiveAt.value < 8000)

let timer: ReturnType<typeof setTimeout> | undefined
let stopped = false
/** Poll fast for a while after an action, before the server reports anything */
let fastUntil = 0

const poll = async () => {
    try {
        const next = await $fetch<Progress>('/api/server/progress')
        const wasActive = active.value
        progress.value = next
        if (active.value) lastActiveAt.value = Date.now()
        if (wasActive && next.stage === 'online') emit('done')
    } catch { /* keep the last state */ }
    if (!stopped) timer = setTimeout(poll, active.value || Date.now() < fastUntil ? 1000 : 4000)
}

/** Call after triggering an action to switch to fast polling right away */
const refresh = () => {
    clearTimeout(timer)
    lastActiveAt.value = Date.now()
    fastUntil = Date.now() + 15_000
    poll()
}
defineExpose({ refresh })

onMounted(poll)
onUnmounted(() => {
    stopped = true
    clearTimeout(timer)
})
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
    transition: opacity .3s, transform .3s;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
    transform: translateY(-4px);
}
</style>
