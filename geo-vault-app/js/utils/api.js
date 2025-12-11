/**
 * GeoVault - API Client
 * Connects to ARGUS backend for geo-verification and vault management
 */

const API_URL = 'https://argus-api-gpcu.onrender.com';

const API = {
    /**
     * Get server configuration
     */
    async getConfig() {
        const res = await fetch(`${API_URL}/config`);
        if (!res.ok) throw new Error('Failed to fetch server config');
        return res.json();
    },

    /**
     * Register a new user
     */
    async registerUser(walletPublicKey) {
        const res = await fetch(`${API_URL}/register-user`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletPublicKey })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'User registration failed');
        return data;
    },

    /**
     * Activate GeoGuard protection
     */
    async activateGeoGuard(walletPublicKey, location, geoRange = 0.5) {
        const res = await fetch(`${API_URL}/activate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                walletPublicKey,
                location,
                geoRange
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Activation failed');
        return data;
    },

    /**
     * Register a vault (multisig)
     */
    async registerVault(walletPublicKey, multisigPda, vaultPda) {
        const res = await fetch(`${API_URL}/register-vault`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                walletPublicKey,
                multisigPda,
                vaultPda
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Vault registration failed');
        return data;
    },

    /**
     * Check if vault exists for a wallet
     */
    async checkVaultExists(walletPublicKey) {
        const res = await fetch(`${API_URL}/vault/${walletPublicKey}`);
        if (!res.ok) return null;
        return res.json();
    },

    /**
     * Get home location for a wallet
     */
    async getHomeLocation(walletPublicKey) {
        const res = await fetch(`${API_URL}/home-location/${walletPublicKey}`);
        if (!res.ok) {
            const data = await res.json();
            throw new Error(data.error || 'Failed to get home location');
        }
        return res.json();
    },

    /**
     * Update home location
     */
    async updateHomeLocation(walletPublicKey, latitude, longitude) {
        const res = await fetch(`${API_URL}/update-home-location`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletPublicKey, latitude, longitude })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update home location');
        return data;
    },

    /**
     * Request server approval for transaction
     */
    async requestServerApproval(multisigPda, walletPublicKey, transactionIndex, location) {
        const res = await fetch(`${API_URL}/approve-transfer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                multisigPda,
                walletPublicKey,
                transactionIndex,
                location
            })
        });
        const data = await res.json();
        if (!res.ok) {
            // Check if geo-fence error
            if (data.geoError && data.distance !== undefined) {
                const error = new Error(data.error || 'Geo-fence verification failed');
                error.geoError = true;
                error.distance = data.distance;
                error.requiredRange = data.requiredRange || 0.5;
                throw error;
            }
            throw new Error(data.error || 'Server approval failed');
        }
        return data;
    },

    /**
     * Get security settings
     */
    async getSecuritySettings(walletPublicKey) {
        const res = await fetch(`${API_URL}/security/${walletPublicKey}`);
        if (!res.ok) {
            const data = await res.json();
            throw new Error(data.error || 'Failed to fetch security settings');
        }
        return res.json();
    },

    /**
     * Update security layer
     */
    async updateSecurityLayer(walletPublicKey, layer, enabled, deviceData = null) {
        const res = await fetch(`${API_URL}/security/update`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                walletPublicKey,
                layer,
                enabled,
                deviceData
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update security settings');
        return data;
    },

    /**
     * Set server password
     */
    async setServerPassword(publicKey, password) {
        const res = await fetch(`${API_URL}/auth/set-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ publicKey, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to set password');
        return data;
    },

    /**
     * Verify server password
     */
    async verifyServerPassword(publicKey, password) {
        const res = await fetch(`${API_URL}/auth/verify-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ publicKey, password })
        });
        const data = await res.json();
        return { success: data.success, hasPassword: data.hasPassword, error: data.error };
    },

    /**
     * Check voice enabled
     */
    async checkVoiceEnabled(walletPublicKey) {
        try {
            const res = await fetch(`${API_URL}/voice/check/${walletPublicKey}`);
            if (!res.ok) return { enabled: false };
            return res.json();
        } catch {
            return { enabled: false };
        }
    },

    /**
     * Get exchange rates
     */
    async getExchangeRates() {
        try {
            const res = await fetch(`${API_URL}/exchange-rates`);
            if (!res.ok) return null;
            return res.json();
        } catch {
            return null;
        }
    }
};

// Make available globally
window.API = API;
