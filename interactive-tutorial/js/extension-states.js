// Extension State Templates
// These generate the HTML for different extension states

const FAKE_DATA = {
    balance: '$12,847.32',
    balanceChange: '+$847.23 (7.1%)',
    solBalance: '52.34 SOL',
    solValue: '$10,234.56',
    tokens: [
        { name: 'Solana', symbol: 'SOL', amount: '52.34', value: '$10,234.56', change: '+5.2%', icon: 'https://assets.coingecko.com/coins/images/4128/standard/solana.png', positive: true },
        { name: 'ARGUS', symbol: 'ARGUS', amount: '10,000', value: '$1,234.00', change: '+12.4%', icon: '', positive: true },
        { name: 'USD Coin', symbol: 'USDC', amount: '500.00', value: '$500.00', change: '0.0%', icon: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png', positive: true },
        { name: 'Jupiter', symbol: 'JUP', amount: '234.5', value: '$456.78', change: '-2.1%', icon: 'https://static.jup.ag/jup/icon.png', positive: false },
        { name: 'Bonk', symbol: 'BONK', amount: '5,000,000', value: '$125.00', change: '+24.5%', icon: 'https://arweave.net/hQiPZOsRZXGXBJd_82PhVdlM_hACsT_q6wqwf5cSY7I', positive: true }
    ],
    walletName: 'Main Wallet',
    walletAddress: '7xKp...4mNq',
    vaultAddress: '9vRt...2kLm',
    transactions: [
        { type: 'receive', title: 'Received SOL', from: '3mK...8nP', amount: '+2.5 SOL', value: '$489.50', time: '2 hours ago' },
        { type: 'send', title: 'Sent USDC', to: '5vR...2kL', amount: '-100 USDC', value: '$100.00', time: '5 hours ago' },
        { type: 'swap', title: 'Swapped SOL → JUP', amount: '1 SOL → 120 JUP', value: '$195.60', time: 'Yesterday' }
    ]
};

// SVG Icons
const ICONS = {
    send: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2L15 22L11 13L2 9L22 2Z"/></svg>`,
    receive: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18m0 0l-6-6m6 6l6-6"/></svg>`,
    swap: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 16V4m0 0L3 8m4-4l4 4m6 4v12m0 0l4-4m-4 4l-4-4"/></svg>`,
    buy: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 10v4m-2-2h4"/></svg>`,
    settings: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`,
    shield: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    globe: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>`,
    mic: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"/><path d="M19 10v2a7 7 0 01-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>`,
    phone: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`,
    usb: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 18v-6"/><path d="M8 18v-1a2 2 0 012-2h4a2 2 0 012 2v1"/><rect x="6" y="18" width="12" height="4" rx="1"/><path d="M12 6V2"/><circle cx="12" cy="9" r="3"/></svg>`,
    bluetooth: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/></svg>`,
    fingerprint: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12C2 6.5 6.5 2 12 2a10 10 0 018 4"/><path d="M5 19.5C5.5 18 6 15 6 12c0-4 2-6 4-6 2.5 0 4 2 4 5"/><path d="M12 12v.5"/><path d="M12 18c0-2 .5-3.5 1-4.5"/><path d="M17 12c0 4.5-1.5 7-3 8.5"/><path d="M22 12c0 6-4.5 10-10 10"/></svg>`,
    chevronRight: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`,
    chevronDown: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`,
    lock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>`,
    wallet: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12V8H6a2 2 0 01-2-2c0-1.1.9-2 2-2h12v4"/><path d="M4 6v12a2 2 0 002 2h14v-4"/><path d="M18 12a2 2 0 000 4h4v-4h-4z"/></svg>`,
    key: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`,
    book: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>`,
    language: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>`,
    copy: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`,
    arrowDown: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>`,
    check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
};

// Generate token icon HTML (handles missing logos)
function getTokenIcon(token) {
    if (token.icon) {
        return `<img src="${token.icon}" alt="${token.symbol}" onerror="this.style.display='none'; this.parentElement.innerHTML='<span style=\\'font-size:18px\\'>${token.symbol.charAt(0)}</span>'">`;
    }
    return `<span style="font-size:18px; color: #10b981">${token.symbol.charAt(0)}</span>`;
}

// Extension State Templates
const EXTENSION_STATES = {
    unlock: `
        <div class="ext-container">
            <div class="ext-unlock">
                <div class="unlock-logo-wrapper" style="margin-bottom: 24px;">
                    <div style="width: 80px; height: 80px; border-radius: 20px; background: linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(16, 185, 129, 0.05)); border: 1px solid rgba(16, 185, 129, 0.3); display: flex; align-items: center; justify-content: center;">
                        ${ICONS.shield}
                    </div>
                </div>
                <h2 class="ext-unlock-title">Welcome Back</h2>
                <p class="ext-unlock-subtitle">Enter your password to unlock</p>
                <div style="width: 100%; max-width: 280px;">
                    <input type="password" class="ext-input" placeholder="Enter password" value="••••••••" style="margin-bottom: 16px; text-align: center;">
                    <button class="ext-btn ext-btn-primary ext-clickable" data-action="unlock">Unlock Wallet</button>
                </div>
                <div style="margin-top: 24px; display: flex; gap: 24px;">
                    <button style="background: none; border: none; color: rgba(255,255,255,0.5); font-size: 13px; cursor: pointer;">Import Wallet</button>
                    <button style="background: none; border: none; color: rgba(255,255,255,0.5); font-size: 13px; cursor: pointer;">Create New</button>
                </div>
            </div>
        </div>
    `,

    dashboard: `
        <div class="ext-container">
            <div class="ext-header">
                <div class="ext-header-left">
                    <div class="ext-wallet-selector ext-clickable" data-action="wallets">
                        <div style="width: 24px; height: 24px; border-radius: 6px; background: linear-gradient(135deg, #10b981, #059669);"></div>
                        <div>
                            <div class="ext-wallet-name">${FAKE_DATA.walletName}</div>
                            <div class="ext-wallet-address">${FAKE_DATA.walletAddress}</div>
                        </div>
                        ${ICONS.chevronDown}
                    </div>
                </div>
                <div class="ext-header-right">
                    <button class="ext-icon-btn ext-clickable" data-action="settings">${ICONS.settings}</button>
                </div>
            </div>

            <div class="ext-balance">
                <span class="ext-balance-label">Total Balance</span>
                <span class="ext-balance-value">${FAKE_DATA.balance}</span>
                <span class="ext-balance-change">${FAKE_DATA.balanceChange}</span>
            </div>

            <div class="ext-actions">
                <button class="ext-action-btn ext-clickable" data-action="send">
                    <div class="ext-action-icon">${ICONS.send}</div>
                    <span class="ext-action-label">Send</span>
                </button>
                <button class="ext-action-btn ext-clickable" data-action="receive">
                    <div class="ext-action-icon">${ICONS.receive}</div>
                    <span class="ext-action-label">Receive</span>
                </button>
                <button class="ext-action-btn ext-clickable" data-action="swap">
                    <div class="ext-action-icon">${ICONS.swap}</div>
                    <span class="ext-action-label">Swap</span>
                </button>
                <button class="ext-action-btn ext-clickable" data-action="buy">
                    <div class="ext-action-icon">${ICONS.buy}</div>
                    <span class="ext-action-label">Buy</span>
                </button>
            </div>

            <div class="ext-tabs">
                <button class="ext-tab active">Tokens</button>
                <button class="ext-tab">Activity</button>
            </div>

            <div class="ext-token-list">
                ${FAKE_DATA.tokens.map(token => `
                    <div class="ext-token-item ext-clickable" data-token="${token.symbol}">
                        <div class="ext-token-left">
                            <div class="ext-token-icon">${getTokenIcon(token)}</div>
                            <div class="ext-token-info">
                                <div class="ext-token-name">${token.name}</div>
                                <div class="ext-token-amount">${token.amount} ${token.symbol}</div>
                            </div>
                        </div>
                        <div class="ext-token-right">
                            <div class="ext-token-value">${token.value}</div>
                            <div class="ext-token-change ${token.positive ? '' : 'negative'}">${token.change}</div>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `,

    'dashboard-vault': `
        <div class="ext-container">
            <div class="ext-header">
                <div class="ext-header-left">
                    <div class="ext-wallet-selector ext-clickable" data-action="wallets">
                        <div style="width: 24px; height: 24px; border-radius: 6px; background: linear-gradient(135deg, #10b981, #059669);"></div>
                        <div>
                            <div class="ext-wallet-name">${FAKE_DATA.walletName}</div>
                            <div class="ext-wallet-address">${FAKE_DATA.walletAddress}</div>
                        </div>
                        ${ICONS.chevronDown}
                    </div>
                </div>
                <div class="ext-header-right">
                    <button class="ext-icon-btn ext-clickable" data-action="settings">${ICONS.settings}</button>
                </div>
            </div>

            <div class="ext-balance">
                <span class="ext-balance-label">Vault Balance</span>
                <span class="ext-balance-value">${FAKE_DATA.balance}</span>
                <span class="ext-balance-change">${FAKE_DATA.balanceChange}</span>
            </div>

            <div class="ext-vault-card ext-clickable" data-action="vault-settings">
                <div class="ext-vault-header">
                    <div class="ext-vault-title">
                        ${ICONS.shield}
                        <span>GeoArgus Vault</span>
                    </div>
                    <span class="ext-vault-status">Active</span>
                </div>
                <div class="ext-vault-layers">
                    <div class="ext-layer-badge active">
                        ${ICONS.globe}
                        <span>Geo</span>
                    </div>
                    <div class="ext-layer-badge active">
                        ${ICONS.mic}
                        <span>Voice</span>
                    </div>
                    <div class="ext-layer-badge">
                        ${ICONS.phone}
                        <span>Mobile</span>
                    </div>
                </div>
            </div>

            <div class="ext-actions">
                <button class="ext-action-btn ext-clickable" data-action="send">
                    <div class="ext-action-icon">${ICONS.send}</div>
                    <span class="ext-action-label">Send</span>
                </button>
                <button class="ext-action-btn ext-clickable" data-action="receive">
                    <div class="ext-action-icon">${ICONS.receive}</div>
                    <span class="ext-action-label">Receive</span>
                </button>
                <button class="ext-action-btn ext-clickable" data-action="swap">
                    <div class="ext-action-icon">${ICONS.swap}</div>
                    <span class="ext-action-label">Swap</span>
                </button>
                <button class="ext-action-btn ext-clickable" data-action="buy">
                    <div class="ext-action-icon">${ICONS.buy}</div>
                    <span class="ext-action-label">Buy</span>
                </button>
            </div>

            <div class="ext-tabs">
                <button class="ext-tab active">Tokens</button>
                <button class="ext-tab">Activity</button>
            </div>

            <div class="ext-token-list">
                ${FAKE_DATA.tokens.slice(0, 3).map(token => `
                    <div class="ext-token-item ext-clickable" data-token="${token.symbol}">
                        <div class="ext-token-left">
                            <div class="ext-token-icon">${getTokenIcon(token)}</div>
                            <div class="ext-token-info">
                                <div class="ext-token-name">${token.name}</div>
                                <div class="ext-token-amount">${token.amount} ${token.symbol}</div>
                            </div>
                        </div>
                        <div class="ext-token-right">
                            <div class="ext-token-value">${token.value}</div>
                            <div class="ext-token-change ${token.positive ? '' : 'negative'}">${token.change}</div>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `,

    send: `
        <div class="ext-container">
            <div class="ext-header">
                <div class="ext-header-left">
                    <button class="ext-icon-btn ext-clickable" data-action="back" style="margin-right: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <span style="font-size: 16px; font-weight: 600;">Send</span>
                </div>
            </div>

            <div class="ext-send-view">
                <div class="ext-input-group">
                    <label class="ext-input-label">Recipient Address</label>
                    <input type="text" class="ext-input" placeholder="Enter Solana address or .sol domain">
                </div>

                <div class="ext-input-group">
                    <label class="ext-input-label">Token</label>
                    <div class="ext-token-item ext-clickable" data-action="select-token" style="margin-bottom: 0;">
                        <div class="ext-token-left">
                            <div class="ext-token-icon">
                                <img src="https://assets.coingecko.com/coins/images/4128/standard/solana.png" alt="SOL">
                            </div>
                            <div class="ext-token-info">
                                <div class="ext-token-name">Solana</div>
                                <div class="ext-token-amount">52.34 SOL available</div>
                            </div>
                        </div>
                        ${ICONS.chevronRight}
                    </div>
                </div>

                <div class="ext-input-group">
                    <label class="ext-input-label">Amount</label>
                    <input type="text" class="ext-input" placeholder="0.00" style="font-size: 24px; font-weight: 700; text-align: center;">
                    <div style="display: flex; gap: 8px; margin-top: 8px;">
                        <button class="ext-btn ext-btn-secondary" style="flex: 1; padding: 8px;">25%</button>
                        <button class="ext-btn ext-btn-secondary" style="flex: 1; padding: 8px;">50%</button>
                        <button class="ext-btn ext-btn-secondary" style="flex: 1; padding: 8px;">75%</button>
                        <button class="ext-btn ext-btn-secondary" style="flex: 1; padding: 8px;">MAX</button>
                    </div>
                </div>

                <div style="margin-top: 24px;">
                    <button class="ext-btn ext-btn-primary ext-clickable" data-action="send-confirm">Continue</button>
                </div>
            </div>
        </div>
    `,

    'security-layers': `
        <div class="ext-container">
            <div class="ext-header">
                <div class="ext-header-left">
                    <button class="ext-icon-btn ext-clickable" data-action="back" style="margin-right: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <span style="font-size: 16px; font-weight: 600;">Security Layers</span>
                </div>
            </div>

            <div class="ext-security-view">
                <h3 class="ext-security-title">Vault Protection</h3>
                <p class="ext-security-subtitle">Configure your security layers</p>

                <div class="ext-layer-row active" data-layer="geo">
                    <div class="ext-layer-left">
                        <div class="ext-layer-icon">${ICONS.globe}</div>
                        <div class="ext-layer-info">
                            <h4>Geographic Protection</h4>
                            <p>Restrict to trusted locations</p>
                        </div>
                    </div>
                    <div class="ext-toggle active"></div>
                </div>

                <div class="ext-layer-row active" data-layer="voice">
                    <div class="ext-layer-left">
                        <div class="ext-layer-icon">${ICONS.mic}</div>
                        <div class="ext-layer-info">
                            <h4>Voice Verification</h4>
                            <p>Verify with your voice</p>
                        </div>
                    </div>
                    <div class="ext-toggle active"></div>
                </div>

                <div class="ext-layer-row" data-layer="mobile">
                    <div class="ext-layer-left">
                        <div class="ext-layer-icon">${ICONS.phone}</div>
                        <div class="ext-layer-info">
                            <h4>Mobile 2FA</h4>
                            <p>Approve from your phone</p>
                        </div>
                    </div>
                    <div class="ext-toggle"></div>
                </div>

                <div class="ext-layer-row" data-layer="usb">
                    <div class="ext-layer-left">
                        <div class="ext-layer-icon">${ICONS.usb}</div>
                        <div class="ext-layer-info">
                            <h4>USB Security Key</h4>
                            <p>Require physical key</p>
                        </div>
                    </div>
                    <div class="ext-toggle"></div>
                </div>

                <div class="ext-layer-row" data-layer="bluetooth">
                    <div class="ext-layer-left">
                        <div class="ext-layer-icon">${ICONS.bluetooth}</div>
                        <div class="ext-layer-info">
                            <h4>Bluetooth Device</h4>
                            <p>Connect trusted device</p>
                        </div>
                    </div>
                    <div class="ext-toggle"></div>
                </div>

                <div class="ext-layer-row" data-layer="biometric">
                    <div class="ext-layer-left">
                        <div class="ext-layer-icon">${ICONS.fingerprint}</div>
                        <div class="ext-layer-info">
                            <h4>Biometric</h4>
                            <p>Fingerprint or Face ID</p>
                        </div>
                    </div>
                    <div class="ext-toggle"></div>
                </div>
            </div>
        </div>
    `,

    swap: `
        <div class="ext-container">
            <div class="ext-header">
                <div class="ext-header-left">
                    <button class="ext-icon-btn ext-clickable" data-action="back" style="margin-right: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <span style="font-size: 16px; font-weight: 600;">Swap</span>
                </div>
                <div class="ext-header-right">
                    <button class="ext-icon-btn ext-clickable" data-action="swap-settings">${ICONS.settings}</button>
                </div>
            </div>

            <div class="ext-swap-view">
                <div class="ext-swap-box">
                    <div class="ext-swap-label">You Pay</div>
                    <div class="ext-swap-token-row">
                        <div class="ext-swap-token ext-clickable" data-action="select-from">
                            <img class="ext-swap-token-icon" src="https://assets.coingecko.com/coins/images/4128/standard/solana.png" alt="SOL">
                            <span class="ext-swap-token-name">SOL</span>
                            ${ICONS.chevronDown}
                        </div>
                        <input type="text" class="ext-swap-amount" placeholder="0.00" value="1.0">
                    </div>
                    <div style="font-size: 12px; color: rgba(255,255,255,0.4); margin-top: 8px;">Balance: 52.34 SOL</div>
                </div>

                <div class="ext-swap-arrow">
                    <button class="ext-swap-arrow-btn ext-clickable" data-action="swap-reverse">${ICONS.arrowDown}</button>
                </div>

                <div class="ext-swap-box">
                    <div class="ext-swap-label">You Receive</div>
                    <div class="ext-swap-token-row">
                        <div class="ext-swap-token ext-clickable" data-action="select-to">
                            <img class="ext-swap-token-icon" src="https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png" alt="USDC">
                            <span class="ext-swap-token-name">USDC</span>
                            ${ICONS.chevronDown}
                        </div>
                        <input type="text" class="ext-swap-amount" placeholder="0.00" value="195.42" readonly style="color: #10b981;">
                    </div>
                </div>

                <div style="background: rgba(255,255,255,0.02); border-radius: 12px; padding: 12px 16px; margin-top: 16px;">
                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: rgba(255,255,255,0.5); margin-bottom: 8px;">
                        <span>Rate</span>
                        <span style="color: #fff;">1 SOL = 195.42 USDC</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: rgba(255,255,255,0.5); margin-bottom: 8px;">
                        <span>Price Impact</span>
                        <span style="color: #10b981;">< 0.01%</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 13px; color: rgba(255,255,255,0.5);">
                        <span>Network Fee</span>
                        <span style="color: #fff;">~$0.02</span>
                    </div>
                </div>

                <div style="margin-top: 24px;">
                    <button class="ext-btn ext-btn-primary ext-clickable" data-action="swap-confirm">Swap</button>
                </div>
            </div>
        </div>
    `,

    settings: `
        <div class="ext-container">
            <div class="ext-header">
                <div class="ext-header-left">
                    <button class="ext-icon-btn ext-clickable" data-action="back" style="margin-right: 8px;">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <span style="font-size: 16px; font-weight: 600;">Settings</span>
                </div>
            </div>

            <div class="ext-settings-view">
                <div class="ext-settings-group">
                    <div class="ext-settings-group-title">Wallet</div>
                    <div class="ext-settings-row ext-clickable" data-action="manage-wallets">
                        <div class="ext-settings-left">
                            <div class="ext-settings-icon">${ICONS.wallet}</div>
                            <span class="ext-settings-label">Manage Wallets</span>
                        </div>
                        <span class="ext-settings-arrow">${ICONS.chevronRight}</span>
                    </div>
                    <div class="ext-settings-row ext-clickable" data-action="address-book">
                        <div class="ext-settings-left">
                            <div class="ext-settings-icon">${ICONS.book}</div>
                            <span class="ext-settings-label">Address Book</span>
                        </div>
                        <span class="ext-settings-arrow">${ICONS.chevronRight}</span>
                    </div>
                </div>

                <div class="ext-settings-group">
                    <div class="ext-settings-group-title">Security</div>
                    <div class="ext-settings-row ext-clickable" data-action="security-layers">
                        <div class="ext-settings-left">
                            <div class="ext-settings-icon" style="color: #10b981;">${ICONS.shield}</div>
                            <span class="ext-settings-label">Security Layers</span>
                        </div>
                        <span class="ext-settings-arrow">${ICONS.chevronRight}</span>
                    </div>
                    <div class="ext-settings-row ext-clickable" data-action="change-password">
                        <div class="ext-settings-left">
                            <div class="ext-settings-icon">${ICONS.key}</div>
                            <span class="ext-settings-label">Change Password</span>
                        </div>
                        <span class="ext-settings-arrow">${ICONS.chevronRight}</span>
                    </div>
                    <div class="ext-settings-row ext-clickable" data-action="backup">
                        <div class="ext-settings-left">
                            <div class="ext-settings-icon">${ICONS.copy}</div>
                            <span class="ext-settings-label">Backup Seed Phrase</span>
                        </div>
                        <span class="ext-settings-arrow">${ICONS.chevronRight}</span>
                    </div>
                </div>

                <div class="ext-settings-group">
                    <div class="ext-settings-group-title">Preferences</div>
                    <div class="ext-settings-row ext-clickable" data-action="language">
                        <div class="ext-settings-left">
                            <div class="ext-settings-icon">${ICONS.language}</div>
                            <span class="ext-settings-label">Language</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 13px; color: rgba(255,255,255,0.5);">English</span>
                            <span class="ext-settings-arrow">${ICONS.chevronRight}</span>
                        </div>
                    </div>
                </div>

                <div style="margin-top: 32px; text-align: center;">
                    <button class="ext-btn ext-btn-secondary" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3);">Lock Wallet</button>
                </div>
            </div>
        </div>
    `
};

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { EXTENSION_STATES, FAKE_DATA, ICONS };
}
