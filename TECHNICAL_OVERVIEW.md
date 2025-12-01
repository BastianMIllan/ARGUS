# ARGUS - GeoArgus Protocol
## Technical Overview & Architecture Documentation

---

## Introduction

ARGUS is a next-generation cryptocurrency wallet built as a Chrome extension for the Solana blockchain. It introduces a revolutionary multi-layered security paradigm that combines traditional wallet functionality with advanced biometric authentication, geographic location verification, hardware security keys, and smart contract-based transaction approval through Squads Protocol V4 multisig infrastructure.

The wallet operates on a dual-wallet architecture: a "Master Key" (hot wallet) for everyday transactions and a "Geo-Vault" (cold storage with multi-factor authentication) for high-security fund management. This design allows users to maintain both convenience and maximum security within a single application.

---

## Core Architecture

### Dual Wallet System

**Master Key (Hot Wallet)**
The Master Key is a standard Solana keypair wallet that operates like traditional cryptocurrency wallets. It provides immediate access to funds for everyday transactions without requiring additional security verification. Users can send, receive, and swap tokens directly from this wallet with minimal friction. The Master Key is ideal for smaller amounts and frequent transactions where speed is prioritized over maximum security.

**Geo-Vault (Multi-Signature Cold Storage)**
The Geo-Vault represents the innovative core of ARGUS. It is not merely a wallet but a Squads Protocol V4 multisig account that requires multiple security layers to approve any transaction. When a user initiates a transfer from the Geo-Vault, the following process occurs:

1. A transaction proposal is created on-chain through the Squads multisig program
2. Multiple security verification layers are executed sequentially
3. Upon successful verification, the ARGUS backend server (acting as a co-signer) approves the proposal
4. The transaction is executed on-chain

This architecture ensures that even if a user's private key is compromised, an attacker cannot drain funds without also bypassing geographic location verification, voice biometrics, and potentially hardware security keys.

### Squads Protocol V4 Integration

ARGUS leverages Squads Protocol V4, Solana's premier multisig infrastructure, to implement its security model. The integration works as follows:

**Multisig Account Structure**
- Each Geo-Vault is a Squads multisig account with a 2-of-2 signature threshold
- Member 1: The user's Master Key wallet
- Member 2: The ARGUS backend server controlled by geographic and biometric verification

**Transaction Flow**
1. User initiates a transfer from the Geo-Vault
2. Client creates a VaultTransaction proposal via Squads SDK
3. User's wallet signs the proposal creation
4. Client requests server approval, sending current GPS coordinates
5. Server validates geographic location against stored geo-fence
6. Server signs the approval if location is valid
7. Client executes the approved transaction

**Program Addresses**
- Squads V4 Program: `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf`
- Multisig PDA derivation: Seeds include user's public key and "multisig" identifier
- Vault PDA derivation: Seeds include multisig address and vault index

---

## Security Layers

### Layer 1: Voice Biometrics

ARGUS implements voice print authentication as the first security layer. The system works through the following process:

**Enrollment**
1. User records a voice sample through the browser's MediaRecorder API
2. Audio is captured in webm/opus format at high quality
3. Recording is sent to the ARGUS backend for processing
4. Server extracts voice fingerprint features using audio analysis
5. Fingerprint is stored associated with the user's wallet public key

**Verification**
1. User provides a new voice sample when initiating a transaction
2. Sample is sent to the server for comparison
3. Server compares against stored fingerprint using similarity algorithms
4. Returns confidence score (0.0 to 1.0)
5. Verification passes if confidence exceeds 0.75 threshold

**Technical Implementation**
- Recording uses `navigator.mediaDevices.getUserMedia()` with audio constraints
- Audio chunks are collected via MediaRecorder's `ondataavailable` event
- Final blob is converted to base64 for API transmission
- Server-side processing extracts MFCC (Mel-frequency cepstral coefficients) features

### Layer 2: Geographic Location Verification (Geo-Fencing)

The geographic security layer ensures transactions can only be approved when the user is within a predefined safe zone. This is the cornerstone of ARGUS's security model.

**Geo-Fence Setup**
1. During vault creation, user's current location is captured
2. Location becomes the center of a circular geo-fence
3. Default radius is configured on the server (typically 100-500 meters)
4. Geo-fence parameters are stored in the backend database

**Location Capture**
- Uses browser's Geolocation API: `navigator.geolocation.getCurrentPosition()`
- High accuracy mode is enabled for precise coordinates
- Fallback to IP-based geolocation if GPS is unavailable
- Coordinates include latitude, longitude, and accuracy radius

**Verification Process**
1. Client captures current GPS coordinates
2. Coordinates are sent to server with transaction approval request
3. Server calculates Haversine distance from geo-fence center
4. If distance is within allowed radius, approval proceeds
5. If outside geo-fence, transaction is rejected with location error

**Security Implications**
Even if an attacker obtains the user's private key and voice sample, they cannot approve transactions unless they are physically present at the user's registered location. This provides protection against remote attacks and SIM-swapping scenarios.

### Layer 3: USB Hardware Key Authentication

ARGUS supports USB hardware security keys as an additional authentication factor using the WebUSB API.

**Device Registration**
1. User connects a USB device (YubiKey, Ledger, or similar)
2. Browser prompts for USB device access permission
3. Device vendor ID and product ID are captured
4. Device fingerprint is stored in wallet settings

**Verification**
1. During transaction, system requests USB device access
2. Browser prompts user to select the registered device
3. If correct device is connected and selected, verification passes
4. Device presence confirms physical possession

**Technical Details**
- Uses `navigator.usb.requestDevice()` with vendor/product filters
- Device matching validates against stored vendor ID and product ID
- No cryptographic operations on device; presence verification only
- Compatible with any USB device, not limited to security keys

### Layer 4: Bluetooth Device Authentication

Similar to USB, ARGUS supports Bluetooth device pairing as a proximity-based security factor.

**Device Registration**
1. User initiates Bluetooth pairing from wallet settings
2. Browser shows Bluetooth device picker via Web Bluetooth API
3. User selects their trusted device (phone, smartwatch, etc.)
4. Device name and ID are stored in wallet settings

**Verification**
1. During transaction, system requests Bluetooth device connection
2. User must have the registered device nearby and discoverable
3. Successful connection confirms device proximity
4. Verification passes upon device detection

**Implementation**
- Uses `navigator.bluetooth.requestDevice()` with name filter
- Requires device to be in discoverable mode
- Connection timeout ensures responsive UX
- Ideal for wearable devices as "something you have" factor

### Layer 5: Biometric Authentication (WebAuthn)

ARGUS integrates with platform biometric authentication through the WebAuthn standard.

**Supported Methods**
- Windows Hello (fingerprint, facial recognition, PIN)
- macOS Touch ID
- Android fingerprint sensors
- Any FIDO2-compliant authenticator

**Implementation**
- Uses `navigator.credentials.get()` with publicKey options
- Challenge is generated for each verification attempt
- User verification is required (biometric or PIN)
- Platform authenticator is preferred for seamless experience

---

## Wallet Features

### Token Management

**Solana Native Token (SOL)**
- Real-time balance tracking via WebSocket subscriptions
- Automatic price fetching from Jupiter API
- 24-hour price change percentage display
- USD value calculation and formatting

**SPL Tokens**
- Automatic detection of all SPL tokens in wallet
- Token metadata fetched from Jupiter's strict token list
- Support for any Solana token with valid mint address
- Accurate decimal handling for each token type

**ARGUS Token (ARGS)**
- Native governance token of the ARGUS protocol
- Automatically displayed in token list
- Contract address: Configured in application constants

### Send Functionality

**Four-Step Send Flow**
1. **Select**: Choose token to send from portfolio
2. **Details**: Enter recipient address and amount
3. **Confirm**: Review transaction details before signing
4. **Success**: View transaction confirmation and Solscan link

**Address Book**
- Save frequently used addresses with labels
- Recent addresses tracked automatically
- Quick selection from saved contacts
- Search functionality for large address books

**Special Recipient Detection**
- Automatic detection when sending to own Master Key
- Automatic detection when sending to own Geo-Vault
- Special icons and labels for internal transfers
- Prevents accidental sends to wrong internal wallet

### Receive Functionality

**QR Code Generation**
- Dynamic QR codes for each token type
- Solana Pay compatible format for SOL
- SPL token transfer format for other tokens
- One-tap copy address to clipboard

**Multi-Token Support**
- Separate receive addresses displayed per token
- Clear token identification in receive UI
- Share functionality for easy address distribution

### Token Swapping

**Jupiter Integration**
ARGUS integrates Jupiter Aggregator, Solana's leading DEX aggregator, for optimal swap execution.

**Features**
- Real-time quotes from multiple liquidity sources
- Best price routing across all Solana DEXes
- Slippage tolerance configuration (0.1% to 5%)
- Price impact warnings for large trades
- Route visualization showing swap path

**Supported Routes**
- Raydium AMM and CLMM
- Orca Whirlpools
- Meteora
- Phoenix
- And 20+ additional liquidity sources

**Priority Fees**
- None: No priority fee (slower confirmation)
- Low: Minimal priority for moderate speed
- Medium: Balanced priority
- High: Maximum priority for fastest execution

**Token Information**
- Real-time price display for both tokens
- 24-hour price change indicators
- Market cap and liquidity data
- Source DEX identification

### Buy Crypto (MoonPay Integration)

**Fiat On-Ramp**
- Purchase SOL and SPL tokens with credit/debit cards
- Apple Pay and Google Pay support
- Multiple fiat currencies supported
- KYC handled by MoonPay

**Supported Tokens for Purchase**
- Solana (SOL)
- USD Coin (USDC)
- Bonk (BONK)
- Jupiter (JUP)
- Pyth (PYTH)

---

## User Interface

### Design Philosophy

ARGUS employs a dark, sophisticated aesthetic that conveys security and premium quality. The design language includes:

- **Color Palette**: Deep blacks (#0a0a0a, #0a0a0c) with subtle white/gray accents
- **Accent Colors**: Emerald green (#10b981) for security indicators, white for primary actions
- **Typography**: Clean, modern sans-serif with clear hierarchy
- **Animations**: Subtle, purposeful animations that enhance UX without distraction
- **Glassmorphism**: Subtle blur effects and transparency for depth

### Security Verification Modal

The transaction verification modal is a signature UI element of ARGUS, featuring:

**Orbital Animation**
- Central ARGUS logo with pulsing glow
- Inner orbit ring with Voice, Geo, and USB icons
- Outer orbit ring with Bluetooth and Biometric icons
- Counter-rotating orbits for visual interest
- Icons illuminate when their layer is being verified
- Green completion indicators as layers pass

**Video Background**
- Subtle animated background creates premium feel
- Reduced opacity maintains readability
- Gradient overlay ensures text contrast

**Progress Indication**
- Current verification step displayed prominently
- Progress dots show completion status
- Transaction details card at bottom
- "Protected by ARGUS" branding

### Internationalization

ARGUS supports multiple languages with complete UI translation:

- English (en)
- Spanish (es)
- French (fr)
- German (de)
- Japanese (ja)
- Korean (ko)
- Chinese Simplified (zh)
- Portuguese (pt)

---

## Technical Stack

### Frontend

**Framework**: Plasmo (Chrome Extension Framework)
- React-based development
- TypeScript for type safety
- Hot module replacement during development
- Manifest V3 compliance

**State Management**
- React useState for local component state
- Plasmo useStorage for persistent chrome.storage sync
- Real-time updates via WebSocket subscriptions

**Styling**
- Inline styles for component encapsulation
- CSS-in-JS patterns
- Dynamic style computation based on state
- Responsive design for popup dimensions (360x600)

### Backend

**API Server**
- Node.js/Express backend
- PostgreSQL database via Prisma ORM
- RESTful API endpoints
- JWT-based authentication

**Key Endpoints**
- `POST /register`: User registration
- `POST /voice/enroll`: Voice fingerprint enrollment
- `POST /voice/verify`: Voice verification
- `POST /vault/create`: Geo-vault creation with geo-fence
- `POST /vault/approve`: Transaction approval with location check
- `GET /vault/check`: Check for existing vault

### Blockchain Integration

**Solana Web3.js**
- Transaction construction and signing
- Account data fetching
- WebSocket subscriptions for real-time updates

**Squads SDK**
- Multisig account management
- Proposal creation and execution
- Vault transaction handling

**Jupiter SDK**
- Quote fetching
- Swap transaction building
- Route optimization

---

## Data Storage

### Chrome Extension Storage

**Synced Data** (chrome.storage.sync)
- `geo_vault_secret`: Encrypted private key (base58)
- `geo_vault_multisig`: Multisig PDA address
- `geo_vault_vault`: Vault PDA address
- `wallet_accounts`: Array of wallet account objects
- `active_account_index`: Currently selected account
- `security_settings`: USB/Bluetooth/Biometric configuration
- `address_book`: Saved addresses with labels
- `recent_addresses`: Recently used addresses
- `language`: Selected UI language

### Server Database

**User Table**
- Wallet public key (primary identifier)
- Voice fingerprint data
- Registration timestamp

**Vault Table**
- Multisig PDA address
- Vault PDA address
- Owner public key
- Geo-fence center coordinates
- Geo-fence radius
- Creation timestamp

---

## Security Considerations

### Private Key Management

- Private keys are stored encrypted in chrome.storage.sync
- Keys never leave the client device
- No private key transmission to ARGUS servers
- Mnemonic phrase backup supported

### Server Trust Model

The ARGUS server acts as a trusted co-signer but with limited capabilities:

**What the server CAN do**
- Approve transactions when location is valid
- Store and verify voice fingerprints
- Maintain geo-fence configurations

**What the server CANNOT do**
- Initiate transactions (requires user signature first)
- Access user funds without user's transaction proposal
- Approve transactions outside geo-fence
- Recover or access private keys

### Attack Vectors Mitigated

**Remote Private Key Theft**
Even with the private key, attacker cannot:
- Pass geographic verification (must be at location)
- Pass voice biometric verification
- Access hardware security keys
- Approve vault transactions

**SIM Swapping**
- No SMS-based 2FA dependency
- Geographic verification requires physical presence
- Voice biometrics prevent impersonation

**Phishing**
- Transactions require multiple verification layers
- Users review full transaction details before approval
- No blind signing supported

**Malware**
- Hardware key verification requires physical device
- Voice verification adds human element
- Geographic verification limits attack window

---

## Future Roadmap

### Planned Features

**Social Recovery**
- Designate trusted contacts as recovery guardians
- M-of-N recovery scheme for lost access
- Time-delayed recovery for security

**Multi-Chain Support**
- Ethereum and EVM chain integration
- Cross-chain swaps via bridging
- Unified portfolio view

**Mobile Application**
- Native iOS and Android apps
- Biometric integration with device sensors
- Push notifications for transaction alerts

**Advanced Geo-Fencing**
- Multiple geo-fence zones
- Time-based restrictions
- Velocity checks for suspicious patterns

**DAO Governance**
- ARGS token staking
- Protocol governance voting
- Fee sharing for stakers

---

## Conclusion

ARGUS represents a paradigm shift in cryptocurrency wallet security. By combining the convenience of a browser extension wallet with enterprise-grade multi-factor authentication and smart contract-based transaction approval, ARGUS provides users with unprecedented control over their digital assets.

The multi-layered security approach—voice biometrics, geographic verification, hardware keys, Bluetooth devices, and platform biometrics—ensures that no single point of failure can compromise user funds. The Squads Protocol V4 integration adds on-chain security guarantees that exist independently of the ARGUS infrastructure.

Whether securing a personal portfolio or managing organizational treasury funds, ARGUS delivers the security of a hardware wallet with the convenience of a hot wallet, all wrapped in an elegant, intuitive user interface.

---

*ARGUS - Securing the Future of Digital Assets*

*Version 1.2.3 - Squads V4*
