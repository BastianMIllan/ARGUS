/**
 * GeoVault - Geolocation Features
 * Location-based security
 */

const GeoLocation = {
    /**
     * Get current location
     */
    getCurrentPosition() {
        return new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                reject(new Error('Geolocation not supported'));
                return;
            }

            const options = {
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0
            };

            navigator.geolocation.getCurrentPosition(
                (position) => {
                    resolve({
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                        accuracy: position.coords.accuracy
                    });
                },
                (error) => {
                    let message = 'Location error';
                    
                    switch (error.code) {
                        case error.PERMISSION_DENIED:
                            message = 'Location permission denied. Please enable location access.';
                            break;
                        case error.POSITION_UNAVAILABLE:
                            message = 'Location unavailable. Check your GPS or network.';
                            break;
                        case error.TIMEOUT:
                            message = 'Location request timed out. Please try again.';
                            break;
                    }
                    
                    reject(new Error(message));
                },
                options
            );
        });
    },

    /**
     * Calculate distance between two points (Haversine formula)
     */
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth's radius in km
        const dLat = this.toRad(lat2 - lat1);
        const dLon = this.toRad(lon2 - lon1);
        
        const a = 
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        
        return R * c; // Distance in km
    },

    /**
     * Convert degrees to radians
     */
    toRad(deg) {
        return deg * (Math.PI / 180);
    },

    /**
     * Check if current location is within allowed range
     */
    async isWithinRange(homeLocation, allowedRange = 0.5) {
        const current = await this.getCurrentPosition();
        
        const distance = this.calculateDistance(
            current.latitude,
            current.longitude,
            homeLocation.latitude,
            homeLocation.longitude
        );

        return {
            withinRange: distance <= allowedRange,
            distance: distance,
            currentLocation: current
        };
    },

    /**
     * Format location for display
     */
    formatLocation(latitude, longitude) {
        const latDir = latitude >= 0 ? 'N' : 'S';
        const lonDir = longitude >= 0 ? 'E' : 'W';
        
        return `${Math.abs(latitude).toFixed(4)}°${latDir}, ${Math.abs(longitude).toFixed(4)}°${lonDir}`;
    },

    /**
     * Get location name from coordinates (reverse geocoding)
     */
    async getLocationName(latitude, longitude) {
        try {
            const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=14`
            );
            const data = await res.json();
            
            if (data.address) {
                const city = data.address.city || data.address.town || data.address.village || '';
                const country = data.address.country || '';
                return city ? `${city}, ${country}` : country;
            }
            
            return this.formatLocation(latitude, longitude);
        } catch {
            return this.formatLocation(latitude, longitude);
        }
    },

    /**
     * Watch position changes
     */
    watchPosition(callback) {
        if (!navigator.geolocation) {
            return null;
        }

        return navigator.geolocation.watchPosition(
            (position) => {
                callback({
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy
                });
            },
            (error) => {
                console.error('Watch position error:', error);
            },
            {
                enableHighAccuracy: true,
                maximumAge: 10000
            }
        );
    },

    /**
     * Stop watching position
     */
    clearWatch(watchId) {
        if (watchId && navigator.geolocation) {
            navigator.geolocation.clearWatch(watchId);
        }
    },

    /**
     * Request location permission
     */
    async requestPermission() {
        try {
            const result = await navigator.permissions.query({ name: 'geolocation' });
            
            if (result.state === 'granted') {
                return true;
            }
            
            if (result.state === 'prompt') {
                // Trigger permission prompt
                await this.getCurrentPosition();
                return true;
            }
            
            return false;
        } catch {
            // Permissions API not supported, try getting location
            try {
                await this.getCurrentPosition();
                return true;
            } catch {
                return false;
            }
        }
    }
};

// Make available globally
window.GeoLocation = GeoLocation;
