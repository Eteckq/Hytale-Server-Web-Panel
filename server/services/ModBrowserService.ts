import { createHash } from 'crypto'
import { Readable, Transform } from 'stream'
import { pipeline } from 'stream/promises'
import fs from 'fs-extra'
import modService from './ModService'
import settingsService from './SettingsService'
import curseforge from './providers/curseforge'
import modtale from './providers/modtale'
import type { ModProvider, ModSort, RemoteDownload, RemoteVersion } from './providers/types'

const PROVIDERS: ModProvider[] = [curseforge, modtale]
const PAGE_SIZE = 20
const MAX_FILE_BYTES = 1024 ** 3
const MAX_DEPENDENCIES = 20

export interface InstallResult {
    installed: { title: string, version: string, file: string }[]
    warnings: string[]
}

export interface ModUpdate {
    file: string
    provider: string
    projectId: string
    versionId: string
    version: string
    /** false when the new version is not listed for the installed server */
    compatible: boolean
}

export interface UpdateCheck {
    updates: ModUpdate[]
    /** Mods whose provider could not be reached */
    failed: { title: string, reason: string }[]
}

class ModBrowserService {

    private queue: Promise<unknown> = Promise.resolve()

    public listProviders() {
        return PROVIDERS.map(p => ({ id: p.id, name: p.name, setupHint: p.setupHint() }))
    }

    private provider(id: unknown): ModProvider {
        const provider = PROVIDERS.find(p => p.id === id)
        if (!provider) throw createError({ statusCode: 400, statusMessage: 'Unknown mod provider' })
        return provider
    }

    public async search(providerId: unknown, query: string, sort: ModSort, page: number) {
        const result = await this.provider(providerId).search(query, sort, page, PAGE_SIZE)
        return { ...result, pageSize: PAGE_SIZE }
    }

    /** Versions, newest first, flagged with their compatibility with the installed server */
    public async versions(providerId: unknown, modId: string) {
        const [versions, serverVersion] = await Promise.all([
            this.provider(providerId).getVersions(modId),
            settingsService.installedVersion(),
        ])
        return {
            serverVersion,
            versions: versions
                .filter(v => /\.(jar|zip)$/i.test(v.fileName))
                .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
                .map(v => ({ ...v, compatible: !!serverVersion && v.gameVersions.includes(serverVersion) })),
        }
    }

    /** Looks for newer versions of the mods installed from the browser */
    public async checkUpdates(): Promise<UpdateCheck> {
        const result: UpdateCheck = { updates: [], failed: [] }
        const pending = (await modService.scanOnlyModFiles()).filter(mod => mod.source)

        // A few at a time: public APIs are rate-limited
        const worker = async () => {
            for (let mod = pending.shift(); mod; mod = pending.shift()) {
                const source = mod.source!
                try {
                    const { versions } = await this.versions(source.provider, source.projectId)
                    const target = this.findUpdate(versions, source.versionId)
                    if (target) {
                        result.updates.push({
                            file: mod.file, provider: source.provider, projectId: source.projectId,
                            versionId: target.id, version: target.name, compatible: target.compatible,
                        })
                    }
                } catch (error: any) {
                    result.failed.push({ title: source.title, reason: error?.statusMessage || 'unknown error' })
                }
            }
        }
        await Promise.all(Array.from({ length: 4 }, worker))
        return result
    }

    private findUpdate<T extends RemoteVersion & { compatible: boolean }>(versions: T[], installedId: string) {
        const target = this.pickVersion(versions, {})
        if (!target || target.id === installedId) return null
        const installed = versions.find(v => v.id === installedId)
        if (!installed) return target // the installed version was withdrawn
        // Never go back in time, nor leave a version made for this server for one that is not
        if (Date.parse(target.date) <= Date.parse(installed.date)) return null
        if (installed.compatible && !target.compatible) return null
        return target
    }

    /** Installs one at a time: installs share files and the source registry */
    public install(providerId: unknown, modId: string, versionId?: string): Promise<InstallResult> {
        const run = this.queue.then(async () => {
            const result: InstallResult = { installed: [], warnings: [] }
            await this.installOne(this.provider(providerId), modId, { id: versionId }, result, new Set())
            return result
        })
        this.queue = run.catch(() => { })
        return run
    }

    private async installOne(
        provider: ModProvider, modId: string, wanted: { id?: string, name?: string | null },
        result: InstallResult, visited: Set<string>,
    ) {
        visited.add(modId)
        const [mod, { versions, serverVersion }] = await Promise.all([provider.getMod(modId), this.versions(provider.id, modId)])
        const version = this.pickVersion(versions, wanted)
        if (!version) {
            throw createError(versions.length
                ? { statusCode: 422, statusMessage: `${mod.title} can only be downloaded from its ${provider.name} page` }
                : { statusCode: 404, statusMessage: `No installable version found for ${mod.title}` })
        }

        // Dependencies first, so that a mod is never left without them silently
        const present = await modService.getSources()
        for (const dependency of version.dependencies) {
            if (visited.has(dependency.projectId)) continue
            if (present.some(s => s.provider === provider.id && s.projectId === dependency.projectId)) continue
            if (visited.size >= MAX_DEPENDENCIES) {
                result.warnings.push(`Too many dependencies, ${dependency.title} was skipped`)
                continue
            }
            try {
                await this.installOne(provider, dependency.projectId, { name: dependency.versionName }, result, visited)
            } catch (error: any) {
                result.warnings.push(`Required mod ${dependency.title} could not be installed: ${error?.statusMessage || error?.message}`)
            }
        }

        const temp = await this.download(await provider.getDownload(modId, version))
        try {
            const file = await modService.installFile(temp, version.fileName, {
                provider: provider.id, projectId: modId, versionId: version.id, version: version.name,
                title: mod.title, icon: mod.icon, url: mod.url,
            })
            result.installed.push({ title: mod.title, version: version.name, file })
            if (serverVersion && version.gameVersions.length && !version.compatible) {
                result.warnings.push(`${mod.title} ${version.name} is not listed for Hytale ${serverVersion}, it may not load`)
            }
        } finally {
            await fs.remove(temp)
        }
    }

    private pickVersion<T extends RemoteVersion & { compatible: boolean }>(versions: T[], wanted: { id?: string, name?: string | null }) {
        if (wanted.id) return versions.find(v => v.id === wanted.id)
        const available = versions.filter(v => v.downloadable)
        return available.find(v => wanted.name && v.name === wanted.name)
            ?? available.find(v => v.compatible && v.channel === 'release')
            ?? available.find(v => v.channel === 'release')
            ?? available[0]
    }

    /** Downloads to a temporary file and checks that it is a real archive */
    private async download({ url, headers, sendHeadersTo, sha1 }: RemoteDownload) {
        const signal = AbortSignal.timeout(10 * 60_000)
        const failed = (reason: string) => createError({ statusCode: 502, statusMessage: `Download failed: ${reason}` })

        // Redirects are followed by hand so that the API key never reaches another host
        let response: Response | null = null
        for (let hop = 0; hop < 6; hop++) {
            const target = new URL(url)
            if (target.protocol !== 'https:') throw failed('insecure link')
            response = await fetch(target, {
                headers: sendHeadersTo?.(target.hostname) ? headers : undefined, redirect: 'manual', signal,
            }).catch(() => { throw failed('host unreachable') })
            const location = response.headers.get('location')
            if (response.status < 300 || response.status >= 400 || !location) break
            await response.body?.cancel()
            url = new URL(location, target).href
        }
        if (!response?.ok || !response.body) throw failed(`status ${response?.status}`)

        const temp = await modService.tempFile()
        const hash = createHash('sha1')
        let size = 0
        const meter = new Transform({
            transform(chunk: Buffer, _encoding, done) {
                size += chunk.length
                hash.update(chunk)
                done(size > MAX_FILE_BYTES ? failed('file too large') : null, chunk)
            },
        })
        try {
            await pipeline(Readable.fromWeb(response.body as any), meter, fs.createWriteStream(temp))
            if (sha1 && hash.digest('hex') !== sha1.toLowerCase()) throw failed('corrupted file (checksum mismatch)')
            // .jar and .zip both start with "PK"
            const handle = await fs.promises.open(temp, 'r')
            const { buffer } = await handle.read(Buffer.alloc(2), 0, 2, 0).finally(() => handle.close())
            if (buffer.toString('latin1') !== 'PK') throw failed('not a mod archive')
            return temp
        } catch (error: any) {
            await fs.remove(temp)
            throw error?.statusCode ? error : failed(error?.message || 'connection lost')
        }
    }
}

export default new ModBrowserService()
