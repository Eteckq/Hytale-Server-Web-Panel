<template>
    <Message v-if="actionRequired" severity="warn" class="mb-3">
        <div class="flex flex-wrap items-center gap-3">
            <i class="pi pi-exclamation-triangle" />
            <span class="flex-1">{{ actionRequired.message }}</span>
            <a v-if="actionRequired.type === 'authorization'" :href="actionRequired.url" target="_blank" rel="noopener">
                <Button size="small" icon="pi pi-external-link" :label="`Authorize device · ${actionRequired.code}`" />
            </a>
            <Button v-else size="small" icon="pi pi-play" :label="actionRequired.command"
                @click="emit('executeCommand', actionRequired.command)" />
        </div>
    </Message>
    <section class="panel-card overflow-hidden p-0">
        <div class="flex items-center gap-2 px-4 py-2 border-b border-white/5 text-xs text-surface-400">
            <span class="w-2.5 h-2.5 rounded-full bg-red-500/70" />
            <span class="w-2.5 h-2.5 rounded-full bg-yellow-500/70" />
            <span class="w-2.5 h-2.5 rounded-full bg-green-500/70" />
            <span class="ml-2 font-mono">server console</span>
        </div>
        <div ref="terminalRef" class="p-3 h-[55vh]"></div>
    </section>
</template>

<script setup lang="ts">
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css'

const emit = defineEmits<{
    (e: 'executeCommand', command: string): void
}>()

type ActionRequired =
    | {
        type: 'authorization'
        code: string
        message: string
        url: string
    }
    | {
        type: 'command'
        command: string
        message: string
    }
    | null

const actionRequired = ref<ActionRequired | null>(null)

const terminalRef = ref<HTMLElement | null>(null)
let terminal: Terminal | null = null
let fitAddon: FitAddon | null = null
let detachListeners: (() => void) | null = null

// Fit on resize
const handleResize = () => {
    if (fitAddon) {
        fitAddon.fit()
    }
}



type LogRule =
    | {
        patterns: RegExp[]
        type: 'authorization'
        handler: (match: RegExpMatchArray) => ActionRequired
    }
    | {
        patterns: RegExp[]
        type: 'command'
        command: string
        message?: string
    }

function analyseLogToCheckIfActionRequired(log: string) {
    // Start from end of log
    const logToAnalyse = log.split('\n').reverse().slice(0, 50).join('\n')
    const rules: LogRule[] = [
        {
            patterns: [/user_code=(\w+)/],
            type: 'authorization',
            handler: (match) => {
                const code = match[1]
                if (!code) {
                    return null
                }
                return {
                    type: 'authorization',
                    code,
                    message: `Authorization required! Click here to authorize`,
                    url: `https://oauth.accounts.hytale.com/oauth2/device/verify?user_code=${code}`,
                }
            },
        },
        {
            patterns: [/WARNING: Credentials stored in memory only/],
            type: 'command',
            command: 'auth persistence Encrypted',
            message: `Authorization recommendation: Click here set persistence auth`,
        },
        {
            patterns: [/No server tokens configured\. Use \/auth login to authenticate/],
            type: 'command',
            command: 'auth login device',
        },
    ]

    for (const rule of rules) {
        for (const pattern of rule.patterns) {
            const match = logToAnalyse.match(pattern)
            if (match) {
                if (rule.type === 'authorization') {
                    const action = rule.handler(match)
                    if (action) {
                        actionRequired.value = action
                        return
                    }
                } else {
                    actionRequired.value = {
                        type: 'command',
                        command: rule.command,
                        message: rule.message || `Action required! Click to execute`,
                    }
                    return
                }
            }
        }
    }

    // No rule matched
    actionRequired.value = null
}


onMounted(async () => {
    if (!terminalRef.value) return

    fitAddon = new FitAddon();
    terminal = new Terminal({
        theme: {
            background: '#0b0f17',
            foreground: '#d4d4d8',
        },
        scrollback: 5000,
        cursorBlink: false,
        allowTransparency: true,
        disableStdin: true,

        fontSize: 13,
        fontFamily: 'ui-monospace, "Cascadia Code", Menlo, Consolas, monospace',
    })
    terminal.loadAddon(fitAddon);

    terminal.open(terminalRef.value)
    fitAddon.fit()
    window.addEventListener('resize', handleResize)

    const logsStore = useLogsStore()

    try {
        // Display history first
        const history = logsStore.getLogHistory()
        for (const log of history) {
            terminal.write(log)
            analyseLogToCheckIfActionRequired(log)
        }

        // Setup stream with events
        const eventTarget = await logsStore.getOrCreateEventTarget()

        const onData = ((e: CustomEvent<string>) => {
            if (terminal && e.detail) {
                terminal.write(e.detail)
                analyseLogToCheckIfActionRequired(e.detail)
            }
        }) as EventListener
        const onEnd = () => terminal?.writeln('\r\n\x1b[33mLog stream ended\x1b[0m')
        const onError = ((e: CustomEvent<string>) => {
            console.error('Log stream error:', e.detail)
            terminal?.writeln(`\r\n\x1b[31mError: ${e.detail}\x1b[0m`)
        }) as EventListener

        eventTarget.addEventListener('data', onData)
        eventTarget.addEventListener('end', onEnd)
        eventTarget.addEventListener('error', onError)
        detachListeners = () => {
            eventTarget.removeEventListener('data', onData)
            eventTarget.removeEventListener('end', onEnd)
            eventTarget.removeEventListener('error', onError)
        }

    } catch (error) {
        console.error('Error setting up log stream:', error)
        if (terminal) {
            terminal.writeln('\r\n\x1b[31mError: Failed to connect to log stream\x1b[0m')
        }
    }
})

onUnmounted(() => {
    detachListeners?.()
    if (terminal) {
        terminal.dispose()
    }
    window.removeEventListener('resize', handleResize)
})
</script>
