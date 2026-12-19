import dockerService from './DockerService'

export type Stage =
    | 'offline' | 'stopping' | 'preparing' | 'auth' | 'downloading'
    | 'extracting' | 'starting' | 'online' | 'error'
    // Set by the manager during a world reset
    | 'backup' | 'resetting'

/** Which operation the steps belong to */
export type Flow = 'install' | 'reset'

export interface Progress {
    stage: Stage
    flow: Flow
    /** Download progress, 0-100 */
    percent: number | null
    /** e.g. "161.1 MB / 1.6 GB" */
    detail: string | null
    message: string | null
    auth: { code: string, url: string } | null
    updatedAt: number
}

const STAGES = new Set<Stage>(['preparing', 'auth', 'downloading', 'extracting', 'starting', 'error'])
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g
const DOWNLOAD = /\]\s*([\d.]+)%\s*\(([^)]+)\)/
const USER_CODE = /user_code=([\w-]+)/
const DOWNLOAD_PHASE = new Set<Stage>(['preparing', 'auth', 'downloading'])
/** Stages that happen while the container is stopped */
const OFFLINE_STAGES = new Set<Stage>(['stopping', 'backup', 'resetting', 'error'])

/**
 * Follows the Hytale container logs to know what the server is doing:
 * the entrypoint prints "[STAGE] <name>" lines, the downloader prints
 * "[===   ] 10.0% (161.1 MB / 1.6 GB)" with carriage returns.
 */
class ProgressService {
    private state: Progress = this.initial('offline')
    private carry = ''
    private flow: Flow = 'install'
    /** Flow announced by the manager for the next operation */
    private pendingFlow: Flow | null = null

    constructor() {
        dockerService.on('log', (chunk: Buffer) => this.feed(chunk.toString('utf8')))
        // A new log stream replays the current run's logs: parse them from scratch. A run started
        // long ago without any marker left in the replayed tail has been up for a while.
        dockerService.on('log-reset', (runStartedAt: number) => {
            this.state = this.initial(Date.now() - runStartedAt > 120_000 ? 'online' : 'preparing')
            this.carry = ''
        })
        dockerService.on('stopping', () => {
            this.startFlow()
            this.state = this.initial('stopping')
        })
        dockerService.on('stopped', () => { this.state = this.initial('offline') })
    }

    private startFlow() {
        this.flow = this.pendingFlow ?? 'install'
        this.pendingFlow = null
    }

    /** Announce the operation about to start, before the server is stopped */
    public beginFlow(flow: Flow) {
        this.pendingFlow = flow
    }

    /** Stages driven by the manager itself (nothing in the logs while the server is stopped) */
    public setStage(stage: Stage) {
        if (this.pendingFlow) this.startFlow()
        this.state = this.initial(stage)
    }

    private initial(stage: Stage): Progress {
        return { stage, flow: this.flow, percent: null, detail: null, message: null, auth: null, updatedAt: Date.now() }
    }

    private set(patch: Partial<Progress>) {
        this.state = { ...this.state, ...patch, updatedAt: Date.now() }
    }

    private feed(text: string) {
        const segments = (this.carry + text).split(/[\r\n]/)
        this.carry = segments.pop() ?? ''
        for (const segment of segments) this.parse(segment.replace(ANSI, '').trim())
        // The download bar has no line ending until the next update: parse it right away
        if (DOWNLOAD.test(this.carry)) this.parse(this.carry.replace(ANSI, '').trim())
    }

    private parse(line: string) {
        if (!line) return

        const stage = line.match(/^\[STAGE\] (\w+)/)?.[1] as Stage | undefined
        if (stage && STAGES.has(stage)) {
            this.set({ stage, percent: stage === 'downloading' ? 0 : null, detail: null, message: null, auth: stage === 'auth' ? this.state.auth : null })
            return
        }

        const download = line.match(DOWNLOAD)
        if (download) {
            this.set({ stage: 'downloading', percent: Number(download[1]), detail: download[2]!.trim(), auth: null })
            return
        }

        // Only the downloader login blocks the install. Once the server runs, a device code
        // comes from "auth login device" (server login) and is handled from the console.
        const code = DOWNLOAD_PHASE.has(this.state.stage) ? line.match(USER_CODE)?.[1] : undefined
        if (code) {
            this.set({
                stage: 'auth',
                auth: { code, url: `https://oauth.accounts.hytale.com/oauth2/device/verify?user_code=${code}` },
            })
            return
        }

        if (line.startsWith('[ERROR]')) this.set({ message: line.replace('[ERROR]', '').trim() })
        else if (line.startsWith('[WARN] Download failed')) this.set({ message: line.replace('[WARN]', '').trim() })
        else if (line.includes('Extraction complete')) this.set({ stage: 'starting', percent: null, detail: null })
        else if (line.includes('Hytale Server Booted')) this.set({ stage: 'online', percent: null, detail: null, message: null, auth: null })
    }

    public async getProgress(): Promise<Progress> {
        const status = await dockerService.getStatus()
        if (!status.running && !OFFLINE_STAGES.has(this.state.stage)) {
            return { ...this.initial('offline'), updatedAt: this.state.updatedAt }
        }
        return this.state
    }
}

export default new ProgressService()
