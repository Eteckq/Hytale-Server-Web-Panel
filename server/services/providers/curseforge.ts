import type { ModProvider, ModSort, RemoteMod, RemoteVersion } from './types'
import { getJson } from './http'

const API = 'https://api.curseforge.com/v1'
const SORT_FIELD: Record<ModSort, number> = { relevance: 2, downloads: 6, updated: 3 }
const REQUIRED_DEPENDENCY = 3
const SHA1 = 1
const MAX_INDEX = 10_000 // limit of the CurseForge API

interface Mod {
    id: number, gameId: number, classId?: number, name: string, summary: string, downloadCount: number, dateModified: string
    links?: { websiteUrl?: string }, authors: { name: string }[], logo?: { thumbnailUrl?: string } | null
    allowModDistribution?: boolean | null
}
interface File {
    id: number, displayName: string, fileName: string, releaseType: number, fileDate: string, downloadUrl?: string | null
    gameVersions: string[], hashes?: { value: string, algo: number }[], dependencies?: { modId: number, relationType: number }[]
}

const apiKey = () => process.env.CURSEFORGE_API_KEY?.trim() || ''
const get = async <T>(path: string, useCache = true) => {
    if (!apiKey()) throw createError({ statusCode: 503, statusMessage: 'CurseForge needs an API key' })
    return getJson<T>('CurseForge', `${API}${path}`, { 'x-api-key': apiKey() }, useCache)
}

/** Ids are looked up by slug rather than hard-coded */
async function hytaleIds() {
    const games = await get<{ data: { id: number, slug: string }[] }>('/games?pageSize=50')
    const game = games.data.find(g => g.slug === 'hytale')
    if (!game) throw createError({ statusCode: 502, statusMessage: 'This CurseForge API key has no access to Hytale' })
    const classes = await get<{ data: { id: number, slug: string }[] }>(`/categories?gameId=${game.id}&classesOnly=true`)
    return { gameId: game.id, classId: classes.data.find(c => c.slug === 'mods')?.id }
}

const modPath = (id: string) => {
    if (!/^\d+$/.test(id)) throw createError({ statusCode: 400, statusMessage: 'Invalid mod id' })
    return `/mods/${id}`
}

const toMod = (m: Mod): RemoteMod => ({
    provider: 'curseforge',
    id: String(m.id),
    title: m.name,
    summary: m.summary,
    author: m.authors.map(a => a.name).join(', '),
    icon: m.logo?.thumbnailUrl?.startsWith('https://') ? m.logo.thumbnailUrl : null,
    downloads: m.downloadCount,
    updatedAt: m.dateModified,
    url: m.links?.websiteUrl?.startsWith('https://') ? m.links.websiteUrl : 'https://www.curseforge.com/hytale',
})

const curseforge: ModProvider = {
    id: 'curseforge',
    name: 'CurseForge',
    setupHint: () => apiKey() ? null
        : 'Create a free API key on console.curseforge.com, set it as CURSEFORGE_API_KEY and redeploy the panel.',

    async search(query, sort, page, pageSize) {
        const { gameId, classId } = await hytaleIds()
        const params = new URLSearchParams({
            gameId: String(gameId), sortField: String(SORT_FIELD[sort]), sortOrder: 'desc',
            index: String(Math.min(page * pageSize, MAX_INDEX - pageSize)), pageSize: String(pageSize),
        })
        if (classId) params.set('classId', String(classId))
        if (query) params.set('searchFilter', query)
        const result = await get<{ data: Mod[], pagination: { totalCount: number } }>(`/mods/search?${params}`)
        return { mods: result.data.map(toMod), total: Math.min(result.pagination.totalCount, MAX_INDEX) }
    },

    async getMod(id) {
        const [{ data }, { gameId, classId }] = await Promise.all([get<{ data: Mod }>(modPath(id)), hytaleIds()])
        // An id can belong to any game or to a world, a prefab...
        if (data.gameId !== gameId || (classId && data.classId && data.classId !== classId)) {
            throw createError({ statusCode: 422, statusMessage: 'This project is not a Hytale mod' })
        }
        return toMod(data)
    },

    async getVersions(id) {
        const [{ data: mod }, { data: files }] = await Promise.all([
            get<{ data: Mod }>(modPath(id)),
            get<{ data: File[] }>(`${modPath(id)}/files?pageSize=50`),
        ])
        const required = (f: File) => (f.dependencies ?? []).filter(d => d.relationType === REQUIRED_DEPENDENCY)
        // Files only reference dependencies by id
        const ids = [...new Set(files.flatMap(f => required(f).map(d => d.modId)))]
        const names = new Map(await Promise.all(ids.map(async (depId): Promise<[number, string]> =>
            [depId, await get<{ data: Mod }>(`/mods/${depId}`).then(r => r.data.name, () => `Mod ${depId}`)])))

        return files.map((f): RemoteVersion => ({
            id: String(f.id),
            name: f.displayName,
            fileName: f.fileName,
            channel: f.releaseType === 3 ? 'alpha' : f.releaseType === 2 ? 'beta' : 'release',
            date: f.fileDate,
            gameVersions: f.gameVersions,
            downloadable: !!f.downloadUrl && mod.allowModDistribution !== false,
            dependencies: required(f).map(d => ({ projectId: String(d.modId), title: names.get(d.modId)!, versionName: null })),
        }))
    },

    async getDownload(modId, version) {
        const { data: file } = await get<{ data: File }>(`${modPath(modId)}/files/${version.id}`, false)
        if (!file.downloadUrl) {
            throw createError({ statusCode: 422, statusMessage: 'The author only allows downloads from the CurseForge website' })
        }
        return {
            url: file.downloadUrl,
            headers: { 'x-api-key': apiKey() }, // required by the CurseForge CDN
            sendHeadersTo: host => /(^|\.)(forgecdn\.net|curseforge\.com)$/.test(host),
            sha1: file.hashes?.find(h => h.algo === SHA1)?.value,
        }
    },
}

export default curseforge
