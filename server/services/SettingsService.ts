import path from 'path'
import fs from 'fs-extra'
import { execFile } from 'child_process'
import util from 'util'

const execFilePromise = util.promisify(execFile)

class SettingsService {

    downloaderPath = process.env.DOWNLOADER_PATH || '/opt/hytale/downloader'
    downloaderBin = path.join(this.downloaderPath, 'hytale-downloader-linux-amd64')
    credentialsPath = path.join(this.downloaderPath, '.hytale-downloader-credentials.json')
    serverPath = process.env.SERVER_PATH || '/opt/hytale/server'

    cachedLastVersion = {
        version: null as string | null,
        timestamp: null as number | null,
    }

    /** State of the downloader login: 'missing' or 'expired' means a new login is needed */
    downloaderAuth: 'ok' | 'missing' | 'expired' | 'unknown' = 'unknown'

    private pendingRefresh: Promise<{ version: string | null, timestamp: number | null }> | null = null

    /** Concurrent callers share the same downloader run */
    refreshCachedLastVersion() {
        this.pendingRefresh ??= (async () => {
            try {
                const version = await this.getLastVersion()
                // Keep the previous value if the check failed (network, auth...)
                if (version) this.cachedLastVersion = { version, timestamp: Date.now() }
            } finally {
                this.pendingRefresh = null
            }
            return this.cachedLastVersion
        })()
        return this.pendingRefresh
    }

    public getCachedLastVersion() {
        return this.cachedLastVersion
    }

    async installedVersion() {
        const content = await fs.readFile(path.join(this.serverPath, '.hytale-version'), 'utf8').catch(() => null)
        return content?.trim() || null
    }

    async deleteServer() {
        await Promise.all(['Assets.zip', 'HytaleServer.aot', 'HytaleServer.jar']
            .map(file => fs.remove(path.join(this.serverPath, file))))
    }

    /**
     * Deletes the world (universe/: maps, players, memories) so the server generates a new one.
     * Mods and the server login are kept; config files only when asked.
     */
    async resetWorld({ resetConfig = false } = {}) {
        const dataPath = process.env.DATA_PATH || '/opt/hytale/data'
        const targets = ['universe']
        if (resetConfig) targets.push('config.json', 'permissions.json', 'whitelist.json', 'bans.json')
        await Promise.all(targets.map(target => fs.remove(path.join(dataPath, target))))
        return targets
    }

    async getLastVersion(): Promise<string | null> {
        if (!await fs.pathExists(this.downloaderBin)) {
            console.error('Downloader binary not found')
            return null
        }
        if (!await fs.pathExists(this.credentialsPath)) {
            // Keep 'expired' so the UI explains why the credentials disappeared
            if (this.downloaderAuth !== 'expired') this.downloaderAuth = 'missing'
            return null
        }
        try {
            const { stdout, stderr } = await execFilePromise(this.downloaderBin, [
                '-print-version',
                '-patchline', this.getPatchline(),
                '-skip-update-check',
                '-credentials-path', this.credentialsPath,
            ], { timeout: 60_000 })
            if (await this.handleAuthError(stdout + stderr)) return null
            // The version is the last non-empty line, e.g. "0.8.2"
            const version = stdout.trim().split(/\r?\n/).pop()?.trim()
            if (!version || !/^[\w.+-]+$/.test(version)) {
                console.error('Unexpected downloader output:', stdout, stderr)
                return null
            }
            this.downloaderAuth = 'ok'
            return version
        } catch (error: any) {
            if (!await this.handleAuthError(`${error?.stdout ?? ''}${error?.stderr ?? ''}`)) {
                console.error('Error getting last version:', error)
            }
            return null
        }
    }

    /** Expired / revoked login: remove it so the next download asks for a new one */
    private async handleAuthError(output: string) {
        if (!/invalid_grant|refresh token is (malformed|invalid)/.test(output)) return false
        await fs.remove(this.credentialsPath)
        this.downloaderAuth = 'expired'
        console.error('Hytale downloader credentials are no longer valid, they have been removed')
        return true
    }

    public getPatchline() {
        return process.env.HYTALE_PATCHLINE || 'release'
    }
}

export default new SettingsService()
