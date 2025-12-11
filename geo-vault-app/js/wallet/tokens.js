/**
 * GeoVault - Token Utilities
 * Fetch and manage SPL tokens
 */

const Tokens = {
    // Token list cache
    tokenList: null,
    tokenCache: new Map(),

    // Known tokens
    KNOWN_TOKENS: {
        'So11111111111111111111111111111111111111112': {
            symbol: 'SOL',
            name: 'Solana',
            decimals: 9,
            logoURI: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png'
        },
        'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': {
            symbol: 'USDC',
            name: 'USD Coin',
            decimals: 6,
            logoURI: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png'
        },
        'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB': {
            symbol: 'USDT',
            name: 'Tether USD',
            decimals: 6,
            logoURI: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB/logo.png'
        }
    },

    /**
     * Fetch user's token accounts
     */
    async fetchUserTokens(publicKey) {
        try {
            const pubkey = new solanaWeb3.PublicKey(publicKey);
            
            // Get token accounts
            const tokenAccounts = await SolanaWallet.connection.getParsedTokenAccountsByOwner(
                pubkey,
                { programId: new solanaWeb3.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') }
            );

            const tokens = [];

            // Add SOL balance
            const solBalance = await SolanaWallet.getBalance(publicKey);
            const solPrice = await SolanaWallet.getSolPrice();
            
            tokens.push({
                mint: 'So11111111111111111111111111111111111111112',
                symbol: 'SOL',
                name: 'Solana',
                balance: solBalance,
                decimals: 9,
                usdValue: solBalance * solPrice.price,
                change24h: solPrice.change24h,
                logoURI: this.KNOWN_TOKENS['So11111111111111111111111111111111111111112'].logoURI
            });

            // Process SPL tokens
            for (const account of tokenAccounts.value) {
                const parsedInfo = account.account.data.parsed.info;
                const mint = parsedInfo.mint;
                const balance = parsedInfo.tokenAmount.uiAmount;
                
                if (balance > 0) {
                    const tokenInfo = await this.getTokenInfo(mint);
                    
                    tokens.push({
                        mint,
                        symbol: tokenInfo.symbol || 'Unknown',
                        name: tokenInfo.name || 'Unknown Token',
                        balance,
                        decimals: parsedInfo.tokenAmount.decimals,
                        usdValue: 0, // Would need price feed for each token
                        change24h: 0,
                        logoURI: tokenInfo.logoURI || null
                    });
                }
            }

            return tokens;
        } catch (error) {
            console.error('Fetch tokens error:', error);
            return [];
        }
    },

    /**
     * Get token info from cache or fetch
     */
    async getTokenInfo(mint) {
        // Check known tokens first
        if (this.KNOWN_TOKENS[mint]) {
            return this.KNOWN_TOKENS[mint];
        }

        // Check cache
        if (this.tokenCache.has(mint)) {
            return this.tokenCache.get(mint);
        }

        // Try to fetch from Jupiter token list
        try {
            const res = await fetch(`https://token.jup.ag/strict`);
            const tokens = await res.json();
            
            const token = tokens.find(t => t.address === mint);
            if (token) {
                const info = {
                    symbol: token.symbol,
                    name: token.name,
                    decimals: token.decimals,
                    logoURI: token.logoURI
                };
                this.tokenCache.set(mint, info);
                return info;
            }
        } catch (error) {
            console.error('Token fetch error:', error);
        }

        // Return unknown token placeholder
        return {
            symbol: mint.slice(0, 4) + '...',
            name: 'Unknown Token',
            decimals: 9,
            logoURI: null
        };
    },

    /**
     * Get token logo with fallback
     */
    getTokenLogo(logoURI, symbol) {
        if (logoURI) {
            return `<img src="${logoURI}" alt="${symbol}" class="token-logo" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="token-logo-fallback" style="display:none">${symbol.charAt(0)}</span>`;
        }
        return `<span class="token-logo-fallback">${symbol.charAt(0)}</span>`;
    },

    /**
     * Format token amount
     */
    formatAmount(amount, decimals = 4) {
        if (amount === 0) return '0';
        if (amount < 0.0001) return '<0.0001';
        return amount.toLocaleString(undefined, {
            minimumFractionDigits: 0,
            maximumFractionDigits: decimals
        });
    },

    /**
     * Format USD value
     */
    formatUSD(value) {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(value);
    },

    /**
     * Format percentage change
     */
    formatChange(change) {
        const prefix = change >= 0 ? '+' : '';
        return `${prefix}${change.toFixed(2)}%`;
    },

    /**
     * Search tokens for swap
     */
    async searchTokens(query) {
        try {
            const res = await fetch(`https://token.jup.ag/strict`);
            const tokens = await res.json();
            
            const filtered = tokens.filter(t => 
                t.symbol.toLowerCase().includes(query.toLowerCase()) ||
                t.name.toLowerCase().includes(query.toLowerCase()) ||
                t.address.toLowerCase() === query.toLowerCase()
            ).slice(0, 20);
            
            return filtered;
        } catch (error) {
            console.error('Search tokens error:', error);
            return [];
        }
    },

    /**
     * Get popular tokens for swap
     */
    async getPopularTokens() {
        try {
            const res = await fetch(`https://token.jup.ag/strict`);
            const tokens = await res.json();
            
            // Return first 10 tokens (most popular)
            return tokens.slice(0, 10);
        } catch (error) {
            console.error('Get popular tokens error:', error);
            return Object.entries(this.KNOWN_TOKENS).map(([address, info]) => ({
                address,
                ...info
            }));
        }
    }
};

// Make available globally
window.Tokens = Tokens;
