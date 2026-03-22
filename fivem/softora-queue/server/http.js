/**
 * Softora Queue — JS HTTP Helper
 *
 * Bridges the Lua-only PerformHttpRequest into the V8 runtime by calling
 * exports registered in http.lua.  Provides the same SoftoraHTTP interface
 * that heartbeat.js, main.js and ws.js expect.
 */

const _resName = GetCurrentResourceName()

globalThis.SoftoraHTTP = {
    /**
     * Build the full API URL for a given endpoint path.
     * @param {string} path - e.g. "/api/server/heartbeat"
     * @returns {string}
     */
    Url(path) {
        const base = Config.ApiUrl.replace(/\/$/, "")
        const cleanPath = path.replace(/^\//, "")
        return base + "/" + cleanPath
    },

    /**
     * URL-encode a string for use in query parameters.
     * @param {string} str
     * @returns {string}
     */
    UrlEncode(str) {
        if (!str) return ""
        return encodeURIComponent(String(str))
    },

    /**
     * Parse a JSON string, returning null on failure.
     * @param {string} body
     * @returns {object|null}
     */
    ParseJSON(body) {
        try {
            return JSON.parse(body)
        } catch {
            return null
        }
    },

    /**
     * Perform an HTTP GET request via Lua export.
     * Blocks the current Citizen thread until the response arrives,
     * then invokes the callback synchronously.
     * @param {string} url
     * @param {function} cb - Callback(statusCode, body)
     */
    Get(url, cb) {
        try {
            const raw = exports[_resName].httpGet(url)
            const result = JSON.parse(raw)
            cb(result.statusCode, result.body)
        } catch {
            cb(0, null)
        }
    },

    /**
     * Perform an HTTP POST request with a JSON body via Lua export.
     * @param {string} url
     * @param {object} data
     * @param {function} cb - Callback(statusCode, body)
     */
    Post(url, data, cb) {
        try {
            const raw = exports[_resName].httpPost(url, JSON.stringify(data))
            const result = JSON.parse(raw)
            cb(result.statusCode, result.body)
        } catch {
            cb(0, null)
        }
    },

    /**
     * Synchronous HTTP POST — blocks until response arrives.
     * @param {string} url
     * @param {object} data
     * @returns {number|null} statusCode
     */
    PostSync(url, data) {
        try {
            const raw = exports[_resName].httpPost(url, JSON.stringify(data))
            const result = JSON.parse(raw)
            return result.statusCode
        } catch {
            return null
        }
    },
}
