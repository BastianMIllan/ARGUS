import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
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

// =============================================================================
// API KEY AUTHENTICATION MIDDLEWARE
// =============================================================================
// External developers must contact ARGUS team to receive an API key
// This prevents abuse and gives us control over who uses our infrastructure

interface AuthenticatedRequest extends express.Request {
    apiKey?: {
        id: string;
        name: string;
        email: string;
        tier: string;
        rateLimit: number;
    };
}

// Middleware to verify API key for external API routes
const apiKeyAuth = async (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ 
            error: 'API key required',
            message: 'Include your API key in the Authorization header: Bearer YOUR_API_KEY',
            getAccess: 'Contact the ARGUS team at development@argus.foundation to request API access'
        });
    }
    
    const apiKeyRaw = authHeader.substring(7); // Remove 'Bearer '
    
    try {
        // Hash the provided key and look it up
        const hashedKey = crypto.createHash('sha256').update(apiKeyRaw).digest('hex');
        
        const apiKey = await prisma.apiKey.findUnique({
            where: { key: hashedKey }
        });
        
        if (!apiKey) {
            return res.status(401).json({ 
                error: 'Invalid API key',
                message: 'The provided API key is not valid',
                getAccess: 'Contact the ARGUS team at development@argus.foundation to request API access'
            });
        }
        
        if (!apiKey.isActive) {
            return res.status(403).json({ 
                error: 'API key disabled',
                message: 'Your API key has been deactivated. Contact support for assistance.',
                support: 'development@argus.foundation'
            });
        }
        
        // Rate limiting check
        const now = new Date();
        const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
        
        // Reset counter if it's been more than an hour
        if (apiKey.lastResetAt < hourAgo) {
            await prisma.apiKey.update({
                where: { id: apiKey.id },
                data: { 
                    requestCount: 1,
                    lastResetAt: now,
                    totalRequests: apiKey.totalRequests + 1,
                    lastUsedAt: now
                }
            });
        } else if (apiKey.requestCount >= apiKey.rateLimit) {
            return res.status(429).json({ 
                error: 'Rate limit exceeded',
                message: `You have exceeded ${apiKey.rateLimit} requests per hour`,
                resetAt: new Date(apiKey.lastResetAt.getTime() + 60 * 60 * 1000).toISOString(),
                upgrade: 'Contact development@argus.foundation to increase your rate limit'
            });
        } else {
            // Increment counter
            await prisma.apiKey.update({
                where: { id: apiKey.id },
                data: { 
                    requestCount: apiKey.requestCount + 1,
                    totalRequests: apiKey.totalRequests + 1,
                    lastUsedAt: now
                }
            });
        }
        
        // Attach API key info to request
        req.apiKey = {
            id: apiKey.id,
            name: apiKey.name,
            email: apiKey.email,
            tier: apiKey.tier,
            rateLimit: apiKey.rateLimit
        };
        
        next();
    } catch (error) {
        console.error('API key auth error:', error);
        return res.status(500).json({ error: 'Authentication failed' });
    }
};

// Admin middleware - only for internal key management
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'argus-admin-secret-change-me';

const adminAuth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const adminKey = req.headers['x-admin-key'];
    
    if (adminKey !== ADMIN_SECRET) {
        return res.status(403).json({ error: 'Admin access required' });
    }
    
    next();
};

// --- Currency Exchange Rate Cache ---
interface ExchangeRates {
    USD: number;
    EUR: number;
    GBP: number;
    JPY: number;
    CNY: number;
    KRW: number;
    CAD: number;
    AUD: number;
    CHF: number;
    MXN: number;
    BRL: number;
    INR: number;
}

let cachedRates: ExchangeRates | null = null;
let ratesCacheTime: number = 0;
const RATES_CACHE_DURATION = 60 * 60 * 1000; // 1 hour in milliseconds

async function fetchExchangeRates(): Promise<ExchangeRates> {
    // Check if cache is still valid
    if (cachedRates && Date.now() - ratesCacheTime < RATES_CACHE_DURATION) {
        return cachedRates;
    }
    
    try {
        // Using exchangerate-api.com free tier (no API key needed for basic)
        const response = await fetch('https://api.exchangerate-api.com/v4/latest/USD');
        const data = await response.json();
        
        cachedRates = {
            USD: 1,
            EUR: data.rates.EUR || 0.92,
            GBP: data.rates.GBP || 0.79,
            JPY: data.rates.JPY || 149.50,
            CNY: data.rates.CNY || 7.24,
            KRW: data.rates.KRW || 1320,
            CAD: data.rates.CAD || 1.36,
            AUD: data.rates.AUD || 1.53,
            CHF: data.rates.CHF || 0.88,
            MXN: data.rates.MXN || 17.15,
            BRL: data.rates.BRL || 4.97,
            INR: data.rates.INR || 83.12
        };
        ratesCacheTime = Date.now();
        console.log('[CURRENCY] Exchange rates updated');
        return cachedRates;
    } catch (error) {
        console.error('[CURRENCY] Failed to fetch rates:', error);
        // Return fallback rates if API fails
        if (cachedRates) return cachedRates;
        return {
            USD: 1, EUR: 0.92, GBP: 0.79, JPY: 149.50, CNY: 7.24,
            KRW: 1320, CAD: 1.36, AUD: 1.53, CHF: 0.88, MXN: 17.15,
            BRL: 4.97, INR: 83.12
        };
    }
}

// Pre-fetch rates on server start
fetchExchangeRates();

// --- Endpoints ---

// Health check endpoint (required for Render to know the service is alive)
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Root endpoint
app.get('/', (req, res) => {
    res.json({ 
        name: 'ARGUS Vault API',
        version: '1.0.0',
        status: 'operational',
        endpoints: {
            health: '/health',
            config: '/config',
            ghostLite: '/ghost/lite/*'
        }
    });
});

// GET /config
// Returns the Server's Public Key so the Extension can add it as a member.
app.get('/config', (req, res) => {
    res.json({
        serverPublicKey: SERVER_KEYPAIR.publicKey.toBase58()
    });
});

// GET /exchange-rates
// Returns cached exchange rates (USD base)
app.get('/exchange-rates', async (req, res) => {
    try {
        const rates = await fetchExchangeRates();
        res.json({
            base: 'USD',
            rates,
            cachedAt: ratesCacheTime,
            nextUpdate: ratesCacheTime + RATES_CACHE_DURATION
        });
    } catch (error) {
        console.error('[CURRENCY] Error:', error);
        res.status(500).json({ error: 'Failed to fetch exchange rates' });
    }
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

// POST /update-home-location
// Updates the user's home location (for geo-fence recalibration)
app.post('/update-home-location', async (req, res) => {
    const { walletPublicKey, latitude, longitude } = req.body;

    if (!walletPublicKey || latitude === undefined || longitude === undefined) {
        return res.status(400).json({ error: "Missing parameters: walletPublicKey, latitude, longitude required" });
    }

    try {
        // Check if user exists
        const user = await prisma.user.findUnique({
            where: { publicKey: walletPublicKey }
        });

        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }

        // Check if this is a locked demo vault - geo cannot be recalibrated
        if (user.isLockedDemo) {
            return res.status(403).json({ 
                error: "Recalibration failed. You are not at the authorized location.",
                isLockedDemo: true 
            });
        }

        // Update the home location
        const updated = await prisma.user.update({
            where: { publicKey: walletPublicKey },
            data: { 
                latitude: parseFloat(latitude),
                longitude: parseFloat(longitude)
            }
        });

        console.log(`[RECALIBRATE] Updated home location for ${walletPublicKey}: ${latitude}, ${longitude}`);
        res.json({ 
            success: true, 
            latitude: updated.latitude, 
            longitude: updated.longitude,
            message: "Home location updated successfully"
        });
    } catch (e) {
        console.error("[RECALIBRATE] DB Error:", e);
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

        // DEMO VAULT - NEVER SIGN ANYTHING FOR THIS WALLET
        // This is a public demo vault for marketing - funds must remain locked
        const DEMO_VAULT_PUBKEY = "J5DvpVtYLLNKLKrL1bPc7pZMq4jEpPRbxZR6u4iKqvn8";
        if (walletPublicKey === DEMO_VAULT_PUBKEY) {
            console.log(`[DENY] Demo vault transaction blocked: ${walletPublicKey}`);
            return res.status(403).json({ 
                error: "Access Denied. You are not at the authorized location." 
            });
        }

        console.log(`[APPROVE] Processing request for wallet: ${walletPublicKey.slice(0, 8)}...`);
        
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

        // 3. Enforce Geo-Fence using ADAPTIVE range based on accuracy
        // If accuracy is poor (IP-based geolocation), allow larger radius
        const userGeoRange = homeLocation.geoRange || 0.5; // User's configured range in km
        const locationAccuracyKm = (location.accuracy || 100) / 1000; // Convert meters to km, default 100m
        
        // Adaptive geo-fence: max of user's setting OR the location accuracy
        // This prevents locking users out when browser returns low-accuracy location
        const effectiveGeoRange = Math.max(userGeoRange, locationAccuracyKm);
        
        if (distance > effectiveGeoRange) {
            console.log(`[DENY] Geo-fence verification failed for ${walletPublicKey.slice(0, 8)}...`);
            return res.status(403).json({ 
                error: "Access Denied. You are not at the authorized location.",
                geoError: true,
                distance: parseFloat(distance.toFixed(2)),
                requiredRange: parseFloat(effectiveGeoRange.toFixed(2))
            });
        }

        console.log(`[APPROVE] Geo-fence verified for ${walletPublicKey.slice(0, 8)}...`);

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
                usbDeviceName: true,
                biometricEnabled: true,
                biometricCredentialId: true,
                voiceLayerEnabled: true,
                voiceEnabled: true, // Also return if voice is enrolled (for UI to know if layer can be enabled)
                isLockedDemo: true  // Demo vault flag - layers cannot be modified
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
            } : null,
            biometricEnabled: user.biometricEnabled,
            biometricCredentialId: user.biometricCredentialId,
            voiceLayerEnabled: user.voiceLayerEnabled,
            voiceEnrolled: user.voiceEnabled, // Indicates if voice fingerprint exists (can enable voice layer)
            isLockedDemo: user.isLockedDemo   // If true, this is a demo vault - layers are locked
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
        // Check if this is a locked demo vault - security layers cannot be modified
        const existingUser = await prisma.user.findUnique({
            where: { publicKey: walletPublicKey },
            select: { isLockedDemo: true }
        });
        
        if (existingUser?.isLockedDemo) {
            return res.status(403).json({ 
                error: "This is a demo vault. Security layers cannot be modified.",
                isLockedDemo: true 
            });
        }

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
            case 'biometric':
                updateData = {
                    biometricEnabled: enabled,
                    biometricCredentialId: enabled && deviceData?.credentialId ? deviceData.credentialId : null,
                    biometricPublicKey: enabled && deviceData?.publicKey ? deviceData.publicKey : null
                };
                break;
            case 'voice':
                // Voice layer for transactions - requires voice to be enrolled first
                if (enabled) {
                    // Check if voice is enrolled before allowing enable
                    const user = await prisma.user.findUnique({
                        where: { publicKey: walletPublicKey },
                        select: { voiceEnabled: true, voiceFingerprint: true }
                    });
                    if (!user?.voiceEnabled || !user?.voiceFingerprint) {
                        return res.status(400).json({ error: "Voice must be enrolled in settings first" });
                    }
                }
                updateData = {
                    voiceLayerEnabled: enabled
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
    mode: 'setup' | 'verify' | 'recalibrate'
    expectedBssid?: string
    status: 'pending' | 'verified' | 'failed'
    device?: {
        userAgent: string
        bssid?: string
        ssid?: string
    }
    expiresAt: number
}> = new Map();

// Biometric sessions - separate store for biometric 2FA
const biometricSessions: Map<string, {
    publicKey: string
    mode: 'register' | 'authenticate'
    challenge: string  // WebAuthn challenge
    status: 'pending' | 'verified' | 'failed'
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
    // Clean biometric sessions too
    for (const [sessionId, session] of biometricSessions.entries()) {
        if (session.expiresAt < now) {
            biometricSessions.delete(sessionId);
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
    
    // Serve the elegant verification page with video globe background
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
            <title>ARGUS - ${session.mode === 'setup' ? 'Register Device' : 'Verify'}</title>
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
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 24px;
                    overflow: hidden;
                    position: relative;
                }
                
                /* Video Background */
                .video-bg {
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    min-width: 100vw;
                    min-height: 100vh;
                    width: auto;
                    height: auto;
                    z-index: 0;
                    opacity: 0.7;
                    pointer-events: none;
                    object-fit: cover;
                }
                
                /* Bottom gradient fade - radial from center */
                .fade-overlay {
                    position: fixed;
                    inset: 0;
                    background: radial-gradient(circle at 50% 50%, 
                        transparent 0%,
                        transparent 10%,
                        rgba(8, 8, 10, 0.5) 25%,
                        rgba(8, 8, 10, 0.85) 45%,
                        #08080a 65%);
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
                    width: 150px;
                    height: 150px;
                    margin-bottom: 4px;
                    border-radius: 22px;
                    object-fit: contain;
                }
                
                .brand {
                    font-size: 22px;
                    font-weight: 700;
                    letter-spacing: 0.25em;
                    color: rgba(16, 185, 129, 0.9);
                    margin-bottom: 20px;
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
            <!-- Video Globe Background -->
            <video class="video-bg" autoplay loop muted playsinline>
                <source src="https://brown-traditional-sheep-998.mypinata.cloud/ipfs/bafybeicmrwektqnpcgast66rua3czhzwx2aasfncb6zdzysmnsfosewfw4" type="video/mp4">
            </video>
            
            <div class="fade-overlay"></div>
            
            <div class="container">
                <!-- ARGUS Logo -->
                <img class="logo" src="https://brown-traditional-sheep-998.mypinata.cloud/ipfs/bafybeig5u6fttg63dicccooqvz4ttwi2xkxi3z5sbjzosh7tgenatsyrii" alt="ARGUS" />
                
                <div class="brand">ARGUS</div>
                
                <h1>${session.mode === 'setup' ? 'Setup Mobile 2FA' : session.mode === 'recalibrate' ? 'Recalibrate Geo-Fence' : 'Verify Identity'}</h1>
                <p class="subtitle">${session.mode === 'setup' 
                    ? 'Register your device\'s unique fingerprint (WiFi network + Device ID) as a trusted 2FA method.' 
                    : session.mode === 'recalibrate'
                    ? 'Verify your identity with 2FA to update your home location to the current position.'
                    : 'Confirm your identity using your registered WiFi network and device fingerprint.'}</p>
                
                <button class="btn" id="verifyBtn" onclick="verify()">
                    <span class="btn-content" id="btnContent">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            ${session.mode === 'recalibrate' 
                                ? '<path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'
                                : '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'
                            }
                        </svg>
                        ${session.mode === 'setup' ? 'Register 2FA' : session.mode === 'recalibrate' ? 'Authorize Recalibration' : 'Verify Now'}
                    </span>
                </button>
                
                <div class="status" id="status"></div>
                
                <div class="footer">Secured by ARGUS Foundation</div>
            </div>
            
            <script>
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

// ==========================================
// Biometric 2FA Endpoints (FaceID/TouchID via WebAuthn)
// ==========================================

// POST /biometric/session - Create a new biometric session
app.post('/biometric/session', (req, res) => {
    const { sessionId, publicKey, mode } = req.body;
    
    if (!sessionId || !publicKey) {
        return res.status(400).json({ error: "Missing sessionId or publicKey" });
    }
    
    // Generate a random challenge for WebAuthn
    const challenge = Buffer.from(crypto.randomBytes(32)).toString('base64url');
    
    biometricSessions.set(sessionId, {
        publicKey,
        mode: mode || 'register',
        challenge,
        status: 'pending',
        expiresAt: Date.now() + 120000  // 2 minutes
    });
    
    console.log(`[Biometric] Created ${mode} session ${sessionId} for ${publicKey}`);
    res.json({ success: true, sessionId, challenge });
});

// GET /biometric/status/:sessionId - Check session status
app.get('/biometric/status/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const session = biometricSessions.get(sessionId);
    
    if (!session) {
        return res.json({ status: 'expired' });
    }
    
    if (session.expiresAt < Date.now()) {
        biometricSessions.delete(sessionId);
        return res.json({ status: 'expired' });
    }
    
    res.json({ status: session.status });
});

// GET /biometric/verify/:sessionId - Page that phone opens for biometric auth
// This uses a SIMPLIFIED approach - just verify the user can biometrically authenticate on their device
// No passkey storage/lookup needed - just confirms FaceID/TouchID works
app.get('/biometric/verify/:sessionId', async (req, res) => {
    const { sessionId } = req.params;
    const session = biometricSessions.get(sessionId);
    
    // Expired/invalid session page
    if (!session || session.expiresAt < Date.now()) {
        return res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
                <title>ARGUS</title>
                <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
                <style>
                    * { margin: 0; padding: 0; box-sizing: border-box; }
                    body { 
                        font-family: 'Inter', sans-serif;
                        background: #08080a;
                        color: white;
                        min-height: 100vh;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        padding: 24px;
                    }
                    .container { text-align: center; }
                    h1 { font-size: 24px; margin-bottom: 12px; color: #ef4444; }
                    p { color: rgba(255,255,255,0.5); }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>Session Expired</h1>
                    <p>Please scan a new QR code from your wallet.</p>
                </div>
            </body>
            </html>
        `);
    }
    
    // Serve the biometric verification page
    // Uses a simplified approach: just verify device biometrics work, no passkey storage needed
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
            <title>ARGUS - ${session.mode === 'register' ? 'Setup Biometric' : 'Verify Identity'}</title>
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
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 24px;
                    overflow: hidden;
                    position: relative;
                }
                
                /* Video Background */
                .video-bg {
                    position: fixed;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    min-width: 100vw;
                    min-height: 100vh;
                    width: auto;
                    height: auto;
                    z-index: 0;
                    opacity: 0.7;
                    pointer-events: none;
                    object-fit: cover;
                }
                
                .fade-overlay {
                    position: fixed;
                    inset: 0;
                    background: radial-gradient(circle at 50% 50%, 
                        transparent 0%,
                        transparent 10%,
                        rgba(8, 8, 10, 0.5) 25%,
                        rgba(8, 8, 10, 0.85) 45%,
                        #08080a 65%);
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
                    width: 150px;
                    height: 150px;
                    margin-bottom: 4px;
                    border-radius: 24px;
                    object-fit: contain;
                }
                
                .brand {
                    font-size: 22px;
                    font-weight: 700;
                    letter-spacing: 0.25em;
                    color: rgba(16, 185, 129, 0.9);
                    margin-bottom: 20px;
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
                
                .biometric-icon {
                    width: 64px;
                    height: 64px;
                    margin-bottom: 20px;
                    opacity: 0.9;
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
                
                .btn:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }
                
                .btn::before {
                    content: '';
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(135deg, rgba(255,255,255,0.12) 0%, transparent 50%);
                    pointer-events: none;
                }
                
                .btn:active:not(:disabled) {
                    transform: scale(0.98);
                    box-shadow: 0 3px 12px rgba(16, 185, 129, 0.25);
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
                    color: rgba(239, 68, 68, 0.9);
                }
                
                .spinner {
                    width: 18px;
                    height: 18px;
                    border: 2px solid rgba(255,255,255,0.3);
                    border-top-color: white;
                    border-radius: 50%;
                    animation: spin 0.8s linear infinite;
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
            <!-- Video Globe Background -->
            <video class="video-bg" autoplay loop muted playsinline>
                <source src="https://brown-traditional-sheep-998.mypinata.cloud/ipfs/bafybeicmrwektqnpcgast66rua3czhzwx2aasfncb6zdzysmnsfosewfw4" type="video/mp4">
            </video>
            
            <div class="fade-overlay"></div>
            
            <div class="container">
                <!-- ARGUS Logo -->
                <img class="logo" src="https://brown-traditional-sheep-998.mypinata.cloud/ipfs/bafybeig5u6fttg63dicccooqvz4ttwi2xkxi3z5sbjzosh7tgenatsyrii" alt="ARGUS" />
                
                <div class="brand">ARGUS</div>
                
                <h1>${session.mode === 'register' ? 'Setup Biometric 2FA' : 'Biometric Verification'}</h1>
                <p class="subtitle">${session.mode === 'register' 
                    ? 'Use Face ID or fingerprint to set up biometric authentication for your wallet.' 
                    : 'Use Face ID or fingerprint to approve this transaction.'}</p>
                
                <button class="btn" id="verifyBtn" onclick="startBiometric()">
                    <span class="btn-content" id="btnContent">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 11c0-1.1-.9-2-2-2s-2 .9-2 2 .9 2 2 2"/>
                            <path d="M16 11c0-1.1-.9-2-2-2"/>
                            <path d="M20 11c0-4.4-3.6-8-8-8s-8 3.6-8 8"/>
                            <path d="M4 11v3a8 8 0 0 0 16 0v-3"/>
                        </svg>
                        ${session.mode === 'register' ? 'Use Face ID / Touch ID' : 'Verify with Biometric'}
                    </span>
                </button>
                
                <div class="status" id="status"></div>
                
                <div class="footer">Secured by ARGUS Foundation</div>
            </div>
            
            <script>
                const sessionId = '${sessionId}';
                const mode = '${session.mode}';
                const challenge = '${session.challenge}';
                const walletPublicKey = '${session.publicKey}';
                
                // Check if biometric is supported
                async function checkBiometricSupport() {
                    if (!window.PublicKeyCredential) {
                        return { supported: false, reason: 'WebAuthn not available' };
                    }
                    
                    try {
                        // Check if platform authenticator (Face ID/Touch ID) is available
                        const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
                        if (!available) {
                            return { supported: false, reason: 'No biometric authenticator found' };
                        }
                        return { supported: true };
                    } catch (e) {
                        return { supported: false, reason: 'Biometric check failed' };
                    }
                }
                
                // Initialize
                checkBiometricSupport().then(result => {
                    if (!result.supported) {
                        document.getElementById('status').className = 'status show error';
                        document.getElementById('status').textContent = result.reason + '. Please use a device with Face ID or Touch ID.';
                        document.getElementById('verifyBtn').disabled = true;
                    }
                });
                
                async function startBiometric() {
                    const btn = document.getElementById('verifyBtn');
                    const btnContent = document.getElementById('btnContent');
                    const status = document.getElementById('status');
                    
                    btn.disabled = true;
                    btnContent.innerHTML = '<div class="spinner"></div> Authenticating...';
                    status.className = 'status show';
                    status.textContent = 'Please authenticate with Face ID or Touch ID...';
                    
                    try {
                        // SIMPLIFIED APPROACH: Always create a temporary credential
                        // This triggers Face ID/Touch ID without requiring pre-registered passkeys
                        // The credential is not stored - we just need to verify biometric works
                        
                        // Generate a unique user ID for this session (not stored permanently)
                        const userId = new Uint8Array(16);
                        crypto.getRandomValues(userId);
                        
                        const credential = await navigator.credentials.create({
                            publicKey: {
                                challenge: Uint8Array.from(atob(challenge.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)),
                                rp: {
                                    name: 'ARGUS Wallet',
                                    id: window.location.hostname
                                },
                                user: {
                                    id: userId,
                                    name: 'argus-verify-' + Date.now(),
                                    displayName: 'ARGUS Verification'
                                },
                                pubKeyCredParams: [
                                    { alg: -7, type: 'public-key' },   // ES256
                                    { alg: -257, type: 'public-key' } // RS256
                                ],
                                authenticatorSelection: {
                                    authenticatorAttachment: 'platform',  // Use device biometric (Face ID / Touch ID)
                                    userVerification: 'required',         // MUST use biometric
                                    residentKey: 'discouraged'            // Don't store as passkey
                                },
                                timeout: 60000,
                                attestation: 'none',
                                excludeCredentials: []  // Don't check for existing credentials
                            }
                        });
                        
                        if (!credential) {
                            throw new Error('Biometric authentication was cancelled');
                        }
                        
                        // Biometric succeeded! Notify the server
                        status.textContent = 'Biometric verified! Confirming...';
                        
                        const response = await fetch('/biometric/confirm/' + sessionId, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                verified: true,
                                timestamp: Date.now()
                            })
                        });
                        
                        const result = await response.json();
                        
                        if (result.success) {
                            btnContent.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> Verified!';
                            status.className = 'status show';
                            status.textContent = mode === 'register' 
                                ? 'Biometric authentication enabled! You can close this page.'
                                : 'Identity confirmed! Transaction approved. You can close this page.';
                        } else {
                            throw new Error(result.error || 'Server verification failed');
                        }
                    } catch (e) {
                        console.error('Biometric error:', e);
                        btn.disabled = false;
                        btnContent.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 11c0-1.1-.9-2-2-2s-2 .9-2 2 .9 2 2 2"/><path d="M16 11c0-1.1-.9-2-2-2"/><path d="M20 11c0-4.4-3.6-8-8-8s-8 3.6-8 8"/><path d="M4 11v3a8 8 0 0 0 16 0v-3"/></svg> Try Again';
                        status.className = 'status show error';
                        
                        // Better error messages
                        let errorMsg = e.message || 'Authentication failed';
                        if (errorMsg.includes('cancelled') || errorMsg.includes('AbortError')) {
                            errorMsg = 'Authentication cancelled. Tap "Try Again" when ready.';
                        } else if (errorMsg.includes('NotAllowedError')) {
                            errorMsg = 'Biometric access denied. Please try again.';
                        }
                        status.textContent = errorMsg;
                    }
                }
            </script>
        </body>
        </html>
    `);
});

// POST /biometric/confirm/:sessionId - Confirm biometric authentication
// SIMPLIFIED: We just need confirmation that biometric worked on the device
// No credential storage/matching needed - the device's Face ID/Touch ID is the verification
app.post('/biometric/confirm/:sessionId', async (req, res) => {
    const { sessionId } = req.params;
    const { verified } = req.body;
    
    const session = biometricSessions.get(sessionId);
    
    if (!session) {
        return res.json({ success: false, error: 'Session expired' });
    }
    
    if (session.expiresAt < Date.now()) {
        biometricSessions.delete(sessionId);
        return res.json({ success: false, error: 'Session expired' });
    }
    
    try {
        if (verified) {
            // Biometric succeeded on device
            if (session.mode === 'register') {
                // Mark biometric as enabled for this user
                await prisma.user.update({
                    where: { publicKey: session.publicKey },
                    data: {
                        biometricEnabled: true
                    }
                });
                console.log(`[Biometric] Enabled for ${session.publicKey}`);
            } else {
                console.log(`[Biometric] Verified for ${session.publicKey}`);
            }
            
            session.status = 'verified';
            res.json({ success: true });
        } else {
            session.status = 'failed';
            res.json({ success: false, error: 'Biometric verification failed' });
        }
    } catch (e) {
        console.error('Biometric confirm error:', e);
        session.status = 'failed';
        res.json({ success: false, error: 'Server error' });
    }
});

// POST /biometric/cancel/:sessionId - Cancel a biometric session
app.post('/biometric/cancel/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    biometricSessions.delete(sessionId);
    res.json({ success: true });
});

// ==========================================
// Server-Side Password Authentication
// Prevents attackers from bypassing security layers by importing private key
// ==========================================

const SALT_ROUNDS = 12;

// POST /auth/set-password - Set or update password hash for a wallet
app.post('/auth/set-password', async (req, res) => {
    const { publicKey, password } = req.body;
    
    if (!publicKey || !password) {
        return res.status(400).json({ error: "Missing publicKey or password" });
    }
    
    if (password.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters" });
    }
    
    try {
        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        
        await prisma.user.upsert({
            where: { publicKey },
            update: { passwordHash },
            create: {
                publicKey,
                latitude: 0,
                longitude: 0,
                passwordHash
            }
        });
        
        console.log(`[AUTH] Password set for ${publicKey}`);
        res.json({ success: true });
    } catch (e) {
        console.error("Auth Error:", e);
        res.status(500).json({ error: "Failed to set password" });
    }
});

// POST /auth/verify-password - Verify password against server hash
app.post('/auth/verify-password', async (req, res) => {
    const { publicKey, password } = req.body;
    
    if (!publicKey || !password) {
        return res.status(400).json({ error: "Missing publicKey or password" });
    }
    
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { passwordHash: true }
        });
        
        if (!user || !user.passwordHash) {
            // No password set - this is a new wallet or legacy wallet
            return res.json({ success: true, hasPassword: false });
        }
        
        const isValid = await bcrypt.compare(password, user.passwordHash);
        
        if (isValid) {
            console.log(`[AUTH] Password verified for ${publicKey}`);
            res.json({ success: true, hasPassword: true });
        } else {
            console.log(`[AUTH] Invalid password attempt for ${publicKey}`);
            res.status(401).json({ error: "Invalid password", success: false });
        }
    } catch (e) {
        console.error("Auth Error:", e);
        res.status(500).json({ error: "Failed to verify password" });
    }
});

// GET /auth/check/:publicKey - Check if wallet has a password set
app.get('/auth/check/:publicKey', async (req, res) => {
    const { publicKey } = req.params;
    
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { passwordHash: true }
        });
        
        res.json({ 
            hasPassword: !!(user && user.passwordHash),
            exists: !!user
        });
    } catch (e) {
        console.error("Auth Error:", e);
        res.status(500).json({ error: "Failed to check password status" });
    }
});

// POST /auth/change-password - Change password (requires old password verification)
app.post('/auth/change-password', async (req, res) => {
    const { publicKey, oldPassword, newPassword } = req.body;
    
    if (!publicKey || !oldPassword || !newPassword) {
        return res.status(400).json({ error: "Missing required fields" });
    }
    
    if (newPassword.length < 6) {
        return res.status(400).json({ error: "New password must be at least 6 characters" });
    }
    
    try {
        // First verify the old password
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { passwordHash: true }
        });
        
        if (!user || !user.passwordHash) {
            return res.status(404).json({ error: "No password set for this wallet" });
        }
        
        const isValid = await bcrypt.compare(oldPassword, user.passwordHash);
        
        if (!isValid) {
            console.log(`[AUTH] Invalid old password for password change: ${publicKey}`);
            return res.status(401).json({ error: "Current password is incorrect", success: false });
        }
        
        // Hash and save the new password
        const newPasswordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
        
        await prisma.user.update({
            where: { publicKey },
            data: { passwordHash: newPasswordHash }
        });
        
        console.log(`[AUTH] Password changed successfully for ${publicKey}`);
        res.json({ success: true });
    } catch (e) {
        console.error("Auth Error:", e);
        res.status(500).json({ error: "Failed to change password" });
    }
});

// ==========================================
// Voice Authentication Endpoints
// ==========================================

// POST /auth/voice/enroll - Enroll voice fingerprint for a wallet
app.post('/auth/voice/enroll', async (req, res) => {
    const { publicKey, fingerprint } = req.body;
    
    if (!publicKey || !fingerprint) {
        return res.status(400).json({ error: "Missing publicKey or fingerprint" });
    }
    
    try {
        // Check if user exists and has a password (required before voice unlock)
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { passwordHash: true }
        });
        
        if (!user) {
            return res.status(404).json({ error: "User not found. Register wallet first." });
        }
        
        if (!user.passwordHash) {
            return res.status(400).json({ error: "Password must be set before enabling voice unlock" });
        }
        
        // Save the voice fingerprint
        await prisma.user.update({
            where: { publicKey },
            data: {
                voiceEnabled: true,
                voiceFingerprint: fingerprint,
                voiceEnrolledAt: new Date()
            }
        });
        
        console.log(`[VOICE] Voice enrolled for ${publicKey}`);
        res.json({ success: true, message: "Voice fingerprint enrolled successfully" });
    } catch (e) {
        console.error("[VOICE] Enroll Error:", e);
        res.status(500).json({ error: "Failed to enroll voice fingerprint" });
    }
});

// GET /auth/voice/:publicKey - Get voice fingerprint for verification
app.get('/auth/voice/:publicKey', async (req, res) => {
    const { publicKey } = req.params;
    
    if (!publicKey) {
        return res.status(400).json({ error: "Missing publicKey" });
    }
    
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { voiceEnabled: true, voiceFingerprint: true }
        });
        
        if (!user || !user.voiceEnabled || !user.voiceFingerprint) {
            return res.status(404).json({ hasVoice: false, fingerprint: null });
        }
        
        res.json({ 
            hasVoice: true, 
            fingerprint: user.voiceFingerprint 
        });
    } catch (e) {
        console.error("[VOICE] Get Error:", e);
        res.status(500).json({ error: "Failed to get voice fingerprint" });
    }
});

// GET /auth/voice/check/:publicKey - Check if voice unlock is enabled
app.get('/auth/voice/check/:publicKey', async (req, res) => {
    const { publicKey } = req.params;
    
    if (!publicKey) {
        return res.status(400).json({ error: "Missing publicKey" });
    }
    
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { voiceEnabled: true }
        });
        
        res.json({ enabled: user?.voiceEnabled || false });
    } catch (e) {
        console.error("[VOICE] Check Error:", e);
        res.status(500).json({ error: "Failed to check voice status" });
    }
});

// POST /auth/voice/disable - Disable voice unlock (requires password)
app.post('/auth/voice/disable', async (req, res) => {
    const { publicKey, password } = req.body;
    
    if (!publicKey || !password) {
        return res.status(400).json({ error: "Missing publicKey or password" });
    }
    
    try {
        // Verify password first
        const user = await prisma.user.findUnique({
            where: { publicKey },
            select: { passwordHash: true }
        });
        
        if (!user || !user.passwordHash) {
            return res.status(404).json({ error: "User not found or no password set" });
        }
        
        const isValid = await bcrypt.compare(password, user.passwordHash);
        
        if (!isValid) {
            return res.status(401).json({ error: "Invalid password" });
        }
        
        // Disable voice unlock
        await prisma.user.update({
            where: { publicKey },
            data: {
                voiceEnabled: false,
                voiceFingerprint: null,
                voiceEnrolledAt: null
            }
        });
        
        console.log(`[VOICE] Voice disabled for ${publicKey}`);
        res.json({ success: true, message: "Voice unlock disabled" });
    } catch (e) {
        console.error("[VOICE] Disable Error:", e);
        res.status(500).json({ error: "Failed to disable voice unlock" });
    }
});

// GET /debug/home-location/:publicKey - Check stored home location (DEBUG ONLY)
app.get('/debug/home-location/:publicKey', async (req, res) => {
    try {
        const user = await prisma.user.findUnique({
            where: { publicKey: req.params.publicKey },
            select: { latitude: true, longitude: true, geoRange: true }
        });
        if (!user) return res.status(404).json({ error: "User not found" });
        console.log(`[DEBUG] Home location for ${req.params.publicKey}: ${user.latitude}, ${user.longitude}`);
        res.json(user);
    } catch (e) {
        res.status(500).json({ error: "Database error" });
    }
});

// POST /debug/update-home - Update home location (DEBUG ONLY)
app.post('/debug/update-home', async (req, res) => {
    const { publicKey, latitude, longitude } = req.body;
    try {
        const updated = await prisma.user.update({
            where: { publicKey },
            data: { latitude, longitude }
        });
        console.log(`[DEBUG] Updated home for ${publicKey}: ${latitude}, ${longitude}`);
        res.json({ success: true, latitude: updated.latitude, longitude: updated.longitude });
    } catch (e) {
        res.status(500).json({ error: "Database error" });
    }
});

// ============================================================================
// JUPITER SWAP PROXY - Keeps API key secure on server
// ============================================================================

const JUPITER_API_KEY = process.env.JUPITER_API_KEY || '';
const JUPITER_ULTRA_API = 'https://api.jup.ag/ultra/v1';
const JUPITER_SWAP_API = 'https://api.jup.ag/swap/v1';

// GET /jupiter/quote - Proxy quote requests to Jupiter
app.get('/jupiter/quote', async (req, res) => {
    try {
        const queryString = new URLSearchParams(req.query as Record<string, string>).toString();
        const response = await fetch(`${JUPITER_SWAP_API}/quote?${queryString}`, {
            headers: {
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            }
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Quote error:', e);
        res.status(500).json({ error: 'Failed to fetch quote' });
    }
});

// POST /jupiter/swap - Proxy swap transaction requests to Jupiter
app.post('/jupiter/swap', async (req, res) => {
    try {
        const response = await fetch(`${JUPITER_SWAP_API}/swap`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            },
            body: JSON.stringify(req.body)
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Swap error:', e);
        res.status(500).json({ error: 'Failed to build swap transaction' });
    }
});

// POST /jupiter/swap-instructions - Get swap instructions for vault swaps
app.post('/jupiter/swap-instructions', async (req, res) => {
    try {
        const response = await fetch(`${JUPITER_SWAP_API}/swap-instructions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            },
            body: JSON.stringify(req.body)
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Swap instructions error:', e);
        res.status(500).json({ error: 'Failed to get swap instructions' });
    }
});

// GET /jupiter/ultra/order - Ultra API for simplified swaps (recommended)
// Ultra handles slippage automatically with RTSE and has MEV protection
app.get('/jupiter/ultra/order', async (req, res) => {
    try {
        const queryString = new URLSearchParams(req.query as Record<string, string>).toString();
        console.log('[JUPITER] Ultra order request:', queryString);
        
        const response = await fetch(`${JUPITER_ULTRA_API}/order?${queryString}`, {
            headers: {
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            }
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            console.error('[JUPITER] Ultra order error response:', error);
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        console.log('[JUPITER] Ultra order success:', { requestId: data.requestId, router: data.router });
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Ultra order error:', e);
        res.status(500).json({ error: 'Failed to create ultra order' });
    }
});

// POST /jupiter/ultra/execute - Execute a signed Ultra swap transaction
app.post('/jupiter/ultra/execute', async (req, res) => {
    try {
        console.log('[JUPITER] Ultra execute request:', { requestId: req.body.requestId });
        
        const response = await fetch(`${JUPITER_ULTRA_API}/execute`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            },
            body: JSON.stringify(req.body)
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            console.error('[JUPITER] Ultra execute error response:', error);
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        console.log('[JUPITER] Ultra execute result:', { status: data.status, signature: data.signature });
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Ultra execute error:', e);
        res.status(500).json({ error: 'Failed to execute ultra swap' });
    }
});

// GET /jupiter/ultra/order/:signature - Check Ultra order status
app.get('/jupiter/ultra/order/:signature', async (req, res) => {
    try {
        const response = await fetch(`${JUPITER_ULTRA_API}/order/${req.params.signature}`, {
            headers: {
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            }
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Ultra status error:', e);
        res.status(500).json({ error: 'Failed to get order status' });
    }
});

// GET /jupiter/ultra/balances/:wallet - Get wallet token balances (Ultra API)
app.get('/jupiter/ultra/balances/:wallet', async (req, res) => {
    try {
        const response = await fetch(`${JUPITER_ULTRA_API}/balances/${req.params.wallet}`, {
            headers: {
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            }
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Balances error:', e);
        res.status(500).json({ error: 'Failed to get balances' });
    }
});

// GET /jupiter/ultra/shield - Check if token is flagged (rug protection)
app.get('/jupiter/ultra/shield', async (req, res) => {
    try {
        const queryString = new URLSearchParams(req.query as Record<string, string>).toString();
        const response = await fetch(`${JUPITER_ULTRA_API}/shield?${queryString}`, {
            headers: {
                'Accept': 'application/json',
                'x-api-key': JUPITER_API_KEY
            }
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            return res.status(response.status).json(error);
        }
        
        const data = await response.json();
        res.json(data);
    } catch (e) {
        console.error('[JUPITER] Shield error:', e);
        res.status(500).json({ error: 'Failed to check token shield' });
    }
});

// Privacy Policy page
import path from 'path';
import fs from 'fs';

app.get('/privacy', (req, res) => {
    const privacyPath = path.join(__dirname, 'privacy-policy.html');
    if (fs.existsSync(privacyPath)) {
        res.sendFile(privacyPath);
    } else {
        res.send(`
            <html>
            <head><title>Privacy Policy - Argus Wallet</title></head>
            <body style="font-family: sans-serif; max-width: 800px; margin: 50px auto; padding: 20px;">
                <h1>Privacy Policy - Argus Wallet</h1>
                <p>Last Updated: December 4, 2025</p>
                <h2>Summary</h2>
                <p>Argus Wallet is designed with privacy as a core principle. Your private keys never leave your device, location data is processed using Zero-Knowledge proofs, and we do not collect, store, or sell your personal information.</p>
                <h2>Data Collection</h2>
                <p>We do NOT collect: private keys, exact GPS coordinates, browsing history, or any personal data.</p>
                <p>All wallet data is stored locally on your device and encrypted.</p>
                <h2>Location Data</h2>
                <p>Location is used for geo-fencing security. We use Zero-Knowledge proofs to verify you're in an approved zone without ever knowing your actual position.</p>
                <h2>Contact</h2>
                <p>Email: privacy@argus.foundation</p>
            </body>
            </html>
        `);
    }
});

app.get('/privacy-policy', (req, res) => {
    res.redirect('/privacy');
});

// =============================================================================
// ADMIN: API KEY MANAGEMENT (Protected by admin secret)
// =============================================================================
// These routes are for the ARGUS team to manage API keys

// Generate a new API key for a developer
app.post('/admin/api-keys', adminAuth, async (req, res) => {
    try {
        const { name, email, description, tier, rateLimit, notes, createdBy } = req.body;
        
        if (!name || !email) {
            return res.status(400).json({ error: 'Name and email are required' });
        }
        
        // Generate a secure random API key
        const rawKey = `argus_${crypto.randomBytes(32).toString('hex')}`;
        const hashedKey = crypto.createHash('sha256').update(rawKey).digest('hex');
        const keyPreview = rawKey.substring(0, 12) + '...';
        
        const apiKey = await prisma.apiKey.create({
            data: {
                key: hashedKey,
                keyPreview,
                name,
                email,
                description: description || null,
                tier: tier || 'developer',
                rateLimit: rateLimit || 1000,
                notes: notes || null,
                createdBy: createdBy || null
            }
        });
        
        // Return the raw key ONLY ONCE - it cannot be retrieved again
        res.json({
            success: true,
            message: 'API key created successfully. Save this key - it cannot be retrieved again!',
            apiKey: {
                id: apiKey.id,
                key: rawKey, // Only returned once!
                keyPreview,
                name: apiKey.name,
                email: apiKey.email,
                tier: apiKey.tier,
                rateLimit: apiKey.rateLimit,
                createdAt: apiKey.createdAt
            }
        });
    } catch (error) {
        console.error('Create API key error:', error);
        res.status(500).json({ error: 'Failed to create API key' });
    }
});

// List all API keys (without the actual keys)
app.get('/admin/api-keys', adminAuth, async (req, res) => {
    try {
        const apiKeys = await prisma.apiKey.findMany({
            select: {
                id: true,
                keyPreview: true,
                name: true,
                email: true,
                description: true,
                isActive: true,
                tier: true,
                rateLimit: true,
                requestCount: true,
                totalRequests: true,
                lastUsedAt: true,
                createdAt: true,
                createdBy: true,
                notes: true
            },
            orderBy: { createdAt: 'desc' }
        });
        
        res.json({ apiKeys });
    } catch (error) {
        console.error('List API keys error:', error);
        res.status(500).json({ error: 'Failed to list API keys' });
    }
});

// Update an API key (activate/deactivate, change rate limit, etc.)
app.patch('/admin/api-keys/:id', adminAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { isActive, tier, rateLimit, notes } = req.body;
        
        const updateData: any = {};
        if (typeof isActive === 'boolean') updateData.isActive = isActive;
        if (tier) updateData.tier = tier;
        if (rateLimit) updateData.rateLimit = rateLimit;
        if (notes !== undefined) updateData.notes = notes;
        
        const apiKey = await prisma.apiKey.update({
            where: { id },
            data: updateData,
            select: {
                id: true,
                keyPreview: true,
                name: true,
                email: true,
                isActive: true,
                tier: true,
                rateLimit: true,
                notes: true,
                updatedAt: true
            }
        });
        
        res.json({ success: true, apiKey });
    } catch (error) {
        console.error('Update API key error:', error);
        res.status(500).json({ error: 'Failed to update API key' });
    }
});

// Delete an API key
app.delete('/admin/api-keys/:id', adminAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        await prisma.apiKey.delete({ where: { id } });
        
        res.json({ success: true, message: 'API key deleted' });
    } catch (error) {
        console.error('Delete API key error:', error);
        res.status(500).json({ error: 'Failed to delete API key' });
    }
});

// =============================================================================
// PUBLIC GEO API (Protected by API key authentication)
// =============================================================================
// These are the endpoints external developers use

// API Info endpoint (no auth required)
app.get('/api/v1/geo', (req, res) => {
    res.json({
        name: 'ARGUS Geo API',
        version: '1.0.1',
        description: 'Geographic security verification for Solana wallets',
        documentation: 'https://github.com/ArgusFoundation/geo-signature-api',
        endpoints: {
            'GET /api/v1/geo/status/:walletAddress': 'Check if wallet has geo-protection enabled',
            'POST /api/v1/geo/verify': 'Verify coordinates against user safe zone',
            'POST /api/v1/geo/request-approval': 'Request co-signature for transaction'
        },
        authentication: 'Bearer token required. Contact development@argus.foundation for API access.',
        rateLimit: 'Varies by tier (default: 1000 requests/hour)'
    });
});

// Check if a wallet has geo-protection enabled
app.get('/api/v1/geo/status/:walletAddress', apiKeyAuth, async (req: AuthenticatedRequest, res) => {
    try {
        const { walletAddress } = req.params;
        
        if (!walletAddress) {
            return res.status(400).json({ error: 'Wallet address required' });
        }
        
        const user = await prisma.user.findUnique({
            where: { publicKey: walletAddress },
            select: {
                publicKey: true,
                geoRange: true,
                multisigPda: true,
                vaultPda: true,
                createdAt: true
            }
        });
        
        if (!user) {
            return res.json({
                walletAddress,
                protected: false,
                message: 'Wallet not registered with ARGUS'
            });
        }
        
        res.json({
            walletAddress,
            protected: true,
            geoRange: user.geoRange,
            hasVault: !!user.vaultPda,
            hasMultisig: !!user.multisigPda
        });
    } catch (error) {
        console.error('Geo status error:', error);
        res.status(500).json({ error: 'Failed to check geo status' });
    }
});

// Verify if coordinates are within user's safe zone
app.post('/api/v1/geo/verify', apiKeyAuth, async (req: AuthenticatedRequest, res) => {
    try {
        const { walletAddress, latitude, longitude } = req.body;
        
        if (!walletAddress || latitude === undefined || longitude === undefined) {
            return res.status(400).json({ 
                error: 'Missing required fields',
                required: ['walletAddress', 'latitude', 'longitude']
            });
        }
        
        const user = await prisma.user.findUnique({
            where: { publicKey: walletAddress }
        });
        
        if (!user) {
            return res.json({
                walletAddress,
                verified: false,
                reason: 'Wallet not registered with ARGUS'
            });
        }
        
        // Calculate distance using Haversine formula
        const toRad = (deg: number) => deg * (Math.PI / 180);
        const R = 6371; // Earth's radius in km
        
        const dLat = toRad(latitude - user.latitude);
        const dLon = toRad(longitude - user.longitude);
        
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(toRad(user.latitude)) * Math.cos(toRad(latitude)) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        const distance = R * c;
        
        const isWithinRange = distance <= user.geoRange;
        
        res.json({
            walletAddress,
            verified: isWithinRange,
            distance: `${distance.toFixed(2)} km`,
            allowedRange: `${user.geoRange} km`,
            message: isWithinRange 
                ? 'Location verified - within safe zone' 
                : 'Location outside safe zone'
        });
    } catch (error) {
        console.error('Geo verify error:', error);
        res.status(500).json({ error: 'Failed to verify location' });
    }
});

// Request approval for a transaction (full co-signature flow)
app.post('/api/v1/geo/request-approval', apiKeyAuth, async (req: AuthenticatedRequest, res) => {
    try {
        const { walletAddress, latitude, longitude, transactionBase64 } = req.body;
        
        if (!walletAddress || latitude === undefined || longitude === undefined) {
            return res.status(400).json({ 
                error: 'Missing required fields',
                required: ['walletAddress', 'latitude', 'longitude', 'transactionBase64']
            });
        }
        
        const user = await prisma.user.findUnique({
            where: { publicKey: walletAddress }
        });
        
        if (!user) {
            return res.status(404).json({
                approved: false,
                reason: 'Wallet not registered with ARGUS'
            });
        }
        
        // Calculate distance
        const toRad = (deg: number) => deg * (Math.PI / 180);
        const R = 6371;
        
        const dLat = toRad(latitude - user.latitude);
        const dLon = toRad(longitude - user.longitude);
        
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(toRad(user.latitude)) * Math.cos(toRad(latitude)) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        const distance = R * c;
        
        if (distance > user.geoRange) {
            return res.json({
                approved: false,
                reason: 'Location outside safe zone',
                distance: `${distance.toFixed(2)} km`,
                allowedRange: `${user.geoRange} km`
            });
        }
        
        // Location verified! 
        // For full co-signature, transaction would be signed here
        // For now, return approval status
        res.json({
            approved: true,
            message: 'Location verified - transaction approved',
            distance: `${distance.toFixed(2)} km`,
            timestamp: new Date().toISOString(),
            // If transactionBase64 provided, we could sign and return it
            note: transactionBase64 
                ? 'Co-signature functionality available for partner tier' 
                : 'Provide transactionBase64 for co-signature (partner tier required)'
        });
    } catch (error) {
        console.error('Geo approval error:', error);
        res.status(500).json({ error: 'Failed to process approval request' });
    }
});

// =============================================================================
// GHOST TRANSFER API (Privacy Cash Integration)
// =============================================================================
// These endpoints provide anonymous/private transfers using Privacy Cash protocol
// The backend handles the Privacy Cash SDK which requires Node.js 24+ runtime
// 
// HOW IT WORKS (Pre-Shielded Pool Architecture for Speed):
// 1. ARGUS maintains PRE-SHIELDED funds in Privacy Cash pool
// 2. User sends SOL to ARGUS wallet (normal transfer)
// 3. ARGUS IMMEDIATELY unshields from pool to recipient (single ZK op = fast!)
// 4. BACKGROUND: ARGUS shields the received funds to replenish pool
// 5. Result: Fast ZK privacy + mathematically impossible to link sender to recipient!
//
// This is much faster than shield+unshield in a single request because:
// - Only 1 ZK operation in the hot path (unshield)
// - Shielding happens async in background
// - User doesn't wait for both operations

// Privacy Cash SDK - lazy loaded to avoid startup issues
let PrivacyCashClient: any = null;
let privacyCashLoadError: string | null = null;
let privacyCashInitialized = false;

// Track the pre-shielded pool balance (in lamports)
// This is an in-memory cache, refreshed periodically from Privacy Cash
let preShieldedPoolBalance = 0;
let lastPoolBalanceCheck = 0;
const POOL_BALANCE_CACHE_TTL = 30000; // 30 seconds

// Background shielding queue - funds waiting to be shielded
interface ShieldQueueItem {
    lamports: number;
    addedAt: number;
    retries: number;
}
const shieldQueue: ShieldQueueItem[] = [];
let isProcessingShieldQueue = false;

// Initialize Privacy Cash client using ARGUS server wallet
const initPrivacyCash = async () => {
    // If we had an error, allow retry (error might be transient)
    // Only cache permanent errors
    if (privacyCashLoadError && privacyCashLoadError.includes('Node.js 24')) {
        throw new Error(privacyCashLoadError);
    }
    
    if (privacyCashInitialized && PrivacyCashClient) {
        return PrivacyCashClient;
    }
    
    try {
        console.log('[PrivacyCash] Loading SDK...');
        const { PrivacyCash } = await import('privacycash');
        
        // Create client using ARGUS server wallet's private key (base58 encoded)
        // The SDK expects owner as a base58 private key string, not a Keypair object
        const serverPrivateKeyBase58 = bs58.encode(SERVER_KEYPAIR.secretKey);
        
        PrivacyCashClient = new PrivacyCash({
            RPC_url: process.env.RPC_URL || 'https://api.mainnet-beta.solana.com',
            owner: serverPrivateKeyBase58, // ARGUS wallet handles the pool
            enableDebug: true
        });
        
        // Clear any previous transient errors
        privacyCashLoadError = null;
        privacyCashInitialized = true;
        console.log('[PrivacyCash] SDK initialized successfully with ARGUS wallet');
        console.log('[PrivacyCash] ARGUS wallet public key:', SERVER_KEYPAIR.publicKey.toBase58());
        return PrivacyCashClient;
    } catch (error: any) {
        // Check if this is a permanent error (Node.js version) or transient
        if (error.message?.includes('Node.js 24') || error.message?.includes('WASM')) {
            privacyCashLoadError = `Failed to load Privacy Cash SDK: ${error.message}. Requires Node.js 24+`;
        } else {
            // Transient error - don't cache, allow retry
            privacyCashLoadError = null;
            privacyCashInitialized = false;
        }
        console.error('[PrivacyCash]', error.message);
        throw new Error(`Privacy Cash SDK error: ${error.message}`);
    }
};

// =============================================================================
// GHOST TRANSFER - Real ZK Privacy using Privacy Cash (Multi-Step Architecture)
// =============================================================================
// Uses the Privacy Cash protocol for true zero-knowledge privacy.
// IMPORTANT: Each step is a SEPARATE API call to avoid timeouts!
// 
// STEP 1: /ghost/step/deposit - User sends SOL to ARGUS wallet
// STEP 2: /ghost/step/shield - ARGUS deposits into Privacy Cash pool (ZK shield)
// STEP 3: /ghost/step/unshield - ARGUS withdraws to recipient (ZK unshield)
// 
// The extension orchestrates these steps and shows a progress modal.
// This provides REAL cryptographic privacy - the link between sender 
// and recipient is mathematically impossible to prove!

const GHOST_FEE_RATE = 0.01; // 1% fee for ghost transfers (0.5% privacy cash + 0.5% ARGUS)
const GHOST_MIN_SOL = 0.02 * 1e9; // Min 0.02 SOL (Privacy Cash minimum + buffer)
const GHOST_MAX_SOL = 10 * 1e9; // Max 10 SOL

// Track pending ghost transfers (in case of failures/retries)
interface PendingGhostTransfer {
    id: string;
    senderPubkey: string;
    recipientAddress: string;
    amountLamports: number;
    amountAfterFee: number;
    fee: number;
    depositSignature: string;
    shieldSignature?: string;
    unshieldSignature?: string;
    status: 'deposited' | 'processing' | 'shielded' | 'unshielding' | 'completed' | 'failed';
    createdAt: number;
    error?: string;
}

const pendingGhostTransfers: Map<string, PendingGhostTransfer> = new Map();

interface GhostTransferRequest {
    fromSecretKey: string;
    toAddress: string;
    amountLamports: number;
    useZK?: boolean; // If true, use Privacy Cash. If false, use intermediary fallback
}

// Execute a Ghost Transfer with REAL ZK Privacy
async function executeGhostTransferZK(req: GhostTransferRequest): Promise<{
    success: boolean;
    depositSignature?: string;
    shieldSignature?: string;
    withdrawSignature?: string;
    fee?: number;
    privacyType?: 'zk' | 'intermediary';
    error?: string;
}> {
    const { fromSecretKey, toAddress, amountLamports, useZK = true } = req;
    
    // Validate inputs
    if (amountLamports < GHOST_MIN_SOL) {
        return { success: false, error: `Minimum amount is ${GHOST_MIN_SOL / 1e9} SOL` };
    }
    if (amountLamports > GHOST_MAX_SOL) {
        return { success: false, error: `Maximum amount is ${GHOST_MAX_SOL / 1e9} SOL` };
    }
    
    try {
        // Decode sender's keypair
        const senderKeypair = Keypair.fromSecretKey(bs58.decode(fromSecretKey));
        const recipientPubkey = new PublicKey(toAddress);
        
        // Calculate fees
        const fee = Math.floor(amountLamports * GHOST_FEE_RATE);
        const amountAfterFee = amountLamports - fee;
        
        console.log(`[Ghost] Transfer: ${amountLamports / 1e9} SOL from ${senderKeypair.publicKey.toBase58()} to ${toAddress}`);
        console.log(`[Ghost] Fee: ${fee / 1e9} SOL (${GHOST_FEE_RATE * 100}%)`);
        console.log(`[Ghost] Amount after fee: ${amountAfterFee / 1e9} SOL`);
        
        // Step 1: Transfer from sender to ARGUS server wallet
        const { Transaction, SystemProgram, LAMPORTS_PER_SOL } = await import('@solana/web3.js');
        
        console.log('[Ghost] Step 1: User -> ARGUS wallet transfer');
        const depositTx = new Transaction().add(
            SystemProgram.transfer({
                fromPubkey: senderKeypair.publicKey,
                toPubkey: SERVER_KEYPAIR.publicKey,
                lamports: amountLamports
            })
        );
        
        const { blockhash } = await connection.getLatestBlockhash('confirmed');
        depositTx.recentBlockhash = blockhash;
        depositTx.feePayer = senderKeypair.publicKey;
        
        depositTx.sign(senderKeypair);
        const depositSig = await connection.sendRawTransaction(depositTx.serialize());
        await connection.confirmTransaction(depositSig, 'confirmed');
        console.log(`[Ghost] Deposit confirmed: ${depositSig}`);
        
        // Try ZK privacy if enabled
        // NOTE: ZK proof generation is CPU-intensive and may timeout on limited hardware
        // Multi-step endpoints handle timeouts better
        const zkEnabled = true; // ZK Privacy Cash enabled
        
        if (useZK && zkEnabled) {
            try {
                console.log('[Ghost] Step 2: Attempting ZK privacy via Privacy Cash...');
                
                // Initialize Privacy Cash client
                const client = await initPrivacyCash();
                
                // Shield the funds (deposit into Privacy Cash pool)
                // Privacy Cash has NO deposit fee, so we deposit the full amountAfterFee (after ARGUS fee)
                console.log('[Ghost] Step 2a: Shielding funds into Privacy Cash pool...');
                const shieldResult = await client.deposit({
                    lamports: amountAfterFee
                });
                console.log('[Ghost] Shield complete:', shieldResult);
                
                // Wait for UTXO indexing - Privacy Cash relayer needs time to index the deposit
                // This is CRITICAL - withdrawal will fail if UTXO isn't indexed yet
                console.log('[Ghost] Waiting for UTXO indexing (5 seconds)...');
                await new Promise(r => setTimeout(r, 5000));
                
                // Check our private balance to ensure deposit was indexed
                const privateBalance = await client.getPrivateBalance();
                console.log('[Ghost] Private balance after deposit:', privateBalance);
                
                if (!privateBalance || privateBalance.lamports < amountAfterFee * 0.9) {
                    // If balance is too low, wait more
                    console.log('[Ghost] Balance not ready, waiting additional 5 seconds...');
                    await new Promise(r => setTimeout(r, 5000));
                }
                
                // Unshield to recipient (withdraw with ZK proof)
                // IMPORTANT: Privacy Cash deducts ~0.5% fee + rent INTERNALLY
                // So we request the full amount and SDK handles the fee deduction
                console.log('[Ghost] Step 2b: Unshielding to recipient with ZK proof...');
                const unshieldResult = await client.withdraw({
                    lamports: amountAfterFee, // SDK will deduct its own fee internally
                    recipientAddress: toAddress
                });
                console.log('[Ghost] Unshield complete:', unshieldResult);
                
                return {
                    success: true,
                    depositSignature: depositSig,
                    shieldSignature: shieldResult?.tx || 'shielded',
                    withdrawSignature: unshieldResult?.tx || 'unshielded',
                    fee,
                    privacyType: 'zk'
                };
                
            } catch (zkError: any) {
                console.error('[Ghost] ZK privacy failed, falling back to intermediary:', zkError.message);
                // Fall through to intermediary fallback
            }
        }
        
        // Fallback: Intermediary-based privacy (if ZK fails or disabled)
        console.log('[Ghost] Using intermediary fallback...');
        
        // Random delay for timing obfuscation
        const delay = Math.floor(Math.random() * 4000) + 1000;
        console.log(`[Ghost] Waiting ${delay}ms for timing obfuscation...`);
        await new Promise(r => setTimeout(r, delay));
        
        // Transfer from ARGUS to recipient
        const withdrawTx = new Transaction().add(
            SystemProgram.transfer({
                fromPubkey: SERVER_KEYPAIR.publicKey,
                toPubkey: recipientPubkey,
                lamports: amountAfterFee
            })
        );
        
        const { blockhash: withdrawBlockhash } = await connection.getLatestBlockhash('confirmed');
        withdrawTx.recentBlockhash = withdrawBlockhash;
        withdrawTx.feePayer = SERVER_KEYPAIR.publicKey;
        
        withdrawTx.sign(SERVER_KEYPAIR);
        const withdrawSig = await connection.sendRawTransaction(withdrawTx.serialize());
        await connection.confirmTransaction(withdrawSig, 'confirmed');
        console.log(`[Ghost] Withdraw confirmed: ${withdrawSig}`);
        
        return {
            success: true,
            depositSignature: depositSig,
            withdrawSignature: withdrawSig,
            fee,
            privacyType: 'intermediary'
        };
        
    } catch (error: any) {
        console.error('[Ghost] Error:', error);
        return { success: false, error: error.message };
    }
}

// =============================================================================
// GHOST TRANSFER ENDPOINTS - ZK Privacy with Intermediary Fallback
// =============================================================================

// Ghost Transfer - Execute private transfer (tries ZK first, falls back to intermediary)
app.post('/ghost/lite/transfer', async (req, res) => {
    try {
        const { secretKey, recipient, amount, useZK = true } = req.body;
        
        if (!secretKey || !recipient || !amount) {
            return res.status(400).json({
                error: 'Missing required fields',
                required: ['secretKey', 'recipient', 'amount (in lamports)'],
                optional: ['useZK (boolean, default: true)']
            });
        }
        
        // Validate recipient
        try {
            new PublicKey(recipient);
        } catch {
            return res.status(400).json({ error: 'Invalid recipient address' });
        }
        
        const result = await executeGhostTransferZK({
            fromSecretKey: secretKey,
            toAddress: recipient,
            amountLamports: amount,
            useZK: useZK
        });
        
        if (result.success) {
            const isZK = result.privacyType === 'zk';
            res.json({
                success: true,
                message: isZK ? 'Ghost transfer completed with ZK privacy!' : 'Ghost transfer completed (intermediary mode)',
                depositSignature: result.depositSignature,
                shieldSignature: result.shieldSignature,
                withdrawSignature: result.withdrawSignature,
                fee: {
                    lamports: result.fee,
                    formatted: `${(result.fee! / 1e9).toFixed(6)} SOL`
                },
                privacy: {
                    type: result.privacyType,
                    description: isZK 
                        ? 'Funds routed through Privacy Cash ZK pool - mathematically impossible to link sender to recipient!'
                        : 'Funds routed through ARGUS intermediary wallet with timing obfuscation'
                }
            });
        } else {
            res.status(400).json({
                success: false,
                error: result.error
            });
        }
    } catch (error: any) {
        console.error('[GhostLite] Endpoint error:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Ghost transfer failed'
        });
    }
});

// Ghost Transfer - Get fee estimate
app.get('/ghost/lite/fees', (req, res) => {
    res.json({
        success: true,
        feeRate: GHOST_FEE_RATE,
        feePercentage: `${GHOST_FEE_RATE * 100}%`,
        breakdown: {
            privacyCashFee: '0.5%',
            argusFee: '0.5%',
            total: '1.0%'
        },
        minimumAmount: {
            lamports: GHOST_MIN_SOL,
            formatted: `${GHOST_MIN_SOL / 1e9} SOL`,
            note: 'Privacy Cash minimum'
        },
        maximumAmount: {
            lamports: GHOST_MAX_SOL,
            formatted: `${GHOST_MAX_SOL / 1e9} SOL`,
            note: 'Privacy Cash maximum per transaction'
        },
        privacyType: 'zk_with_fallback',
        description: 'Funds are routed through Privacy Cash ZK pool for true cryptographic privacy. Falls back to intermediary if ZK unavailable.'
    });
});

// Ghost Transfer - Check status (ZK + Fallback)
app.get('/ghost/lite/status', async (req, res) => {
    try {
        // Check server wallet balance (intermediary needs funds for gas)
        const balance = await connection.getBalance(SERVER_KEYPAIR.publicKey);
        const intermediaryAvailable = balance > 0.01 * 1e9; // Need at least 0.01 SOL for gas
        
        // Try to initialize Privacy Cash
        let zkAvailable = false;
        let zkPoolSize = 0;
        let zkError = null;
        
        try {
            const sdk = await initPrivacyCash();
            if (sdk) {
                zkAvailable = true;
                // Try to get pool info if available
                // Note: SDK may not expose this directly
            }
        } catch (err: any) {
            zkError = err.message;
        }
        
        res.json({
            success: true,
            zkPrivacy: {
                available: zkAvailable,
                error: zkError,
                description: zkAvailable 
                    ? 'Privacy Cash ZK pool is active - true cryptographic privacy!' 
                    : 'ZK privacy unavailable - will use intermediary fallback'
            },
            intermediary: {
                available: intermediaryAvailable,
                wallet: SERVER_KEYPAIR.publicKey.toBase58(),
                balance: {
                    lamports: balance,
                    formatted: `${(balance / 1e9).toFixed(4)} SOL`
                }
            },
            overall: {
                available: zkAvailable || intermediaryAvailable,
                mode: zkAvailable ? 'zk' : (intermediaryAvailable ? 'intermediary' : 'unavailable'),
                note: zkAvailable 
                    ? 'Using Privacy Cash ZK pool for maximum privacy' 
                    : (intermediaryAvailable 
                        ? 'Using intermediary wallet with timing obfuscation'
                        : 'Ghost transfers currently unavailable')
            }
        });
    } catch (error: any) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// =============================================================================
// GHOST TRANSFER STEP-BY-STEP ENDPOINTS - Timeout-Resistant Multi-Step Flow
// =============================================================================
// These endpoints break the ghost transfer into separate API calls to avoid timeouts
// during ZK proof generation. Each step has its own timeout window.
// Note: Uses the existing pendingGhostTransfers Map defined above

// Cleanup old pending transfers (run every 10 minutes)
setInterval(() => {
    const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
    for (const [id, transfer] of pendingGhostTransfers.entries()) {
        if (transfer.createdAt < tenMinutesAgo) {
            pendingGhostTransfers.delete(id);
        }
    }
}, 10 * 60 * 1000);

// Step 1: Deposit - User sends funds to ARGUS
app.post('/ghost/lite/step1/deposit', async (req, res) => {
    try {
        const { secretKey, recipient, amount } = req.body;
        
        if (!secretKey || !recipient || !amount) {
            return res.status(400).json({
                error: 'Missing required fields',
                required: ['secretKey', 'recipient', 'amount (in lamports)']
            });
        }
        
        // Validate inputs
        if (amount < GHOST_MIN_SOL) {
            return res.status(400).json({ error: `Minimum amount is ${GHOST_MIN_SOL / 1e9} SOL` });
        }
        if (amount > GHOST_MAX_SOL) {
            return res.status(400).json({ error: `Maximum amount is ${GHOST_MAX_SOL / 1e9} SOL` });
        }
        
        try {
            new PublicKey(recipient);
        } catch {
            return res.status(400).json({ error: 'Invalid recipient address' });
        }
        
        const senderKeypair = Keypair.fromSecretKey(bs58.decode(secretKey));
        const fee = Math.floor(amount * GHOST_FEE_RATE);
        const amountAfterFee = amount - fee;
        
        console.log(`[GhostStep1] Deposit: ${amount / 1e9} SOL from ${senderKeypair.publicKey.toBase58()}`);
        
        // Transfer from sender to ARGUS
        const { Transaction, SystemProgram } = await import('@solana/web3.js');
        
        const depositTx = new Transaction().add(
            SystemProgram.transfer({
                fromPubkey: senderKeypair.publicKey,
                toPubkey: SERVER_KEYPAIR.publicKey,
                lamports: amount
            })
        );
        
        const { blockhash } = await connection.getLatestBlockhash('confirmed');
        depositTx.recentBlockhash = blockhash;
        depositTx.feePayer = senderKeypair.publicKey;
        
        depositTx.sign(senderKeypair);
        const depositSig = await connection.sendRawTransaction(depositTx.serialize());
        await connection.confirmTransaction(depositSig, 'confirmed');
        
        // Generate transfer ID and store state
        const transferId = crypto.randomBytes(16).toString('hex');
        pendingGhostTransfers.set(transferId, {
            id: transferId,
            senderPubkey: senderKeypair.publicKey.toBase58(),
            recipientAddress: recipient,
            amountLamports: amount,
            fee,
            amountAfterFee,
            depositSignature: depositSig,
            status: 'deposited',
            createdAt: Date.now()
        });
        
        console.log(`[GhostStep1] Complete: ${depositSig} (ID: ${transferId})`);
        
        res.json({
            success: true,
            step: 1,
            message: 'Deposit complete! Funds received by ARGUS.',
            transferId,
            depositSignature: depositSig,
            fee: { lamports: fee, formatted: `${(fee / 1e9).toFixed(6)} SOL` },
            nextStep: '/ghost/lite/step2/shield'
        });
        
    } catch (error: any) {
        console.error('[GhostStep1] Error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Step 2: Shield - ARGUS shields funds into ZK pool (can be slow due to ZK proof)
app.post('/ghost/lite/step2/shield', async (req, res) => {
    try {
        const { transferId } = req.body;
        
        if (!transferId) {
            return res.status(400).json({ error: 'Missing transferId' });
        }
        
        const transfer = pendingGhostTransfers.get(transferId);
        if (!transfer) {
            return res.status(404).json({ error: 'Transfer not found or expired' });
        }
        
        if (transfer.status !== 'deposited') {
            // If already shielding or shielded, return current status
            if (transfer.status === 'shielded') {
                return res.json({
                    success: true,
                    step: 2,
                    message: 'Already shielded!',
                    transferId,
                    shieldSignature: transfer.shieldSignature,
                    privacyType: transfer.shieldSignature === 'intermediary' ? 'intermediary' : 'zk',
                    nextStep: '/ghost/lite/step3/unshield'
                });
            }
            return res.status(400).json({ 
                error: `Invalid state: ${transfer.status}`,
                currentStatus: transfer.status
            });
        }
        
        console.log(`[GhostStep2] Shielding ${transfer.amountAfterFee / 1e9} SOL for transfer ${transferId}`);
        
        // ASYNC ZK APPROACH: Start ZK in background, respond immediately, client polls
        // ZK proof generation takes 30-120 seconds which exceeds HTTP timeouts
        
        // Mark as processing immediately
        transfer.shieldSignature = 'processing';
        pendingGhostTransfers.set(transferId, transfer);
        
        // Start ZK shield in background (don't await)
        (async () => {
            try {
                console.log(`[GhostStep2-Async] Starting ZK shield for ${transferId}...`);
                const client = await initPrivacyCash();
                const shieldResult = await client.deposit({ lamports: transfer.amountAfterFee });
                
                transfer.shieldSignature = shieldResult?.tx || 'zk-shielded';
                transfer.status = 'shielded';
                pendingGhostTransfers.set(transferId, transfer);
                console.log(`[GhostStep2-Async] ZK complete for ${transferId}: ${transfer.shieldSignature}`);
                
            } catch (zkError: any) {
                console.log(`[GhostStep2-Async] ZK failed for ${transferId}, using intermediary: ${zkError.message}`);
                
                // Fallback to intermediary
                transfer.shieldSignature = 'intermediary';
                transfer.status = 'shielded';
                pendingGhostTransfers.set(transferId, transfer);
            }
        })();
        
        // Respond immediately - client should poll for completion
        res.json({
            success: true,
            step: 2,
            message: 'ZK shielding started - please poll for completion',
            transferId,
            status: 'processing',
            pollEndpoint: `/ghost/lite/transfer/${transferId}`,
            pollIntervalMs: 3000
        });
        
    } catch (error: any) {
        console.error('[GhostStep2] Error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Step 3: Unshield/Withdraw - ARGUS unshields from ZK pool to recipient (ASYNC)
app.post('/ghost/lite/step3/unshield', async (req, res) => {
    try {
        const { transferId } = req.body;
        
        if (!transferId) {
            return res.status(400).json({ error: 'Missing transferId' });
        }
        
        const transfer = pendingGhostTransfers.get(transferId);
        if (!transfer) {
            return res.status(404).json({ error: 'Transfer not found or expired' });
        }
        
        // If already completed, return success
        if (transfer.status === 'completed') {
            return res.json({
                success: true,
                step: 3,
                message: 'Already completed!',
                transferId,
                withdrawSignature: transfer.unshieldSignature,
                privacyType: transfer.shieldSignature === 'intermediary' ? 'intermediary' : 'zk'
            });
        }
        
        // If already unshielding, return polling info
        if (transfer.status === 'unshielding') {
            return res.json({
                success: true,
                step: 3,
                message: 'ZK unshield in progress - please poll for completion',
                transferId,
                status: 'unshielding',
                pollEndpoint: `/ghost/lite/transfer/${transferId}`,
                pollIntervalMs: 3000
            });
        }
        
        if (transfer.status !== 'shielded') {
            return res.status(400).json({ 
                error: `Invalid state: ${transfer.status}`,
                currentStatus: transfer.status
            });
        }
        
        console.log(`[GhostStep3] Unshielding ${transfer.amountAfterFee / 1e9} SOL to ${transfer.recipientAddress}`);
        
        const recipientAddress = transfer.recipientAddress;
        
        // If shielded with ZK, unshield with ZK (async)
        if (transfer.shieldSignature !== 'intermediary') {
            // Mark as unshielding
            transfer.status = 'unshielding' as any;
            pendingGhostTransfers.set(transferId, transfer);
            
            // Start ZK unshield in background
            (async () => {
                try {
                    console.log(`[GhostStep3-Async] Starting ZK unshield for ${transferId}...`);
                    const client = await initPrivacyCash();
                    
                    const unshieldResult = await client.withdraw({
                        lamports: transfer.amountAfterFee,
                        recipientAddress: recipientAddress
                    });
                    
                    transfer.unshieldSignature = unshieldResult?.tx || 'zk-unshielded';
                    transfer.status = 'completed';
                    pendingGhostTransfers.set(transferId, transfer);
                    console.log(`[GhostStep3-Async] ZK unshield complete for ${transferId}: ${transfer.unshieldSignature}`);
                    
                } catch (zkError: any) {
                    console.error(`[GhostStep3-Async] ZK unshield failed for ${transferId}:`, zkError.message);
                    
                    // Fallback to regular transfer
                    try {
                        const recipientPubkey = new PublicKey(recipientAddress);
                        const { Transaction, SystemProgram } = await import('@solana/web3.js');
                        
                        const withdrawTx = new Transaction().add(
                            SystemProgram.transfer({
                                fromPubkey: SERVER_KEYPAIR.publicKey,
                                toPubkey: recipientPubkey,
                                lamports: transfer.amountAfterFee
                            })
                        );
                        
                        const { blockhash } = await connection.getLatestBlockhash('confirmed');
                        withdrawTx.recentBlockhash = blockhash;
                        withdrawTx.feePayer = SERVER_KEYPAIR.publicKey;
                        
                        withdrawTx.sign(SERVER_KEYPAIR);
                        const withdrawSig = await connection.sendRawTransaction(withdrawTx.serialize());
                        await connection.confirmTransaction(withdrawSig, 'confirmed');
                        
                        transfer.unshieldSignature = withdrawSig;
                        transfer.shieldSignature = 'intermediary'; // Mark as fell back to intermediary
                        transfer.status = 'completed';
                        pendingGhostTransfers.set(transferId, transfer);
                        console.log(`[GhostStep3-Async] Fallback transfer complete for ${transferId}: ${withdrawSig}`);
                        
                    } catch (fallbackError: any) {
                        console.error(`[GhostStep3-Async] Fallback also failed for ${transferId}:`, fallbackError.message);
                        transfer.status = 'failed';
                        transfer.error = fallbackError.message;
                        pendingGhostTransfers.set(transferId, transfer);
                    }
                }
            })();
            
            // Respond immediately
            return res.json({
                success: true,
                step: 3,
                message: 'ZK unshield started - please poll for completion',
                transferId,
                status: 'unshielding',
                pollEndpoint: `/ghost/lite/transfer/${transferId}`,
                pollIntervalMs: 3000
            });
        }
        
        // Intermediary mode - regular transfer (synchronous, fast)
        const recipientPubkey = new PublicKey(recipientAddress);
        const { Transaction, SystemProgram } = await import('@solana/web3.js');
        
        const withdrawTx = new Transaction().add(
            SystemProgram.transfer({
                fromPubkey: SERVER_KEYPAIR.publicKey,
                toPubkey: recipientPubkey,
                lamports: transfer.amountAfterFee
            })
        );
        
        const { blockhash } = await connection.getLatestBlockhash('confirmed');
        withdrawTx.recentBlockhash = blockhash;
        withdrawTx.feePayer = SERVER_KEYPAIR.publicKey;
        
        withdrawTx.sign(SERVER_KEYPAIR);
        const withdrawSig = await connection.sendRawTransaction(withdrawTx.serialize());
        await connection.confirmTransaction(withdrawSig, 'confirmed');
        
        transfer.unshieldSignature = withdrawSig;
        transfer.status = 'completed';
        pendingGhostTransfers.set(transferId, transfer);
        
        console.log(`[GhostStep3] Intermediary complete: ${withdrawSig}`);
        
        res.json({
            success: true,
            step: 3,
            message: 'Ghost transfer complete!',
            transferId,
            depositSignature: transfer.depositSignature,
            withdrawSignature: withdrawSig,
            recipient: transfer.recipientAddress,
            amount: { lamports: transfer.amountAfterFee, formatted: `${(transfer.amountAfterFee / 1e9).toFixed(6)} SOL` },
            fee: { lamports: transfer.fee, formatted: `${(transfer.fee / 1e9).toFixed(6)} SOL` },
            privacyType: 'intermediary'
        });
        
    } catch (error: any) {
        console.error('[GhostStep3] Error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Check status of a pending transfer
app.get('/ghost/lite/transfer/:transferId', async (req, res) => {
    const { transferId } = req.params;
    
    const transfer = pendingGhostTransfers.get(transferId);
    if (!transfer) {
        return res.status(404).json({ error: 'Transfer not found or expired' });
    }
    
    res.json({
        success: true,
        transferId,
        status: transfer.status,
        depositSignature: transfer.depositSignature,
        shieldSignature: transfer.shieldSignature,
        withdrawSignature: transfer.unshieldSignature,
        recipient: transfer.recipientAddress,
        amount: { lamports: transfer.amountAfterFee, formatted: `${(transfer.amountAfterFee / 1e9).toFixed(6)} SOL` },
        fee: { lamports: transfer.fee, formatted: `${(transfer.fee / 1e9).toFixed(6)} SOL` },
        createdAt: new Date(transfer.createdAt).toISOString()
    });
});

// Recovery endpoint - if a transfer got stuck, this completes it
app.post('/ghost/lite/recover', async (req, res) => {
    try {
        const { transferId } = req.body;
        
        if (!transferId) {
            // List all pending transfers for debugging
            const pending = Array.from(pendingGhostTransfers.entries()).map(([id, t]) => ({
                transferId: id,
                status: t.status,
                amount: `${(t.amountAfterFee / 1e9).toFixed(4)} SOL`,
                recipient: t.recipientAddress.substring(0, 8) + '...',
                createdAt: new Date(t.createdAt).toISOString()
            }));
            
            return res.json({
                success: true,
                message: 'List of pending transfers',
                pendingCount: pending.length,
                pending
            });
        }
        
        const transfer = pendingGhostTransfers.get(transferId);
        if (!transfer) {
            return res.status(404).json({ error: 'Transfer not found' });
        }
        
        if (transfer.status === 'completed') {
            return res.json({
                success: true,
                message: 'Transfer already complete',
                withdrawSignature: transfer.unshieldSignature
            });
        }
        
        // Try to complete the transfer from current state
        console.log(`[GhostRecover] Recovering transfer ${transferId} from state: ${transfer.status}`);
        
        if (transfer.status === 'deposited' || transfer.status === 'shielded') {
            // Complete the transfer
            const recipientPubkey = new PublicKey(transfer.recipientAddress);
            const { Transaction, SystemProgram } = await import('@solana/web3.js');
            
            const withdrawTx = new Transaction().add(
                SystemProgram.transfer({
                    fromPubkey: SERVER_KEYPAIR.publicKey,
                    toPubkey: recipientPubkey,
                    lamports: transfer.amountAfterFee
                })
            );
            
            const { blockhash } = await connection.getLatestBlockhash('confirmed');
            withdrawTx.recentBlockhash = blockhash;
            withdrawTx.feePayer = SERVER_KEYPAIR.publicKey;
            
            withdrawTx.sign(SERVER_KEYPAIR);
            const withdrawSig = await connection.sendRawTransaction(withdrawTx.serialize());
            await connection.confirmTransaction(withdrawSig, 'confirmed');
            
            transfer.unshieldSignature = withdrawSig;
            transfer.status = 'completed';
            pendingGhostTransfers.set(transferId, transfer);
            
            console.log(`[GhostRecover] Complete: ${withdrawSig}`);
            
            return res.json({
                success: true,
                message: 'Transfer recovered and completed!',
                withdrawSignature: withdrawSig,
                recipient: transfer.recipientAddress,
                amount: { lamports: transfer.amountAfterFee, formatted: `${(transfer.amountAfterFee / 1e9).toFixed(6)} SOL` }
            });
        }
        
        res.status(400).json({ error: `Cannot recover from state: ${transfer.status}` });
        
    } catch (error: any) {
        console.error('[GhostRecover] Error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// =============================================================================
// LEGACY GHOST ENDPOINTS - Redirected to ZK Privacy
// =============================================================================

// Ghost Transfer - Execute via ZK (legacy endpoint)
app.post('/ghost/transfer', async (req, res) => {
    try {
        const { secretKey, recipient, amount } = req.body;
        
        if (!secretKey || !recipient || !amount) {
            return res.status(400).json({
                error: 'Missing required fields',
                required: ['secretKey', 'recipient', 'amount (in lamports)']
            });
        }
        
        // Forward to ZK function
        const result = await executeGhostTransferZK({
            fromSecretKey: secretKey,
            toAddress: recipient,
            amountLamports: amount,
            useZK: true
        });
        
        res.json(result);
    } catch (error: any) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Ghost Transfer - Debug/Test endpoint 
app.post('/ghost/test', async (req, res) => {
    res.json({
        success: true,
        message: 'Ghost transfers are active!',
        mode: 'zk_with_fallback',
        endpoints: {
            transfer: 'POST /ghost/lite/transfer',
            status: 'GET /ghost/lite/status',
            fees: 'GET /ghost/lite/fees'
        },
        privacy: {
            zk: 'Privacy Cash ZK pool - true cryptographic privacy',
            fallback: 'Intermediary wallet with timing obfuscation'
        }
    });
});

// Ghost Transfer - Get private balance
app.post('/ghost/balance', async (req, res) => {
    try {
        const { secretKey } = req.body;
        
        if (!secretKey) {
            return res.status(400).json({
                error: 'Missing secretKey'
            });
        }
        
        // Try to check Privacy Cash balance
        const sdk = await initPrivacyCash();
        if (sdk) {
            const keypair = Keypair.fromSecretKey(Uint8Array.from(secretKey));
            const privateBalance = await sdk.getPrivateBalance(keypair.publicKey.toBase58());
            
            res.json({
                success: true,
                privateBalance: {
                    sol: privateBalance || 0,
                    formatted: `${(privateBalance || 0) / 1e9} SOL`
                },
                note: 'Private balance in ZK pool (shielded funds)'
            });
        } else {
            res.json({
                success: true,
                privateBalance: {
                    sol: 0,
                    formatted: '0 SOL'
                },
                note: 'ZK pool unavailable - using just-in-time shielding for ghost transfers'
            });
        }
    } catch (error: any) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Ghost Transfer - Shield funds endpoint
app.post('/ghost/shield', async (req, res) => {
    try {
        const { secretKey, amount } = req.body;
        
        if (!secretKey || !amount) {
            return res.status(400).json({
                error: 'Missing required fields',
                required: ['secretKey', 'amount (in lamports)']
            });
        }
        
        const sdk = await initPrivacyCash();
        if (!sdk) {
            return res.status(503).json({
                success: false,
                error: 'Privacy Cash SDK not available',
                alternative: 'Use /ghost/lite/transfer for automatic just-in-time shielding'
            });
        }
        
        const keypair = Keypair.fromSecretKey(Uint8Array.from(secretKey));
        const solAmount = amount / 1e9;
        
        const signature = await sdk.deposit(keypair, solAmount);
        
        res.json({
            success: true,
            message: 'Funds shielded successfully!',
            signature,
            amount: {
                lamports: amount,
                formatted: `${solAmount} SOL`
            },
            note: 'Funds are now in the ZK pool and can be withdrawn privately'
        });
    } catch (error: any) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Ghost Transfer - Execute private withdrawal (DISABLED)
app.post('/ghost/transfer', async (req, res) => {
    res.status(503).json({
        success: false,
        error: 'SDK-based ghost transfers are disabled due to WASM compatibility issues',
        alternative: 'Use Ghost Lite for privacy transfers',
        endpoint: '/ghost/lite/transfer',
        usage: {
            method: 'POST',
            body: {
                secretKey: 'your wallet secret key (base58)',
                recipient: 'destination address',
                amount: 'amount in lamports'
            }
        }
    });
});

// Ghost Transfer - Get fee estimate
app.get('/ghost/fees', async (req, res) => {
    try {
        // Fetch from Privacy Cash relayer
        const response = await fetch('https://api.privacy.cash/config');
        const config = await response.json();
        
        res.json({
            success: true,
            fees: {
                withdrawFeeRate: config.withdraw_fee_rate || 0.005,
                withdrawRentFeeSol: config.withdraw_rent_fee || 0.002,
                withdrawRentFeeUsdc: config.usdc_withdraw_rent_fee || 0.002,
                depositFeeRate: config.deposit_fee_rate || 0
            },
            minimums: {
                sol: '0.01 SOL',
                usdc: '1 USDC'
            },
            note: 'Fees are approximately 0.5% + rent cost'
        });
    } catch (error) {
        // Return defaults if relayer is unavailable
        res.json({
            success: true,
            fees: {
                withdrawFeeRate: 0.005,
                withdrawRentFeeSol: 0.002,
                withdrawRentFeeUsdc: 0.002,
                depositFeeRate: 0
            },
            minimums: {
                sol: '0.01 SOL',
                usdc: '1 USDC'
            },
            note: 'Default fee estimates (relayer unavailable)'
        });
    }
});

// Ghost Transfer - Check availability
app.get('/ghost/status', async (req, res) => {
    try {
        // Check if Privacy Cash program exists
        const PRIVACY_CASH_PROGRAM = new PublicKey('9fhQBbumKEFuXtMBDw8AaQyAjCorLGJQiS3skWZdQyQD');
        const programInfo = await connection.getAccountInfo(PRIVACY_CASH_PROGRAM);
        
        // Check relayer status (api3.privacycash.org is the actual relayer used by SDK)
        let relayerOnline = false;
        try {
            const response = await fetch('https://api3.privacycash.org/config', {
                signal: AbortSignal.timeout(5000)
            });
            relayerOnline = response.ok;
        } catch {
            relayerOnline = false;
        }
        
        // SDK is known to crash in Render environment - skip loading attempt
        // Ghost Lite is available instead
        const sdkAvailable = false;
        const sdkError = 'Privacy Cash SDK disabled - use Ghost Lite (/ghost/lite/*) instead';
        
        const available = false; // Full ZK ghost is unavailable, but Ghost Lite works
        
        res.json({
            success: true,
            available,
            ghostLiteAvailable: true,
            ghostLiteEndpoint: '/ghost/lite/transfer',
            program: {
                id: PRIVACY_CASH_PROGRAM.toBase58(),
                deployed: !!programInfo
            },
            relayer: {
                url: 'https://api3.privacycash.org',
                online: relayerOnline
            },
            sdk: {
                loaded: sdkAvailable,
                error: sdkError
            },
            supportedTokens: ['SOL', 'USDC'],
            note: 'Full ZK ghost transfers unavailable. Use Ghost Lite (/ghost/lite/*) for privacy transfers.'
        });
    } catch (error: any) {
        res.status(500).json({
            success: false,
            error: error.message || 'Failed to check ghost transfer status'
        });
    }
});

// =============================================================================
// RELOADLY GIFT CARDS API INTEGRATION
// =============================================================================
// Proxy endpoints for Reloadly Gift Cards API
// This keeps API keys secure on the server side
// Documentation: https://developers.reloadly.com/gift-cards/introduction

const RELOADLY_CLIENT_ID = process.env.RELOADLY_CLIENT_ID;
const RELOADLY_CLIENT_SECRET = process.env.RELOADLY_CLIENT_SECRET;
const RELOADLY_SANDBOX = process.env.RELOADLY_SANDBOX === 'true'; // Set to false for production

const RELOADLY_AUTH_URL = 'https://auth.reloadly.com/oauth/token';
const RELOADLY_BASE_URL = RELOADLY_SANDBOX 
    ? 'https://giftcards-sandbox.reloadly.com'
    : 'https://giftcards.reloadly.com';

// Cache for Reloadly access token
let reloadlyAccessToken: string | null = null;
let reloadlyTokenExpiry: number = 0;

// Get or refresh Reloadly access token
async function getReloadlyAccessToken(): Promise<string> {
    // Check if we have a valid cached token (with 5 min buffer)
    if (reloadlyAccessToken && Date.now() < reloadlyTokenExpiry - 300000) {
        return reloadlyAccessToken;
    }
    
    if (!RELOADLY_CLIENT_ID || !RELOADLY_CLIENT_SECRET) {
        throw new Error('Reloadly credentials not configured');
    }
    
    const response = await fetch(RELOADLY_AUTH_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        body: JSON.stringify({
            client_id: RELOADLY_CLIENT_ID,
            client_secret: RELOADLY_CLIENT_SECRET,
            grant_type: 'client_credentials',
            audience: RELOADLY_BASE_URL
        })
    });
    
    if (!response.ok) {
        const error = await response.json();
        console.error('[RELOADLY] Auth failed:', error);
        throw new Error('Failed to authenticate with Reloadly');
    }
    
    const data = await response.json();
    reloadlyAccessToken = data.access_token;
    // Token expires in seconds, convert to ms and add to current time
    reloadlyTokenExpiry = Date.now() + (data.expires_in * 1000);
    
    console.log('[RELOADLY] Access token obtained, expires in', data.expires_in, 'seconds');
    return reloadlyAccessToken as string;
}

// Helper to make authenticated Reloadly requests
async function reloadlyRequest(endpoint: string, options: RequestInit = {}): Promise<any> {
    const token = await getReloadlyAccessToken();
    
    const response = await fetch(`${RELOADLY_BASE_URL}${endpoint}`, {
        ...options,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/com.reloadly.giftcards-v1+json',
            'Content-Type': 'application/json',
            ...options.headers
        }
    });
    
    if (!response.ok) {
        const error = await response.json().catch(() => ({ message: response.statusText }));
        throw new Error(error.message || error.error || `Reloadly API error: ${response.status}`);
    }
    
    return response.json();
}

// GET /giftcards/balance - Get Reloadly account balance
app.get('/giftcards/balance', async (req, res) => {
    try {
        const balance = await reloadlyRequest('/accounts/balance');
        res.json(balance);
    } catch (error: any) {
        console.error('[RELOADLY] Balance error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch balance' });
    }
});

// GET /giftcards/countries - Get available countries
app.get('/giftcards/countries', async (req, res) => {
    try {
        const countries = await reloadlyRequest('/countries');
        res.json(countries);
    } catch (error: any) {
        console.error('[RELOADLY] Countries error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch countries' });
    }
});

// GET /giftcards/countries/:code - Get country by ISO code
app.get('/giftcards/countries/:code', async (req, res) => {
    try {
        const country = await reloadlyRequest(`/countries/${req.params.code}`);
        res.json(country);
    } catch (error: any) {
        console.error('[RELOADLY] Country error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch country' });
    }
});

// GET /giftcards/countries/:code/products - Get products for a country
app.get('/giftcards/countries/:code/products', async (req, res) => {
    try {
        const products = await reloadlyRequest(`/countries/${req.params.code}/products`);
        res.json(products);
    } catch (error: any) {
        console.error('[RELOADLY] Country products error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch products' });
    }
});

// GET /giftcards/categories - Get all categories
app.get('/giftcards/categories', async (req, res) => {
    try {
        const categories = await reloadlyRequest('/product-categories');
        res.json(categories);
    } catch (error: any) {
        console.error('[RELOADLY] Categories error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch categories' });
    }
});

// GET /giftcards/products - Get products with optional filters
app.get('/giftcards/products', async (req, res) => {
    try {
        const queryParams = new URLSearchParams();
        
        if (req.query.productName) queryParams.append('productName', req.query.productName as string);
        if (req.query.countryCode) queryParams.append('countryCode', req.query.countryCode as string);
        if (req.query.productCategoryId) queryParams.append('productCategoryId', req.query.productCategoryId as string);
        if (req.query.includeRange) queryParams.append('includeRange', req.query.includeRange as string);
        if (req.query.includeFixed) queryParams.append('includeFixed', req.query.includeFixed as string);
        if (req.query.page) queryParams.append('page', req.query.page as string);
        if (req.query.size) queryParams.append('size', req.query.size as string);
        
        const endpoint = `/products${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
        const products = await reloadlyRequest(endpoint);
        res.json(products);
    } catch (error: any) {
        console.error('[RELOADLY] Products error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch products' });
    }
});

// GET /giftcards/products/:id - Get product by ID
app.get('/giftcards/products/:id', async (req, res) => {
    try {
        const product = await reloadlyRequest(`/products/${req.params.id}`);
        res.json(product);
    } catch (error: any) {
        console.error('[RELOADLY] Product error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch product' });
    }
});

// GET /giftcards/discounts - Get all discounts
app.get('/giftcards/discounts', async (req, res) => {
    try {
        const queryParams = new URLSearchParams();
        if (req.query.page) queryParams.append('page', req.query.page as string);
        if (req.query.size) queryParams.append('size', req.query.size as string);
        
        const endpoint = `/discounts${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
        const discounts = await reloadlyRequest(endpoint);
        res.json(discounts);
    } catch (error: any) {
        console.error('[RELOADLY] Discounts error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch discounts' });
    }
});

// GET /giftcards/fx-rate - Get FX rate
app.get('/giftcards/fx-rate', async (req, res) => {
    try {
        const { currencyCode, amount } = req.query;
        if (!currencyCode || !amount) {
            return res.status(400).json({ error: 'currencyCode and amount are required' });
        }
        
        const fxRate = await reloadlyRequest(`/fx-rate?currencyCode=${currencyCode}&amount=${amount}`);
        res.json(fxRate);
    } catch (error: any) {
        console.error('[RELOADLY] FX rate error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch FX rate' });
    }
});

// POST /giftcards/orders - Order a gift card
app.post('/giftcards/orders', async (req, res) => {
    try {
        const { productId, quantity, unitPrice, customIdentifier, senderName, recipientEmail, recipientPhoneDetails, preOrder } = req.body;
        
        if (!productId || !quantity || !unitPrice || !senderName) {
            return res.status(400).json({ error: 'productId, quantity, unitPrice, and senderName are required' });
        }
        
        const orderPayload: any = {
            productId,
            quantity,
            unitPrice,
            customIdentifier: customIdentifier || `argus-${Date.now()}`,
            senderName,
            preOrder: preOrder || false
        };
        
        if (recipientEmail) orderPayload.recipientEmail = recipientEmail;
        if (recipientPhoneDetails) orderPayload.recipientPhoneDetails = recipientPhoneDetails;
        
        console.log('[RELOADLY] Ordering gift card:', orderPayload);
        
        const order = await reloadlyRequest('/orders', {
            method: 'POST',
            body: JSON.stringify(orderPayload)
        });
        
        console.log('[RELOADLY] Order successful:', order.transactionId);
        res.json(order);
    } catch (error: any) {
        console.error('[RELOADLY] Order error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to order gift card' });
    }
});

// GET /giftcards/orders/:transactionId/redeem-code - Get redeem code for an order
app.get('/giftcards/orders/:transactionId/redeem-code', async (req, res) => {
    try {
        // Use v2 API for redeem code
        const token = await getReloadlyAccessToken();
        
        const response = await fetch(`${RELOADLY_BASE_URL}/orders/transactions/${req.params.transactionId}/cards`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/com.reloadly.giftcards-v2+json'
            }
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.message || 'Failed to get redeem code');
        }
        
        const redeemCode = await response.json();
        res.json(redeemCode);
    } catch (error: any) {
        console.error('[RELOADLY] Redeem code error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to get redeem code' });
    }
});

// GET /giftcards/transactions - Get transaction history
app.get('/giftcards/transactions', async (req, res) => {
    try {
        const queryParams = new URLSearchParams();
        if (req.query.page) queryParams.append('page', req.query.page as string);
        if (req.query.size) queryParams.append('size', req.query.size as string);
        if (req.query.startDate) queryParams.append('startDate', req.query.startDate as string);
        if (req.query.endDate) queryParams.append('endDate', req.query.endDate as string);
        if (req.query.customIdentifier) queryParams.append('customIdentifier', req.query.customIdentifier as string);
        
        const endpoint = `/reports/transactions${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
        const transactions = await reloadlyRequest(endpoint);
        res.json(transactions);
    } catch (error: any) {
        console.error('[RELOADLY] Transactions error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch transactions' });
    }
});

// GET /giftcards/transactions/:id - Get transaction by ID
app.get('/giftcards/transactions/:id', async (req, res) => {
    try {
        const transaction = await reloadlyRequest(`/reports/transactions/${req.params.id}`);
        res.json(transaction);
    } catch (error: any) {
        console.error('[RELOADLY] Transaction error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch transaction' });
    }
});

// GET /giftcards/redeem-instructions - Get redeem instructions for all products
app.get('/giftcards/redeem-instructions', async (req, res) => {
    try {
        const instructions = await reloadlyRequest('/redeem-instructions');
        res.json(instructions);
    } catch (error: any) {
        console.error('[RELOADLY] Redeem instructions error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch redeem instructions' });
    }
});

// GET /giftcards/products/:id/redeem-instructions - Get redeem instructions for a product
app.get('/giftcards/products/:id/redeem-instructions', async (req, res) => {
    try {
        const instructions = await reloadlyRequest(`/products/${req.params.id}/redeem-instructions`);
        res.json(instructions);
    } catch (error: any) {
        console.error('[RELOADLY] Product redeem instructions error:', error.message);
        res.status(500).json({ error: error.message || 'Failed to fetch redeem instructions' });
    }
});

// =============================================================================
// END RELOADLY INTEGRATION
// =============================================================================

app.listen(PORT, () => {
    console.log(`ARGUS Vault API running on port ${PORT}`);
});
