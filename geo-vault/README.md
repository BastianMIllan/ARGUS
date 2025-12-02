# ARGUS Vault Project

This project consists of two parts:
1.  **Backend API (`api/`)**: A Node.js server that acts as the "Co-Signer" (Key 2) in the Squads multisig. It verifies security layers and signs transactions.
2.  **Extension (`extension/`)**: A Plasmo browser extension that manages the wallet and interacts with Squads and the API.

## Prerequisites

- Node.js & NPM installed
- Solana CLI installed (optional, for key generation)

## Setup Instructions

### 1. Run the Backend API

1. Navigate to `api`:
   ```bash
   cd api
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   npm start
   ```
   - The server will generate a random Keypair on first run.
   - **IMPORTANT**: In production, save the `SERVER_SECRET_KEY` to your `.env` file to persist the key.

### 2. Run the Extension

1. Navigate to `extension`:
   ```bash
   cd ../extension
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Load the extension in Chrome/Brave:
   - Go to `chrome://extensions`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `extension/build/chrome-mv3-dev` folder.

## Usage Flow

1. **Create Wallet**: Click "Create Wallet" in the extension popup.
   - **Note**: You must fund this wallet with **REAL SOL** (Mainnet) to pay for rent and fees.
2. **Activate Security**:
   - Once funded (~0.05 SOL), click "Activate Security".
   - The extension fetches the Server Key from the API.
   - It creates a Squads V4 multisig with your wallet and the Server Key as members (Threshold 2/2).
3. **Send Funds**:
   - Enter a recipient address and amount.
   - Click "Send Securely".
   - The extension will:
     1. Create a transfer proposal in the Squad.
     2. Approve it with your key.
     3. **Generate a Reclaim Proof** (Mocked for MVP).
     4. Send the proof to the API.
     5. **API Verifies & Signs**: The API checks the proof and signs the transaction on-chain.
     6. Extension executes the transaction.

## Reclaim Protocol Integration (Phase 3)

To enable real verification:
1.  **Get Reclaim Credentials**: Sign up at the Reclaim Developer Portal.
2.  **Update Extension**: Update `extension/utils/reclaim.ts` with your App ID.
3.  **Update API**: Update `api/index.ts` to cryptographically verify the proof using the Reclaim SDK.

## Security Notes

- **Server Key**: The API holds a critical key (Key 2). Ensure the server is secured.
- **Google API Key**: When implementing the real provider, ensure your Google API Key is secured.

- The `transactionIndex` is hardcoded to `1` for the MVP. In production, this should be dynamic.
- Ensure your wallet has enough SOL for rent and transaction fees.
