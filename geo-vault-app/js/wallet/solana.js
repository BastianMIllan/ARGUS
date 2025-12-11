/**
 * GeoVault - Solana Wallet Utilities
 * Wallet creation, management, and transactions
 */

// Solana connection
const MAINNET_RPC = 'https://api.mainnet-beta.solana.com/';
const DEVNET_RPC = 'https://api.devnet.solana.com';

const SolanaWallet = {
    connection: null,
    currentNetwork: 'mainnet',
    isAvailable: typeof solanaWeb3 !== 'undefined',

    /**
     * Initialize connection
     */
    init(network = 'mainnet') {
        if (typeof solanaWeb3 === 'undefined') {
            console.warn('[Solana] solanaWeb3 not available yet');
            return false;
        }
        
        this.currentNetwork = network;
        const rpc = network === 'mainnet' ? MAINNET_RPC : DEVNET_RPC;
        this.connection = new solanaWeb3.Connection(rpc, 'confirmed');
        console.log('[Solana] Connected to', network);
        return true;
    },

    /**
     * Switch network
     */
    switchNetwork(network) {
        this.init(network);
        if (typeof Storage !== 'undefined') {
            Storage.updateSetting('network', network);
        }
    },

    /**
     * Generate mnemonic phrase
     */
    generateMnemonic() {
        // Check if bip39 is available
        if (typeof bip39 === 'undefined') {
            console.error('[Solana] bip39 library not loaded!');
            throw new Error('bip39 library not loaded');
        }
        // Use bip39 library loaded from CDN
        console.log('[Solana] Generating mnemonic with bip39...');
        const mnemonic = bip39.generateMnemonic();
        console.log('[Solana] Mnemonic generated:', mnemonic ? 'success' : 'failed');
        return mnemonic;
    },

    /**
     * Validate mnemonic phrase
     */
    validateMnemonic(mnemonic) {
        return bip39.validateMnemonic(mnemonic);
    },

    /**
     * Create wallet from mnemonic
     */
    async createWalletFromMnemonic(mnemonic) {
        // Convert mnemonic to seed
        const seed = await bip39.mnemonicToSeed(mnemonic);
        
        // Use first 32 bytes for keypair
        const keypair = solanaWeb3.Keypair.fromSeed(seed.slice(0, 32));
        
        return {
            publicKey: keypair.publicKey.toBase58(),
            secretKey: bs58.encode(keypair.secretKey),
            keypair: keypair
        };
    },

    /**
     * Create wallet from private key
     */
    createWalletFromPrivateKey(privateKey) {
        try {
            const secretKey = bs58.decode(privateKey);
            const keypair = solanaWeb3.Keypair.fromSecretKey(secretKey);
            
            return {
                publicKey: keypair.publicKey.toBase58(),
                secretKey: privateKey,
                keypair: keypair
            };
        } catch (error) {
            throw new Error('Invalid private key');
        }
    },

    /**
     * Create a new wallet (generates mnemonic and keypair)
     * Returns { wallet: Keypair, mnemonic: string }
     */
    async create() {
        const mnemonic = this.generateMnemonic();
        const walletData = await this.createWalletFromMnemonic(mnemonic);
        return {
            wallet: walletData.keypair,
            mnemonic: mnemonic
        };
    },

    /**
     * Create wallet from mnemonic phrase
     * Returns Keypair
     */
    async fromMnemonic(mnemonic) {
        if (!this.validateMnemonic(mnemonic)) {
            throw new Error('Invalid mnemonic phrase');
        }
        const walletData = await this.createWalletFromMnemonic(mnemonic);
        return walletData.keypair;
    },

    /**
     * Create wallet from private key
     * Returns Keypair
     */
    async fromPrivateKey(privateKey) {
        const walletData = this.createWalletFromPrivateKey(privateKey);
        return walletData.keypair;
    },

    /**
     * Get keypair from secret key
     */
    getKeypair(secretKey) {
        return solanaWeb3.Keypair.fromSecretKey(bs58.decode(secretKey));
    },

    /**
     * Get balance
     */
    async getBalance(publicKey) {
        try {
            const pubkey = new solanaWeb3.PublicKey(publicKey);
            const balance = await this.connection.getBalance(pubkey);
            return balance / solanaWeb3.LAMPORTS_PER_SOL;
        } catch (error) {
            console.error('Get balance error:', error);
            return 0;
        }
    },

    /**
     * Send SOL
     */
    async sendSol(fromKeypair, toAddress, amountSol) {
        const transaction = new solanaWeb3.Transaction().add(
            solanaWeb3.SystemProgram.transfer({
                fromPubkey: fromKeypair.publicKey,
                toPubkey: new solanaWeb3.PublicKey(toAddress),
                lamports: Math.floor(amountSol * solanaWeb3.LAMPORTS_PER_SOL)
            })
        );

        const signature = await this.connection.sendTransaction(transaction, [fromKeypair]);
        await this.connection.confirmTransaction(signature, 'confirmed');
        return signature;
    },

    /**
     * Get transaction history
     */
    async getTransactionHistory(publicKey, limit = 20) {
        try {
            const pubkey = new solanaWeb3.PublicKey(publicKey);
            const signatures = await this.connection.getSignaturesForAddress(pubkey, { limit });
            
            const transactions = [];
            for (const sig of signatures) {
                try {
                    const tx = await this.connection.getParsedTransaction(sig.signature, {
                        maxSupportedTransactionVersion: 0
                    });
                    
                    if (tx) {
                        transactions.push({
                            signature: sig.signature,
                            timestamp: sig.blockTime ? sig.blockTime * 1000 : Date.now(),
                            status: sig.err ? 'failed' : 'success',
                            type: this.getTransactionType(tx, publicKey),
                            amount: this.getTransactionAmount(tx, publicKey)
                        });
                    }
                } catch (e) {
                    // Skip failed transaction parsing
                }
            }
            
            return transactions;
        } catch (error) {
            console.error('Get history error:', error);
            return [];
        }
    },

    /**
     * Determine transaction type
     */
    getTransactionType(tx, publicKey) {
        if (!tx.meta) return 'unknown';
        
        const preBalances = tx.meta.preBalances;
        const postBalances = tx.meta.postBalances;
        const accountKeys = tx.transaction.message.accountKeys;
        
        const accountIndex = accountKeys.findIndex(
            key => key.pubkey?.toBase58() === publicKey || key.toBase58?.() === publicKey
        );
        
        if (accountIndex === -1) return 'unknown';
        
        const balanceChange = postBalances[accountIndex] - preBalances[accountIndex];
        
        if (balanceChange > 0) return 'receive';
        if (balanceChange < 0) return 'send';
        return 'unknown';
    },

    /**
     * Get transaction amount
     */
    getTransactionAmount(tx, publicKey) {
        if (!tx.meta) return 0;
        
        const preBalances = tx.meta.preBalances;
        const postBalances = tx.meta.postBalances;
        const accountKeys = tx.transaction.message.accountKeys;
        
        const accountIndex = accountKeys.findIndex(
            key => key.pubkey?.toBase58() === publicKey || key.toBase58?.() === publicKey
        );
        
        if (accountIndex === -1) return 0;
        
        const balanceChange = Math.abs(postBalances[accountIndex] - preBalances[accountIndex]);
        return balanceChange / solanaWeb3.LAMPORTS_PER_SOL;
    },

    /**
     * Request airdrop (devnet only)
     */
    async requestAirdrop(publicKey, amount = 1) {
        if (this.currentNetwork !== 'devnet') {
            throw new Error('Airdrop only available on devnet');
        }
        
        const pubkey = new solanaWeb3.PublicKey(publicKey);
        const signature = await this.connection.requestAirdrop(
            pubkey,
            amount * solanaWeb3.LAMPORTS_PER_SOL
        );
        await this.connection.confirmTransaction(signature);
        return signature;
    },

    /**
     * Get SOL price in USD
     */
    async getSolPrice() {
        try {
            const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true');
            const data = await res.json();
            return {
                price: data.solana.usd,
                change24h: data.solana.usd_24h_change
            };
        } catch (error) {
            console.error('Get price error:', error);
            return { price: 0, change24h: 0 };
        }
    },

    /**
     * Validate Solana address
     */
    isValidAddress(address) {
        try {
            new solanaWeb3.PublicKey(address);
            return true;
        } catch {
            return false;
        }
    },

    /**
     * Shorten address for display
     */
    shortenAddress(address, chars = 4) {
        if (!address) return '';
        return `${address.slice(0, chars)}...${address.slice(-chars)}`;
    }
};

// Initialize on load
SolanaWallet.init();

// Make available globally
window.SolanaWallet = SolanaWallet;
