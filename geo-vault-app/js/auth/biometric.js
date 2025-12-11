/**
 * GeoVault - Biometric Authentication
 * WebAuthn for Face ID / Fingerprint
 */

const BiometricAuth = {
    /**
     * Check if WebAuthn is supported
     */
    isSupported() {
        return window.PublicKeyCredential !== undefined;
    },

    /**
     * Check if platform authenticator is available
     */
    async isPlatformAvailable() {
        if (!this.isSupported()) return false;
        
        try {
            return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        } catch {
            return false;
        }
    },

    /**
     * Register biometric credential
     */
    async register(publicKey) {
        if (!await this.isPlatformAvailable()) {
            throw new Error('Biometric authentication not available on this device');
        }

        const userId = new TextEncoder().encode(publicKey);
        const challenge = crypto.getRandomValues(new Uint8Array(32));

        const publicKeyCredentialCreationOptions = {
            challenge,
            rp: {
                name: 'GeoVault',
                id: window.location.hostname
            },
            user: {
                id: userId,
                name: publicKey,
                displayName: 'GeoVault Wallet'
            },
            pubKeyCredParams: [
                { alg: -7, type: 'public-key' },   // ES256
                { alg: -257, type: 'public-key' }  // RS256
            ],
            authenticatorSelection: {
                authenticatorAttachment: 'platform',
                userVerification: 'required',
                residentKey: 'preferred'
            },
            timeout: 60000,
            attestation: 'none'
        };

        try {
            const credential = await navigator.credentials.create({
                publicKey: publicKeyCredentialCreationOptions
            });

            // Store credential ID for later verification
            const credentialId = btoa(String.fromCharCode(...new Uint8Array(credential.rawId)));
            Storage.set('biometric_credential', credentialId);
            Storage.updateSetting('biometricEnabled', true);

            return true;
        } catch (error) {
            console.error('Biometric registration error:', error);
            throw new Error('Failed to register biometric: ' + error.message);
        }
    },

    /**
     * Verify biometric authentication
     */
    async verify() {
        if (!await this.isPlatformAvailable()) {
            throw new Error('Biometric authentication not available');
        }

        const credentialId = Storage.get('biometric_credential');
        if (!credentialId) {
            throw new Error('No biometric credential registered');
        }

        const challenge = crypto.getRandomValues(new Uint8Array(32));
        const credentialIdBuffer = Uint8Array.from(atob(credentialId), c => c.charCodeAt(0));

        const publicKeyCredentialRequestOptions = {
            challenge,
            allowCredentials: [{
                id: credentialIdBuffer,
                type: 'public-key',
                transports: ['internal']
            }],
            userVerification: 'required',
            timeout: 60000
        };

        try {
            const assertion = await navigator.credentials.get({
                publicKey: publicKeyCredentialRequestOptions
            });

            // Verification successful
            return true;
        } catch (error) {
            console.error('Biometric verification error:', error);
            
            if (error.name === 'NotAllowedError') {
                throw new Error('Biometric authentication cancelled');
            }
            
            throw new Error('Biometric verification failed');
        }
    },

    /**
     * Disable biometric authentication
     */
    disable() {
        Storage.remove('biometric_credential');
        Storage.updateSetting('biometricEnabled', false);
    },

    /**
     * Check if biometric is enabled
     */
    isEnabled() {
        const settings = Storage.getSettings();
        return settings.biometricEnabled && Storage.get('biometric_credential');
    },

    /**
     * Get biometric type available
     */
    async getBiometricType() {
        if (!this.isSupported()) return null;
        
        // Try to detect if Face ID or Touch ID (rough heuristic)
        const ua = navigator.userAgent.toLowerCase();
        
        if (/iphone|ipad/.test(ua)) {
            // iOS - could be Face ID or Touch ID
            return 'Face ID / Touch ID';
        }
        
        if (/android/.test(ua)) {
            return 'Fingerprint';
        }
        
        if (/mac/.test(ua)) {
            return 'Touch ID';
        }
        
        if (/windows/.test(ua)) {
            return 'Windows Hello';
        }
        
        return 'Biometric';
    }
};

// Make available globally
window.BiometricAuth = BiometricAuth;
