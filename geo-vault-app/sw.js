/**
 * GeoVault Service Worker
 * Handles caching, offline support, and background sync
 */

const CACHE_NAME = 'geovault-v1.0.0';
const STATIC_CACHE = 'geovault-static-v1.0.0';
const DYNAMIC_CACHE = 'geovault-dynamic-v1.0.0';

// Static assets to cache
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/css/variables.css',
    '/css/main.css',
    '/css/components.css',
    '/css/animations.css',
    '/js/utils/crypto.js',
    '/js/utils/storage.js',
    '/js/utils/api.js',
    '/js/wallet/solana.js',
    '/js/wallet/tokens.js',
    '/js/auth/password.js',
    '/js/auth/biometric.js',
    '/js/features/geo.js',
    '/js/features/swap.js',
    '/js/features/vault.js',
    '/js/ui/globe.js',
    '/js/ui/components.js',
    '/js/ui/modals.js',
    '/js/ui/notifications.js',
    '/js/app.js',
    '/assets/arguslogo.png',
    '/manifest.json'
];

// External resources to cache
const EXTERNAL_ASSETS = [
    'https://unpkg.com/@solana/web3.js@latest/lib/index.iife.min.js',
    'https://unpkg.com/cobe@0.6.3/dist/cobe.esm.js',
    'https://unpkg.com/bs58@5.0.0/dist/bs58.bundle.min.js',
    'https://cdn.jsdelivr.net/npm/@scure/bip39@1.2.1/index.min.js'
];

// API endpoints that should use network-first strategy
const API_PATTERNS = [
    'api.coingecko.com',
    'quote-api.jup.ag',
    'argus-api-gpcu.onrender.com',
    'api.mainnet-beta.solana.com'
];

/**
 * Install event - cache static assets
 */
self.addEventListener('install', (event) => {
    console.log('[SW] Installing GeoVault Service Worker...');
    
    event.waitUntil(
        caches.open(STATIC_CACHE)
            .then(cache => {
                console.log('[SW] Caching static assets');
                return cache.addAll(STATIC_ASSETS);
            })
            .then(() => {
                console.log('[SW] Static assets cached');
                return self.skipWaiting();
            })
            .catch(error => {
                console.error('[SW] Failed to cache static assets:', error);
            })
    );
});

/**
 * Activate event - clean up old caches
 */
self.addEventListener('activate', (event) => {
    console.log('[SW] Activating GeoVault Service Worker...');
    
    event.waitUntil(
        caches.keys()
            .then(cacheNames => {
                return Promise.all(
                    cacheNames
                        .filter(cacheName => {
                            return cacheName !== STATIC_CACHE && 
                                   cacheName !== DYNAMIC_CACHE;
                        })
                        .map(cacheName => {
                            console.log('[SW] Deleting old cache:', cacheName);
                            return caches.delete(cacheName);
                        })
                );
            })
            .then(() => {
                console.log('[SW] Service Worker activated');
                return self.clients.claim();
            })
    );
});

/**
 * Fetch event - handle requests
 */
self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Skip non-GET requests
    if (request.method !== 'GET') {
        return;
    }

    // Skip chrome-extension and other non-http(s) requests
    if (!request.url.startsWith('http')) {
        return;
    }

    // Check if it's an API request
    const isApiRequest = API_PATTERNS.some(pattern => url.href.includes(pattern));

    if (isApiRequest) {
        // Network-first for API requests
        event.respondWith(networkFirst(request));
    } else if (url.origin === location.origin) {
        // Cache-first for same-origin static assets
        event.respondWith(cacheFirst(request));
    } else {
        // Stale-while-revalidate for external assets
        event.respondWith(staleWhileRevalidate(request));
    }
});

/**
 * Cache-first strategy
 */
async function cacheFirst(request) {
    const cached = await caches.match(request);
    
    if (cached) {
        return cached;
    }

    try {
        const response = await fetch(request);
        
        if (response.ok) {
            const cache = await caches.open(STATIC_CACHE);
            cache.put(request, response.clone());
        }
        
        return response;
    } catch (error) {
        console.error('[SW] Cache-first fetch failed:', error);
        return new Response('Offline', { status: 503 });
    }
}

/**
 * Network-first strategy
 */
async function networkFirst(request) {
    try {
        const response = await fetch(request);
        
        if (response.ok) {
            const cache = await caches.open(DYNAMIC_CACHE);
            cache.put(request, response.clone());
        }
        
        return response;
    } catch (error) {
        console.log('[SW] Network request failed, trying cache:', request.url);
        
        const cached = await caches.match(request);
        if (cached) {
            return cached;
        }
        
        return new Response(JSON.stringify({ 
            error: 'Offline', 
            message: 'Network request failed and no cached data available' 
        }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

/**
 * Stale-while-revalidate strategy
 */
async function staleWhileRevalidate(request) {
    const cache = await caches.open(DYNAMIC_CACHE);
    const cached = await cache.match(request);

    const fetchPromise = fetch(request)
        .then(response => {
            if (response.ok) {
                cache.put(request, response.clone());
            }
            return response;
        })
        .catch(error => {
            console.log('[SW] Fetch failed for:', request.url);
            return cached;
        });

    return cached || fetchPromise;
}

/**
 * Background sync for pending transactions
 */
self.addEventListener('sync', (event) => {
    console.log('[SW] Background sync triggered:', event.tag);
    
    if (event.tag === 'pending-transactions') {
        event.waitUntil(syncPendingTransactions());
    }
});

/**
 * Sync pending transactions
 */
async function syncPendingTransactions() {
    // This would sync any pending transactions when online
    console.log('[SW] Syncing pending transactions...');
    
    // Implementation would depend on how pending transactions are stored
    // For now, just log that sync was attempted
}

/**
 * Push notifications
 */
self.addEventListener('push', (event) => {
    console.log('[SW] Push notification received');
    
    const options = {
        body: event.data?.text() || 'New notification from GeoVault',
        icon: '/assets/icons/icon-192.png',
        badge: '/assets/icons/badge-72.png',
        vibrate: [100, 50, 100],
        data: {
            dateOfArrival: Date.now(),
            primaryKey: 1
        },
        actions: [
            { action: 'view', title: 'View Wallet' },
            { action: 'dismiss', title: 'Dismiss' }
        ]
    };

    event.waitUntil(
        self.registration.showNotification('GeoVault', options)
    );
});

/**
 * Notification click handler
 */
self.addEventListener('notificationclick', (event) => {
    console.log('[SW] Notification clicked:', event.action);
    
    event.notification.close();

    if (event.action === 'view') {
        event.waitUntil(
            clients.openWindow('/')
        );
    }
});

/**
 * Handle messages from main thread
 */
self.addEventListener('message', (event) => {
    console.log('[SW] Message received:', event.data);
    
    if (event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
    
    if (event.data.type === 'CACHE_URLS') {
        cacheUrls(event.data.urls);
    }
});

/**
 * Cache additional URLs on demand
 */
async function cacheUrls(urls) {
    const cache = await caches.open(DYNAMIC_CACHE);
    await cache.addAll(urls);
    console.log('[SW] Cached additional URLs:', urls);
}

console.log('[SW] GeoVault Service Worker loaded');
