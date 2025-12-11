# GeoVault Web App

A web-based version of the GeoVault Chrome extension - a multi-layered security Solana wallet with geo-fence protection, biometric authentication, and voice recognition.

## Features

### 🔐 Multi-Layer Security
- **Password Protection**: AES-256-GCM encrypted wallet storage
- **Biometric Authentication**: WebAuthn fingerprint/face recognition
- **Geo-Fence Protection**: Location-based access control
- **Voice Recognition**: Voice pattern authentication (coming soon)
- **USB Key**: Hardware key support (coming soon)
- **Mobile Approval**: Cross-device transaction approval (coming soon)

### 💰 Wallet Features
- Create and import Solana wallets
- View SOL and SPL token balances
- Send and receive SOL/tokens
- Token swap via Jupiter DEX
- Transaction history
- QR code generation for receiving

### 🛡️ GeoGuard Protection
- Set home location for geo-fence
- Automatic transaction blocking outside geo-fence
- ARGUS server-side verification
- Multi-signature vault support

## Getting Started

### Prerequisites
- Modern web browser (Chrome, Firefox, Safari, Edge)
- Location services enabled (for geo-protection)
- WebAuthn support (for biometric auth)

### Running Locally

1. Clone the repository:
```bash
git clone https://github.com/argus-foundation/geo-vault-app.git
cd geo-vault-app
```

2. Serve with any static server:
```bash
# Using Python
python -m http.server 8080

# Using Node.js (npx)
npx serve .

# Using VS Code Live Server
# Right-click index.html -> Open with Live Server
```

3. Open `http://localhost:8080` in your browser

### PWA Installation

The web app can be installed as a Progressive Web App:
1. Open the app in Chrome/Edge
2. Click the install icon in the address bar
3. Or use the browser menu -> "Install GeoVault"

## Project Structure

```
geo-vault-app/
├── index.html              # Main HTML file
├── manifest.json           # PWA manifest
├── sw.js                   # Service worker
├── css/
│   ├── variables.css       # CSS custom properties
│   ├── main.css           # Main styles
│   ├── components.css     # UI components
│   └── animations.css     # Animations
├── js/
│   ├── app.js             # Main app controller
│   ├── utils/
│   │   ├── crypto.js      # Encryption utilities
│   │   ├── storage.js     # LocalStorage wrapper
│   │   └── api.js         # ARGUS API client
│   ├── wallet/
│   │   ├── solana.js      # Solana wallet operations
│   │   └── tokens.js      # SPL token management
│   ├── auth/
│   │   ├── password.js    # Password authentication
│   │   └── biometric.js   # WebAuthn biometric auth
│   ├── features/
│   │   ├── geo.js         # Geolocation features
│   │   ├── swap.js        # Jupiter DEX integration
│   │   └── vault.js       # GeoGuard vault protection
│   └── ui/
│       ├── globe.js       # COBE 3D globe
│       ├── components.js  # UI component generators
│       ├── modals.js      # Modal system
│       └── notifications.js # Toast notifications
└── assets/
    ├── arguslogo.png      # ARGUS logo
    └── icons/             # PWA icons
```

## Security Considerations

### Browser Storage
- All sensitive data is encrypted with AES-256-GCM
- Encryption keys are derived from user password using PBKDF2
- Private keys never leave the browser

### Geo-Protection
- Location data is only sent to ARGUS servers with user consent
- Geo-fence violations block transactions locally first
- Server-side verification provides additional security

### WebAuthn
- Biometric data never leaves the device
- Uses platform authenticator (TPM, Secure Enclave)
- Fallback to password authentication

## API Endpoints

The app communicates with the ARGUS backend:
- **Base URL**: `https://argus-api-gpcu.onrender.com`
- **RPC**: QuikNode Solana Mainnet

## Browser Support

| Browser | Version | Notes |
|---------|---------|-------|
| Chrome | 88+ | Full support |
| Firefox | 85+ | Full support |
| Safari | 14+ | WebAuthn requires Touch ID |
| Edge | 88+ | Full support |

## Development

### Code Style
- ES6+ JavaScript
- No build step required
- Modular architecture

### Testing Locally
1. Use Chrome DevTools to simulate different locations
2. Use a password manager for testing biometric
3. Check Console for debug logs

## License

Copyright © 2024 ARGUS Foundation. All rights reserved.

## Links

- [ARGUS Foundation](https://argus.foundation)
- [GeoVault Extension](https://github.com/argus-foundation/geo-vault)
- [Documentation](https://docs.argus.foundation)
