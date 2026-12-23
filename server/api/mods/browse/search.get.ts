import modBrowser from '~~/server/services/ModBrowserService'
import type { ModSort } from '~~/server/services/providers/types'

const SORTS: ModSort[] = ['relevance', 'downloads', 'updated']

export default defineEventHandler((event) => {
    const { provider, q, sort, page } = getQuery(event)
    return modBrowser.search(
        provider,
        String(q ?? '').trim().slice(0, 100),
        SORTS.find(s => s === sort) ?? 'downloads',
        Math.max(0, Math.floor(Number(page)) || 0),
    )
})
