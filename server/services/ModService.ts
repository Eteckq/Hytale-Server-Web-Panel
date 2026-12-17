import fs from 'fs-extra'
import path from 'path'
import { extractModName, extractModVersion } from '../utils/modNameExtractor'
import { sanitizeFilename } from '../utils/sanitize'

const isModFile = (file: string) => /\.(jar|zip)$/i.test(file)

class ModService {

    private dataPath = process.env.DATA_PATH || '/opt/hytale/data'
    private modFolder = path.join(this.dataPath, 'mods')
    private disabledModFolder = path.join(this.dataPath, 'mods_disabled')

    private async readDir(dir: string) {
        return fs.readdir(dir, { withFileTypes: true }).catch(() => [] as fs.Dirent[])
    }

    /** Lists mod archives (enabled and disabled) with their config folder, if any */
    public async scanOnlyModFiles() {
        const [enabled, disabled] = await Promise.all([
            this.readDir(this.modFolder),
            this.readDir(this.disabledModFolder),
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
            }
        }

        return [
            ...enabled.filter(e => e.isFile() && isModFile(e.name)).map(e => toMod(e.name, true)),
            ...disabled.filter(e => e.isFile() && isModFile(e.name)).map(e => toMod(e.name, false)),
        ].sort((a, b) => a.name.localeCompare(b.name))
    }

    /** Moves a mod between mods/ and mods_disabled/, returns the new enabled state */
    public async toggleMod(file: string) {
        file = sanitizeFilename(file)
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
        file = sanitizeFilename(file)
        const targets = [path.join(this.modFolder, file), path.join(this.disabledModFolder, file)]
        const existing = (await Promise.all(targets.map(async t => (await fs.pathExists(t)) ? t : null)))
            .filter((t): t is string => t !== null)
        if (!existing.length) throw createError({ statusCode: 404, statusMessage: 'Mod not found' })
        await Promise.all(existing.map(t => fs.remove(t)))
    }
}

export default new ModService()
