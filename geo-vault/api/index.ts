import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction, sendAndConfirmTransaction } from '@solana/web3.js';
import * as multisig from "@sqds/multisig";
import bs58 from 'bs58';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;

// 1. Setup Connection (Mainnet)
const connection = new Connection(
    process.env.RPC_URL || "https://api.mainnet-beta.solana.com/",
    "confirmed"
);

// 2. Load Server Key (The "Co-Signer")
// In production, load this from a secure environment variable
// For demo, we generate one if not exists, but it resets on restart. 
// Let's use a hardcoded dummy secret for persistence in this demo environment or env var.
let SERVER_KEYPAIR: Keypair;

if (process.env.SERVER_SECRET_KEY) {
    SERVER_KEYPAIR = Keypair.fromSecretKey(bs58.decode(process.env.SERVER_SECRET_KEY));
} else {
    console.log("WARNING: Generating new random server key. Funds will be lost on restart if not saved.");
    SERVER_KEYPAIR = Keypair.generate();
    console.log("SERVER PUBLIC KEY:", SERVER_KEYPAIR.publicKey.toBase58());
    console.log("SERVER SECRET KEY:", bs58.encode(SERVER_KEYPAIR.secretKey));
}

// --- Database (Prisma + Postgres) ---
import { PrismaClient } from '@prisma/client';
import { withAccelerate } from '@prisma/extension-accelerate';

const prisma = new PrismaClient().$extends(withAccelerate());

// --- Endpoints ---

// GET /config
// Returns the Server's Public Key so the Extension can add it as a member.
app.get('/config', (req, res) => {
    res.json({
        serverPublicKey: SERVER_KEYPAIR.publicKey.toBase58()
    });
});

// GET /assets/logo.png
// Serves the ARGUS logo for mobile verification page
app.get('/assets/logo.png', (req, res) => {
    // Serve a simple embedded ARGUS logo (SVG converted to data URL won't work, so using redirect to hosted logo)
    // For now, we'll serve a simple colored circle with A as the logo
    const svgLogo = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
            <defs>
                <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" style="stop-color:#10b981;stop-opacity:1" />
                    <stop offset="100%" style="stop-color:#059669;stop-opacity:1" />
                </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="45" fill="url(#grad)"/>
            <text x="50" y="68" font-family="Arial, sans-serif" font-size="50" font-weight="bold" fill="white" text-anchor="middle">A</text>
        </svg>
    `;
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svgLogo.trim());
});

// GET /vault/:publicKey
// Checks if a user already has a registered vault (For Recovery)
app.get('/vault/:publicKey', async (req, res) => {
    const { publicKey } = req.params;
    
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey }
        });

        if (user && user.multisigPda) {
            res.json({
                exists: true,
                multisigPda: user.multisigPda,
                vaultPda: user.vaultPda
            });
        } else {
            res.json({ exists: false });
        }
    } catch (e) {
        console.error("DB Error:", e);
        res.status(500).json({ error: "Database error" });
    }
});

// POST /register-user
// Registers a new user (wallet) in the database immediately upon creation.
app.post('/register-user', async (req, res) => {
    const { walletPublicKey } = req.body;

    if (!walletPublicKey) {
        return res.status(400).json({ error: "Missing walletPublicKey" });
    }

    try {
        // Create user with default/null location initially
        // We use upsert to handle cases where they might re-import or re-register
        await prisma.user.upsert({
            where: { publicKey: walletPublicKey },
            update: {}, // Do nothing if exists
            create: {
                publicKey: walletPublicKey,
                latitude: 0, // Default until activated
                longitude: 0 // Default until activated
            }
        });

        console.log(`[REGISTER] New User Registered: ${walletPublicKey}`);
        res.json({ success: true });
    } catch (e) {
        console.error("DB Error:", e);
        res.status(500).json({ error: "Database error" });
    }
});

// POST /activate
// Sets the "Home Base" for a user.
app.post('/activate', async (req, res) => {
    const { walletPublicKey, location, geoRange, usbDevice } = req.body;
    
    if (!walletPublicKey || !location || !location.latitude || !location.longitude) {
        return res.status(400).json({ error: "Missing parameters" });
    }

    // Validate geoRange (default to 0.5km if not provided, min 0.1km, max 5km)
    const validatedRange = Math.min(Math.max(geoRange || 0.5, 0.1), 5);

    try {
        await prisma.user.upsert({
            where: { publicKey: walletPublicKey },
            update: {
                latitude: location.latitude,
                longitude: location.longitude,
                geoRange: validatedRange,
                // USB Device settings
                usbEnabled: usbDevice ? true : false,
                usbVendorId: usbDevice?.vendorId || null,
                usbProductId: usbDevice?.productId || null,
                usbSerialNumber: usbDevice?.serialNumber || null,
                usbDeviceName: usbDevice?.productName || null
            },
            create: {
                publicKey: walletPublicKey,
                latitude: location.latitude,
                longitude: location.longitude,
                geoRange: validatedRange,
                // USB Device settings
                usbEnabled: usbDevice ? true : false,
                usbVendorId: usbDevice?.vendorId || null,
                usbProductId: usbDevice?.productId || null,
                usbSerialNumber: usbDevice?.serialNumber || null,
                usbDeviceName: usbDevice?.productName || null
            }
        });

        console.log(`[ACTIVATE] User ${walletPublicKey} set home to ${location.latitude}, ${location.longitude} with ${validatedRange}km range${usbDevice ? `, USB: ${usbDevice.productName}` : ''}`);
        res.json({ success: true, message: "Geo-Fence Activated", geoRange: validatedRange, usbEnabled: !!usbDevice });
    } catch (e) {
        console.error("DB Error:", e);
        res.status(500).json({ error: "Database error" });
    }
});

// POST /register-vault
// Links a newly created Vault to the User
app.post('/register-vault', async (req, res) => {
    const { walletPublicKey, multisigPda, vaultPda } = req.body;

    if (!walletPublicKey || !multisigPda || !vaultPda) {
        return res.status(400).json({ error: "Missing parameters" });
    }

    try {
        await prisma.user.update({
            where: { publicKey: walletPublicKey },
            data: {
                multisigPda,
                vaultPda
            }
        });

        console.log(`[REGISTER] Linked Vault ${vaultPda} to User ${walletPublicKey}`);
        res.json({ success: true });
    } catch (e) {
        console.error("DB Error:", e);
        res.status(500).json({ error: "Database error" });
    }
});

// POST /approve-transfer
// The core logic: Verifies location and signs the transaction.
app.post('/approve-transfer', async (req, res) => {
    try {
        const { multisigPda, walletPublicKey, transactionIndex, location } = req.body;

        if (!multisigPda || !walletPublicKey || transactionIndex === undefined || !location) {
            return res.status(400).json({ error: "Missing parameters" });
        }

        console.log(`[APPROVE] Request for Multisig: ${multisigPda}, TxIndex: ${transactionIndex}`);
        
        // 1. Retrieve Home Location and Geo Range
        const homeLocation = await prisma.user.findUnique({
            where: { publicKey: walletPublicKey }
        });

        if (!homeLocation) {
            return res.status(404).json({ error: "User not activated. Please set home location first." });
        }

        // 2. Calculate Distance (Haversine Formula)
        const distance = getDistanceFromLatLonInKm(
            homeLocation.latitude, homeLocation.longitude,
            location.latitude, location.longitude
        );

        console.log(`[VERIFY] Distance from Home: ${distance.toFixed(3)} km`);

        // 3. Enforce Geo-Fence using user's configured range
        const MAX_DISTANCE_KM = homeLocation.geoRange || 0.5;
        
        if (distance > MAX_DISTANCE_KM) {
            console.log(`[DENY] User is ${distance.toFixed(3)}km away (Max: ${MAX_DISTANCE_KM}km)`);
            return res.status(403).json({ 
                error: `Access Denied. You are ${distance.toFixed(2)}km from home. Move within ${MAX_DISTANCE_KM < 1 ? `${(MAX_DISTANCE_KM * 1000).toFixed(0)}m` : `${MAX_DISTANCE_KM.toFixed(1)}km`} to approve.` 
            });
        }

        // 4. Approve the Transaction on-chain
        const multisigKey = new PublicKey(multisigPda);
        const txIndex = BigInt(transactionIndex);

        // Wait for proposal to be visible on RPC (since client just created it)
        console.log(`[APPROVE] Waiting for proposal to be visible on RPC...`);
        let proposalVisible = false;
        let retries = 10; // 20 seconds max
        
        while (retries > 0 && !proposalVisible) {
            try {
                const [proposalPda] = multisig.getProposalPda({
                    multisigPda: multisigKey,
                    transactionIndex: txIndex,
                    programId: new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf")
                });
                
                const proposalAccount = await connection.getAccountInfo(proposalPda);
                if (proposalAccount) {
                    console.log(`[APPROVE] Proposal found on RPC`);
                    proposalVisible = true;
                    break;
                }
            } catch (e) {
                // Ignore errors during check
            }
            
            console.log(`[APPROVE] Proposal not visible yet, retrying... (${retries} left)`);
            await new Promise(r => setTimeout(r, 2000));
            retries--;
        }
        
        if (!proposalVisible) {
            throw new Error("Proposal not found on RPC after waiting. Please try again.");
        }

        // Additional wait to ensure the account is fully propagated
        console.log(`[APPROVE] Waiting additional 3 seconds for account propagation...`);
        await new Promise(r => setTimeout(r, 3000));

        // Check proposal state before approving
        const programId = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
        const [proposalPda] = multisig.getProposalPda({
            multisigPda: multisigKey,
            transactionIndex: txIndex,
            programId
        });
        
        console.log(`[APPROVE] Checking proposal state...`);
        const proposalAccount = await multisig.accounts.Proposal.fromAccountAddress(connection, proposalPda);
        console.log(`[APPROVE] Proposal status:`, proposalAccount.status);
        console.log(`[APPROVE] Proposal approvals:`, proposalAccount.approved.map(m => m.toBase58()));
        console.log(`[APPROVE] Server member key:`, SERVER_KEYPAIR.publicKey.toBase58());
        
        // Check if server already approved
        const alreadyApproved = proposalAccount.approved.some(m => m.toBase58() === SERVER_KEYPAIR.publicKey.toBase58());
        if (alreadyApproved) {
            console.log(`[APPROVE] Server already approved this proposal!`);
            return res.json({
                success: true,
                signature: "ALREADY_APPROVED",
                message: "Server already approved this proposal"
            });
        }

        // GPS Approve (threshold=1, so this is the only signature needed)
        console.log(`[APPROVE] GPS approving proposal (threshold=1)...`);
        
        try {
            // First, try to simulate to get better error details
            console.log(`[APPROVE] Simulating approval transaction first...`);
            const blockhash = (await connection.getLatestBlockhash()).blockhash;
            
            // Derive the proposal PDA that we're trying to approve
            const [proposalPda] = multisig.getProposalPda({
                multisigPda: multisigKey,
                transactionIndex: txIndex,
                programId
            });
            
            // Double-check the proposal account exists before simulation
            console.log(`[APPROVE] Verifying proposal account exists at: ${proposalPda.toBase58()}`);
            const proposalAccountCheck = await connection.getAccountInfo(proposalPda);
            if (!proposalAccountCheck) {
                console.error(`[APPROVE] Proposal account NOT FOUND even after waiting!`);
                throw new Error(`Proposal account not found at ${proposalPda.toBase58()}. RPC lag issue.`);
            }
            console.log(`[APPROVE] Proposal account confirmed, size: ${proposalAccountCheck.data.length} bytes`);
            
            // Also check the vault transaction account
            const [transactionPda] = multisig.getTransactionPda({
                multisigPda: multisigKey,
                index: txIndex,
                programId
            });
            console.log(`[APPROVE] Verifying transaction account at: ${transactionPda.toBase58()}`);
            const txAccountCheck = await connection.getAccountInfo(transactionPda);
            if (!txAccountCheck) {
                console.error(`[APPROVE] Transaction account NOT FOUND!`);
                throw new Error(`Transaction account not found at ${transactionPda.toBase58()}`);
            }
            console.log(`[APPROVE] Transaction account confirmed, size: ${txAccountCheck.data.length} bytes`);
            
            // Check if multisig account is accessible
            console.log(`[APPROVE] Verifying multisig account at: ${multisigKey.toBase58()}`);
            const multisigAccountCheck = await connection.getAccountInfo(multisigKey);
            if (!multisigAccountCheck) {
                console.error(`[APPROVE] Multisig account NOT FOUND!`);
                throw new Error(`Multisig account not found at ${multisigKey.toBase58()}`);
            }
            console.log(`[APPROVE] Multisig account confirmed, size: ${multisigAccountCheck.data.length} bytes`);
            
            // Manually build and send transaction to avoid SDK error masking
            console.log(`[APPROVE] Building approval transaction manually...`);
            
            const approvalIx = multisig.instructions.proposalApprove({
                multisigPda: multisigKey,
                transactionIndex: txIndex,
                member: SERVER_KEYPAIR.publicKey,
                programId
            });
            
            const { blockhash: latestBlockhash } = await connection.getLatestBlockhash();
            const messageV0 = new TransactionMessage({
                payerKey: SERVER_KEYPAIR.publicKey,
                recentBlockhash: latestBlockhash,
                instructions: [approvalIx]
            }).compileToV0Message();
            
            const transaction = new VersionedTransaction(messageV0);
            transaction.sign([SERVER_KEYPAIR]);
            
            console.log(`[APPROVE] Sending transaction...`);
            try {
                const signature = await connection.sendTransaction(transaction, {
                    skipPreflight: false,
                    preflightCommitment: 'confirmed'
                });
                
                console.log(`[APPROVE] Transaction sent: ${signature}`);
                console.log(`[APPROVE] Confirming...`);
                
                const confirmation = await connection.confirmTransaction(signature, 'confirmed');
                if (confirmation.value.err) {
                    console.error(`[APPROVE] Transaction failed:`, confirmation.value.err);
                    throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
                }
                
                console.log("[SUCCESS] Transaction confirmed:", signature);

                res.json({ 
                    success: true, 
                    signature, 
                    message: "Location verified. Transaction approved." 
                });
            } catch (sendError: any) {
                console.error(`[APPROVE] Send/confirm error:`, sendError);
                console.error(`[APPROVE] Error message:`, sendError.message);
                console.error(`[APPROVE] Error logs:`, sendError.logs);
                throw sendError;
            }
        } catch (approveError: any) {
            // SDK has a bug with error.logs property, so catch and log carefully
            console.error("[APPROVE ERROR] Failed to approve:");
            console.error("[APPROVE ERROR] Name:", approveError?.name);
            console.error("[APPROVE ERROR] Message:", approveError?.message);
            console.error("[APPROVE ERROR] Stack:", approveError?.stack);
            
            // Try to get logs if they exist
            try {
                if (approveError?.logs && Array.isArray(approveError.logs)) {
                    console.error("[APPROVE ERROR] Logs:", approveError.logs);
                }
            } catch (e) {
                console.error("[APPROVE ERROR] Could not access logs");
            }
            
            throw approveError;
        }

    } catch (error: any) {
        console.error("Error approving transfer:", error);
        console.error("Error name:", error.name);
        console.error("Error message:", error.message);
        if (error.logs) {
            console.error("Transaction logs:", error.logs);
        }
        res.status(500).json({ error: error.message || "Server approval failed" });
    }
});

// --- Helpers ---

function getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  var R = 6371; // Radius of the earth in km
  var dLat = deg2rad(lat2-lat1);  // deg2rad below
  var dLon = deg2rad(lon2-lon1); 
  var a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * 
    Math.sin(dLon/2) * Math.sin(dLon/2)
    ; 
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  var d = R * c; // Distance in km
  return d;
}

function deg2rad(deg: number) {
  return deg * (Math.PI/180)
}

// GET /security/:publicKey
// Returns the security settings for a user
app.get('/security/:publicKey', async (req, res) => {
    const { publicKey } = req.params;
    
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: {
                geoRange: true,
                wifiEnabled: true,
                wifiBssid: true,
                bluetoothEnabled: true,
                bluetoothDeviceId: true,
                usbEnabled: true,
                usbVendorId: true,
                usbProductId: true,
                usbSerialNumber: true,
                usbDeviceName: true
            }
        });

        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }

        res.json({
            geoEnabled: true, // Always on
            geoRange: user.geoRange,
            wifiEnabled: user.wifiEnabled,
            wifiBssid: user.wifiBssid,
            bluetoothEnabled: user.bluetoothEnabled,
            bluetoothDeviceId: user.bluetoothDeviceId,
            usbEnabled: user.usbEnabled,
            usbDevice: user.usbEnabled ? {
                vendorId: user.usbVendorId,
                productId: user.usbProductId,
                serialNumber: user.usbSerialNumber,
                productName: user.usbDeviceName
            } : null
        });
    } catch (e) {
        console.error("DB Error:", e);
        res.status(500).json({ error: "Database error" });
    }
});

// POST /security/update
// Updates security layer settings (toggle on/off)
app.post('/security/update', async (req, res) => {
    const { walletPublicKey, layer, enabled, deviceData } = req.body;
    
    if (!walletPublicKey || !layer) {
        return res.status(400).json({ error: "Missing parameters" });
    }

    // Geo cannot be disabled
    if (layer === 'geo') {
        return res.status(400).json({ error: "Geo-fence cannot be disabled" });
    }

    try {
        let updateData: any = {};

        switch (layer) {
            case 'wifi':
                updateData = {
                    wifiEnabled: enabled,
                    wifiBssid: enabled && deviceData?.bssid ? deviceData.bssid : null,
                    wifiSsid: enabled && deviceData?.ssid ? deviceData.ssid : null
                };
                break;
            case 'bluetooth':
                updateData = {
                    bluetoothEnabled: enabled,
                    bluetoothDeviceId: enabled && deviceData?.id ? deviceData.id : null,
                    bluetoothDeviceName: enabled && deviceData?.name ? deviceData.name : null
                };
                break;
            case 'usb':
                updateData = {
                    usbEnabled: enabled,
                    usbVendorId: enabled && deviceData?.vendorId ? deviceData.vendorId : null,
                    usbProductId: enabled && deviceData?.productId ? deviceData.productId : null,
                    usbSerialNumber: enabled && deviceData?.serialNumber ? deviceData.serialNumber : null,
                    usbDeviceName: enabled && deviceData?.productName ? deviceData.productName : null
                };
                break;
            default:
                return res.status(400).json({ error: "Invalid security layer" });
        }

        await prisma.user.update({
            where: { publicKey: walletPublicKey },
            data: updateData
        });

        console.log(`[SECURITY] Updated ${layer} for ${walletPublicKey}: enabled=${enabled}`);
        res.json({ success: true, layer, enabled });
    } catch (e) {
        console.error("DB Error:", e);
        res.status(500).json({ error: "Database error" });
    }
});

// ==========================================
// 2FA Mobile Session Endpoints
// ==========================================

// In-memory session store (use Redis in production)
const mobileSessions: Map<string, {
    publicKey: string
    mode: 'setup' | 'verify'
    expectedBssid?: string
    status: 'pending' | 'verified' | 'failed'
    device?: {
        userAgent: string
        bssid?: string
        ssid?: string
    }
    expiresAt: number
}> = new Map();

// Clean up expired sessions every minute
setInterval(() => {
    const now = Date.now();
    for (const [sessionId, session] of mobileSessions.entries()) {
        if (session.expiresAt < now) {
            mobileSessions.delete(sessionId);
        }
    }
}, 60000);

// POST /mobile/session - Create a new mobile verification session
app.post('/mobile/session', (req, res) => {
    const { sessionId, publicKey, mode, expectedBssid, expiresAt } = req.body;
    
    if (!sessionId || !publicKey) {
        return res.status(400).json({ error: "Missing sessionId or publicKey" });
    }
    
    mobileSessions.set(sessionId, {
        publicKey,
        mode: mode || 'setup',
        expectedBssid,
        status: 'pending',
        expiresAt: expiresAt || Date.now() + 120000
    });
    
    console.log(`[2FA Mobile] Created session ${sessionId} for ${publicKey}, mode: ${mode}`);
    res.json({ success: true, sessionId });
});

// GET /mobile/status/:sessionId - Check session status (polled by extension)
app.get('/mobile/status/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const session = mobileSessions.get(sessionId);
    
    if (!session) {
        return res.json({ status: 'expired' });
    }
    
    if (session.expiresAt < Date.now()) {
        mobileSessions.delete(sessionId);
        return res.json({ status: 'expired' });
    }
    
    res.json({
        status: session.status,
        device: session.device
    });
});

// GET /mobile/verify/:sessionId - Page that phone opens when scanning QR
app.get('/mobile/verify/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const session = mobileSessions.get(sessionId);
    
    if (!session || session.expiresAt < Date.now()) {
        return res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
                <title>ARGUS</title>
                <link rel="preconnect" href="https://fonts.googleapis.com">
                <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
                <style>
                    * { margin: 0; padding: 0; box-sizing: border-box; }
                    body { 
                        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                        background: #08080a;
                        color: white;
                        min-height: 100vh;
                        min-height: 100dvh;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        padding: 24px;
                        overflow: hidden;
                    }
                    body::before {
                        content: '';
                        position: fixed;
                        top: -50%;
                        left: -50%;
                        width: 200%;
                        height: 200%;
                        background: radial-gradient(circle at 30% 20%, rgba(168, 85, 247, 0.08) 0%, transparent 50%),
                                    radial-gradient(circle at 70% 80%, rgba(99, 102, 241, 0.06) 0%, transparent 50%);
                        pointer-events: none;
                    }
                    .container {
                        text-align: center;
                        max-width: 340px;
                        width: 100%;
                        position: relative;
                        z-index: 1;
                    }
                    .icon-wrapper {
                        width: 72px;
                        height: 72px;
                        margin: 0 auto 24px;
                        position: relative;
                    }
                    .icon-bg {
                        position: absolute;
                        inset: 0;
                        background: linear-gradient(135deg, rgba(239, 68, 68, 0.15), rgba(239, 68, 68, 0.05));
                        border-radius: 20px;
                        border: 1px solid rgba(239, 68, 68, 0.2);
                    }
                    .icon-wrapper svg {
                        position: relative;
                        z-index: 1;
                        width: 100%;
                        height: 100%;
                        padding: 18px;
                    }
                    h1 {
                        font-size: 22px;
                        font-weight: 600;
                        margin-bottom: 10px;
                        color: #ef4444;
                        letter-spacing: -0.02em;
                    }
                    p {
                        font-size: 14px;
                        color: rgba(255, 255, 255, 0.5);
                        line-height: 1.6;
                    }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="icon-wrapper">
                        <div class="icon-bg"></div>
                        <svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1.5">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 8v4M12 16h.01"/>
                        </svg>
                    </div>
                    <h1>Session Expired</h1>
                    <p>This verification link has expired.<br>Please scan the QR code again.</p>
                </div>
            </body>
            </html>
        `);
    }
    
    // Serve the elegant verification page with REAL COBE globe
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
            <title>ARGUS - ${session.mode === 'setup' ? 'Register Device' : 'Verify'}</title>
            <link rel="preconnect" href="https://fonts.googleapis.com">
            <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
            <script src="https://unpkg.com/cobe@0.6.3/dist/cobe.umd.js"></script>
            <style>
                * { margin: 0; padding: 0; box-sizing: border-box; }
                
                body { 
                    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
                    background: #08080a;
                    color: white;
                    min-height: 100vh;
                    min-height: 100dvh;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 24px;
                    overflow: hidden;
                    position: relative;
                }
                
                /* Globe Canvas Container */
                .globe-container {
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    width: 100vw;
                    height: 100vw;
                    max-width: 500px;
                    max-height: 500px;
                    z-index: 0;
                    pointer-events: none;
                }
                
                #globe-canvas {
                    width: 100%;
                    height: 100%;
                    opacity: 0;
                    transition: opacity 0.8s ease;
                }
                
                #globe-canvas.loaded {
                    opacity: 1;
                }
                
                /* Glow effect behind globe */
                .globe-glow {
                    position: absolute;
                    inset: -15%;
                    border-radius: 50%;
                    background: radial-gradient(circle, 
                        rgba(16, 185, 129, 0.12) 0%,
                        rgba(16, 185, 129, 0.05) 40%,
                        transparent 65%);
                    pointer-events: none;
                    animation: glowPulse 4s ease-in-out infinite;
                }
                
                @keyframes glowPulse {
                    0%, 100% { opacity: 0.6; transform: scale(1); }
                    50% { opacity: 1; transform: scale(1.03); }
                }
                
                /* Bottom gradient fade - now radial from center */
                .fade-overlay {
                    position: fixed;
                    inset: 0;
                    background: radial-gradient(circle at 50% 50%, 
                        transparent 0%,
                        transparent 15%,
                        rgba(8, 8, 10, 0.4) 30%,
                        rgba(8, 8, 10, 0.85) 50%,
                        #08080a 70%);
                    pointer-events: none;
                    z-index: 1;
                }
                
                .container {
                    text-align: center;
                    max-width: 320px;
                    width: 100%;
                    position: relative;
                    z-index: 10;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }
                
                .logo {
                    width: 56px;
                    height: 56px;
                    margin-bottom: 16px;
                    border-radius: 12px;
                    object-fit: contain;
                }
                
                .brand {
                    font-size: 11px;
                    font-weight: 600;
                    letter-spacing: 0.15em;
                    color: rgba(16, 185, 129, 0.7);
                    margin-bottom: 12px;
                    text-transform: uppercase;
                }
                
                h1 {
                    font-size: 26px;
                    font-weight: 700;
                    margin-bottom: 8px;
                    color: #fff;
                    letter-spacing: -0.02em;
                }
                
                .subtitle {
                    font-size: 14px;
                    color: rgba(255, 255, 255, 0.45);
                    line-height: 1.5;
                    margin-bottom: 28px;
                }
                
                .btn {
                    width: 100%;
                    padding: 16px 24px;
                    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                    border: none;
                    border-radius: 14px;
                    color: white;
                    font-family: inherit;
                    font-size: 15px;
                    font-weight: 600;
                    cursor: pointer;
                    position: relative;
                    overflow: hidden;
                    transition: all 0.2s ease;
                    box-shadow: 0 6px 24px rgba(16, 185, 129, 0.35),
                                inset 0 1px 0 rgba(255, 255, 255, 0.15);
                    -webkit-tap-highlight-color: transparent;
                }
                
                .btn::before {
                    content: '';
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(135deg, rgba(255,255,255,0.12) 0%, transparent 50%);
                    pointer-events: none;
                }
                
                .btn:active {
                    transform: scale(0.98);
                    box-shadow: 0 3px 12px rgba(16, 185, 129, 0.25);
                }
                
                .btn:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                    transform: none;
                }
                
                .btn-content {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                }
                
                .status {
                    margin-top: 14px;
                    padding: 12px 16px;
                    background: rgba(16, 185, 129, 0.08);
                    border: 1px solid rgba(16, 185, 129, 0.15);
                    border-radius: 10px;
                    font-size: 13px;
                    color: rgba(16, 185, 129, 0.9);
                    display: none;
                }
                
                .status.show { display: block; }
                
                .status.error {
                    background: rgba(239, 68, 68, 0.08);
                    border-color: rgba(239, 68, 68, 0.15);
                    color: #ef4444;
                }
                
                .spinner {
                    width: 16px;
                    height: 16px;
                    border: 2px solid rgba(255, 255, 255, 0.3);
                    border-top-color: white;
                    border-radius: 50%;
                    animation: spin 0.7s linear infinite;
                }
                
                @keyframes spin {
                    to { transform: rotate(360deg); }
                }
                
                .footer {
                    margin-top: 20px;
                    font-size: 11px;
                    color: rgba(255, 255, 255, 0.2);
                }
            </style>
        </head>
        <body>
            <!-- Real COBE Globe -->
            <div class="globe-container">
                <div class="globe-glow"></div>
                <canvas id="globe-canvas"></canvas>
            </div>
            
            <div class="fade-overlay"></div>
            
            <div class="container">
                <!-- ARGUS Logo -->
                <img class="logo" src="https://brown-traditional-sheep-998.mypinata.cloud/ipfs/bafybeig5u6fttg63dicccooqvz4ttwi2xkxi3z5sbjzosh7tgenatsyrii" alt="ARGUS" />
                
                <div class="brand">ARGUS</div>
                
                <h1>${session.mode === 'setup' ? 'Register Device' : 'Verify Transaction'}</h1>
                <p class="subtitle">${session.mode === 'setup' 
                    ? 'Link this device to your wallet for location-based security.' 
                    : 'Confirm you are on your trusted network.'}</p>
                
                <button class="btn" id="verifyBtn" onclick="verify()">
                    <span class="btn-content" id="btnContent">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                        </svg>
                        ${session.mode === 'setup' ? 'Register Device' : 'Verify Now'}
                    </span>
                </button>
                
                <div class="status" id="status"></div>
                
                <div class="footer">Secured by ARGUS Foundation</div>
            </div>
            
            <script>
                // Initialize COBE Globe - EXACT same config as extension
                // COBE UMD exposes createGlobe on window.COBE
                (function() {
                    var canvas = document.getElementById('globe-canvas');
                    if (!canvas || typeof COBE === 'undefined') {
                        console.error('COBE not loaded or canvas not found');
                        return;
                    }
                    
                    var phi = 0;
                    var width = canvas.offsetWidth * 2;
                    var height = canvas.offsetWidth * 2;
                    
                    var globe = COBE.createGlobe(canvas, {
                        devicePixelRatio: 2,
                        width: canvas.offsetWidth * 2,
                        height: canvas.offsetWidth * 2,
                        phi: 0,
                        theta: 0.3,
                        dark: 1,
                        diffuse: 0.4,
                        mapSamples: 16000,
                        mapBrightness: 6,
                        baseColor: [0.07, 0.07, 0.09],
                        markerColor: [0.063, 0.725, 0.506], // #10b981 green
                        glowColor: [0.1, 0.1, 0.12],
                        markers: [
                            { location: [14.5995, 120.9842], size: 0.03 },
                            { location: [19.076, 72.8777], size: 0.1 },
                            { location: [23.8103, 90.4125], size: 0.05 },
                            { location: [30.0444, 31.2357], size: 0.07 },
                            { location: [39.9042, 116.4074], size: 0.08 },
                            { location: [-23.5505, -46.6333], size: 0.1 },
                            { location: [19.4326, -99.1332], size: 0.1 },
                            { location: [40.7128, -74.006], size: 0.1 },
                            { location: [34.6937, 135.5022], size: 0.05 },
                            { location: [41.0082, 28.9784], size: 0.06 },
                            { location: [51.5074, -0.1278], size: 0.08 },
                            { location: [48.8566, 2.3522], size: 0.07 },
                            { location: [35.6762, 139.6503], size: 0.08 },
                            { location: [-33.8688, 151.2093], size: 0.06 },
                            { location: [55.7558, 37.6173], size: 0.07 }
                        ],
                        onRender: function(state) {
                            state.phi = phi;
                            phi += 0.005;
                        }
                    });
                    
                    // Fade in after load
                    setTimeout(function() {
                        canvas.classList.add('loaded');
                    }, 100);
                    
                    // Handle resize
                    window.addEventListener('resize', function() {
                        var size = canvas.offsetWidth * 2;
                        globe.resize(size, size);
                    });
                })();
                
                var sessionId = '${sessionId}';
                var mode = '${session.mode}';
                var expectedBssid = '${session.expectedBssid || ""}';
                
                async function verify() {
                    var btn = document.getElementById('verifyBtn');
                    var btnContent = document.getElementById('btnContent');
                    var status = document.getElementById('status');
                    
                    btn.disabled = true;
                    btnContent.innerHTML = '<div class="spinner"></div> Verifying...';
                    status.className = 'status show';
                    status.textContent = 'Collecting device information...';
                    
                    try {
                        const deviceInfo = {
                            userAgent: navigator.userAgent,
                            platform: navigator.platform,
                            language: navigator.language,
                            bssid: null,
                            ssid: null
                        };
                        
                        const networkFingerprint = await generateNetworkFingerprint();
                        deviceInfo.bssid = networkFingerprint.bssid;
                        deviceInfo.ssid = networkFingerprint.ssid;
                        
                        status.textContent = 'Securing connection...';
                        
                        const response = await fetch('/mobile/confirm/${sessionId}', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(deviceInfo)
                        });
                        
                        const result = await response.json();
                        
                        if (result.success) {
                            btn.className = 'btn';
                            btnContent.innerHTML = 'Verified!';
                            status.className = 'status show';
                            status.textContent = mode === 'setup' 
                                ? 'Device registered successfully! You can close this page.'
                                : 'Verification complete! You can close this page.';
                        } else {
                            throw new Error(result.error || 'Verification failed');
                        }
                    } catch (e) {
                        btn.disabled = false;
                        btnContent.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> Try Again';
                        status.className = 'status show error';
                        status.textContent = e.message;
                    }
                }
                
                async function generateNetworkFingerprint() {
                    let fingerprint = '';
                    
                    try {
                        const pc = new RTCPeerConnection({ iceServers: [] });
                        pc.createDataChannel('');
                        const offer = await pc.createOffer();
                        await pc.setLocalDescription(offer);
                        
                        await new Promise(resolve => {
                            pc.onicecandidate = e => { if (!e.candidate) resolve(); };
                            setTimeout(resolve, 1000);
                        });
                        
                        const sdp = pc.localDescription?.sdp || '';
                        const ipRegex = /([0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,3})/;
                        const ipMatch = sdp.match(ipRegex);
                        if (ipMatch) fingerprint = ipMatch[1];
                        pc.close();
                    } catch (e) {
                        console.log('WebRTC failed:', e);
                    }
                    
                    const hash = await crypto.subtle.digest('SHA-256', 
                        new TextEncoder().encode(fingerprint + navigator.userAgent + screen.width + screen.height)
                    );
                    const hashArray = Array.from(new Uint8Array(hash));
                    const bssidVal = hashArray.slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join(':');
                    
                    return {
                        bssid: bssidVal.toUpperCase(),
                        ssid: fingerprint ? 'Home Network' : 'Mobile Network'
                    };
                }
            </script>
        </body>
        </html>
    `);
});

// POST /mobile/confirm/:sessionId - Called by the phone page to confirm verification
app.post('/mobile/confirm/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const { userAgent, bssid, ssid, platform, language } = req.body;
    
    const session = mobileSessions.get(sessionId);
    
    if (!session) {
        return res.json({ success: false, error: 'Session expired' });
    }
    
    if (session.expiresAt < Date.now()) {
        mobileSessions.delete(sessionId);
        return res.json({ success: false, error: 'Session expired' });
    }
    
    // For verify mode, check if BSSID matches
    if (session.mode === 'verify' && session.expectedBssid) {
        if (bssid !== session.expectedBssid) {
            session.status = 'failed';
            session.device = { userAgent, bssid, ssid };
            return res.json({ 
                success: false, 
                error: 'Network mismatch. You must be on your registered WiFi network.' 
            });
        }
    }
    
    // Mark as verified
    session.status = 'verified';
    session.device = { userAgent, bssid, ssid };
    
    console.log(`[2FA Mobile] Session ${sessionId} verified. BSSID: ${bssid}, SSID: ${ssid}`);
    res.json({ success: true });
});

// POST /mobile/cancel/:sessionId - Cancel a session
app.post('/mobile/cancel/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    mobileSessions.delete(sessionId);
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`GeoVault API running on port ${PORT}`);
});
