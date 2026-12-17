import dockerService from '../services/DockerService'
import settingsService from '../services/SettingsService'
import progressService from '../services/ProgressService'

const handler = defineEventHandler(async () => {
    const [status, stats, installedVersion, progress] = await Promise.all([
        dockerService.getStatus(),
        dockerService.getStats(),
        settingsService.installedVersion(),
        progressService.getProgress(),
    ])
    const latestVersion = settingsService.getCachedLastVersion().version
    return {
        status,
        stats,
        stage: progress.stage,
        version: {
            installed: installedVersion,
            latest: latestVersion,
            updateAvailable: !!latestVersion && !!installedVersion && latestVersion !== installedVersion,
            patchline: settingsService.getPatchline(),
            downloaderAuth: settingsService.downloaderAuth,
        },
    }
})

export type PanelResponseData = Awaited<ReturnType<typeof handler>>

export default handler
