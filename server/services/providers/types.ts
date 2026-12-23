export type ProviderId = 'modtale' | 'curseforge'
export type ModSort = 'relevance' | 'downloads' | 'updated'

export interface RemoteMod {
    provider: ProviderId
    id: string
    title: string
    summary: string
    author: string
    icon: string | null
    downloads: number
    updatedAt: string
    url: string
}

export interface RemoteDependency {
    projectId: string
    title: string
    /** Version asked by the mod author, when the provider gives one */
    versionName: string | null
}

export interface RemoteVersion {
    id: string
    name: string
    fileName: string
    channel: 'release' | 'beta' | 'alpha'
    date: string
    gameVersions: string[]
    /** false when the author forbids downloads outside of the provider's website */
    downloadable: boolean
    /** Required dependencies only */
    dependencies: RemoteDependency[]
}

export interface RemoteDownload {
    url: string
    /** Headers to send, only to the hosts accepted by `sendHeadersTo` */
    headers?: Record<string, string>
    sendHeadersTo?: (host: string) => boolean
    sha1?: string
}

export interface SearchResult {
    mods: RemoteMod[]
    total: number
}

export interface ModProvider {
    id: ProviderId
    name: string
    /** null when ready to use, otherwise what the admin has to do */
    setupHint(): string | null
    search(query: string, sort: ModSort, page: number, pageSize: number): Promise<SearchResult>
    getMod(id: string): Promise<RemoteMod>
    getVersions(id: string): Promise<RemoteVersion[]>
    getDownload(modId: string, version: RemoteVersion): Promise<RemoteDownload>
}
