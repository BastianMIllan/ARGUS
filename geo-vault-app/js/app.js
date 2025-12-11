/**
 * GeoVault Web App - Main Application Controller
 * Manages state, routing, and coordinates all modules
 */

class GeoVaultApp {
    constructor() {
        // Application state
        this.state = {
            initialized: false,
            unlocked: false,
            currentView: 'wallet',
            wallet: null,
            accounts: [],
            activeAccountIndex: 0,
            balance: 0,
            tokens: [],
            transactions: [],
            geoGuardActive: false,
            homeLocation: null,
            degenMode: false,  // Degen mode - disables all security checks for quick trading
            securityLayers: {
                password: true,
                biometric: false,
                geo: false,
                voice: false,
                usb: false,
                mobile: false
            }
        };

        // UI Elements cache
        this.elements = {};
        
        // Bind methods
        this.init = this.init.bind(this);
        this.handleNavigation = this.handleNavigation.bind(this);
    }

    /**
     * Initialize the application
     */
    async init() {
        console.log('🔐 Initializing GeoVault Web App...');
        
        try {
            // Initialize Solana connection
            if (typeof SolanaWallet !== 'undefined') {
                SolanaWallet.init('mainnet');
            } else {
                console.warn('[App] SolanaWallet not available');
            }
            
            // Cache DOM elements
            this.cacheElements();
            
            // Initialize toast notifications
            if (typeof Toast !== 'undefined') {
                Toast.init();
            }
            
            // Try to init globe if container exists (non-blocking)
            try {
                if (typeof Globe !== 'undefined') {
                    const globeContainer = document.getElementById('loading-globe');
                    if (globeContainer) {
                        Globe.createSmall('loading-globe');
                    }
                }
            } catch (e) {
                console.warn('[App] Globe init failed:', e);
            }
            
            // Setup event listeners
            this.setupEventListeners();
            
            // Check for existing wallet
            const hasWallet = this.checkExistingWallet();
            
            // Hide loading screen and show appropriate screen
            setTimeout(() => {
                this.elements.loadingScreen?.classList.add('hidden');
                
                if (hasWallet) {
                    this.showUnlockScreen();
                } else {
                    this.showOnboardingScreen();
                }
                
                this.state.initialized = true;
                console.log('✅ GeoVault initialized');
            }, 2000);
            
        } catch (error) {
            console.error('[App] Initialization error:', error);
            
            // Still try to show a screen even on error
            setTimeout(() => {
                this.elements.loadingScreen?.classList.add('hidden');
                this.showOnboardingScreen();
            }, 1000);
        }
    }

    /**
     * Cache DOM elements for performance
     */
    cacheElements() {
        // All screens
        this.elements.loadingScreen = document.getElementById('loading-screen');
        this.elements.unlockScreen = document.getElementById('unlock-screen');
        this.elements.onboardingScreen = document.getElementById('onboarding-screen');
        this.elements.createWalletScreen = document.getElementById('create-wallet-screen');
        this.elements.importWalletScreen = document.getElementById('import-wallet-screen');
        this.elements.mainScreen = document.getElementById('main-screen');
        
        // Navigation
        this.elements.navItems = document.querySelectorAll('.nav-item');
        this.elements.views = document.querySelectorAll('.view');
        
        // Wallet elements
        this.elements.balanceAmount = document.getElementById('balance-amount');
        this.elements.balanceUsd = document.getElementById('balance-usd');
        this.elements.walletAddress = document.getElementById('wallet-address');
        this.elements.tokenList = document.getElementById('token-list');
        this.elements.activityList = document.getElementById('activity-list');
        
        // Buttons
        this.elements.sendBtn = document.getElementById('send-btn');
        this.elements.receiveBtn = document.getElementById('receive-btn');
        this.elements.swapBtn = document.getElementById('swap-btn');
        
        // Modals
        this.elements.sendModal = document.getElementById('send-modal');
        this.elements.receiveModal = document.getElementById('receive-modal');
        
        // Settings
        this.elements.accountName = document.getElementById('account-name');
        this.elements.settingsAddress = document.getElementById('settings-address');
    }

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        // Navigation
        this.elements.navItems.forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const view = item.dataset.view;
                this.navigateTo(view);
            });
        });

        // Unlock screen - handle form submission
        document.getElementById('unlock-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleUnlock();
        });
        document.getElementById('biometric-btn')?.addEventListener('click', () => this.handleBiometricUnlock());

        // Onboarding buttons - NOTE: These are handled via onclick in HTML to avoid duplicate calls
        // document.getElementById('create-wallet-btn')?.addEventListener('click', () => this.showCreateWalletScreen());
        // document.getElementById('import-wallet-btn')?.addEventListener('click', () => this.showImportWalletScreen());
        
        // Create wallet screen - back button
        document.getElementById('create-back-btn')?.addEventListener('click', () => this.showOnboardingScreen());
        
        // Import wallet screen - back button
        document.getElementById('import-back-btn')?.addEventListener('click', () => this.showOnboardingScreen());
        
        // Create wallet - seed saved checkbox
        document.getElementById('seed-saved-checkbox')?.addEventListener('change', (e) => {
            const continueBtn = document.getElementById('seed-continue-btn');
            if (continueBtn) continueBtn.disabled = !e.target.checked;
        });
        
        // Create wallet - copy seed button
        document.getElementById('copy-seed-btn')?.addEventListener('click', () => this.copySeedPhrase());
        
        // Create wallet - continue after seed display
        document.getElementById('seed-continue-btn')?.addEventListener('click', () => this.showSeedVerification());
        
        // Create wallet - verify reset
        document.getElementById('verify-reset-btn')?.addEventListener('click', () => this.resetSeedVerification());
        
        // Create wallet - final creation with password
        document.getElementById('create-wallet-final-btn')?.addEventListener('click', () => this.finishWalletCreation());
        document.getElementById('create-password')?.addEventListener('input', () => this.checkPasswordStrength());
        document.getElementById('create-password-confirm')?.addEventListener('input', () => this.validatePasswords());
        
        // Import wallet - tabs
        document.querySelectorAll('.import-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchImportTab(tab.dataset.tab));
        });
        
        // Import wallet - final import
        document.getElementById('import-wallet-final-btn')?.addEventListener('click', () => this.importWallet());

        // Action buttons
        this.elements.sendBtn?.addEventListener('click', () => this.showSendModal());
        this.elements.receiveBtn?.addEventListener('click', () => this.showReceiveModal());
        this.elements.swapBtn?.addEventListener('click', () => this.navigateTo('swap'));

        // Send modal
        document.getElementById('max-amount-btn')?.addEventListener('click', () => this.setMaxAmount());
        document.getElementById('send-confirm-btn')?.addEventListener('click', () => this.handleSend());
        document.getElementById('send-amount')?.addEventListener('input', (e) => this.updateSendUsdValue(e.target.value));

        // Swap
        document.getElementById('swap-tokens-btn')?.addEventListener('click', () => this.swapTokenPair());
        document.getElementById('get-quote-btn')?.addEventListener('click', () => this.getSwapQuote());
        document.getElementById('execute-swap-btn')?.addEventListener('click', () => this.executeSwap());
        document.getElementById('swap-from-amount')?.addEventListener('input', () => this.getSwapQuote());

        // Security toggles (support both naming conventions)
        document.getElementById('biometric-toggle')?.addEventListener('change', (e) => this.toggleBiometric(e.target.checked));
        document.getElementById('toggle-biometric')?.addEventListener('change', (e) => this.toggleBiometric(e.target.checked));
        document.getElementById('geo-toggle')?.addEventListener('change', (e) => this.toggleGeoSecurity(e.target.checked));
        document.getElementById('toggle-geo')?.addEventListener('change', (e) => this.toggleGeoSecurity(e.target.checked));
        document.getElementById('voice-toggle')?.addEventListener('change', (e) => this.toggleVoice(e.target.checked));
        document.getElementById('toggle-voice')?.addEventListener('change', (e) => this.toggleVoice(e.target.checked));
        
        // Degen mode toggle
        document.getElementById('toggle-degen')?.addEventListener('change', (e) => this.toggleDegenMode(e.target.checked));

        // Settings
        document.getElementById('copy-address')?.addEventListener('click', () => this.copyAddress());
        document.getElementById('export-key')?.addEventListener('click', () => this.showExportKey());
        document.getElementById('backup-wallet')?.addEventListener('click', () => this.showBackupWallet());
        document.getElementById('lock-wallet')?.addEventListener('click', () => this.lockWallet());
        document.getElementById('reset-wallet-btn')?.addEventListener('click', () => this.showResetConfirmation());

        // GeoGuard
        document.getElementById('activate-geoguard')?.addEventListener('click', () => this.activateGeoGuard());
        document.getElementById('set-home-location')?.addEventListener('click', () => this.setHomeLocation());

        // Modal close buttons
        document.querySelectorAll('.modal-close').forEach(btn => {
            btn.addEventListener('click', () => {
                if (typeof Modal !== 'undefined') Modal.close();
            });
        });

        // Click outside modal to close
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal && typeof Modal !== 'undefined') Modal.close();
            });
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && typeof Modal !== 'undefined') Modal.close();
        });

        // Refresh button
        document.getElementById('refresh-balance')?.addEventListener('click', () => this.refreshWallet());
    }

    /**
     * Check for existing wallet
     */
    checkExistingWallet() {
        try {
            const walletData = Storage.get('encryptedWallet');
            return walletData !== null;
        } catch (e) {
            console.warn('[App] Error checking wallet:', e);
            return false;
        }
    }

    /**
     * Hide all screens
     */
    hideAllScreens() {
        this.elements.loadingScreen?.classList.add('hidden');
        this.elements.unlockScreen?.classList.add('hidden');
        this.elements.onboardingScreen?.classList.add('hidden');
        this.elements.createWalletScreen?.classList.add('hidden');
        this.elements.importWalletScreen?.classList.add('hidden');
        this.elements.mainScreen?.classList.add('hidden');
    }

    /**
     * Show unlock screen
     */
    showUnlockScreen() {
        this.hideAllScreens();
        this.elements.unlockScreen?.classList.remove('hidden');
        
        // Check if biometric is available
        this.checkBiometricAvailability();
    }

    /**
     * Show onboarding screen
     */
    showOnboardingScreen() {
        this.hideAllScreens();
        this.elements.onboardingScreen?.classList.remove('hidden');
    }

    /**
     * Show create wallet screen
     */
    async showCreateWalletScreen() {
        this.hideAllScreens();
        this.elements.createWalletScreen?.classList.remove('hidden');
        
        // Reset to step 1
        document.getElementById('create-step-1')?.classList.remove('hidden');
        document.getElementById('create-step-2')?.classList.add('hidden');
        document.getElementById('create-step-3')?.classList.add('hidden');
        
        // Generate wallet automatically
        await this.generateWallet();
    }

    /**
     * Show import wallet screen
     */
    showImportWalletScreen() {
        this.hideAllScreens();
        this.elements.importWalletScreen?.classList.remove('hidden');
        
        // Reset form
        document.getElementById('import-seed-input').value = '';
        document.getElementById('import-private-key-input').value = '';
        document.getElementById('import-password').value = '';
        document.getElementById('import-password-confirm').value = '';
        
        // Reset to seed tab
        this.switchImportTab('seed');
    }

    /**
     * Show main app
     */
    showMainApp() {
        this.hideAllScreens();
        this.elements.mainScreen?.classList.remove('hidden');
        
        // Initialize main app view
        this.refreshWallet();
        this.updateSecurityStatus();
    }

    /**
     * Show onboarding options - DEPRECATED
     */
    showOnboardingOptions() {
        this.showOnboardingScreen();
    }

    /**
     * Show create wallet form - DEPRECATED
     */
    showCreateWallet() {
        this.showCreateWalletScreen();
    }

    /**
     * Show import wallet form - DEPRECATED
     */
    showImportWallet() {
        this.showImportWalletScreen();
    }

    /**
     * Generate and display wallet on create screen
     */
    async generateWallet() {
        console.log('[GeoVault] generateWallet called');
        try {
            if (typeof Toast !== 'undefined') Toast.loading('Generating wallet...');
            
            // Check if bip39 is available (might need to wait for CDN)
            if (typeof bip39 === 'undefined') {
                console.warn('[GeoVault] bip39 not loaded yet, waiting...');
                await new Promise(resolve => setTimeout(resolve, 500));
                if (typeof bip39 === 'undefined') {
                    throw new Error('bip39 library not loaded');
                }
            }
            
            // Check if SolanaWallet is available
            if (typeof SolanaWallet === 'undefined') {
                // Fallback: generate directly with bip39
                console.log('[GeoVault] SolanaWallet not available, using bip39 directly');
                const mnemonic = bip39.generateMnemonic();
                this.tempMnemonic = mnemonic;
                this.displaySeedPhrase(mnemonic);
                if (typeof Toast !== 'undefined') Toast.dismissLoading();
                if (typeof Toast !== 'undefined') Toast.success('Wallet generated! Please save your recovery phrase');
                return;
            }
            
            console.log('[GeoVault] Calling SolanaWallet.create()...');
            
            // Generate wallet
            const { wallet, mnemonic } = await SolanaWallet.create();
            
            console.log('[GeoVault] Wallet created, mnemonic length:', mnemonic ? mnemonic.split(' ').length : 0);
            
            this.state.wallet = wallet;
            this.tempMnemonic = mnemonic;

            // Display seed phrase
            this.displaySeedPhrase(mnemonic);

            if (typeof Toast !== 'undefined') Toast.dismissLoading();
            if (typeof Toast !== 'undefined') Toast.success('Wallet generated! Please save your recovery phrase');

        } catch (error) {
            if (typeof Toast !== 'undefined') Toast.dismissLoading();
            if (typeof Toast !== 'undefined') Toast.error('Failed to generate wallet: ' + error.message);
            console.error('[GeoVault] Generate wallet error:', error);
            
            // Try fallback generation
            try {
                if (typeof bip39 !== 'undefined') {
                    console.log('[GeoVault] Attempting fallback wallet generation...');
                    const mnemonic = bip39.generateMnemonic();
                    this.tempMnemonic = mnemonic;
                    this.displaySeedPhrase(mnemonic);
                }
            } catch (e) {
                console.error('[GeoVault] Fallback generation also failed:', e);
            }
        }
    }

    /**
     * Display seed phrase in the UI
     */
    displaySeedPhrase(mnemonic) {
        const seedDisplay = document.getElementById('seed-phrase-display');
        console.log('[GeoVault] seedDisplay element:', seedDisplay);
        
        if (seedDisplay && mnemonic) {
            // Clear any existing content first
            seedDisplay.innerHTML = '';
            
            const words = mnemonic.split(' ');
            // Only display exactly 12 words
            const displayWords = words.slice(0, 12);
            console.log('[GeoVault] Displaying', displayWords.length, 'words');
            
            seedDisplay.innerHTML = displayWords.map((word, i) => `
                <div class="seed-word">
                    <span class="seed-number">${i + 1}</span>
                    <span class="seed-text">${word}</span>
                </div>
            `).join('');
            
            console.log('[GeoVault] Seed phrase displayed');
        } else {
            console.error('[GeoVault] Missing seedDisplay or mnemonic');
        }
    }

    /**
     * Override showCreateWalletScreen to generate wallet
     */
    async showCreateWalletScreenWithGeneration() {
        this.hideAllScreens();
        this.elements.createWalletScreen?.classList.remove('hidden');
        
        // Reset to step 1
        document.getElementById('create-step-1')?.classList.remove('hidden');
        document.getElementById('create-step-2')?.classList.add('hidden');
        document.getElementById('create-step-3')?.classList.add('hidden');
        
        // Generate wallet
        await this.generateWallet();
    }

    /**
     * Show seed verification step
     */
    showSeedVerification() {
        document.getElementById('create-step-1')?.classList.add('hidden');
        document.getElementById('create-step-2')?.classList.remove('hidden');
        
        // Shuffle words for verification
        this.setupSeedVerification();
    }

    /**
     * Setup seed verification UI
     */
    setupSeedVerification() {
        const words = this.tempMnemonic.split(' ');
        const shuffled = [...words].sort(() => Math.random() - 0.5);
        this.verifyWords = [];
        this.targetWords = words;

        const display = document.getElementById('seed-verify-display');
        const options = document.getElementById('seed-verify-options');

        if (display) {
            display.innerHTML = words.map((_, i) => `
                <div class="verify-slot" data-index="${i}">
                    <span class="slot-number">${i + 1}</span>
                    <span class="slot-word"></span>
                </div>
            `).join('');
        }

        if (options) {
            options.innerHTML = shuffled.map(word => `
                <button class="word-option" data-word="${word}">${word}</button>
            `).join('');

            options.querySelectorAll('.word-option').forEach(btn => {
                btn.addEventListener('click', () => this.selectVerifyWord(btn));
            });
        }
    }

    /**
     * Select word in verification
     */
    selectVerifyWord(btn) {
        const word = btn.dataset.word;
        const currentIndex = this.verifyWords.length;

        if (currentIndex >= this.targetWords.length) return;

        this.verifyWords.push(word);
        btn.disabled = true;
        btn.classList.add('selected');

        const slot = document.querySelector(`.verify-slot[data-index="${currentIndex}"] .slot-word`);
        if (slot) slot.textContent = word;

        // Check if complete
        if (this.verifyWords.length === this.targetWords.length) {
            this.checkSeedVerification();
        }
    }

    /**
     * Check seed verification
     */
    checkSeedVerification() {
        const correct = this.verifyWords.every((word, i) => word === this.targetWords[i]);

        if (correct) {
            Toast.success('Seed phrase verified!');
            document.getElementById('create-step-2')?.classList.add('hidden');
            document.getElementById('create-step-3')?.classList.remove('hidden');
        } else {
            Toast.error('Incorrect order. Please try again.');
            this.resetSeedVerification();
        }
    }

    /**
     * Reset seed verification
     */
    resetSeedVerification() {
        this.verifyWords = [];
        this.setupSeedVerification();
    }

    /**
     * Check password strength
     */
    checkPasswordStrength() {
        const password = document.getElementById('create-password')?.value || '';
        const strengthBar = document.querySelector('.strength-fill');
        const strengthText = document.querySelector('.strength-text');

        let strength = 0;
        if (password.length >= 8) strength++;
        if (password.length >= 12) strength++;
        if (/[A-Z]/.test(password)) strength++;
        if (/[0-9]/.test(password)) strength++;
        if (/[^A-Za-z0-9]/.test(password)) strength++;

        const levels = ['Weak', 'Fair', 'Good', 'Strong', 'Very Strong'];
        const colors = ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#10b981'];
        const widths = ['20%', '40%', '60%', '80%', '100%'];

        if (strengthBar) {
            strengthBar.style.width = widths[Math.min(strength, 4)];
            strengthBar.style.background = colors[Math.min(strength, 4)];
        }
        if (strengthText) {
            strengthText.textContent = levels[Math.min(strength, 4)];
            strengthText.style.color = colors[Math.min(strength, 4)];
        }

        this.validatePasswords();
    }

    /**
     * Validate passwords match
     */
    validatePasswords() {
        const password = document.getElementById('create-password')?.value || '';
        const confirm = document.getElementById('create-password-confirm')?.value || '';
        const finalBtn = document.getElementById('create-wallet-final-btn');

        const valid = password.length >= 8 && password === confirm;
        if (finalBtn) finalBtn.disabled = !valid;
    }

    /**
     * Switch import tab
     */
    switchImportTab(tab) {
        document.querySelectorAll('.import-tab').forEach(t => t.classList.remove('active'));
        document.querySelector(`.import-tab[data-tab="${tab}"]`)?.classList.add('active');

        document.getElementById('import-seed-tab')?.classList.toggle('hidden', tab !== 'seed');
        document.getElementById('import-private-key-tab')?.classList.toggle('hidden', tab !== 'private-key');
    }

    /**
     * Create new wallet - Step 1 generation (DEPRECATED - keeping for compatibility)
     */
    async createNewWallet() {
        await this.generateWallet();
    }

    /**
     * Copy seed phrase
     */
    async copySeedPhrase() {
        if (this.tempMnemonic) {
            await navigator.clipboard.writeText(this.tempMnemonic);
            Toast.success('Seed phrase copied to clipboard');
        }
    }

    /**
     * Finish wallet creation
     */
    async finishWalletCreation() {
        const password = document.getElementById('create-password')?.value;
        const confirmPassword = document.getElementById('create-password-confirm')?.value;

        if (!password || password.length < 8) {
            Toast.error('Password must be at least 8 characters');
            return;
        }

        if (password !== confirmPassword) {
            Toast.error('Passwords do not match');
            return;
        }

        try {
            Toast.loading('Securing wallet...');

            // Encrypt and save wallet
            await PasswordAuth.encryptAndSaveWallet(this.state.wallet, password, this.tempMnemonic);

            // Save account info
            const account = {
                name: 'Account 1',
                publicKey: this.state.wallet.publicKey.toBase58(),
                createdAt: Date.now()
            };
            await Storage.set('accounts', [account]);
            await Storage.set('activeAccountIndex', 0);
            
            // Register with ARGUS API
            try {
                await API.registerUser(account.publicKey, 'web');
            } catch (e) {
                console.warn('API registration failed:', e);
            }

            // Check if biometric should be enabled
            const enableBiometric = document.getElementById('enable-biometric-checkbox')?.checked;
            if (enableBiometric) {
                await this.setupBiometric(password);
            }

            // Clear temp data
            this.tempMnemonic = null;

            Toast.dismissLoading();
            Toast.success('Wallet created successfully!');

            // Show main app
            this.state.unlocked = true;
            this.state.accounts = [account];
            this.showMainApp();

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Failed to create wallet: ' + error.message);
            console.error('Finish creation error:', error);
        }
    }

    /**
     * Setup biometric after wallet creation
     */
    async setupBiometric(password) {
        try {
            const available = await BiometricAuth.isAvailable();
            if (available) {
                const registered = await BiometricAuth.register(
                    this.state.wallet.publicKey.toBase58(),
                    'GeoVault User'
                );
                if (registered) {
                    await Storage.set('biometricEnabled', true);
                    await Storage.set('biometricData', { password: password });
                    this.state.securityLayers.biometric = true;
                }
            }
        } catch (e) {
            console.warn('Biometric setup failed:', e);
        }
    }

    /**
     * Import wallet from seed phrase or private key
     */
    async importWallet() {
        const activeTab = document.querySelector('.import-tab.active')?.dataset.tab || 'seed';
        const password = document.getElementById('import-password')?.value;
        const confirmPassword = document.getElementById('import-password-confirm')?.value;

        if (!password || password.length < 8) {
            Toast.error('Password must be at least 8 characters');
            return;
        }

        if (password !== confirmPassword) {
            Toast.error('Passwords do not match');
            return;
        }

        try {
            Toast.loading('Importing wallet...');

            let wallet;
            let seedPhrase = null;

            if (activeTab === 'seed') {
                seedPhrase = document.getElementById('import-seed-input')?.value.trim().toLowerCase();
                
                if (!seedPhrase) {
                    Toast.dismissLoading();
                    Toast.error('Please enter your seed phrase');
                    return;
                }

                const words = seedPhrase.split(/\s+/);
                if (words.length !== 12 && words.length !== 24) {
                    Toast.dismissLoading();
                    Toast.error('Invalid seed phrase. Must be 12 or 24 words');
                    return;
                }

                wallet = await SolanaWallet.fromMnemonic(seedPhrase);
            } else {
                const privateKey = document.getElementById('import-private-key-input')?.value.trim();
                
                if (!privateKey) {
                    Toast.dismissLoading();
                    Toast.error('Please enter your private key');
                    return;
                }

                wallet = await SolanaWallet.fromPrivateKey(privateKey);
            }

            this.state.wallet = wallet;

            // Encrypt and save wallet
            await PasswordAuth.encryptAndSaveWallet(wallet, password, seedPhrase);

            // Save account info
            const account = {
                name: 'Imported Wallet',
                publicKey: wallet.publicKey.toBase58(),
                createdAt: Date.now(),
                imported: true
            };
            await Storage.set('accounts', [account]);
            await Storage.set('activeAccountIndex', 0);

            Toast.dismissLoading();
            Toast.success('Wallet imported successfully!');

            // Show main app
            this.state.unlocked = true;
            this.state.accounts = [account];
            this.showMainApp();

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Failed to import wallet: ' + error.message);
            console.error('Import wallet error:', error);
        }
    }

    /**
     * Handle unlock
     */
    async handleUnlock() {
        const password = document.getElementById('unlock-password').value;

        if (!password) {
            Toast.error('Please enter your password');
            return;
        }

        try {
            Toast.loading('Unlocking wallet...');

            const wallet = await PasswordAuth.decryptWallet(password);
            this.state.wallet = wallet;
            this.state.unlocked = true;

            // Load accounts
            this.state.accounts = await Storage.get('accounts') || [];
            this.state.activeAccountIndex = await Storage.get('activeAccountIndex') || 0;
            
            // Load security settings
            const securitySettings = await Storage.get('securitySettings');
            if (securitySettings) {
                this.state.securityLayers = { ...this.state.securityLayers, ...securitySettings };
                this.state.geoGuardActive = securitySettings.geoGuardActive || false;
            }

            // Check geo-fence if active
            if (this.state.geoGuardActive) {
                const geoValid = await this.checkGeoFence();
                if (!geoValid) {
                    Toast.dismissLoading();
                    Toast.error('Access denied: Outside geo-fence');
                    return;
                }
            }

            Toast.dismissLoading();
            Toast.success('Wallet unlocked!');
            
            // Clear password field
            document.getElementById('unlock-password').value = '';
            
            this.showMainApp();

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Invalid password');
            console.error('Unlock error:', error);
        }
    }

    /**
     * Check biometric availability
     */
    async checkBiometricAvailability() {
        const available = await BiometricAuth.isAvailable();
        const enabled = await Storage.get('biometricEnabled');
        
        const biometricBtn = document.getElementById('biometric-unlock');
        if (biometricBtn) {
            biometricBtn.style.display = (available && enabled) ? 'block' : 'none';
        }
    }

    /**
     * Handle biometric unlock
     */
    async handleBiometricUnlock() {
        try {
            Toast.loading('Authenticating...');
            
            const authenticated = await BiometricAuth.authenticate();
            if (authenticated) {
                // Get stored encrypted wallet and password from secure storage
                const biometricData = await Storage.get('biometricData');
                if (biometricData) {
                    const wallet = await PasswordAuth.decryptWallet(biometricData.password);
                    this.state.wallet = wallet;
                    this.state.unlocked = true;
                    
                    // Load accounts
                    this.state.accounts = await Storage.get('accounts') || [];
                    this.state.activeAccountIndex = await Storage.get('activeAccountIndex') || 0;

                    Toast.dismissLoading();
                    Toast.success('Biometric authentication successful!');
                    this.showMainApp();
                }
            } else {
                Toast.dismissLoading();
                Toast.error('Biometric authentication failed');
            }
        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Biometric authentication error');
            console.error('Biometric error:', error);
        }
    }

    /**
     * Navigate to view
     */
    navigateTo(viewName) {
        // Update nav
        this.elements.navItems.forEach(item => {
            item.classList.toggle('active', item.dataset.view === viewName);
        });

        // Update views
        this.elements.views.forEach(view => {
            view.classList.toggle('active', view.id === `${viewName}-view`);
        });

        this.state.currentView = viewName;

        // View-specific initialization
        switch (viewName) {
            case 'swap':
                this.initSwapView();
                break;
            case 'security':
                this.updateSecurityView();
                break;
            case 'settings':
                this.updateSettingsView();
                break;
        }
    }

    /**
     * Refresh wallet data
     */
    async refreshWallet() {
        if (!this.state.wallet) return;

        try {
            const address = this.state.wallet.publicKey.toBase58();
            
            // Update address display
            if (this.elements.walletAddress) {
                const shortAddress = `${address.slice(0, 6)}...${address.slice(-4)}`;
                this.elements.walletAddress.textContent = shortAddress;
            }

            // Fetch balance
            const balance = await SolanaWallet.getBalance(this.state.wallet.publicKey);
            this.state.balance = balance;
            
            if (this.elements.balanceAmount) {
                this.elements.balanceAmount.textContent = balance.toFixed(4);
            }

            // Calculate USD value (fetch SOL price)
            try {
                const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd');
                const data = await response.json();
                const solPrice = data.solana?.usd || 0;
                const usdValue = balance * solPrice;
                
                if (this.elements.balanceUsd) {
                    this.elements.balanceUsd.textContent = `$${usdValue.toFixed(2)} USD`;
                }
            } catch (e) {
                console.warn('Failed to fetch SOL price:', e);
            }

            // Fetch tokens
            const tokens = await TokenManager.getTokens(address);
            this.state.tokens = tokens;
            this.renderTokenList(tokens);

            // Update activity (recent transactions)
            await this.fetchTransactions();

        } catch (error) {
            console.error('Refresh wallet error:', error);
            Toast.error('Failed to refresh wallet data');
        }
    }

    /**
     * Render token list
     */
    renderTokenList(tokens) {
        if (!this.elements.tokenList) return;

        if (tokens.length === 0) {
            this.elements.tokenList.innerHTML = `
                <div class="empty-state">
                    <p>No tokens found</p>
                </div>
            `;
            return;
        }

        this.elements.tokenList.innerHTML = tokens.map(token => 
            Components.tokenItem(token)
        ).join('');
    }

    /**
     * Fetch transactions
     */
    async fetchTransactions() {
        if (!this.state.wallet) return;

        try {
            const signatures = await SolanaWallet.connection.getSignaturesForAddress(
                this.state.wallet.publicKey,
                { limit: 10 }
            );

            this.state.transactions = signatures;
            this.renderActivityList(signatures);

        } catch (error) {
            console.error('Fetch transactions error:', error);
        }
    }

    /**
     * Render activity list
     */
    renderActivityList(transactions) {
        if (!this.elements.activityList) return;

        if (transactions.length === 0) {
            this.elements.activityList.innerHTML = `
                <div class="empty-state">
                    <p>No recent activity</p>
                </div>
            `;
            return;
        }

        this.elements.activityList.innerHTML = transactions.map(tx => {
            const date = new Date(tx.blockTime * 1000);
            const timeAgo = this.getTimeAgo(date);
            const shortSig = `${tx.signature.slice(0, 8)}...${tx.signature.slice(-8)}`;
            const status = tx.err ? 'failed' : 'confirmed';
            
            return `
                <div class="activity-item" onclick="window.open('https://solscan.io/tx/${tx.signature}', '_blank')">
                    <div class="activity-icon ${status}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            ${status === 'confirmed' 
                                ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
                                : '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>'
                            }
                        </svg>
                    </div>
                    <div class="activity-details">
                        <span class="activity-type">Transaction</span>
                        <span class="activity-sig">${shortSig}</span>
                    </div>
                    <div class="activity-time">${timeAgo}</div>
                </div>
            `;
        }).join('');
    }

    /**
     * Get time ago string
     */
    getTimeAgo(date) {
        const seconds = Math.floor((new Date() - date) / 1000);
        
        if (seconds < 60) return 'Just now';
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
        if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
        return `${Math.floor(seconds / 86400)}d ago`;
    }

    /**
     * Show send modal
     */
    showSendModal() {
        // Reset form
        document.getElementById('send-recipient').value = '';
        document.getElementById('send-amount').value = '';
        document.getElementById('send-usd-value').textContent = '$0.00';
        
        // Update max button with current balance
        document.getElementById('max-balance').textContent = `${this.state.balance.toFixed(4)} SOL`;
        
        Modal.show('send-modal');
    }

    /**
     * Show receive modal
     */
    showReceiveModal() {
        const address = this.state.wallet.publicKey.toBase58();
        
        // Update address display
        document.getElementById('receive-address').value = address;
        
        // Generate QR code
        this.generateQRCode(address);
        
        Modal.show('receive-modal');
    }

    /**
     * Generate QR code
     */
    generateQRCode(address) {
        const qrContainer = document.getElementById('qr-code');
        if (!qrContainer) return;

        // Use a simple QR code approach (in production, use a library)
        qrContainer.innerHTML = `
            <img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(address)}" 
                 alt="QR Code" 
                 class="qr-image" />
        `;
    }

    /**
     * Set max amount
     */
    setMaxAmount() {
        const feeBuffer = 0.001; // Reserve for transaction fee
        const maxAmount = Math.max(0, this.state.balance - feeBuffer);
        document.getElementById('send-amount').value = maxAmount.toFixed(9);
        this.updateSendUsdValue(maxAmount);
    }

    /**
     * Update send USD value
     */
    async updateSendUsdValue(amount) {
        const numAmount = parseFloat(amount) || 0;
        try {
            const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd');
            const data = await response.json();
            const solPrice = data.solana?.usd || 0;
            const usdValue = numAmount * solPrice;
            document.getElementById('send-usd-value').textContent = `$${usdValue.toFixed(2)}`;
        } catch (e) {
            document.getElementById('send-usd-value').textContent = '$--';
        }
    }

    /**
     * Handle send transaction
     */
    async handleSend() {
        const recipient = document.getElementById('send-recipient').value.trim();
        const amount = parseFloat(document.getElementById('send-amount').value);

        if (!recipient) {
            Toast.error('Please enter recipient address');
            return;
        }

        if (!amount || amount <= 0) {
            Toast.error('Please enter a valid amount');
            return;
        }

        if (amount > this.state.balance) {
            Toast.error('Insufficient balance');
            return;
        }

        try {
            // Check if any security layers are enabled
            const hasSecurityLayers = this.state.securityLayers.biometric || 
                                       this.state.securityLayers.geo || 
                                       this.state.securityLayers.voice ||
                                       this.state.geoGuardActive;

            if (hasSecurityLayers) {
                // Show security verification modal
                const verified = await this.verifySecurityLayers('send');
                if (!verified) {
                    Toast.error('Security verification failed');
                    return;
                }
            }

            Toast.loading('Sending SOL...');

            const signature = await SolanaWallet.sendSol(this.state.wallet, recipient, amount);

            Toast.dismissLoading();
            Toast.success('Transaction sent successfully!');
            Modal.close();

            // Refresh wallet after a delay
            setTimeout(() => this.refreshWallet(), 2000);

            // Show transaction link
            setTimeout(() => {
                Toast.info(`View on Solscan: ${signature.slice(0, 8)}...`);
            }, 1000);

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Transaction failed: ' + error.message);
            console.error('Send error:', error);
        }
    }

    /**
     * Copy address to clipboard
     */
    async copyAddress() {
        const address = this.state.wallet?.publicKey.toBase58();
        if (address) {
            await navigator.clipboard.writeText(address);
            Toast.success('Address copied to clipboard');
        }
    }

    /**
     * Initialize swap view
     */
    async initSwapView() {
        // Set defaults
        document.getElementById('swap-from-token').value = 'SOL';
        document.getElementById('swap-to-token').value = 'USDC';
        
        // Update from balance
        document.getElementById('swap-from-balance').textContent = `Balance: ${this.state.balance.toFixed(4)}`;
    }

    /**
     * Swap token pair
     */
    swapTokenPair() {
        const fromToken = document.getElementById('swap-from-token');
        const toToken = document.getElementById('swap-to-token');
        const fromAmount = document.getElementById('swap-from-amount');
        const toAmount = document.getElementById('swap-to-amount');

        // Swap values
        const tempToken = fromToken.value;
        fromToken.value = toToken.value;
        toToken.value = tempToken;

        const tempAmount = fromAmount.value;
        fromAmount.value = toAmount.value;
        toAmount.value = tempAmount;

        // Re-fetch quote
        if (fromAmount.value) {
            this.getSwapQuote();
        }
    }

    /**
     * Get swap quote
     */
    async getSwapQuote() {
        const fromToken = document.getElementById('swap-from-token').value;
        const toToken = document.getElementById('swap-to-token').value;
        const amount = parseFloat(document.getElementById('swap-from-amount').value);

        if (!amount || amount <= 0) {
            document.getElementById('swap-to-amount').value = '';
            document.getElementById('swap-rate').textContent = '';
            return;
        }

        try {
            Toast.loading('Getting quote...');

            const quote = await SwapManager.getQuote(fromToken, toToken, amount);
            this.currentSwapQuote = quote;

            // Update output amount
            document.getElementById('swap-to-amount').value = quote.outAmount.toFixed(6);
            
            // Update rate display
            const rate = quote.outAmount / amount;
            document.getElementById('swap-rate').textContent = 
                `1 ${fromToken} ≈ ${rate.toFixed(4)} ${toToken}`;

            // Update price impact
            if (quote.priceImpactPct) {
                document.getElementById('swap-impact').textContent = 
                    `Price Impact: ${(quote.priceImpactPct * 100).toFixed(2)}%`;
            }

            Toast.dismissLoading();

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Failed to get quote');
            console.error('Quote error:', error);
        }
    }

    /**
     * Execute swap
     */
    async executeSwap() {
        if (!this.currentSwapQuote) {
            Toast.error('Please get a quote first');
            return;
        }

        try {
            // Check if any security layers are enabled
            const hasSecurityLayers = this.state.securityLayers.biometric || 
                                       this.state.securityLayers.geo || 
                                       this.state.securityLayers.voice ||
                                       this.state.geoGuardActive;

            if (hasSecurityLayers) {
                // Show security verification modal
                const verified = await this.verifySecurityLayers('swap');
                if (!verified) {
                    Toast.error('Security verification failed');
                    return;
                }
            }

            Toast.loading('Executing swap...');

            const signature = await SwapManager.executeSwap(
                this.state.wallet,
                this.currentSwapQuote
            );

            Toast.dismissLoading();
            Toast.success('Swap executed successfully!');

            // Reset form
            document.getElementById('swap-from-amount').value = '';
            document.getElementById('swap-to-amount').value = '';
            this.currentSwapQuote = null;

            // Refresh wallet
            setTimeout(() => this.refreshWallet(), 2000);

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Swap failed: ' + error.message);
            console.error('Swap error:', error);
        }
    }

    /**
     * Update security view
     */
    updateSecurityView() {
        // Update toggles
        document.getElementById('biometric-toggle').checked = this.state.securityLayers.biometric;
        document.getElementById('geo-toggle').checked = this.state.securityLayers.geo;
        document.getElementById('voice-toggle').checked = this.state.securityLayers.voice;

        // Update GeoGuard status
        const geoStatus = document.getElementById('geoguard-status');
        if (geoStatus) {
            geoStatus.textContent = this.state.geoGuardActive ? 'Active' : 'Inactive';
            geoStatus.className = `status-badge ${this.state.geoGuardActive ? 'active' : ''}`;
        }

        // Show home location if set
        if (this.state.homeLocation) {
            document.getElementById('home-location-display').textContent = 
                `${this.state.homeLocation.lat.toFixed(4)}, ${this.state.homeLocation.lng.toFixed(4)}`;
        }
    }

    /**
     * Toggle biometric auth
     */
    async toggleBiometric(enabled) {
        if (enabled) {
            try {
                const available = await BiometricAuth.isAvailable();
                if (!available) {
                    Toast.error('Biometric authentication not available');
                    document.getElementById('biometric-toggle').checked = false;
                    return;
                }

                const registered = await BiometricAuth.register(
                    this.state.wallet.publicKey.toBase58(),
                    this.state.accounts[this.state.activeAccountIndex]?.name || 'GeoVault User'
                );

                if (registered) {
                    this.state.securityLayers.biometric = true;
                    await Storage.set('biometricEnabled', true);
                    await this.saveSecuritySettings();
                    Toast.success('Biometric authentication enabled');
                } else {
                    document.getElementById('biometric-toggle').checked = false;
                }

            } catch (error) {
                Toast.error('Failed to enable biometric: ' + error.message);
                document.getElementById('biometric-toggle').checked = false;
            }
        } else {
            this.state.securityLayers.biometric = false;
            await Storage.set('biometricEnabled', false);
            await this.saveSecuritySettings();
            Toast.success('Biometric authentication disabled');
        }
    }

    /**
     * Toggle geo security
     */
    async toggleGeoSecurity(enabled) {
        if (enabled) {
            // Request location permission
            try {
                const position = await GeoManager.getCurrentPosition();
                this.state.securityLayers.geo = true;
                await this.saveSecuritySettings();
                Toast.success('Geo-location security enabled');
            } catch (error) {
                Toast.error('Location access required for geo-security');
                document.getElementById('geo-toggle').checked = false;
            }
        } else {
            this.state.securityLayers.geo = false;
            await this.saveSecuritySettings();
            Toast.success('Geo-location security disabled');
        }
    }

    /**
     * Toggle voice authentication
     */
    async toggleVoice(enabled) {
        if (enabled) {
            try {
                // Check microphone permission
                const hasPermission = await VoiceAuth.checkMicPermission();
                if (!hasPermission) {
                    Toast.error('Microphone access required for voice authentication');
                    document.getElementById('voice-toggle').checked = false;
                    return;
                }

                // Check if already enrolled
                const walletAddress = this.state.wallet.publicKey.toBase58();
                const isEnrolled = await VoiceAuth.isEnrolled(walletAddress);

                if (isEnrolled) {
                    // Already enrolled, just enable
                    this.state.securityLayers.voice = true;
                    await this.saveSecuritySettings();
                    Toast.success('Voice authentication enabled');
                } else {
                    // Show enrollment modal
                    await Modals.showVoiceEnrollment(walletAddress, async (success) => {
                        if (success) {
                            this.state.securityLayers.voice = true;
                            await this.saveSecuritySettings();
                            Toast.success('Voice authentication enrolled and enabled');
                        } else {
                            document.getElementById('voice-toggle').checked = false;
                        }
                    });
                }

            } catch (error) {
                Toast.error('Failed to enable voice auth: ' + error.message);
                document.getElementById('voice-toggle').checked = false;
            }
        } else {
            // Disable voice authentication
            this.state.securityLayers.voice = false;
            await this.saveSecuritySettings();
            Toast.success('Voice authentication disabled');
        }
    }

    /**
     * Set home location
     */
    async setHomeLocation() {
        try {
            Toast.loading('Getting current location...');
            
            const position = await GeoManager.getCurrentPosition();
            this.state.homeLocation = {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };

            await Storage.set('homeLocation', this.state.homeLocation);
            
            Toast.dismissLoading();
            Toast.success('Home location set successfully');
            this.updateSecurityView();

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Failed to set home location: ' + error.message);
        }
    }

    /**
     * Activate GeoGuard
     */
    async activateGeoGuard() {
        if (!this.state.homeLocation) {
            Toast.error('Please set your home location first');
            return;
        }

        try {
            Toast.loading('Activating GeoGuard...');

            // Register with ARGUS API
            await API.activateGeoGuard(
                this.state.wallet.publicKey.toBase58(),
                this.state.homeLocation
            );

            this.state.geoGuardActive = true;
            await this.saveSecuritySettings();

            Toast.dismissLoading();
            Toast.success('GeoGuard activated! Your wallet is now geo-protected');
            this.updateSecurityView();

        } catch (error) {
            Toast.dismissLoading();
            Toast.error('Failed to activate GeoGuard: ' + error.message);
        }
    }

    /**
     * Check geo-fence
     */
    async checkGeoFence() {
        if (!this.state.homeLocation) return true;

        try {
            const position = await GeoManager.getCurrentPosition();
            const distance = GeoManager.calculateDistance(
                position.coords.latitude,
                position.coords.longitude,
                this.state.homeLocation.lat,
                this.state.homeLocation.lng
            );

            // 1km radius geo-fence
            const withinFence = distance <= 1000;
            
            if (!withinFence) {
                console.warn('Geo-fence violation detected:', distance, 'meters from home');
            }

            return withinFence;

        } catch (error) {
            console.error('Geo-fence check error:', error);
            return false; // Fail secure
        }
    }

    /**
     * Verify all enabled security layers before transaction
     * @param {string} action - 'send' | 'swap' | 'export'
     * @returns {Promise<boolean>} Whether all security layers passed
     */
    async verifySecurityLayers(action = 'transaction') {
        // Skip all verification in degen mode
        if (this.state.degenMode) {
            console.log('[Security] Degen mode active - skipping verification');
            return true;
        }
        
        const layers = [];
        
        // Build list of required verifications
        if (this.state.geoGuardActive || this.state.securityLayers.geo) {
            layers.push({
                type: 'geo',
                name: 'Location Verification',
                icon: '📍'
            });
        }
        
        if (this.state.securityLayers.biometric) {
            layers.push({
                type: 'biometric',
                name: 'Biometric Authentication',
                icon: '🔐'
            });
        }
        
        if (this.state.securityLayers.voice) {
            layers.push({
                type: 'voice',
                name: 'Voice Verification',
                icon: '🎤'
            });
        }
        
        // If no layers, proceed
        if (layers.length === 0) {
            return true;
        }
        
        // Show security verification modal
        return new Promise((resolve) => {
            Modals.showSecurityVerification(
                layers,
                action,
                async (layerType) => {
                    // Verify each layer
                    return await this.verifySingleLayer(layerType);
                },
                (success) => {
                    resolve(success);
                }
            );
        });
    }
    
    /**
     * Verify a single security layer
     * @param {string} layerType - 'geo' | 'biometric' | 'voice'
     */
    async verifySingleLayer(layerType) {
        switch (layerType) {
            case 'geo':
                return await this.checkGeoFence();
                
            case 'biometric':
                try {
                    const walletAddress = this.state.wallet.publicKey.toBase58();
                    return await BiometricAuth.authenticate(walletAddress);
                } catch (error) {
                    console.error('Biometric verification failed:', error);
                    return false;
                }
                
            case 'voice':
                try {
                    const walletAddress = this.state.wallet.publicKey.toBase58();
                    const audioBlob = await VoiceAuth.startRecording();
                    const result = await VoiceAuth.verify(walletAddress, audioBlob);
                    return result.verified && result.confidence > 0.7;
                } catch (error) {
                    console.error('Voice verification failed:', error);
                    return false;
                }
                
            default:
                return true;
        }
    }

    /**
     * Save security settings
     */
    async saveSecuritySettings() {
        const settings = {
            ...this.state.securityLayers,
            geoGuardActive: this.state.geoGuardActive,
            degenMode: this.state.degenMode
        };
        await Storage.set('securitySettings', settings);
    }

    /**
     * Toggle degen mode (disables all security checks)
     */
    async toggleDegenMode(enabled) {
        this.state.degenMode = enabled;
        await this.saveSecuritySettings();
        
        if (enabled) {
            Toast.success('🚀 Degen Mode activated! Security checks disabled.');
            // Update UI to show degen mode active
            document.body.classList.add('degen-mode');
        } else {
            Toast.success('🔐 Security restored. All layers active.');
            document.body.classList.remove('degen-mode');
        }
        
        this.updateSecurityStatus();
    }

    /**
     * Update security status display
     */
    updateSecurityStatus() {
        const statusDot = document.getElementById('security-status-dot');
        const statusText = document.getElementById('security-status-text');

        if (!statusDot || !statusText) return;

        // Check for degen mode first
        if (this.state.degenMode) {
            statusDot.className = 'status-dot degen';
            statusText.textContent = '🚀 Degen Mode';
            return;
        }

        const activeLayers = Object.values(this.state.securityLayers).filter(v => v).length;

        if (activeLayers >= 3) {
            statusDot.className = 'status-dot high';
            statusText.textContent = 'Maximum Security';
        } else if (activeLayers >= 2) {
            statusDot.className = 'status-dot medium';
            statusText.textContent = 'Enhanced Security';
        } else {
            statusDot.className = 'status-dot low';
            statusText.textContent = 'Basic Security';
        }
    }

    /**
     * Update settings view
     */
    updateSettingsView() {
        if (!this.state.wallet) return;

        const address = this.state.wallet.publicKey.toBase58();
        const account = this.state.accounts[this.state.activeAccountIndex];

        if (this.elements.accountName) {
            this.elements.accountName.textContent = account?.name || 'Account 1';
        }

        if (this.elements.settingsAddress) {
            this.elements.settingsAddress.textContent = address;
        }
    }

    /**
     * Show export key modal
     */
    showExportKey() {
        // For security, require password confirmation
        Modal.show('export-key-modal');
    }

    /**
     * Show backup wallet modal
     */
    showBackupWallet() {
        Modal.show('backup-modal');
    }

    /**
     * Lock wallet
     */
    lockWallet() {
        this.state.wallet = null;
        this.state.unlocked = false;
        this.state.balance = 0;
        this.state.tokens = [];
        this.state.transactions = [];

        Toast.success('Wallet locked');
        this.showUnlockScreen();
    }

    /**
     * Show reset confirmation
     */
    showResetConfirmation() {
        if (confirm('Are you sure you want to reset your wallet? This action cannot be undone. Make sure you have your seed phrase backed up!')) {
            this.resetWallet();
        }
    }

    /**
     * Reset wallet
     */
    async resetWallet() {
        Storage.clear();
        if (typeof Toast !== 'undefined') {
            Toast.success('Wallet reset. Please create or import a new wallet.');
        }
        this.showOnboardingScreen();
    }
}

// Initialize app when DOM is ready
function initApp() {
    console.log('[App] Starting GeoVault...');
    window.app = new GeoVaultApp();
    window.app.init();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    // DOM already loaded
    initApp();
}

// Make app accessible globally
window.GeoVaultApp = GeoVaultApp;
