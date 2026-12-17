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

    async getLastVersion(): Promise<string | null> {
        if (!await fs.pathExists(this.downloaderBin)) {
            console.error('Downloader binary not found')
            return null
        }
        if (!await fs.pathExists(this.credentialsPath)) {
            console.error('Credentials file not found')
            return null
        }
        try {
            const { stdout, stderr } = await execFilePromise(this.downloaderBin, [
                '-print-version',
                '-patchline', this.getPatchline(),
                '-skip-update-check',
                '-credentials-path', this.credentialsPath,
            ], { timeout: 60_000 })
            if (stderr) console.error('stderr:', stderr)
            // The version is the last non-empty line
            return stdout.trim().split(/\r?\n/).pop()?.trim() || null
        } catch (error) {
            console.error('Error getting last version:', error)
            return null
        }
    }

    public getPatchline() {
        return process.env.HYTALE_PATCHLINE || 'release'
    }
}

export default new SettingsService()
