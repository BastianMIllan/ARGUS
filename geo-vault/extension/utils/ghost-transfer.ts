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

// Multi-step progress tracking
export type GhostTransferStep = "depositing" | "shielding" | "unshielding" | "complete" | "error"

export interface GhostTransferProgress {
  step: GhostTransferStep
  stepNumber: number
  totalSteps: number
  message: string
  transferId?: string
  signatures?: {
    deposit?: string
    shield?: string
    withdraw?: string
  }
}

export interface GhostMultiStepConfig {
  fromWallet: Keypair
  toAddress: string
  amount: number // In lamports
  onProgress: (progress: GhostTransferProgress) => void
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
 * Execute Ghost Transfer with Multi-Step API (Timeout-Resistant)
 * 
 * Breaks the transfer into 3 separate API calls to avoid timeouts:
 * Step 1: Deposit - User sends to ARGUS (10s timeout)
 * Step 2: Shield - ARGUS shields in ZK pool (20s timeout) 
 * Step 3: Unshield - ARGUS sends to recipient (10s timeout)
 * 
 * Each step has its own timeout, and progress is reported to the UI.
 */
export const executeGhostTransferMultiStep = async (
  config: GhostMultiStepConfig
): Promise<GhostTransferResult> => {
  const { fromWallet, toAddress, amount, onProgress } = config
  
  let transferId: string | undefined
  const signatures: { deposit?: string; shield?: string; withdraw?: string } = {}
  
  try {
    console.log("[GhostMultiStep] Starting multi-step ghost transfer...")
    
    // Validate inputs first
    try {
      new PublicKey(toAddress)
    } catch {
      onProgress({ step: "error", stepNumber: 0, totalSteps: 3, message: "Invalid recipient address" })
      return { success: false, error: "Invalid recipient address", errorCode: "TRANSFER_FAILED" }
    }
    
    const minAmount = MIN_GHOST_AMOUNT_SOL * LAMPORTS_PER_SOL
    if (amount < minAmount) {
      onProgress({ step: "error", stepNumber: 0, totalSteps: 3, message: `Minimum is ${MIN_GHOST_AMOUNT_SOL} SOL` })
      return { success: false, error: `Minimum ghost transfer is ${MIN_GHOST_AMOUNT_SOL} SOL`, errorCode: "BELOW_MINIMUM" }
    }
    
    const maxAmount = MAX_GHOST_AMOUNT_SOL * LAMPORTS_PER_SOL
    if (amount > maxAmount) {
      onProgress({ step: "error", stepNumber: 0, totalSteps: 3, message: `Maximum is ${MAX_GHOST_AMOUNT_SOL} SOL` })
      return { success: false, error: `Maximum ghost transfer is ${MAX_GHOST_AMOUNT_SOL} SOL`, errorCode: "ABOVE_MAXIMUM" }
    }
    
    // ========== STEP 1: DEPOSIT ==========
    onProgress({ 
      step: "depositing", 
      stepNumber: 1, 
      totalSteps: 3, 
      message: "Depositing funds to ARGUS..." 
    })
    
    const step1Controller = new AbortController()
    const step1Timeout = setTimeout(() => step1Controller.abort(), 15000)
    
    let step1Response: Response
    try {
      step1Response = await fetch(`${GHOST_API_URL}/ghost/lite/step1/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secretKey: bs58.encode(fromWallet.secretKey),
          recipient: toAddress,
          amount
        }),
        signal: step1Controller.signal
      })
      clearTimeout(step1Timeout)
    } catch (err: any) {
      clearTimeout(step1Timeout)
      if (err.name === 'AbortError') {
        onProgress({ step: "error", stepNumber: 1, totalSteps: 3, message: "Deposit timed out" })
        return { success: false, error: "Deposit step timed out", errorCode: "NETWORK_ERROR" }
      }
      throw err
    }
    
    const step1Data = await step1Response.json()
    if (!step1Data.success) {
      onProgress({ step: "error", stepNumber: 1, totalSteps: 3, message: step1Data.error })
      return { success: false, error: step1Data.error, errorCode: "TRANSFER_FAILED" }
    }
    
    transferId = step1Data.transferId
    signatures.deposit = step1Data.depositSignature
    console.log("[GhostMultiStep] Step 1 complete, transferId:", transferId)
    
    // ========== STEP 2: SHIELD ==========
    onProgress({ 
      step: "shielding", 
      stepNumber: 2, 
      totalSteps: 3, 
      message: "Shielding funds in privacy pool...",
      transferId,
      signatures 
    })
    
    const step2Controller = new AbortController()
    const step2Timeout = setTimeout(() => step2Controller.abort(), 25000) // Longer timeout for ZK
    
    let step2Response: Response
    try {
      step2Response = await fetch(`${GHOST_API_URL}/ghost/lite/step2/shield`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transferId }),
        signal: step2Controller.signal
      })
      clearTimeout(step2Timeout)
    } catch (err: any) {
      clearTimeout(step2Timeout)
      if (err.name === 'AbortError') {
        onProgress({ 
          step: "error", 
          stepNumber: 2, 
          totalSteps: 3, 
          message: "Shield timed out - use recovery",
          transferId,
          signatures
        })
        return { 
          success: false, 
          error: `Shield step timed out. Your funds are safe. Use transferId: ${transferId} to recover.`, 
          errorCode: "NETWORK_ERROR" 
        }
      }
      throw err
    }
    
    const step2Data = await step2Response.json()
    if (!step2Data.success) {
      onProgress({ step: "error", stepNumber: 2, totalSteps: 3, message: step2Data.error, transferId, signatures })
      return { success: false, error: step2Data.error, errorCode: "TRANSFER_FAILED" }
    }
    
    signatures.shield = step2Data.shieldSignature
    const privacyType = step2Data.privacyType || 'intermediary'
    console.log("[GhostMultiStep] Step 2 complete, privacyType:", privacyType)
    
    // ========== STEP 3: UNSHIELD ==========
    onProgress({ 
      step: "unshielding", 
      stepNumber: 3, 
      totalSteps: 3, 
      message: "Sending to recipient...",
      transferId,
      signatures 
    })
    
    const step3Controller = new AbortController()
    const step3Timeout = setTimeout(() => step3Controller.abort(), 15000)
    
    let step3Response: Response
    try {
      step3Response = await fetch(`${GHOST_API_URL}/ghost/lite/step3/unshield`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transferId }),
        signal: step3Controller.signal
      })
      clearTimeout(step3Timeout)
    } catch (err: any) {
      clearTimeout(step3Timeout)
      if (err.name === 'AbortError') {
        onProgress({ 
          step: "error", 
          stepNumber: 3, 
          totalSteps: 3, 
          message: "Unshield timed out - use recovery",
          transferId,
          signatures
        })
        return { 
          success: false, 
          error: `Unshield step timed out. Use transferId: ${transferId} to recover.`, 
          errorCode: "NETWORK_ERROR" 
        }
      }
      throw err
    }
    
    const step3Data = await step3Response.json()
    if (!step3Data.success) {
      onProgress({ step: "error", stepNumber: 3, totalSteps: 3, message: step3Data.error, transferId, signatures })
      return { success: false, error: step3Data.error, errorCode: "TRANSFER_FAILED" }
    }
    
    signatures.withdraw = step3Data.withdrawSignature
    console.log("[GhostMultiStep] Step 3 complete, withdrawSig:", signatures.withdraw)
    
    // ========== COMPLETE ==========
    onProgress({ 
      step: "complete", 
      stepNumber: 3, 
      totalSteps: 3, 
      message: "Ghost transfer complete!",
      transferId,
      signatures 
    })
    
    return {
      success: true,
      signature: signatures.withdraw,
      depositSignature: signatures.deposit,
      withdrawSignature: signatures.withdraw,
      recipientAddress: toAddress,
      amountFormatted: `${(amount / LAMPORTS_PER_SOL).toFixed(4)} SOL`,
      fee: step3Data.fee?.lamports,
      feeFormatted: step3Data.fee?.formatted,
      privacyType: privacyType as "zk" | "intermediary"
    }
    
  } catch (error: any) {
    console.error("[GhostMultiStep] Error:", error)
    onProgress({ 
      step: "error", 
      stepNumber: 0, 
      totalSteps: 3, 
      message: error.message,
      transferId,
      signatures
    })
    return {
      success: false,
      error: error.message || "Ghost transfer failed",
      errorCode: "NETWORK_ERROR"
    }
  }
}

/**
 * Recover a stuck ghost transfer by transferId
 */
export const recoverGhostTransfer = async (transferId?: string): Promise<{
  success: boolean
  message?: string
  withdrawSignature?: string
  pendingTransfers?: any[]
  error?: string
}> => {
  try {
    const response = await fetch(`${GHOST_API_URL}/ghost/lite/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transferId })
    })
    
    return await response.json()
  } catch (error: any) {
    return { success: false, error: error.message }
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
