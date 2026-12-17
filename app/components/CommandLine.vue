<template>
    <section class="mt-3 flex flex-col gap-2">
        <div class="flex gap-2">
            <IconField class="flex-1">
                <InputIcon class="pi pi-chevron-right" />
                <InputText v-model="command" :disabled="!running" class="w-full font-mono" type="text"
                    placeholder="Send a command (without /)" @keyup.enter="execute()" @keyup.up="historyStep(1)" @keyup.down="historyStep(-1)" />
            </IconField>
            <Button icon="pi pi-send" label="Send" :disabled="!command.trim() || !running" @click="execute()" />
        </div>
        <div class="flex flex-wrap gap-2">
            <Button v-for="quick in quickCommands" :key="quick" :label="quick" size="small" severity="secondary" text
                class="!font-mono !text-xs" :disabled="!running" @click="execute(quick)" />
        </div>
    </section>
</template>

<script setup lang="ts">
const props = defineProps<{
    running: boolean | undefined
}>()

const emit = defineEmits<{
    (e: 'execute', command: string): void
}>()

const quickCommands = ['auth login device', 'auth persistence Encrypted', 'save', 'help']

const command = ref('')
const history: string[] = []
let historyIndex = -1

const execute = (value = command.value) => {
    const cmd = value.trim().replace(/^\//, '')
    if (!cmd) return
    emit('execute', cmd)
    if (history[0] !== cmd) history.unshift(cmd)
    historyIndex = -1
    command.value = ''
}

// Up / down arrows browse previously sent commands
const historyStep = (step: number) => {
    if (!history.length) return
    historyIndex = Math.max(-1, Math.min(history.length - 1, historyIndex + step))
    command.value = historyIndex === -1 ? '' : history[historyIndex]!
}
</script>
