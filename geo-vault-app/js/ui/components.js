/**
 * GeoVault - UI Components
 * Reusable UI component generators
 */

const Components = {
    /**
     * Generate token item HTML
     */
    tokenItem(token) {
        const changeClass = token.change24h >= 0 ? 'positive' : 'negative';
        const changePrefix = token.change24h >= 0 ? '+' : '';
        
        return `
            <div class="token-item stagger-item" data-mint="${token.mint}">
                <div class="token-icon">
                    ${token.logoURI 
                        ? `<img src="${token.logoURI}" alt="${token.symbol}" onerror="this.parentElement.innerHTML='<span>${token.symbol.charAt(0)}</span>'">` 
                        : `<span>${token.symbol.charAt(0)}</span>`
                    }
                </div>
                <div class="token-info">
                    <div class="token-name">${token.symbol}</div>
                    <div class="token-amount">${Tokens.formatAmount(token.balance)} ${token.symbol}</div>
                </div>
                <div class="token-value">
                    <div class="token-usd">${Tokens.formatUSD(token.usdValue)}</div>
                    <div class="token-change ${changeClass}">${changePrefix}${token.change24h.toFixed(2)}%</div>
                </div>
            </div>
        `;
    },

    /**
     * Generate wallet card HTML
     */
    walletCard(wallet, isActive = false, balance = 0, usdValue = 0) {
        const activeClass = isActive ? 'active' : '';
        const vaultBadge = wallet.isVault 
            ? '<div class="wallet-badge vault"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></div>' 
            : '';

        return `
            <div class="wallet-card ${activeClass}" data-index="${wallet.index}">
                <div class="wallet-card-avatar planet-avatar" style="background: ${this.generateGradient(wallet.index)}"></div>
                <div class="wallet-card-info">
                    <div class="wallet-card-name">${wallet.name}</div>
                    <div class="wallet-card-address">${SolanaWallet.shortenAddress(wallet.publicKey)}</div>
                </div>
                <div class="wallet-card-balance">
                    <div class="wallet-card-sol">${Tokens.formatAmount(balance)} SOL</div>
                    <div class="wallet-card-usd">${Tokens.formatUSD(usdValue)}</div>
                </div>
                <div class="wallet-card-badges">${vaultBadge}</div>
            </div>
        `;
    },

    /**
     * Generate history item HTML
     */
    historyItem(tx) {
        const typeIcon = {
            send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
            receive: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>',
            swap: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/></svg>'
        };

        const typeLabel = {
            send: 'Sent',
            receive: 'Received',
            swap: 'Swapped'
        };

        const amountClass = tx.type === 'receive' ? 'receive' : 'send';
        const amountPrefix = tx.type === 'receive' ? '+' : '-';
        const timeAgo = this.formatTimeAgo(tx.timestamp);

        return `
            <div class="history-item" data-signature="${tx.signature}">
                <div class="history-icon ${tx.type}">
                    ${typeIcon[tx.type] || typeIcon.send}
                </div>
                <div class="history-info">
                    <div class="history-type">${typeLabel[tx.type] || 'Transaction'}</div>
                    <div class="history-address">${SolanaWallet.shortenAddress(tx.signature)}</div>
                </div>
                <div class="history-value">
                    <div class="history-amount ${amountClass}">${amountPrefix}${Tokens.formatAmount(tx.amount)} SOL</div>
                    <div class="history-time">${timeAgo}</div>
                </div>
            </div>
        `;
    },

    /**
     * Generate seed word HTML
     */
    seedWord(word, index) {
        return `
            <div class="seed-word">
                <span class="number">${index + 1}.</span>
                ${word}
            </div>
        `;
    },

    /**
     * Generate swap details HTML
     */
    swapDetails(quote, inputToken, outputToken) {
        if (!quote) return '';

        const rate = Swap.calculateRate(
            quote.inAmount,
            quote.outAmount,
            inputToken.decimals,
            outputToken.decimals
        );

        const priceImpact = Swap.getPriceImpact(quote);
        const impactLevel = Swap.getPriceImpactLevel(priceImpact);
        const minReceived = Swap.getMinimumReceived(quote, outputToken.decimals);
        const networkFee = Swap.estimateNetworkFee(quote);
        const route = Swap.formatRoute(quote);

        return `
            <div class="swap-detail-row">
                <span>Rate</span>
                <span>1 ${inputToken.symbol} ≈ ${rate.toFixed(6)} ${outputToken.symbol}</span>
            </div>
            <div class="swap-detail-row">
                <span>Price Impact</span>
                <span style="color: ${impactLevel.color}">${priceImpact.toFixed(2)}%</span>
            </div>
            <div class="swap-detail-row">
                <span>Minimum Received</span>
                <span>${Tokens.formatAmount(minReceived)} ${outputToken.symbol}</span>
            </div>
            <div class="swap-detail-row">
                <span>Network Fee</span>
                <span>~${networkFee.toFixed(4)} SOL</span>
            </div>
            <div class="swap-detail-row">
                <span>Route</span>
                <span>${route}</span>
            </div>
        `;
    },

    /**
     * Generate loading skeleton
     */
    skeleton(type = 'default') {
        switch (type) {
            case 'token':
                return `
                    <div class="token-item">
                        <div class="token-icon skeleton"></div>
                        <div class="token-info">
                            <div class="skeleton" style="width: 60px; height: 16px; margin-bottom: 8px;"></div>
                            <div class="skeleton" style="width: 100px; height: 12px;"></div>
                        </div>
                        <div class="token-value">
                            <div class="skeleton" style="width: 50px; height: 16px; margin-bottom: 8px; margin-left: auto;"></div>
                            <div class="skeleton" style="width: 40px; height: 12px; margin-left: auto;"></div>
                        </div>
                    </div>
                `;
            case 'balance':
                return `
                    <div class="skeleton" style="width: 150px; height: 44px; margin-bottom: 8px;"></div>
                    <div class="skeleton" style="width: 100px; height: 24px;"></div>
                `;
            default:
                return `<div class="skeleton" style="width: 100%; height: 40px;"></div>`;
        }
    },

    /**
     * Generate empty state HTML
     */
    emptyState(icon, message, action = null) {
        const actionButton = action 
            ? `<button class="btn btn-primary btn-sm" onclick="${action.handler}">${action.label}</button>` 
            : '';

        return `
            <div class="empty-state">
                ${icon}
                <p>${message}</p>
                ${actionButton}
            </div>
        `;
    },

    /**
     * Generate gradient for wallet avatar
     */
    generateGradient(index) {
        const gradients = [
            'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
            'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
            'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
            'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
            'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
            'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)',
            'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
        ];
        return gradients[index % gradients.length];
    },

    /**
     * Format time ago
     */
    formatTimeAgo(timestamp) {
        const seconds = Math.floor((Date.now() - timestamp) / 1000);
        
        if (seconds < 60) return 'Just now';
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
        if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
        if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
        
        return new Date(timestamp).toLocaleDateString();
    },

    /**
     * Generate QR code
     */
    async generateQRCode(text, container) {
        return new Promise((resolve) => {
            QRCode.toCanvas(container, text, {
                width: 200,
                margin: 2,
                color: {
                    dark: '#000000',
                    light: '#ffffff'
                }
            }, (error) => {
                if (error) console.error('QR generation error:', error);
                resolve();
            });
        });
    }
};

// Make available globally
window.Components = Components;
