/**
 * GeoVault - Vault Features
 * GeoGuard protection management
 */

const Vault = {
    /**
     * Check if vault is activated for wallet
     */
    async isActivated(publicKey) {
        try {
            const vault = await API.checkVaultExists(publicKey);
            return vault !== null;
        } catch {
            return false;
        }
    },

    /**
     * Get vault info
     */
    async getVaultInfo(publicKey) {
        try {
            const vault = await API.checkVaultExists(publicKey);
            if (!vault) return null;
            
            const homeLocation = await API.getHomeLocation(publicKey);
            
            return {
                ...vault,
                homeLocation: homeLocation
            };
        } catch (error) {
            console.error('Get vault info error:', error);
            return null;
        }
    },

    /**
     * Activate GeoGuard protection
     */
    async activate(publicKey, geoRange = 0.5) {
        // Get current location
        const location = await GeoLocation.getCurrentPosition();
        
        // Activate with server
        const result = await API.activateGeoGuard(
            publicKey,
            {
                latitude: location.latitude,
                longitude: location.longitude
            },
            geoRange
        );
        
        return result;
    },

    /**
     * Update home location
     */
    async updateHomeLocation(publicKey) {
        const location = await GeoLocation.getCurrentPosition();
        
        const result = await API.updateHomeLocation(
            publicKey,
            location.latitude,
            location.longitude
        );
        
        return result;
    },

    /**
     * Verify location before transaction
     */
    async verifyLocation(publicKey) {
        const vaultInfo = await this.getVaultInfo(publicKey);
        
        if (!vaultInfo || !vaultInfo.homeLocation) {
            return { verified: true }; // No vault, allow transaction
        }
        
        const result = await GeoLocation.isWithinRange(
            vaultInfo.homeLocation,
            vaultInfo.geoRange || 0.5
        );
        
        return {
            verified: result.withinRange,
            distance: result.distance,
            allowedRange: vaultInfo.geoRange || 0.5,
            currentLocation: result.currentLocation
        };
    },

    /**
     * Request server approval for transaction
     */
    async requestApproval(multisigPda, publicKey, transactionIndex) {
        const location = await GeoLocation.getCurrentPosition();
        
        return API.requestServerApproval(
            multisigPda,
            publicKey,
            transactionIndex.toString(),
            location
        );
    },

    /**
     * Get security settings
     */
    async getSecuritySettings(publicKey) {
        try {
            return await API.getSecuritySettings(publicKey);
        } catch {
            return {
                geo: false,
                biometric: false,
                voice: false,
                usb: false,
                bluetooth: false
            };
        }
    },

    /**
     * Update security layer
     */
    async updateSecurityLayer(publicKey, layer, enabled) {
        return API.updateSecurityLayer(publicKey, layer, enabled);
    },

    /**
     * Format geo range for display
     */
    formatGeoRange(km) {
        if (km < 1) {
            return `${Math.round(km * 1000)} m`;
        }
        return `${km} km`;
    },

    /**
     * Geo range options
     */
    GEO_RANGE_OPTIONS: [
        { label: '100 meters', value: 0.1 },
        { label: '250 meters', value: 0.25 },
        { label: '500 meters', value: 0.5 },
        { label: '1 kilometer', value: 1 },
        { label: '2 kilometers', value: 2 },
        { label: '5 kilometers', value: 5 }
    ]
};

// Make available globally
window.Vault = Vault;
