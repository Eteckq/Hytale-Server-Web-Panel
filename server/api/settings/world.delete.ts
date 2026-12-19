import settingsService from '~~/server/services/SettingsService'
import backupService from '~~/server/services/BackupService'
import dockerService from '~~/server/services/DockerService'
import progressService from '~~/server/services/ProgressService'

/** Deletes the world to start over on a fresh map, with an optional backup first */
export default defineEventHandler(async (event) => {
    const { backup = true, resetConfig = false } = await readBody<{ backup?: boolean, resetConfig?: boolean }>(event) ?? {}

    progressService.beginFlow('reset')
    if ((await dockerService.getStatus()).running) {
        await dockerService.stop()
    }
    try {
        let backupName: string | null = null
        if (backup) {
            progressService.setStage('backup')
            backupName = await backupService.createBackup()
        }
        progressService.setStage('resetting')
        const deleted = await settingsService.resetWorld({ resetConfig })
        await dockerService.start()
        return { success: true, backupName, deleted }
    } catch (error) {
        progressService.setStage('error')
        throw error
    }
})
