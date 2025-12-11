/**
 * GeoVault - Swap Features
 * Jupiter DEX integration
 */

const Swap = {
    JUPITER_QUOTE_API: 'https://quote-api.jup.ag/v6',
    JUPITER_SWAP_API: 'https://quote-api.jup.ag/v6',
    
    // Default slippage (0.5%)
    DEFAULT_SLIPPAGE: 50, // in basis points (50 = 0.5%)
    
    // SOL mint address
    SOL_MINT: 'So11111111111111111111111111111111111111112',

    /**
     * Get swap quote
     */
    async getQuote(inputMint, outputMint, amount, slippageBps = this.DEFAULT_SLIPPAGE) {
        try {
            const params = new URLSearchParams({
                inputMint,
                outputMint,
                amount: amount.toString(),
                slippageBps: slippageBps.toString(),
                onlyDirectRoutes: 'false',
                asLegacyTransaction: 'false'
            });

            const res = await fetch(`${this.JUPITER_QUOTE_API}/quote?${params}`);
            
            if (!res.ok) {
                throw new Error('Failed to get quote');
            }

            return await res.json();
        } catch (error) {
            console.error('Quote error:', error);
            throw error;
        }
    },

    /**
     * Build swap transaction
     */
    async buildSwapTransaction(quote, userPublicKey) {
        try {
            const res = await fetch(`${this.JUPITER_SWAP_API}/swap`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    quoteResponse: quote,
                    userPublicKey,
                    wrapAndUnwrapSol: true,
                    dynamicComputeUnitLimit: true,
                    prioritizationFeeLamports: 'auto'
                })
            });

            if (!res.ok) {
                throw new Error('Failed to build swap transaction');
            }

            return await res.json();
        } catch (error) {
            console.error('Build swap error:', error);
            throw error;
        }
    },

    /**
     * Execute swap
     */
    async executeSwap(keypair, quote) {
        // Build transaction
        const swapResult = await this.buildSwapTransaction(
            quote,
            keypair.publicKey.toBase58()
        );

        // Deserialize transaction
        const swapTransactionBuf = Buffer.from(swapResult.swapTransaction, 'base64');
        const transaction = solanaWeb3.VersionedTransaction.deserialize(swapTransactionBuf);

        // Sign transaction
        transaction.sign([keypair]);

        // Send transaction
        const rawTransaction = transaction.serialize();
        const txid = await SolanaWallet.connection.sendRawTransaction(rawTransaction, {
            skipPreflight: true,
            maxRetries: 2
        });

        // Confirm transaction
        await SolanaWallet.connection.confirmTransaction(txid, 'confirmed');

        return txid;
    },

    /**
     * Calculate output amount from quote
     */
    getOutputAmount(quote, outputDecimals) {
        if (!quote) return 0;
        return parseInt(quote.outAmount) / Math.pow(10, outputDecimals);
    },

    /**
     * Calculate price impact
     */
    getPriceImpact(quote) {
        if (!quote || !quote.priceImpactPct) return 0;
        return parseFloat(quote.priceImpactPct);
    },

    /**
     * Get price impact level
     */
    getPriceImpactLevel(priceImpact) {
        if (priceImpact < 1) return { level: 'low', color: 'var(--success)' };
        if (priceImpact < 3) return { level: 'medium', color: 'var(--warning)' };
        return { level: 'high', color: 'var(--error)' };
    },

    /**
     * Format route for display
     */
    formatRoute(quote) {
        if (!quote || !quote.routePlan) return 'Direct';
        
        const exchanges = quote.routePlan.map(step => 
            step.swapInfo?.label || 'Unknown'
        );
        
        return [...new Set(exchanges)].join(' → ');
    },

    /**
     * Calculate exchange rate
     */
    calculateRate(inputAmount, outputAmount, inputDecimals, outputDecimals) {
        const input = parseInt(inputAmount) / Math.pow(10, inputDecimals);
        const output = parseInt(outputAmount) / Math.pow(10, outputDecimals);
        
        if (input === 0) return 0;
        return output / input;
    },

    /**
     * Get minimum received (with slippage)
     */
    getMinimumReceived(quote, outputDecimals) {
        if (!quote) return 0;
        
        const outAmount = parseInt(quote.outAmount);
        const slippageBps = quote.slippageBps || this.DEFAULT_SLIPPAGE;
        const minOut = outAmount * (1 - slippageBps / 10000);
        
        return minOut / Math.pow(10, outputDecimals);
    },

    /**
     * Estimate network fee
     */
    estimateNetworkFee(quote) {
        // Rough estimate based on route complexity
        if (!quote) return 0.001;
        
        const numSteps = quote.routePlan?.length || 1;
        return 0.0005 + (numSteps * 0.0002);
    },

    /**
     * Slippage presets
     */
    SLIPPAGE_PRESETS: [
        { label: '0.1%', value: 10 },
        { label: '0.5%', value: 50 },
        { label: '1%', value: 100 },
        { label: '3%', value: 300 }
    ],

    /**
     * Convert UI amount to raw amount
     */
    toRawAmount(amount, decimals) {
        return Math.floor(amount * Math.pow(10, decimals));
    },

    /**
     * Convert raw amount to UI amount
     */
    toUiAmount(rawAmount, decimals) {
        return rawAmount / Math.pow(10, decimals);
    }
};

// Make available globally
window.Swap = Swap;
