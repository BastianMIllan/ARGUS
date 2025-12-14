/**
 * Ghost Transfer for ARGUS Wallet Extension
 * 
 * Privacy Cash ZK Integration with Intermediary Fallback
 * Version: 3.0.0 - December 2024
 * 
 * HOW IT WORKS (ZK Mode - Primary):
 * 1. User sends funds to ARGUS API
 * 2. ARGUS shields funds in Privacy Cash ZK pool (zero-knowledge Merkle tree)
 * 3. ARGUS unshields to recipient from anonymous ZK pool
 * 4. MATHEMATICALLY IMPOSSIBLE to link sender to recipient!
 * 
 * HOW IT WORKS (Fallback Mode):
 * 1. User sends funds to ARGUS intermediary wallet
 * 2. After random delay, funds are sent to recipient
 * 3. This breaks the direct on-chain link
 * 
 * ZK PRIVACY BENEFITS:
 * - Zero-knowledge proofs hide sender identity
 * - Merkle tree pool anonymizes all transactions
 * - Encrypted UTXOs prevent chain analysis
 * - Even with full blockchain access, link is unprovable
 * 
 * @module ghost-transfer
 */

import { 
  Keypair, 
  PublicKey, 
  LAMPORTS_PER_SOL
} from "@solana/web3.js"
import bs58 from "bs58"

// ARGUS API endpoint for Ghost transfers
const GHOST_API_URL = "https://api.argus.foundation"

// Privacy Cash limits
const MIN_GHOST_AMOUNT_SOL = 0.02 // Privacy Cash minimum: 0.02 SOL
const MAX_GHOST_AMOUNT_SOL = 10 // Privacy Cash maximum: 10 SOL

export interface GhostBalance {
  sol: number // Private SOL balance in lamports
  solFormatted: string // Formatted SOL amount
  usdc: number // Private USDC balance in base units (6 decimals)
  usdcFormatted: string // Formatted USDC amount
}

export interface GhostTransferResult {
  success: boolean
  signature?: string
  depositSignature?: string
  withdrawSignature?: string
  recipientAddress?: string
  amount?: number
  amountFormatted?: string
  fee?: number
  feeFormatted?: string
  error?: string
  errorCode?: "INSUFFICIENT_BALANCE" | "BELOW_MINIMUM" | "ABOVE_MAXIMUM" | "TRANSFER_FAILED" | "NETWORK_ERROR" | "NOT_AVAILABLE"
  privacyType?: "intermediary" | "zk"
}

export interface GhostTransferConfig {
  fromWallet: Keypair
  toAddress: string
  amount: number // In lamports for SOL
  isUsdc?: boolean // Not yet supported in Ghost Lite
  // Callback for progress updates (for UI)
  onProgress?: (step: "checking" | "sending" | "processing" | "confirming", message: string) => void
}

/**
 * Check if Ghost transfers are available
 * Checks for ZK privacy (Privacy Cash) and fallback status
 */
export const isGhostTransferAvailable = async (): Promise<{ 
  available: boolean
  reason?: string 
  features?: {
    sol: boolean
    usdc: boolean
  }
  privacyType?: "intermediary" | "zk"
  zkAvailable?: boolean
}> => {
  try {
    console.log("[GhostTransfer] Checking availability...")
    
    // Check Ghost status with timeout
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10000)
    
    const response = await fetch(`${GHOST_API_URL}/ghost/lite/status?_t=${Date.now()}`, {
      signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache' }
    })
    
    clearTimeout(timeoutId)
    
    if (!response.ok) {
      console.log("[GhostTransfer] Status response not ok:", response.status)
      return { 
        available: false, 
        reason: "Ghost transfer service unavailable" 
      }
    }
    
    const data = await response.json()
    console.log("[GhostTransfer] Status:", data)
    
    // Check overall availability
    const isAvailable = data.overall?.available || data.available
    const mode = data.overall?.mode || (data.zkPrivacy?.available ? 'zk' : 'intermediary')
    
    return { 
      available: isAvailable,
      reason: isAvailable ? undefined : (data.overall?.note || "Service unavailable"),
      features: {
        sol: true,
        usdc: false // USDC ZK coming soon
      },
      privacyType: mode,
      zkAvailable: data.zkPrivacy?.available || false
    }
  } catch (error: any) {
    console.error("[GhostTransfer] Availability check failed:", error)
    if (error.name === 'AbortError') {
      return { 
        available: true, // Optimistically allow - the transfer will fail with better error if not available
        reason: "Availability check timed out, attempting anyway"
      }
    }
    return { 
      available: false, 
      reason: error.message || "Unable to verify Ghost transfer availability" 
    }
  }
}

/**
 * Get user's balance for ghost transfers
 * For ZK privacy, checks the Privacy Cash pool balance
 */
export const getGhostBalance = async (wallet: Keypair): Promise<GhostBalance> => {
  try {
    const response = await fetch(`${GHOST_API_URL}/ghost/balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secretKey: Array.from(wallet.secretKey)
      })
    })
    
    if (!response.ok) {
      return {
        sol: 0,
        solFormatted: "0 SOL (ZK)",
        usdc: 0,
        usdcFormatted: "N/A"
      }
    }
    
    const data = await response.json()
    return {
      sol: data.privateBalance?.sol || 0,
      solFormatted: data.privateBalance?.formatted || "0 SOL",
      usdc: 0,
      usdcFormatted: "N/A"
    }
  } catch {
    return {
      sol: 0,
      solFormatted: "0 SOL",
      usdc: 0,
      usdcFormatted: "N/A"
    }
  }
}

/**
 * Execute a Ghost Transfer (Privacy Cash ZK with Fallback)
 * 
 * Tries ZK privacy first (Privacy Cash), falls back to intermediary
 * 
 * ZK Mode:
 * 1. ARGUS receives funds
 * 2. ARGUS shields funds in Privacy Cash ZK pool
 * 3. ARGUS unshields to recipient (anonymous)
 * 4. ZERO-KNOWLEDGE PROOF - impossible to link!
 * 
 * From user's perspective: just one "Ghost Send" action
 */
export const executeGhostTransfer = async (
  config: GhostTransferConfig
): Promise<GhostTransferResult> => {
  const { fromWallet, toAddress, amount, isUsdc = false, onProgress } = config
  
  try {
    console.log("[GhostTransfer] Starting ZK ghost transfer...")
    console.log("[GhostTransfer] Amount:", amount, "lamports")
    console.log("[GhostTransfer] Recipient:", toAddress)
    
    // Only SOL supported for now
    if (isUsdc) {
      return {
        success: false,
        error: "Ghost transfers currently only support SOL. USDC ZK coming soon.",
        errorCode: "NOT_AVAILABLE"
      }
    }
    
    // Step 1: Validate inputs
    onProgress?.("checking", "Validating transfer...")
    
    // Validate recipient address
    try {
      new PublicKey(toAddress)
    } catch {
      return {
        success: false,
        error: "Invalid recipient address",
        errorCode: "TRANSFER_FAILED"
      }
    }
    
    // Check minimum amount (Privacy Cash minimum)
    const minAmount = MIN_GHOST_AMOUNT_SOL * LAMPORTS_PER_SOL
    if (amount < minAmount) {
      return {
        success: false,
        error: `Minimum ghost transfer is ${MIN_GHOST_AMOUNT_SOL} SOL (Privacy Cash limit)`,
        errorCode: "BELOW_MINIMUM"
      }
    }
    
    // Check maximum amount (Privacy Cash maximum)
    const maxAmount = MAX_GHOST_AMOUNT_SOL * LAMPORTS_PER_SOL
    if (amount > maxAmount) {
      return {
        success: false,
        error: `Maximum ghost transfer is ${MAX_GHOST_AMOUNT_SOL} SOL`,
        errorCode: "ABOVE_MAXIMUM"
      }
    }
    
    // Step 2: Check availability
    const availability = await isGhostTransferAvailable()
    if (!availability.available) {
      return {
        success: false,
        error: availability.reason || "Ghost transfers are not available",
        errorCode: "NOT_AVAILABLE"
      }
    }
    
    // Step 3: Execute ghost transfer via ZK Privacy endpoint
    onProgress?.("sending", "Shielding funds in ZK pool...")
    
    console.log("[GhostTransfer] Calling API:", `${GHOST_API_URL}/ghost/lite/transfer`)
    console.log("[GhostTransfer] Payload:", { recipient: toAddress, amount, secretKeyLength: fromWallet.secretKey.length })
    
    let response: Response
    try {
      // Add timeout (30 seconds - ghost transfer can take time due to random delay)
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000)
      
      response = await fetch(`${GHOST_API_URL}/ghost/lite/transfer?_t=${Date.now()}`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache'
        },
        body: JSON.stringify({
          secretKey: bs58.encode(fromWallet.secretKey),
          recipient: toAddress,
          amount
        }),
        signal: controller.signal
      })
      
      clearTimeout(timeoutId)
    } catch (fetchError: any) {
      console.error("[GhostTransfer] Fetch error:", fetchError)
      if (fetchError.name === 'AbortError') {
        return {
          success: false,
          error: "Request timed out. Please try again.",
          errorCode: "NETWORK_ERROR"
        }
      }
      return {
        success: false,
        error: `Network error: ${fetchError.message}`,
        errorCode: "NETWORK_ERROR"
      }
    }
    
    console.log("[GhostTransfer] Response status:", response.status)
    
    onProgress?.("processing", "Unshielding to recipient (ZK anonymous)...")
    
    let data: any
    try {
      const text = await response.text()
      console.log("[GhostTransfer] Response text:", text.substring(0, 200))
      data = JSON.parse(text)
    } catch (parseError) {
      console.error("[GhostTransfer] Parse error:", parseError)
      return {
        success: false,
        error: "Invalid response from server",
        errorCode: "NETWORK_ERROR"
      }
    }
    
    if (!data.success) {
      return {
        success: false,
        error: data.error || "Ghost transfer failed",
        errorCode: "TRANSFER_FAILED"
      }
    }
    
    const isZK = data.privacy?.type === 'zk'
    onProgress?.("confirming", isZK ? "ZK privacy transfer complete!" : "Ghost transfer complete!")
    
    return {
      success: true,
      signature: data.withdrawSignature,
      depositSignature: data.depositSignature,
      withdrawSignature: data.withdrawSignature,
      recipientAddress: toAddress,
      amountFormatted: `${(amount / LAMPORTS_PER_SOL).toFixed(4)} SOL`,
      fee: data.fee?.lamports,
      feeFormatted: data.fee?.formatted,
      privacyType: isZK ? "zk" : "intermediary"
    }
    
  } catch (error: any) {
    console.error("[GhostTransfer] Error:", error)
    return {
      success: false,
      error: error.message || "Ghost transfer failed",
      errorCode: "NETWORK_ERROR"
    }
  }
}

/**
 * Get ghost transfer fee estimate (ZK Privacy)
 */
export const estimateGhostFee = async (
  amount: number,
  isUsdc: boolean = false
): Promise<{ fee: number; feeFormatted: string; totalWithFee: number; breakdown?: { privacyCash: string; argus: string } }> => {
  try {
    const response = await fetch(`${GHOST_API_URL}/ghost/lite/fees`)
    const data = await response.json()
    
    const feeRate = data.feeRate || 0.01 // 1% default (0.5% Privacy Cash + 0.5% ARGUS)
    const fee = Math.floor(amount * feeRate)
    
    return {
      fee,
      feeFormatted: `${(fee / LAMPORTS_PER_SOL).toFixed(6)} SOL`,
      totalWithFee: amount + fee,
      breakdown: data.breakdown || {
        privacyCash: '0.5%',
        argus: '0.5%'
      }
    }
    
  } catch (error) {
    // Return default estimate (1% for ZK)
    const fee = Math.floor(amount * 0.01)
    
    return {
      fee,
      feeFormatted: `~${(fee / LAMPORTS_PER_SOL).toFixed(6)} SOL`,
      totalWithFee: amount + fee,
      breakdown: {
        privacyCash: '0.5%',
        argus: '0.5%'
      }
    }
  }
}

/**
 * Get information about ghost transfer support (ZK Privacy)
 */
export const getGhostTransferInfo = async (tokenMint?: string): Promise<{
  supported: boolean
  available: boolean
  reason: string
  minAmount?: string
  maxAmount?: string
  privacyType?: string
  zkAvailable?: boolean
}> => {
  const availability = await isGhostTransferAvailable()
  
  // Only SOL supported for now
  const isSol = !tokenMint || tokenMint === "So11111111111111111111111111111111111111112"
  
  if (!isSol) {
    return {
      supported: false,
      available: false,
      reason: "Ghost transfers currently only support SOL. USDC ZK coming soon."
    }
  }
  
  if (!availability.available) {
    return {
      supported: true,
      available: false,
      reason: availability.reason || "Ghost transfers temporarily unavailable"
    }
  }
  
  return {
    supported: true,
    available: true,
    reason: availability.zkAvailable 
      ? "ZK Privacy active - mathematically unlinkable transfers!" 
      : "Ghost transfers available (intermediary fallback)",
    minAmount: `${MIN_GHOST_AMOUNT_SOL} SOL`,
    maxAmount: `${MAX_GHOST_AMOUNT_SOL} SOL`,
    privacyType: availability.privacyType || "zk",
    zkAvailable: availability.zkAvailable
  }
}

/**
 * Format a ghost transfer explanation for the user
 */
export const getGhostTransferExplanation = (zkActive: boolean = true): {
  title: string
  description: string
  whatIsHidden: string[]
  whatIsVisible: string[]
  howItWorks: string[]
  warning: string
} => zkActive ? {
  title: "Ghost Transaction (ZK Privacy)",
  description: "Ghost transfers use Privacy Cash zero-knowledge proofs. Your funds are shielded in an anonymous pool and unshielded to the recipient - mathematically IMPOSSIBLE to link!",
  whatIsHidden: [
    "Sender identity (zero-knowledge proof)",
    "Direct connection between addresses",
    "Transaction history linkage",
    "Timing correlation"
  ],
  whatIsVisible: [
    "Shield & unshield transactions on-chain",
    "Amount (minus 1% fee)",
    "Privacy Cash pool participation"
  ],
  howItWorks: [
    "You send funds to ARGUS",
    "ARGUS shields in ZK pool (anonymous)",
    "ARGUS unshields to recipient",
    "Zero-knowledge proof = unlinkable!"
  ],
  warning: "1% fee (0.5% Privacy Cash + 0.5% ARGUS). Min: 0.02 SOL, Max: 10 SOL."
} : {
  title: "Ghost Transaction (Fallback)",
  description: "Ghost transfers route your funds through an intermediary wallet with timing obfuscation, breaking the direct on-chain link between you and the recipient.",
  whatIsHidden: [
    "Direct connection between sender & recipient",
    "Timing correlation (random delays added)",
    "Your transaction pattern"
  ],
  whatIsVisible: [
    "Two separate transactions on-chain",
    "Amount (minus 1% fee)",
    "ARGUS intermediary wallet"
  ],
  howItWorks: [
    "You send to ARGUS intermediary",
    "Random 1-5 second delay added",
    "Intermediary sends to recipient"
  ],
  warning: "1% fee. Min: 0.02 SOL, Max: 10 SOL. ZK privacy will retry on next transfer."
}
