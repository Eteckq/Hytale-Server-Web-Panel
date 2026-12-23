import type { ModProvider, ModSort, RemoteMod, RemoteVersion } from './types'
import { getJson } from './http'

const API = 'https://api.modtale.net/api/v1'

interface Project {
    id: string, slug?: string, title: string, description?: string, author: string
    imageUrl?: string, downloadCount: number, updatedAt: string, classification: string
}
interface Version {
    id: string, versionNumber: string, channel: string, releaseDate: string, fileUrl?: string, gameVersions?: string[]
    dependencies?: { projectId: string, title?: string, projectTitle?: string, versionNumber?: string, dependencyType: string, source: string }[]
}

// Optional: raises the rate limit
const headers = (): Record<string, string> =>
    process.env.MODTALE_API_KEY ? { 'X-MODTALE-KEY': process.env.MODTALE_API_KEY } : {}
const get = <T>(path: string, useCache = true) => getJson<T>('Modtale', `${API}${path}`, headers(), useCache)
const projectPath = (id: string) => `/projects/${encodeURIComponent(id)}`

const toMod = (p: Project): RemoteMod => ({
    provider: 'modtale',
    id: p.id,
    title: p.title,
    summary: p.description ?? '',
    author: p.author,
    icon: p.imageUrl?.startsWith('https://') ? p.imageUrl : null,
    downloads: p.downloadCount,
    updatedAt: p.updatedAt,
    url: `https://modtale.net/mod/${encodeURIComponent(p.slug || p.id)}`,
})

const modtale: ModProvider = {
    id: 'modtale',
    name: 'Modtale',
    setupHint: () => null,

    async search(query, sort: ModSort, page, pageSize) {
        const params = new URLSearchParams({ size: String(pageSize), page: String(page), sort })
        if (query) params.set('search', query)
        const result = await get<{ content: Project[], totalElements: number }>(`/projects?${params}`)
        return {
            // Worlds and modpacks are not files to drop in mods/
            mods: result.content.filter(p => !['SAVE', 'MODPACK'].includes(p.classification)).map(toMod),
            total: result.totalElements,
        }
    },

    async getMod(id) {
        const project = await get<Project>(projectPath(id))
        if (['SAVE', 'MODPACK'].includes(project.classification)) {
            throw createError({ statusCode: 422, statusMessage: 'Worlds and modpacks cannot be installed as a mod' })
        }
        return toMod(project)
    },

    async getVersions(id) {
        const { versions } = await get<{ versions?: Version[] }>(`${projectPath(id)}/versions`)
        return (versions ?? []).map((v): RemoteVersion => ({
            id: v.id,
            name: v.versionNumber,
            // Stored as "<uuid>-<original name>"
            fileName: (v.fileUrl ?? '').split('/').pop()!.replace(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-/i, ''),
            channel: v.channel === 'ALPHA' ? 'alpha' : v.channel === 'BETA' ? 'beta' : 'release',
            date: v.releaseDate,
            gameVersions: v.gameVersions ?? [],
            downloadable: !!v.fileUrl,
            dependencies: (v.dependencies ?? [])
                .filter(d => d.dependencyType === 'REQUIRED' && d.source === 'MODTALE')
                .map(d => ({ projectId: d.projectId, title: d.title || d.projectTitle || d.projectId, versionName: d.versionNumber ?? null })),
        }))
    },

    async getDownload(modId, version) {
        // Signed link, valid a few minutes
        const { downloadUrl } = await get<{ downloadUrl: string }>(
            `${projectPath(modId)}/versions/${encodeURIComponent(version.name)}/download-url`, false)
        return { url: downloadUrl.startsWith('/') ? `${API}${downloadUrl}` : downloadUrl }
    },
}

export default modtale
