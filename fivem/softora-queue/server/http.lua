--[[
    Softora Queue - HTTP Helper
    
    Provides promise-based async HTTP functions wrapping FiveM's PerformHttpRequest.
    All API calls go through here for consistent error handling, logging, and timeouts.
]]

SoftoraHTTP = {}

--- Debug logger
--- @param msg string
local function debugLog(msg)
    if Config.Debug then
        print("[softora-queue] " .. msg)
    end
end

--- Perform an async HTTP GET request.
--- Returns statusCode, responseBody, headers via a callback-to-promise pattern.
--- @param url string Full URL to request
--- @param cb function Callback(statusCode, body, headers)
function SoftoraHTTP.Get(url, cb)
    debugLog("GET " .. url)

    PerformHttpRequest(url, function(statusCode, body, headers)
        debugLog("GET " .. url .. " → " .. tostring(statusCode))
        cb(statusCode, body, headers)
    end, "GET", "", {
        ["Content-Type"] = "application/json",
        ["User-Agent"] = "SoftoraQueue/1.0 FiveM",
    })
end

--- Perform an async HTTP POST request with a JSON body.
--- @param url string Full URL to request
--- @param data table Lua table to encode as JSON body
--- @param cb function Callback(statusCode, body, headers)
function SoftoraHTTP.Post(url, data, cb)
    local jsonBody = json.encode(data)
    debugLog("POST " .. url .. " → " .. jsonBody)

    PerformHttpRequest(url, function(statusCode, body, headers)
        debugLog("POST " .. url .. " → " .. tostring(statusCode))
        cb(statusCode, body, headers)
    end, "POST", jsonBody, {
        ["Content-Type"] = "application/json",
        ["User-Agent"] = "SoftoraQueue/1.0 FiveM",
    })
end

--- Perform a **synchronous** HTTP POST request with a JSON body.
--- Blocks the current Citizen thread until the response arrives.
--- Use this in onResourceStop or other contexts where async callbacks
--- would not fire before the resource is destroyed.
--- @param url string Full URL to request
--- @param data table Lua table to encode as JSON body
--- @return number|nil statusCode
--- @return string|nil body
--- @return table|nil headers
function SoftoraHTTP.PostSync(url, data)
    local jsonBody = json.encode(data)
    debugLog("POST (sync) " .. url .. " → " .. jsonBody)

    local p = promise.new()

    PerformHttpRequest(url, function(statusCode, body, headers)
        debugLog("POST (sync) " .. url .. " → " .. tostring(statusCode))
        p:resolve({ statusCode = statusCode, body = body, headers = headers })
    end, "POST", jsonBody, {
        ["Content-Type"] = "application/json",
        ["User-Agent"] = "SoftoraQueue/1.0 FiveM",
    })

    local result = Citizen.Await(p)
    return result.statusCode, result.body, result.headers
end

--- Build the full API URL for a given endpoint path.
--- @param path string API path (e.g., "/api/server/check-player")
--- @return string Full URL
function SoftoraHTTP.Url(path)
    -- Strip trailing slash from base URL and leading slash from path
    local base = Config.ApiUrl:gsub("/$", "")
    local cleanPath = path:gsub("^/", "")
    return base .. "/" .. cleanPath
end

--- URL-encode a string for use in query parameters.
--- @param str string The string to encode
--- @return string URL-encoded string
function SoftoraHTTP.UrlEncode(str)
    if not str then return "" end
    str = tostring(str)
    str = str:gsub("\n", "\r\n")
    str = str:gsub("([^%w%-%_%.])", function(c)
        return string.format("%%%02X", string.byte(c))
    end)
    return str
end

--- Parse a JSON response body safely.
--- @param body string Raw response body
--- @return table|nil Parsed table, or nil on failure
function SoftoraHTTP.ParseJSON(body)
    if not body or body == "" then return nil end
    local ok, result = pcall(json.decode, body)
    if ok then return result end
    debugLog("JSON parse error: " .. tostring(result))
    return nil
end

-- ─── Exports for JS Runtime ─────────────────────────────────────────
-- FiveM Lua globals don't cross into V8.  These exports let http.js
-- call PerformHttpRequest (Lua-only) from the JS runtime.

exports('httpGet', function(url)
    local p = promise.new()
    PerformHttpRequest(url, function(statusCode, body, headers)
        p:resolve(json.encode({ statusCode = statusCode or 0, body = body or '' }))
    end, "GET", "", {
        ["Content-Type"] = "application/json",
        ["User-Agent"]   = "SoftoraQueue/1.0 FiveM",
    })
    return Citizen.Await(p)
end)

exports('httpPost', function(url, jsonBody)
    local p = promise.new()
    PerformHttpRequest(url, function(statusCode, body, headers)
        p:resolve(json.encode({ statusCode = statusCode or 0, body = body or '' }))
    end, "POST", jsonBody, {
        ["Content-Type"] = "application/json",
        ["User-Agent"]   = "SoftoraQueue/1.0 FiveM",
    })
    return Citizen.Await(p)
end)
