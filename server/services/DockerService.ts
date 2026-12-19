import Docker from 'dockerode'
import { Readable } from 'stream'
import { EventEmitter } from 'events'

type Container = Docker.Container
type ContainerInfo = Docker.ContainerInspectInfo

const STOP_TIMEOUT_SECONDS = 30 // let the server save the world before SIGKILL
const MAX_HISTORY_BYTES = 256 * 1024
const INSPECT_CACHE_MS = 1000

class DockerService extends EventEmitter {
    private docker = new Docker({ socketPath: '/var/run/docker.sock' })
    private containerName: string | null = null
    private attachStream: NodeJS.ReadWriteStream | null = null
    private inspectCache: { at: number, info: Promise<ContainerInfo> } | null = null

    public currentLogStream: Readable | null = null
    private logHistory: Buffer[] = []
    private historySize = 0

    // ---------- container lookup ----------

    public async getHytaleContainer(): Promise<Container> {
        if (this.containerName) return this.docker.getContainer(this.containerName)

        const identifier = process.env.IDENTIFIER
        const containers = await this.docker.listContainers({
            all: true,
            filters: { label: [`hytale.server=${identifier}`] },
        })
        const name = containers[0]?.Names?.[0]?.replace(/^\//, '')
        if (!name) throw new Error(`Could not find Hytale container with label 'hytale.server=${identifier}'`)

        this.containerName = name
        return this.docker.getContainer(name)
    }

    /** Inspect with a short cache: status is polled by every client and by the log route */
    private async inspect(fresh = false): Promise<ContainerInfo> {
        if (!fresh && this.inspectCache && Date.now() - this.inspectCache.at < INSPECT_CACHE_MS) {
            return this.inspectCache.info
        }
        const info = this.getHytaleContainer().then(c => c.inspect())
        this.inspectCache = { at: Date.now(), info }
        info.catch(() => {
            this.inspectCache = null
            this.containerName = null // container may have been recreated
        })
        return info
    }

    private async isRunning(fresh = true) {
        return (await this.inspect(fresh)).State.Running
    }

    // ---------- status ----------

    public async getStatus() {
        try {
            const info = await this.inspect()
            return {
                status: info.State.Status,
                running: info.State.Running,
                name: info.Name.replace(/^\//, ''),
                created: info.Created,
                started_at: info.State.StartedAt,
                port: info.NetworkSettings?.Ports?.['5520/udp']?.[0]?.HostPort ?? null,
            }
        } catch (error) {
            return {
                status: 'error',
                running: false,
                error: error instanceof Error ? error.message : 'Unknown error',
            }
        }
    }

    public async getStats() {
        try {
            const info = await this.inspect()
            if (!info.State.Running) return { error: 'Container not running' }
            const stats = await (await this.getHytaleContainer()).stats({ stream: false })

            const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage
            const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage
            const cpuCount = stats.cpu_stats.online_cpus || 1
            // Percentage of the CPUs the container may use (its limit, or every host CPU)
            const cpuLimit = info.HostConfig?.NanoCpus ? info.HostConfig.NanoCpus / 1e9 : cpuCount
            const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * cpuCount * 100 / cpuLimit : 0

            const memoryUsage = stats.memory_stats.usage || 0
            const memoryLimit = stats.memory_stats.limit || 1
            const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits

            return {
                cpu_percent: round(cpuPercent, 2),
                memory_bytes: memoryUsage,
                memory_limit_bytes: memoryLimit,
                memory_percent: round((memoryUsage / memoryLimit) * 100, 2),
                memory_mb: round(memoryUsage / 1024 ** 2),
                memory_limit_mb: round(memoryLimit / 1024 ** 2),
            }
        } catch (error) {
            return { error: error instanceof Error ? error.message : 'Unknown error' }
        }
    }

    // ---------- lifecycle ----------

    public async start() {
        if (await this.isRunning()) return { success: false, message: 'Container is already running' }
        await (await this.getHytaleContainer()).start()
        await this.afterBoot()
        return { success: true, message: 'Container started' }
    }

    public async stop() {
        if (!await this.isRunning()) return { success: false, message: 'Container is not running' }
        this.emit('stopping')
        await (await this.getHytaleContainer()).stop({ t: STOP_TIMEOUT_SECONDS })
        this.emit('stopped')
        this.detach()
        this.currentLogStream?.destroy()
        this.currentLogStream = null
        this.inspectCache = null
        return { success: true, message: 'Container stopped' }
    }

    public async restart() {
        if (!await this.isRunning()) return { success: false, message: 'Container is not running' }
        this.detach()
        this.emit('stopping')
        await (await this.getHytaleContainer()).restart({ t: STOP_TIMEOUT_SECONDS })
        await this.afterBoot()
        return { success: true, message: 'Container restarted' }
    }

    private async afterBoot() {
        this.inspectCache = null
        await this.attach().catch(error => console.error('Failed to attach to container:', error))
        await this.invalidateStream()
    }

    // ---------- console (stdin) ----------

    private async attach() {
        if (this.attachStream) return this.attachStream
        const stream = await (await this.getHytaleContainer()).attach({
            stream: true, stdin: true, stdout: false, stderr: false, hijack: true,
        }) as NodeJS.ReadWriteStream
        const reset = () => { if (this.attachStream === stream) this.attachStream = null }
        stream.on('error', reset)
        stream.on('end', reset)
        this.attachStream = stream
        return stream
    }

    private detach() {
        try { (this.attachStream as any)?.destroy?.() } catch { /* ignore */ }
        this.attachStream = null
    }

    public async executeCommandInProcess(command: string) {
        if (!await this.isRunning()) return { success: false, message: 'Container is not running' }
        try {
            (await this.attach()).write(command + '\n')
            return { success: true, message: 'Command executed' }
        } catch (error) {
            this.detach()
            return { success: false, message: `Failed to execute command: ${error instanceof Error ? error.message : 'Unknown error'}` }
        }
    }

    // ---------- logs ----------

    private async invalidateStream() {
        const oldStream = this.currentLogStream
        this.currentLogStream = null
        await this.getOrCreateStream()
        // Destroy the old stream only once the new one exists (prevents a flash on clients)
        if (oldStream && oldStream !== this.currentLogStream) oldStream.destroy()
        this.emit('stream-refreshed')
    }

    public getLogHistory(): Buffer {
        return Buffer.concat(this.logHistory)
    }

    private addToHistory(chunk: Buffer) {
        this.logHistory.push(chunk)
        this.historySize += chunk.length
        while (this.historySize > MAX_HISTORY_BYTES && this.logHistory.length > 1) {
            this.historySize -= this.logHistory.shift()!.length
        }
    }

    public async getOrCreateStream(): Promise<Readable> {
        if (this.currentLogStream && !this.currentLogStream.destroyed) return this.currentLogStream

        const container = await this.getHytaleContainer()
        // Only the current run: logs of a previous run (e.g. its "Server Booted") would mislead the progress
        const runStartedAt = Date.parse((await this.inspect(true)).State.StartedAt) || 0
        const stream = await container.logs({
            follow: true, tail: 1000, stdout: true, stderr: true,
            since: Math.floor(runStartedAt / 1000),
        }) as Readable

        // A fresh stream replays the tail: start the history over to avoid duplicates
        this.logHistory = []
        this.historySize = 0
        this.emit('log-reset', runStartedAt)

        stream.on('data', (chunk: Buffer) => {
            this.addToHistory(chunk)
            this.emit('log', chunk)
        })
        const reset = () => { if (this.currentLogStream === stream) this.currentLogStream = null }
        stream.on('error', reset)
        stream.on('end', reset)

        this.currentLogStream = stream
        return stream
    }

    public streamLogs(): Promise<Readable> {
        return this.getOrCreateStream()
    }
}

export default new DockerService()
