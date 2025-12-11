/**
 * GeoVault - Globe Animation
 * COBE 3D globe implementation
 */

const Globe = {
    instances: new Map(),
    cobeAvailable: typeof createGlobe !== 'undefined',

    /**
     * Default configuration matching the extension
     */
    DEFAULT_CONFIG: {
        width: 800,
        height: 800,
        devicePixelRatio: 2,
        phi: 0,
        theta: 0.3,
        dark: 1,
        diffuse: 0.4,
        mapSamples: 16000,
        mapBrightness: 6,
        baseColor: [0.07, 0.07, 0.09],
        markerColor: [0.063, 0.725, 0.506], // #10b981 green
        glowColor: [0.1, 0.1, 0.12],
        markers: [
            { location: [14.5995, 120.9842], size: 0.03 },  // Manila
            { location: [19.076, 72.8777], size: 0.1 },    // Mumbai
            { location: [23.8103, 90.4125], size: 0.05 },  // Dhaka
            { location: [30.0444, 31.2357], size: 0.07 },  // Cairo
            { location: [39.9042, 116.4074], size: 0.08 }, // Beijing
            { location: [-23.5505, -46.6333], size: 0.1 }, // São Paulo
            { location: [19.4326, -99.1332], size: 0.1 },  // Mexico City
            { location: [40.7128, -74.006], size: 0.1 },   // New York
            { location: [34.6937, 135.5022], size: 0.05 }, // Osaka
            { location: [41.0082, 28.9784], size: 0.06 },  // Istanbul
            { location: [51.5074, -0.1278], size: 0.08 },  // London
            { location: [48.8566, 2.3522], size: 0.07 },   // Paris
            { location: [35.6762, 139.6503], size: 0.08 }, // Tokyo
            { location: [-33.8688, 151.2093], size: 0.06 },// Sydney
            { location: [55.7558, 37.6173], size: 0.07 },  // Moscow
        ]
    },

    /**
     * Create a globe in a container
     */
    create(containerId, customConfig = {}) {
        const container = document.getElementById(containerId);
        if (!container) {
            console.warn('[Globe] Container not found:', containerId);
            return null;
        }

        // Check if COBE is available
        if (typeof createGlobe === 'undefined') {
            console.warn('[Globe] COBE library not available, skipping globe creation');
            return null;
        }

        // Don't create if already exists
        if (this.instances.has(containerId)) {
            return this.instances.get(containerId);
        }

        try {
            // Create canvas
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.cursor = 'grab';
            container.appendChild(canvas);

            // Track rotation
            let phi = 0;
            let pointerInteracting = null;
            let pointerMovement = 0;
        let targetPhi = 0;

        // Create globe with COBE
        const config = { ...this.DEFAULT_CONFIG, ...customConfig };
        
        const globe = createGlobe(canvas, {
            ...config,
            onRender: (state) => {
                // Auto-rotate when not interacting
                if (pointerInteracting === null) {
                    phi += 0.003;
                } else {
                    phi += pointerMovement / 200;
                    pointerMovement *= 0.9;
                }
                
                state.phi = phi + targetPhi;
            }
        });

        // Handle pointer interactions
        canvas.addEventListener('pointerdown', (e) => {
            pointerInteracting = e.clientX;
            canvas.style.cursor = 'grabbing';
        });

        canvas.addEventListener('pointerup', () => {
            pointerInteracting = null;
            canvas.style.cursor = 'grab';
        });

        canvas.addEventListener('pointerout', () => {
            pointerInteracting = null;
            canvas.style.cursor = 'grab';
        });

        canvas.addEventListener('pointermove', (e) => {
            if (pointerInteracting !== null) {
                const delta = e.clientX - pointerInteracting;
                pointerMovement = delta;
                pointerInteracting = e.clientX;
            }
        });

        // Handle resize
        const resizeObserver = new ResizeObserver(() => {
            const width = container.offsetWidth;
            const height = container.offsetHeight;
            canvas.width = width * config.devicePixelRatio;
            canvas.height = height * config.devicePixelRatio;
        });
        resizeObserver.observe(container);

        // Store instance
        const instance = {
            globe,
            canvas,
            container,
            resizeObserver,
            destroy: () => {
                resizeObserver.disconnect();
                globe.destroy();
                canvas.remove();
                this.instances.delete(containerId);
            }
        };

        this.instances.set(containerId, instance);
        return instance;
        
        } catch (error) {
            console.warn('[Globe] Failed to create globe:', error);
            return null;
        }
    },

    /**
     * Create a smaller globe for loading/unlock screens
     */
    createSmall(containerId) {
        return this.create(containerId, {
            width: 400,
            height: 400,
            devicePixelRatio: 1,
            mapSamples: 8000
        });
    },

    /**
     * Destroy a globe instance
     */
    destroy(containerId) {
        const instance = this.instances.get(containerId);
        if (instance) {
            instance.destroy();
        }
    },

    /**
     * Destroy all globe instances
     */
    destroyAll() {
        this.instances.forEach((instance) => {
            instance.destroy();
        });
    },

    /**
     * Add a custom marker (user location)
     */
    addUserMarker(containerId, latitude, longitude) {
        const instance = this.instances.get(containerId);
        if (!instance) return;

        // Recreate globe with user marker
        const container = instance.container;
        instance.destroy();

        const markers = [
            ...this.DEFAULT_CONFIG.markers,
            { location: [latitude, longitude], size: 0.15 }
        ];

        this.create(containerId, { markers });
    }
};

// Make available globally
window.Globe = Globe;
