import dockerService from '../services/DockerService'
import settingsService from '../services/SettingsService'

const handler = defineEventHandler(async () => {
    const [status, stats, installedVersion] = await Promise.all([
        dockerService.getStatus(),
        dockerService.getStats(),
        settingsService.installedVersion(),
    ])
    const latestVersion = settingsService.getCachedLastVersion().version
    return {
        status,
        stats,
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
