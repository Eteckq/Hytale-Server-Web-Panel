import fs from 'fs-extra'
import path from 'path'
import { randomUUID } from 'crypto'
import { extractModName, extractModVersion } from '../utils/modNameExtractor'
import { sanitizeFilename } from '../utils/sanitize'

/** Where a mod installed from the browser comes from */
export interface ModSource {
    provider: string
    projectId: string
    versionId: string
    version: string
    title: string
    icon: string | null
    url: string
}

const isModFile = (file: string) => /\.(jar|zip)$/i.test(file)

/** Checks the name of a file already on disk. It must be kept as is: uploaded mods can contain spaces, +, (1)... */
function checkModFile(file: unknown): string {
    if (typeof file !== 'string' || !isModFile(file) || /[\\/\0]/.test(file)) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid mod file' })
    }
    return file
}

class ModService {

    private dataPath = process.env.DATA_PATH || '/opt/hytale/data'
    private modFolder = path.join(this.dataPath, 'mods')
    private disabledModFolder = path.join(this.dataPath, 'mods_disabled')

    /** Maps file names to their source. Kept in data/ so that backups include it */
    private sourcesFile = path.join(this.dataPath, '.panel-mods.json')

    private async readSources(): Promise<Record<string, ModSource>> {
        return fs.readJson(this.sourcesFile).catch(() => ({}))
    }

    private async writeSources(sources: Record<string, ModSource>) {
        await fs.writeJson(this.sourcesFile, sources, { spaces: 2 })
    }

    /** Sources of the mods that are still on disk */
    public async getSources() {
        return (await this.scanOnlyModFiles()).flatMap(mod => mod.source ? [mod.source] : [])
    }

    /** Next to mods/, so that the final move is instant */
    public async tempFile() {
        await fs.ensureDir(this.dataPath)
        return path.join(this.dataPath, `.download-${randomUUID()}.part`)
    }

    /** Puts a downloaded archive in place and removes the previous version of the same mod */
    public async installFile(tempPath: string, fileName: string, source: ModSource) {
        const file = sanitizeFilename(fileName)
        if (!isModFile(file) || file.startsWith('.')) throw createError({ statusCode: 422, statusMessage: 'Not a .jar or .zip mod' })

        const sources = await this.readSources()
        const previous = (await this.scanOnlyModFiles()).filter(mod => mod.file === file
            || (mod.source?.provider === source.provider && mod.source.projectId === source.projectId))
        // An update keeps a disabled mod disabled
        const enabled = !previous.length || previous.some(mod => mod.enabled)

        await fs.move(tempPath, path.join(enabled ? this.modFolder : this.disabledModFolder, file), { overwrite: true })
        for (const mod of previous) {
            if (mod.file !== file || mod.enabled !== enabled) await fs.remove(path.join(mod.enabled ? this.modFolder : this.disabledModFolder, mod.file))
            delete sources[mod.file]
        }
        sources[file] = source
        await this.writeSources(sources)
        return file
    }

    private async readDir(dir: string) {
        return fs.readdir(dir, { withFileTypes: true }).catch(() => [] as fs.Dirent[])
    }

    /** Lists mod archives (enabled and disabled) with their config folder, if any */
    public async scanOnlyModFiles() {
        const [enabled, disabled, sources] = await Promise.all([
            this.readDir(this.modFolder),
            this.readDir(this.disabledModFolder),
            this.readSources(),
        ])
        // Config folders live next to the archives in mods/
        const configFolders = enabled.filter(entry => entry.isDirectory()).map(entry => entry.name)

        const toMod = (file: string, isEnabled: boolean) => {
            const name = extractModName(file)
            const lowerName = name.toLowerCase()
            return {
                file,
                name,
                version: extractModVersion(file),
                directoryConfig: configFolders.find(folder => folder.toLowerCase().includes(lowerName)),
                enabled: isEnabled,
                source: sources[file] ?? null,
            }
        }

        return [
            ...enabled.filter(e => e.isFile() && isModFile(e.name)).map(e => toMod(e.name, true)),
            ...disabled.filter(e => e.isFile() && isModFile(e.name)).map(e => toMod(e.name, false)),
        ].sort((a, b) => a.name.localeCompare(b.name))
    }

    /** Moves a mod between mods/ and mods_disabled/, returns the new enabled state */
    public async toggleMod(file: string) {
        file = checkModFile(file)
        const enabledPath = path.join(this.modFolder, file)
        const disabledPath = path.join(this.disabledModFolder, file)

        if (await fs.pathExists(disabledPath)) {
            await fs.move(disabledPath, enabledPath, { overwrite: true })
            return true
        }
        if (await fs.pathExists(enabledPath)) {
            await fs.move(enabledPath, disabledPath, { overwrite: true })
            return false
        }
        throw createError({ statusCode: 404, statusMessage: 'Mod not found' })
    }

    public async deleteMod(file: string) {
        file = checkModFile(file)
        const targets = [path.join(this.modFolder, file), path.join(this.disabledModFolder, file)]
        const existing = (await Promise.all(targets.map(async t => (await fs.pathExists(t)) ? t : null)))
            .filter((t): t is string => t !== null)
        if (!existing.length) throw createError({ statusCode: 404, statusMessage: 'Mod not found' })
        await Promise.all(existing.map(t => fs.remove(t)))

        const sources = await this.readSources()
        if (sources[file]) {
            delete sources[file]
            await this.writeSources(sources)
        }
    }
}

export default new ModService()
