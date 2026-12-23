import modBrowser from '~~/server/services/ModBrowserService'

export default defineEventHandler((event) => {
    const { provider, id } = getQuery(event)
    return modBrowser.versions(provider, String(id ?? ''))
})
