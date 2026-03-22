import Redis from "ioredis"

let redisPromise: Promise<Redis | null> | null = null
let subscriberPromise: Promise<Redis | null> | null = null

function createAndConnect(): Promise<Redis | null> {
    const url = process.env.REDIS_URL
    if (!url) return Promise.resolve(null)

    try {
        const client = new Redis(url, {
            maxRetriesPerRequest: 3,
            lazyConnect: true,
            enableReadyCheck: true,
            retryStrategy(times) {
                if (times > 3) return null
                return Math.min(times * 200, 2000)
            },
        })

        client.on("error", (err) => {
            console.error("[redis] Connection error:", err.message)
        })

        return client.connect().then(() => client).catch(() => null)
    } catch {
        return Promise.resolve(null)
    }
}

/**
 * Get the Redis client for publishing and general commands.
 * Returns null if REDIS_URL is not configured or connection fails.
 */
export function getRedis(): Promise<Redis | null> {
    if (!redisPromise) {
        redisPromise = createAndConnect().then((client) => {
            if (!client) {
                // Reset so next call retries instead of caching the failure forever
                redisPromise = null
            }
            return client
        })
    }
    return redisPromise
}

/**
 * Get a dedicated Redis client for subscriptions (pub/sub requires a separate connection).
 * Returns null if REDIS_URL is not configured or connection fails.
 */
export function getSubscriber(): Promise<Redis | null> {
    if (!subscriberPromise) {
        subscriberPromise = createAndConnect().then((client) => {
            if (!client) {
                // Reset so next call retries instead of caching the failure forever
                subscriberPromise = null
            }
            return client
        })
    }
    return subscriberPromise
}
