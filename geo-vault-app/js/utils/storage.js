/**
 * GeoVault - Storage Utilities
 * Encrypted local storage for wallet data
 */

const Storage = {
    PREFIX: 'geovault_',

    /**
     * Save data to localStorage
     */
    set(key, value) {
        try {
            localStorage.setItem(this.PREFIX + key, JSON.stringify(value));
            return true;
        } catch (error) {
            console.error('Storage set error:', error);
            return false;
        }
    },

    /**
     * Get data from localStorage
     */
    get(key, defaultValue = null) {
        try {
            const item = localStorage.getItem(this.PREFIX + key);
            return item ? JSON.parse(item) : defaultValue;
        } catch (error) {
            console.error('Storage get error:', error);
            return defaultValue;
        }
    },

    /**
     * Remove data from localStorage
     */
    remove(key) {
        try {
            localStorage.removeItem(this.PREFIX + key);
            return true;
        } catch (error) {
            console.error('Storage remove error:', error);
            return false;
        }
    },

    /**
     * Clear all GeoVault data
     */
    clear() {
        try {
            const keys = Object.keys(localStorage).filter(k => k.startsWith(this.PREFIX));
            keys.forEach(k => localStorage.removeItem(k));
            return true;
        } catch (error) {
            console.error('Storage clear error:', error);
            return false;
        }
    },

    /**
     * Save encrypted wallet data
     */
    async saveWallet(walletData, password) {
        try {
            const encrypted = await CryptoUtils.encrypt(walletData, password);
            this.set('wallet_data', encrypted);
            
            // Store password hash for verification
            const hash = await CryptoUtils.hashPassword(password);
            this.set('password_hash', hash);
            
            return true;
        } catch (error) {
            console.error('Save wallet error:', error);
            return false;
        }
    },

    /**
     * Load encrypted wallet data
     */
    async loadWallet(password) {
        try {
            const encrypted = this.get('wallet_data');
            if (!encrypted) return null;
            
            return await CryptoUtils.decrypt(encrypted, password);
        } catch (error) {
            console.error('Load wallet error:', error);
            throw error;
        }
    },

    /**
     * Check if wallet exists
     */
    hasWallet() {
        return this.get('wallet_data') !== null;
    },

    /**
     * Verify password
     */
    async verifyPassword(password) {
        const storedHash = this.get('password_hash');
        if (!storedHash) return false;
        return CryptoUtils.verifyPassword(password, storedHash);
    },

    /**
     * Save session (unlocked state)
     */
    saveSession(publicKey) {
        sessionStorage.setItem(this.PREFIX + 'session', JSON.stringify({
            publicKey,
            timestamp: Date.now()
        }));
    },

    /**
     * Get session
     */
    getSession() {
        try {
            const session = sessionStorage.getItem(this.PREFIX + 'session');
            if (!session) return null;
            
            const data = JSON.parse(session);
            const timeout = this.get('autolock_timeout', 5) * 60 * 1000; // Convert minutes to ms
            
            // Check if session expired
            if (Date.now() - data.timestamp > timeout) {
                this.clearSession();
                return null;
            }
            
            return data;
        } catch (error) {
            return null;
        }
    },

    /**
     * Clear session (lock wallet)
     */
    clearSession() {
        sessionStorage.removeItem(this.PREFIX + 'session');
    },

    /**
     * Check if wallet is unlocked
     */
    isUnlocked() {
        return this.getSession() !== null;
    },

    /**
     * Refresh session timestamp
     */
    refreshSession() {
        const session = this.getSession();
        if (session) {
            this.saveSession(session.publicKey);
        }
    },

    /**
     * Save settings
     */
    saveSettings(settings) {
        return this.set('settings', settings);
    },

    /**
     * Get settings
     */
    getSettings() {
        return this.get('settings', {
            network: 'mainnet',
            currency: 'USD',
            autolock: 5,
            biometricEnabled: false
        });
    },

    /**
     * Update a single setting
     */
    updateSetting(key, value) {
        const settings = this.getSettings();
        settings[key] = value;
        return this.saveSettings(settings);
    }
};

// Make available globally
window.Storage = Storage;
