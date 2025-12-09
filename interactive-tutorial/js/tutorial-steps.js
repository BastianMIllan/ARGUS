// Tutorial Steps Configuration
// Each step defines the tutorial content and which extension state/highlight to show

const TUTORIAL_STEPS = [
    {
        id: 'welcome',
        title: 'Welcome to <span class="highlight">GeoArgus</span>',
        subtitle: 'The most secure crypto wallet with multi-layer protection',
        description: `
            <p>GeoArgus is not just another wallet — it's a fortress for your crypto assets. 
            With our revolutionary multi-layer security system, your funds are protected by 
            geographic boundaries, biometric verification, and more.</p>
        `,
        list: [
            'Multi-signature vault protection',
            'Geographic security layers',
            'Voice & biometric authentication',
            'Real-time transaction monitoring'
        ],
        tip: {
            title: '💡 Pro Tip',
            text: 'This tutorial uses simulated data. Feel free to click around and explore — nothing is real!'
        },
        extensionState: 'unlock',
        highlight: null,
        arrow: null
    },
    {
        id: 'unlock',
        title: 'Unlock Your <span class="highlight">Wallet</span>',
        subtitle: 'Security starts at the front door',
        description: `
            <p>Every time you open GeoArgus, you'll need to enter your password. This ensures 
            that even if someone has access to your browser, they can't access your funds.</p>
            <p>Your password never leaves your device — it's used locally to decrypt your wallet.</p>
        `,
        list: [
            'Local encryption keeps your keys safe',
            'Optional biometric unlock (fingerprint/face)',
            'Voice unlock available for supported devices',
            'Auto-lock after inactivity'
        ],
        extensionState: 'unlock',
        highlight: { selector: '.ext-input', label: 'Enter your password here' },
        arrow: { target: '.ext-btn-primary', direction: 'down' }
    },
    {
        id: 'dashboard',
        title: 'Your <span class="highlight">Dashboard</span>',
        subtitle: 'Everything at a glance',
        description: `
            <p>The main dashboard shows your total portfolio value, quick actions, and a list of 
            all your tokens. The sleek dark interface is designed for both aesthetics and 
            reduced eye strain during those late-night trading sessions.</p>
        `,
        list: [
            'Real-time portfolio value in your preferred currency',
            'Price changes at a glance',
            'Quick access to Send, Receive, Swap, and Buy',
            'Token list with individual performance'
        ],
        extensionState: 'dashboard',
        highlight: { selector: '.ext-balance', label: 'Your total balance' },
        arrow: null
    },
    {
        id: 'actions',
        title: 'Quick <span class="highlight">Actions</span>',
        subtitle: 'Send, Receive, Swap, Buy — all in one tap',
        description: `
            <p>The action buttons give you quick access to all essential wallet functions. 
            Whether you're sending crypto to a friend, receiving payment, swapping tokens, 
            or buying more crypto — it's all just one click away.</p>
        `,
        extensionState: 'dashboard',
        highlight: { selector: '.ext-actions', label: 'Quick action buttons' },
        arrow: { target: '.ext-action-btn[data-action="send"]', direction: 'down' }
    },
    {
        id: 'send',
        title: 'Sending <span class="highlight">Crypto</span>',
        subtitle: 'Fast, secure, and protected by your vault',
        description: `
            <p>Sending crypto with GeoArgus is straightforward but with an added layer of 
            security. If you have a Vault activated, transactions require approval from 
            the security layers you've configured.</p>
            <p>This means even if someone gets your password, they still can't send your funds 
            without passing all security checks.</p>
        `,
        list: [
            'Enter recipient address or select from address book',
            'Choose amount and token to send',
            'Review transaction details before confirming',
            'Vault protection requires layer verification'
        ],
        extensionState: 'send',
        highlight: { selector: '.ext-input[placeholder*="address"]', label: 'Recipient address' },
        arrow: { target: '.ext-btn-primary', direction: 'down' }
    },
    {
        id: 'vault-intro',
        title: 'The <span class="highlight">Vault</span>',
        subtitle: 'Your personal crypto fortress',
        description: `
            <p>The Vault is what makes GeoArgus special. It's a multi-signature smart contract 
            that holds your funds and requires multiple security verifications before any 
            transaction can go through.</p>
            <p>Think of it as a bank vault with multiple locks — each lock representing a 
            different security layer.</p>
        `,
        tip: {
            title: '🔐 Security First',
            text: 'Funds in the Vault cannot be moved without all active security layers approving the transaction.'
        },
        extensionState: 'dashboard-vault',
        highlight: { selector: '.ext-vault-card', label: 'Your Vault status' },
        arrow: null
    },
    {
        id: 'security-layers',
        title: 'Security <span class="highlight">Layers</span>',
        subtitle: 'Multiple shields, maximum protection',
        description: `
            <p>GeoArgus offers 6 unique security layers that you can mix and match to create 
            your perfect security setup. Each layer adds another requirement before any 
            transaction can be approved.</p>
        `,
        list: [
            '<strong>🌍 Geo Layer:</strong> Only approve transactions from specific locations',
            '<strong>🎤 Voice Layer:</strong> Verify your identity with voice recognition',
            '<strong>📱 Mobile 2FA:</strong> Approve transactions from your phone',
            '<strong>🔑 USB Key:</strong> Require a physical security key',
            '<strong>📶 Bluetooth:</strong> Connect a trusted Bluetooth device',
            '<strong>👆 Biometric:</strong> Use fingerprint or face recognition'
        ],
        extensionState: 'security-layers',
        highlight: null,
        arrow: null
    },
    {
        id: 'geo-layer',
        title: 'Geographic <span class="highlight">Protection</span>',
        subtitle: 'Your location is your password',
        description: `
            <p>The Geo Layer is one of our most powerful security features. It ensures that 
            transactions can only be approved from locations you've pre-approved.</p>
            <p>Set your home, office, or any trusted location. If someone tries to access your 
            vault from outside these zones, the transaction is blocked — even with the 
            correct password.</p>
        `,
        list: [
            'Set multiple trusted locations',
            'Configure custom radius for each zone',
            'Real-time location verification',
            'Works even without internet (cached zones)'
        ],
        tip: {
            title: '🌍 Travel Mode',
            text: 'Heading on vacation? You can temporarily add new trusted locations or disable geo-protection.'
        },
        extensionState: 'security-layers',
        highlight: { selector: '.ext-layer-row[data-layer="geo"]', label: 'Geographic protection' },
        arrow: { target: '.ext-toggle', direction: 'right' }
    },
    {
        id: 'swap',
        title: 'Token <span class="highlight">Swap</span>',
        subtitle: 'Trade instantly, securely',
        description: `
            <p>Swap tokens directly within GeoArgus using Jupiter aggregator for the best 
            rates across all Solana DEXs. No need to visit external sites — everything 
            happens right in your wallet.</p>
            <p>Your vault protection applies to swaps too, so you get the same security 
            guarantees for every trade.</p>
        `,
        list: [
            'Best rates via Jupiter aggregation',
            'Minimal slippage with smart routing',
            'MEV protection to prevent sandwich attacks',
            'Full transaction preview before confirming'
        ],
        extensionState: 'swap',
        highlight: { selector: '.ext-swap-box', label: 'Select tokens to swap' },
        arrow: null
    },
    {
        id: 'settings',
        title: 'Wallet <span class="highlight">Settings</span>',
        subtitle: 'Customize your experience',
        description: `
            <p>Access all your wallet settings from the sidebar menu. Here you can manage 
            your wallets, configure security layers, change your password, backup your 
            seed phrase, and more.</p>
        `,
        list: [
            'Manage multiple wallets',
            'Export/backup seed phrase',
            'Configure security preferences',
            'Change language and currency',
            'View address book'
        ],
        extensionState: 'settings',
        highlight: null,
        arrow: null
    },
    {
        id: 'complete',
        title: 'You\'re <span class="highlight">Ready!</span>',
        subtitle: 'Welcome to the GeoArgus family',
        description: `
            <p>Congratulations! You now know the basics of using GeoArgus. Remember, 
            security is a journey, not a destination. Take time to configure your 
            security layers and always keep your recovery phrase safe.</p>
            <p>If you have questions, our community is always here to help.</p>
        `,
        list: [
            '✅ Understood the dashboard and quick actions',
            '✅ Learned about the Vault protection system',
            '✅ Explored the security layers',
            '✅ Ready to protect your crypto assets!'
        ],
        tip: {
            title: '🚀 What\'s Next?',
            text: 'Download the extension, create your wallet, and activate at least 2 security layers for optimal protection.'
        },
        extensionState: 'dashboard-vault',
        highlight: null,
        arrow: null,
        isFinal: true
    }
];

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TUTORIAL_STEPS };
}
