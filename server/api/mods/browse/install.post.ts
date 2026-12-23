import modBrowser from '~~/server/services/ModBrowserService'

export default defineEventHandler(async (event) => {
    const { provider, id, versionId } = await readBody<{ provider: string, id: string, versionId?: string }>(event)
    if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing mod id' })
    return modBrowser.install(provider, String(id), versionId ? String(versionId) : undefined)
})
