/**
 * GeoVault - Password Authentication
 */

const PasswordAuth = {
    /**
     * Create a new wallet with password
     */
    async createWallet(mnemonic, password, walletName = 'Main Wallet') {
        // Generate wallet from mnemonic
        const wallet = await SolanaWallet.createWalletFromMnemonic(mnemonic);
        
        // Create wallet data structure
        const walletData = {
            version: 1,
            createdAt: Date.now(),
            mnemonic: mnemonic,
            accounts: [{
                index: 0,
                name: walletName,
                publicKey: wallet.publicKey,
                secretKey: wallet.secretKey,
                isVault: false
            }],
            activeAccountIndex: 0,
            settings: {
                network: 'mainnet',
                currency: 'USD',
                autolock: 5,
                biometricEnabled: false
            }
        };

        // Save encrypted wallet
        await Storage.saveWallet(walletData, password);
        
        // Create session
        Storage.saveSession(wallet.publicKey);
        
        // Register with server
        try {
            await API.registerUser(wallet.publicKey);
        } catch (e) {
            console.warn('Server registration failed:', e);
        }

        return walletData;
    },

    /**
     * Import wallet from mnemonic
     */
    async importFromMnemonic(mnemonic, password, walletName = 'Imported Wallet') {
        if (!SolanaWallet.validateMnemonic(mnemonic)) {
            throw new Error('Invalid recovery phrase');
        }
        
        return this.createWallet(mnemonic, password, walletName);
    },

    /**
     * Import wallet from private key
     */
    async importFromPrivateKey(privateKey, password, walletName = 'Imported Wallet') {
        const wallet = SolanaWallet.createWalletFromPrivateKey(privateKey);
        
        const walletData = {
            version: 1,
            createdAt: Date.now(),
            mnemonic: null, // No mnemonic for private key import
            accounts: [{
                index: 0,
                name: walletName,
                publicKey: wallet.publicKey,
                secretKey: wallet.secretKey,
                isImported: true,
                isVault: false
            }],
            activeAccountIndex: 0,
            settings: {
                network: 'mainnet',
                currency: 'USD',
                autolock: 5,
                biometricEnabled: false
            }
        };

        await Storage.saveWallet(walletData, password);
        Storage.saveSession(wallet.publicKey);
        
        try {
            await API.registerUser(wallet.publicKey);
        } catch (e) {
            console.warn('Server registration failed:', e);
        }

        return walletData;
    },

    /**
     * Unlock wallet with password
     */
    async unlock(password) {
        const walletData = await Storage.loadWallet(password);
        if (!walletData) {
            throw new Error('Wallet not found');
        }
        
        const activeAccount = walletData.accounts[walletData.activeAccountIndex];
        Storage.saveSession(activeAccount.publicKey);
        
        return walletData;
    },

    /**
     * Decrypt wallet and return keypair
     */
    async decryptWallet(password) {
        const walletData = await Storage.loadWallet(password);
        if (!walletData) {
            throw new Error('Wallet not found or incorrect password');
        }
        
        const activeAccount = walletData.accounts[walletData.activeAccountIndex || 0];
        
        // Reconstruct keypair from stored data
        let secretKey;
        if (typeof activeAccount.secretKey === 'string') {
            // Base58 encoded
            if (typeof bs58 !== 'undefined') {
                secretKey = bs58.decode(activeAccount.secretKey);
            } else {
                throw new Error('bs58 not available');
            }
        } else if (Array.isArray(activeAccount.secretKey)) {
            secretKey = new Uint8Array(activeAccount.secretKey);
        } else {
            secretKey = activeAccount.secretKey;
        }
        
        const keypair = solanaWeb3.Keypair.fromSecretKey(secretKey);
        
        // Save session
        if (typeof Storage !== 'undefined' && Storage.saveSession) {
            Storage.saveSession(activeAccount.publicKey);
        }
        
        return keypair;
    },

    /**
     * Lock wallet
     */
    lock() {
        Storage.clearSession();
    },

    /**
     * Change password
     */
    async changePassword(oldPassword, newPassword) {
        // Verify old password first
        const isValid = await Storage.verifyPassword(oldPassword);
        if (!isValid) {
            throw new Error('Current password is incorrect');
        }
        
        // Load wallet data
        const walletData = await Storage.loadWallet(oldPassword);
        
        // Re-encrypt with new password
        await Storage.saveWallet(walletData, newPassword);
        
        return true;
    },

    /**
     * Add new account to wallet
     */
    async addAccount(password, accountName) {
        const walletData = await Storage.loadWallet(password);
        
        if (!walletData.mnemonic) {
            throw new Error('Cannot derive new account without mnemonic');
        }
        
        // Find next index
        const nextIndex = walletData.accounts.length;
        
        // Derive new keypair (simplified - would need proper HD derivation)
        const seed = await bip39.mnemonicToSeed(walletData.mnemonic);
        const derivedSeed = new Uint8Array(32);
        for (let i = 0; i < 32; i++) {
            derivedSeed[i] = seed[i] ^ (nextIndex & 0xFF);
        }
        const keypair = solanaWeb3.Keypair.fromSeed(derivedSeed);
        
        walletData.accounts.push({
            index: nextIndex,
            name: accountName || `Wallet ${nextIndex + 1}`,
            publicKey: keypair.publicKey.toBase58(),
            secretKey: bs58.encode(keypair.secretKey),
            isVault: false
        });
        
        await Storage.saveWallet(walletData, password);
        
        return walletData;
    },

    /**
     * Switch active account
     */
    async switchAccount(password, accountIndex) {
        const walletData = await Storage.loadWallet(password);
        
        if (accountIndex < 0 || accountIndex >= walletData.accounts.length) {
            throw new Error('Invalid account index');
        }
        
        walletData.activeAccountIndex = accountIndex;
        await Storage.saveWallet(walletData, password);
        
        const account = walletData.accounts[accountIndex];
        Storage.saveSession(account.publicKey);
        
        return walletData;
    },

    /**
     * Update account name
     */
    async renameAccount(password, accountIndex, newName) {
        const walletData = await Storage.loadWallet(password);
        
        if (accountIndex < 0 || accountIndex >= walletData.accounts.length) {
            throw new Error('Invalid account index');
        }
        
        walletData.accounts[accountIndex].name = newName;
        await Storage.saveWallet(walletData, password);
        
        return walletData;
    },

    /**
     * Check password strength
     */
    checkPasswordStrength(password) {
        let strength = 0;
        
        if (password.length >= 8) strength++;
        if (password.length >= 12) strength++;
        if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength++;
        if (/\d/.test(password)) strength++;
        if (/[^a-zA-Z0-9]/.test(password)) strength++;
        
        if (strength <= 2) return { level: 'weak', text: 'Weak' };
        if (strength <= 3) return { level: 'medium', text: 'Medium' };
        return { level: 'strong', text: 'Strong' };
    },

    /**
     * Export recovery phrase (requires password)
     */
    async exportRecoveryPhrase(password) {
        const walletData = await Storage.loadWallet(password);
        
        if (!walletData.mnemonic) {
            throw new Error('No recovery phrase available');
        }
        
        return walletData.mnemonic;
    },

    /**
     * Encrypt and save wallet with password
     * This is called during wallet creation
     */
    async encryptAndSaveWallet(wallet, password, mnemonic) {
        // Create wallet data structure
        const walletData = {
            version: 1,
            createdAt: Date.now(),
            mnemonic: mnemonic,
            accounts: [{
                index: 0,
                name: 'Main Wallet',
                publicKey: wallet.publicKey.toBase58(),
                secretKey: typeof wallet.secretKey === 'string' 
                    ? wallet.secretKey 
                    : (typeof bs58 !== 'undefined' ? bs58.encode(wallet.secretKey) : Array.from(wallet.secretKey).join(',')),
                isVault: false
            }],
            activeAccountIndex: 0,
            settings: {
                network: 'mainnet',
                currency: 'USD',
                autolock: 5,
                biometricEnabled: false
            }
        };

        // Save encrypted wallet
        await Storage.saveWallet(walletData, password);
        
        return walletData;
    },

    /**
     * Reset wallet (delete all data)
     */
    resetWallet() {
        Storage.clear();
        sessionStorage.clear();
    }
};

// Make available globally
window.PasswordAuth = PasswordAuth;
