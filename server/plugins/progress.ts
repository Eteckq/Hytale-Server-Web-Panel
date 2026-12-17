import dockerService from '~~/server/services/DockerService'
import progressService from '~~/server/services/ProgressService'

// Keep a log stream open while the server runs, so progress is tracked
// even when nobody has the dashboard open
export default defineNitroPlugin(() => {
    void progressService
    setInterval(async () => {
        if (dockerService.currentLogStream && !dockerService.currentLogStream.destroyed) return
        if ((await dockerService.getStatus()).running) {
            await dockerService.getOrCreateStream().catch(() => { })
        }
    }, 2000)
})
