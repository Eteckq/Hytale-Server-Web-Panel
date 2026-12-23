const CACHE_MS = 5 * 60_000
const MAX_ENTRIES = 300
const cache = new Map<string, { at: number, data: Promise<any> }>()

/** GET JSON with a short cache: providers rate-limit their public API */
export function getJson<T>(provider: string, url: string, headers: Record<string, string> = {}, useCache = true): Promise<T> {
    const hit = cache.get(url)
    if (useCache && hit && Date.now() - hit.at < CACHE_MS) return hit.data

    const data = request(provider, url, headers)
    if (useCache) {
        if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!)
        cache.set(url, { at: Date.now(), data })
        data.catch(() => cache.delete(url))
    }
    return data
}

async function request(provider: string, url: string, headers: Record<string, string>) {
    let response: Response
    try {
        response = await fetch(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(20_000) })
    } catch {
        throw createError({ statusCode: 502, statusMessage: `${provider} is unreachable` })
    }
    if (response.ok) return response.json()

    const reasons: Record<number, string> = {
        401: `${provider} rejected the API key`,
        403: `${provider} rejected the API key`,
        404: `Not found on ${provider}`,
        429: `${provider} rate limit reached, try again in a minute`,
    }
    // Never forward a 401: the panel would take it for an expired session and log out
    throw createError({
        statusCode: [404, 429].includes(response.status) ? response.status : 502,
        statusMessage: reasons[response.status] ?? `${provider} answered with an error (${response.status})`,
    })
}
