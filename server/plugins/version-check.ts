import settingsService from '~~/server/services/SettingsService'

// Check the latest Hytale version at startup, then periodically
const INTERVAL_HOURS = Number(process.env.VERSION_CHECK_HOURS || 6)

export default defineNitroPlugin(() => {
    const check = () => settingsService.refreshCachedLastVersion().catch(() => { })
    setTimeout(check, 15_000)
    setInterval(check, INTERVAL_HOURS * 3600_000)
})
