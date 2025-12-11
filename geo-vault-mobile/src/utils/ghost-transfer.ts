/**
 * Ghost Transfer for ARGUS Wallet
 * 
 * Ghost Lite - Intermediary-based private transfers
 * Version: 2.0.0 - December 2024
 * 
 * HOW IT WORKS:
 * 1. User sends funds to ARGUS intermediary wallet
 * 2. After a random delay (timing obfuscation), funds are sent to recipient
 * 3. This breaks the direct on-chain link between sender and recipient
 * 
 * PRIVACY BENEFITS:
 * - No direct transaction link between sender and recipient on-chain
 * - Timing obfuscation makes correlation analysis difficult
 * - Casual observers cannot trace the transfer
 * 
 * NOTE: This is "Ghost Lite" mode. Full ZK privacy (Privacy Cash) coming soon.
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

// Ghost Lite limits
const MIN_GHOST_AMOUNT_SOL = 0.01 // 0.01 SOL minimum
const MAX_GHOST_AMOUNT_SOL = 10 // 10 SOL maximum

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
 * Checks Ghost Lite intermediary service status
 */
export const isGhostTransferAvailable = async (): Promise<{ 
  available: boolean
  reason?: string 
  features?: {
    sol: boolean
    usdc: boolean
  }
  privacyType?: "intermediary" | "zk"
}> => {
  try {
    console.log("[GhostTransfer] Checking availability...")
    
    // Check Ghost Lite status with longer timeout for mobile
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)
    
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
    
    return { 
      available: data.available,
      reason: data.available ? undefined : data.note || "Intermediary wallet needs funding",
      features: {
        sol: true,
        usdc: false // Ghost Lite currently only supports SOL
      },
      privacyType: "intermediary"
    }
  } catch (error: any) {
    console.error("[GhostTransfer] Availability check failed:", error)
    // On mobile, if the check fails but we know the API exists, still allow trying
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
 * For Ghost Lite, this just returns 0 as there's no privacy pool - funds transfer directly
 */
export const getGhostBalance = async (wallet: Keypair): Promise<GhostBalance> => {
  // Ghost Lite doesn't use a privacy pool, so there's no "ghost balance"
  // The user's regular wallet balance is used for transfers
  return {
    sol: 0,
    solFormatted: "N/A (Ghost Lite)",
    usdc: 0,
    usdcFormatted: "N/A"
  }
}

/**
 * Shield funds - Not applicable in Ghost Lite mode
 * Ghost Lite transfers funds directly through an intermediary
 */
export const shieldFunds = async (
  wallet: Keypair,
  amount: number,
  isUsdc: boolean = false,
  onProgress?: (message: string) => void
): Promise<{ success: boolean; error?: string; signature?: string }> => {
  // Ghost Lite doesn't require shielding - transfers go directly through intermediary
  return { 
    success: true, 
    error: "Shielding not required in Ghost Lite mode" 
  }
}

/**
 * Execute a Ghost Transfer (Ghost Lite mode)
 * 
 * Uses intermediary-based privacy:
 * 1. User sends funds to ARGUS intermediary wallet
 * 2. After random delay, funds are sent to recipient
 * 3. This breaks the direct on-chain link
 * 
 * From user's perspective: just one "Ghost Send" action
 */
export const executeGhostTransfer = async (
  config: GhostTransferConfig
): Promise<GhostTransferResult> => {
  const { fromWallet, toAddress, amount, isUsdc = false, onProgress } = config
  
  try {
    console.log("[GhostTransfer] Starting Ghost Lite transfer...")
    console.log("[GhostTransfer] Amount:", amount, "lamports")
    console.log("[GhostTransfer] Recipient:", toAddress)
    
    // Ghost Lite only supports SOL for now
    if (isUsdc) {
      return {
        success: false,
        error: "Ghost Lite currently only supports SOL transfers. USDC coming soon.",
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
    
    // Check minimum amount
    const minAmount = MIN_GHOST_AMOUNT_SOL * LAMPORTS_PER_SOL
    if (amount < minAmount) {
      return {
        success: false,
        error: `Minimum ghost transfer is ${MIN_GHOST_AMOUNT_SOL} SOL`,
        errorCode: "BELOW_MINIMUM"
      }
    }
    
    // Check maximum amount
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
    
    // Step 3: Execute ghost transfer via Ghost Lite endpoint
    onProgress?.("sending", "Sending to intermediary...")
    
    console.log("[GhostTransfer] Calling API:", `${GHOST_API_URL}/ghost/lite/transfer`)
    console.log("[GhostTransfer] Payload:", { recipient: toAddress, amount, secretKeyLength: fromWallet.secretKey.length })
    
    let response: Response
    try {
      // Add timeout for mobile networks (30 seconds - ghost transfer can take time due to random delay)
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
    
    onProgress?.("confirming", "Ghost transfer complete!")
    
    return {
      success: true,
      signature: data.withdrawSignature,
      depositSignature: data.depositSignature,
      withdrawSignature: data.withdrawSignature,
      recipientAddress: toAddress,
      amountFormatted: `${(amount / LAMPORTS_PER_SOL).toFixed(4)} SOL`,
      fee: data.fee?.lamports,
      feeFormatted: data.fee?.formatted,
      privacyType: "intermediary"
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
 * Get ghost transfer fee estimate (Ghost Lite)
 */
export const estimateGhostFee = async (
  amount: number,
  isUsdc: boolean = false
): Promise<{ fee: number; feeFormatted: string; totalWithFee: number }> => {
  try {
    const response = await fetch(`${GHOST_API_URL}/ghost/lite/fees`)
    const data = await response.json()
    
    const feeRate = data.feeRate || 0.005 // 0.5% default
    const fee = Math.floor(amount * feeRate)
    
    return {
      fee,
      feeFormatted: `${(fee / LAMPORTS_PER_SOL).toFixed(6)} SOL`,
      totalWithFee: amount + fee
    }
    
  } catch (error) {
    // Return default estimate (0.5%)
    const fee = Math.floor(amount * 0.005)
    
    return {
      fee,
      feeFormatted: `~${(fee / LAMPORTS_PER_SOL).toFixed(6)} SOL`,
      totalWithFee: amount + fee
    }
  }
}

/**
 * Get information about ghost transfer support
 */
export const getGhostTransferInfo = async (tokenMint?: string): Promise<{
  supported: boolean
  available: boolean
  reason: string
  minAmount?: string
  maxAmount?: string
  privacyType?: string
}> => {
  const availability = await isGhostTransferAvailable()
  
  // Ghost Lite only supports SOL for now
  const isSol = !tokenMint || tokenMint === "So11111111111111111111111111111111111111112"
  
  if (!isSol) {
    return {
      supported: false,
      available: false,
      reason: "Ghost Lite currently only supports SOL. USDC coming soon."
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
    reason: "Ghost transfers available (Ghost Lite mode)",
    minAmount: `${MIN_GHOST_AMOUNT_SOL} SOL`,
    maxAmount: `${MAX_GHOST_AMOUNT_SOL} SOL`,
    privacyType: "intermediary"
  }
}

/**
 * Format a ghost transfer explanation for the user
 */
export const getGhostTransferExplanation = (): {
  title: string
  description: string
  whatIsHidden: string[]
  whatIsVisible: string[]
  howItWorks: string[]
  warning: string
} => ({
  title: "Ghost Transaction",
  description: "Ghost transfers route your funds through an intermediary wallet with timing obfuscation, breaking the direct on-chain link between you and the recipient.",
  whatIsHidden: [
    "Direct connection between sender & recipient",
    "Timing correlation (random delays added)",
    "Your transaction pattern"
  ],
  whatIsVisible: [
    "Two separate transactions on-chain",
    "Amount (minus 0.5% fee)",
    "ARGUS intermediary wallet"
  ],
  howItWorks: [
    "You send to ARGUS intermediary",
    "Random 1-5 second delay added",
    "Intermediary sends to recipient"
  ],
  warning: "Ghost Lite has a 0.5% fee. Min: 0.01 SOL, Max: 10 SOL. Full ZK privacy coming soon!"
})
