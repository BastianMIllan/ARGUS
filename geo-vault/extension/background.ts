import { Storage } from "@plasmohq/storage"
import { Keypair, Transaction, Connection, VersionedTransaction } from "@solana/web3.js"
import * as bip39 from "bip39"
import bs58 from "bs58"
import nacl from "tweetnacl"
import { FEATURES } from "./utils/feature-flags"

const storage = new Storage()
const RPC_URL = "https://api.mainnet-beta.solana.com"
const API_URL = "https://argus-api-gpcu.onrender.com"

// Enroll voice fingerprint - defined here to avoid dynamic import issues
async function enrollVoiceFingerprintAPI(publicKey: string, fingerprint: string): Promise<any> {
  const res = await fetch(`${API_URL}/auth/voice/enroll`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ publicKey, fingerprint })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || "Failed to enroll voice")
  return data
}

// Server-side password functions
async function setServerPassword(publicKey: string, password: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/auth/set-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKey, password })
    })
    return res.ok
  } catch (e) {
    console.error("Failed to set server password:", e)
    return false
  }
}

async function checkServerPassword(publicKey: string): Promise<{ hasPassword: boolean; exists: boolean }> {
  try {
    const res = await fetch(`${API_URL}/auth/check/${publicKey}`)
    if (!res.ok) return { hasPassword: false, exists: false }
    return await res.json()
  } catch (e) {
    console.error("Failed to check server password:", e)
    return { hasPassword: false, exists: false }
  }
}

async function verifyServerPassword(publicKey: string, password: string): Promise<{ success: boolean; hasPassword: boolean }> {
  try {
    const res = await fetch(`${API_URL}/auth/verify-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicKey, password })
    })
    const data = await res.json()
    return { success: data.success, hasPassword: data.hasPassword ?? false }
  } catch (e) {
    console.error("Failed to verify server password:", e)
    return { success: false, hasPassword: false }
  }
}

// Hash password using SHA-256
async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(password)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

// Session storage helper - clears when browser closes
const sessionStorage = {
  async get<T>(key: string): Promise<T | undefined> {
    const result = await chrome.storage.session.get(key)
    return result[key] as T | undefined
  },
  async set(key: string, value: any): Promise<void> {
    await chrome.storage.session.set({ [key]: value })
  },
  async remove(key: string): Promise<void> {
    await chrome.storage.session.remove(key)
  }
}

// Store connected sites
interface ConnectedSite {
  origin: string
  title: string
  icon: string
  connectedAt: number
}

// Pending requests waiting for user approval
interface PendingRequest {
  id: string
  type: 'connect' | 'sign_transaction' | 'sign_message' | 'sign_and_send'
  origin: string
  title: string
  icon: string
  data: any
  resolve: (value: any) => void
  reject: (reason: any) => void
}

const pendingRequests: Map<string, PendingRequest> = new Map()

// Pending USB device selection (survives popup close/reopen)
interface PendingUsbDevice {
  publicKey: string
  walletIndex: number // Store which wallet was being edited
  device: {
    vendorId: number
    productId: number
    serialNumber: string
    productName: string
  }
  timestamp: number
}

interface PendingBluetoothDevice {
  publicKey: string
  walletIndex: number
  device: {
    id: string
    name: string
  }
  timestamp: number
}

let pendingUsbDevice: PendingUsbDevice | null = null
let pendingBluetoothDevice: PendingBluetoothDevice | null = null

// Listen for extension installation
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    // First time install - open onboarding
    const isOnboarded = await storage.get("onboarded")
    
    if (!isOnboarded) {
      chrome.tabs.create({
        url: chrome.runtime.getURL("tabs/onboarding/index.html")
      })
    }
  }
})

// Forward messages to offscreen document for voice recording
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target === 'offscreen') {
    console.log('[Background] Forwarding to offscreen:', message.type)
    // The offscreen document will also receive this message via its own listener
    // We need to use a different approach - send via chrome.runtime.sendMessage
    // but it will broadcast to all contexts including offscreen
    
    // Just return false to let other listeners (including offscreen) handle it
    return false
  }
  
  // Handle request to open side panel from popup
  if (message.type === 'OPEN_SIDE_PANEL' && message.windowId) {
    console.log('[Background] Opening side panel for window:', message.windowId)
    chrome.sidePanel.open({ windowId: message.windowId }).catch(e => {
      console.error('[Background] Failed to open side panel:', e)
    })
    return false
  }
})

// Handle messages from onboarding page
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "CHECK_WALLET_STATUS") {
    checkWalletStatus()
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  if (message.type === "GENERATE_WALLET") {
    generateWallet(message.password)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  if (message.type === "IMPORT_WALLET") {
    importWallet(message.seedPhrase, message.privateKey, message.password)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  // Import wallet with existing password (wallet already exists on server)
  if (message.type === "IMPORT_WALLET_EXISTING") {
    importWalletExisting(message.seedPhrase, message.privateKey, message.password)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  // Derive public key from seed phrase or private key (without creating wallet)
  if (message.type === "DERIVE_PUBLIC_KEY") {
    (async () => {
      try {
        console.log("[ARGUS BG] DERIVE_PUBLIC_KEY received, seedPhrase:", !!message.seedPhrase, "privateKey:", !!message.privateKey)
        const result = await derivePublicKey(message.seedPhrase, message.privateKey)
        console.log("[ARGUS BG] DERIVE_PUBLIC_KEY result:", result)
        sendResponse(result)
      } catch (error: any) {
        console.error("[ARGUS BG] DERIVE_PUBLIC_KEY error:", error)
        sendResponse({ success: false, error: error.message })
      }
    })()
    return true
  }

  if (message.type === "GET_MNEMONIC_FOR_DERIVATION") {
    getMnemonicForDerivation()
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  if (message.type === "LINK_SEED_PHRASE") {
    linkSeedPhrase(message.seedPhrase, message.password)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  if (message.type === "DERIVE_NEW_WALLET") {
    deriveNewWallet(message.index)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  if (message.type === "COMPLETE_ONBOARDING") {
    completeOnboarding(message.username, message.password, message.publicKey, message.secretKey, message.seedPhrase)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true // Keep channel open for async response
  }
  
  if (message.type === "ONBOARDING_COMPLETE") {
    storage.set("onboarded", true)
    sendResponse({ success: true })
  }
  
  if (message.type === "UNLOCK_WALLET") {
    unlockWallet(message.password)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  // Relay voice verification complete message to all extension pages (popup)
  if (message.type === "VOICE_VERIFICATION_COMPLETE") {
    console.log("[Background] Relaying VOICE_VERIFICATION_COMPLETE:", message)
    // Broadcast to all extension views (popup, etc.)
    chrome.runtime.sendMessage(message).catch(() => {
      // Ignore errors if no listeners
    })
    sendResponse({ received: true })
    return true
  }

  // Voice unlock - verifies voice authentication was done client-side
  if (message.type === "UNLOCK_WALLET_VOICE") {
    (async () => {
      try {
        console.log("[Background] UNLOCK_WALLET_VOICE received:", message)
        
        const { walletAddress } = message
        
        // Get wallet public key from storage (stored as "publicKey" not in array)
        const storedPublicKey = await storage.get<string>("publicKey")
        console.log("[Background] Stored publicKey:", storedPublicKey)
        
        // Verify the wallet address matches
        if (walletAddress && walletAddress !== storedPublicKey) {
          console.error("[Background] Wallet address mismatch")
          sendResponse({ success: false, error: "Wallet address mismatch" })
          return
        }
        
        if (!storedPublicKey) {
          console.error("[Background] No wallet found in storage")
          sendResponse({ success: false, error: "Wallet not found" })
          return
        }
        
        // Voice was already verified client-side, so we just unlock
        // Set session as unlocked - use same key as password unlock
        console.log("[Background] Setting wallet as unlocked via voice...")
        await sessionStorage.set("locked", true) // true = unlocked (session exists)
        
        console.log("[Background] Voice unlock successful!")
        sendResponse({ success: true })
      } catch (error: any) {
        console.error("[Background] Voice unlock error:", error)
        sendResponse({ success: false, error: error.message || "Voice unlock failed" })
      }
    })()
    return true
  }

  // Save voice fingerprint after enrollment
  if (message.type === "SAVE_VOICE_FINGERPRINT") {
    (async () => {
      try {
        console.log("[Background] SAVE_VOICE_FINGERPRINT received:", { 
          hasFingerprint: !!message.fingerprint, 
          publicKey: message.publicKey,
          fingerprintLength: message.fingerprint?.length
        })
        
        const { fingerprint, publicKey } = message
        if (!fingerprint) {
          console.error("[Background] No fingerprint provided")
          sendResponse({ success: false, error: "Fingerprint required" })
          return
        }
        
        // Try to get wallet public key from multiple sources
        let walletPublicKey = publicKey
        
        if (!walletPublicKey) {
          // The wallet is stored as "publicKey" directly, not "wallets" array
          walletPublicKey = await storage.get<string>("publicKey")
          console.log("[Background] PublicKey from storage:", walletPublicKey)
        }
        
        if (!walletPublicKey) {
          // Try chrome.storage.local directly
          const stored = await chrome.storage.local.get(['publicKey', 'wallets'])
          console.log("[Background] Chrome storage:", stored)
          
          walletPublicKey = stored.publicKey
          
          if (!walletPublicKey && stored.wallets && Array.isArray(stored.wallets) && stored.wallets.length > 0) {
            walletPublicKey = stored.wallets[0].publicKey
          }
        }
        
        console.log("[Background] Final wallet public key:", walletPublicKey)
        
        if (!walletPublicKey) {
          console.error("[Background] No wallet public key found")
          sendResponse({ success: false, error: "No wallet found" })
          return
        }
        
        // Save to server via API
        console.log("[Background] Calling enrollVoiceFingerprint API...")
        const result = await enrollVoiceFingerprintAPI(walletPublicKey, fingerprint)
        
        console.log("[Background] Voice fingerprint saved successfully:", result)
        sendResponse({ success: true })
      } catch (error: any) {
        console.error("[Background] Failed to save voice fingerprint:", error)
        sendResponse({ success: false, error: error.message || "Failed to save voice fingerprint" })
      }
    })()
    return true
  }

  if (message.type === "VERIFY_PASSWORD") {
    verifyPassword(message.password)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  // Verify password against SERVER (for security layer operations)
  // Each wallet/vault has its own password stored on the server
  if (message.type === "VERIFY_SERVER_PASSWORD") {
    (async () => {
      try {
        const { publicKey, password } = message
        if (!publicKey || !password) {
          sendResponse({ success: false, error: "Missing publicKey or password" })
          return
        }
        
        // Always verify against server for the specific wallet's password
        // Each vault has its own password set during vault creation
        const serverResult = await verifyServerPassword(publicKey, password)
        if (!serverResult.success) {
          sendResponse({ success: false, error: "Incorrect vault password" })
          return
        }
        
        sendResponse({ success: true })
      } catch (error: any) {
        sendResponse({ success: false, error: error.message || "Verification failed" })
      }
    })()
    return true
  }

  // Verify password (for checking if current password is correct)
  if (message.type === "VERIFY_PASSWORD") {
    (async () => {
      try {
        const { password } = message
        if (!password) {
          sendResponse({ success: false, error: "Password required" })
          return
        }
        
        const result = await verifyPassword(password)
        sendResponse({ success: result.success })
      } catch (error: any) {
        sendResponse({ success: false, error: error.message })
      }
    })()
    return true
  }

  // Change password (requires old password, updates both local and server)
  if (message.type === "CHANGE_PASSWORD") {
    (async () => {
      try {
        const { publicKey, oldPassword, newPassword } = message
        if (!publicKey || !oldPassword || !newPassword) {
          sendResponse({ success: false, error: "Missing required fields" })
          return
        }
        
        // Verify old password locally first
        const localResult = await verifyPassword(oldPassword)
        if (!localResult.success) {
          sendResponse({ success: false, error: "Current password is incorrect" })
          return
        }
        
        // Change password on server
        const { changeServerPassword } = await import("~utils/api")
        const serverResult = await changeServerPassword(publicKey, oldPassword, newPassword)
        if (!serverResult.success) {
          sendResponse({ success: false, error: serverResult.error || "Failed to change password on server" })
          return
        }
        
        // Update local password
        const storage = await chrome.storage.local.get(["encryptedMnemonic", "walletAccounts"])
        if (storage.encryptedMnemonic) {
          // Decrypt with old password
          const decrypted = await decryptData(storage.encryptedMnemonic, oldPassword)
          // Re-encrypt with new password
          const reencrypted = await encryptData(decrypted, newPassword)
          await chrome.storage.local.set({ encryptedMnemonic: reencrypted })
        }
        
        // Update stored password hash locally
        const newHashedPassword = await hashPassword(newPassword)
        await chrome.storage.local.set({ hashedPassword: newHashedPassword })
        
        sendResponse({ success: true })
      } catch (error: any) {
        sendResponse({ success: false, error: error.message || "Failed to change password" })
      }
    })()
    return true
  }

  // USB Device Selection handlers
  if (message.type === "SET_PENDING_USB_DEVICE") {
    pendingUsbDevice = {
      publicKey: message.publicKey,
      walletIndex: message.walletIndex ?? 0,
      device: message.device,
      timestamp: Date.now()
    }
    console.log("[Background] Stored pending USB device:", pendingUsbDevice)
    // User will reopen the extension manually to see the confirmation
    sendResponse({ success: true })
    return true
  }

  if (message.type === "GET_PENDING_USB_DEVICE") {
    // Only return if less than 60 seconds old
    if (pendingUsbDevice && (Date.now() - pendingUsbDevice.timestamp) < 60000) {
      sendResponse({ success: true, data: pendingUsbDevice })
    } else {
      pendingUsbDevice = null
      sendResponse({ success: false })
    }
    return true
  }

  if (message.type === "CLEAR_PENDING_USB_DEVICE") {
    pendingUsbDevice = null
    sendResponse({ success: true })
    return true
  }

  // Bluetooth Device Selection handlers (from content script bridge)
  if (message.type === "SET_PENDING_BLUETOOTH_DEVICE") {
    pendingBluetoothDevice = {
      publicKey: message.publicKey,
      walletIndex: message.walletIndex ?? 0,
      device: message.device,
      timestamp: Date.now()
    }
    console.log("[Background] Stored pending Bluetooth device:", pendingBluetoothDevice)
    sendResponse({ success: true })
    return true
  }

  // Bluetooth Device handlers - relay messages between tabs and popup
  if (message.type === "BLUETOOTH_DEVICE_CONFIGURED") {
    // Store both in memory AND session storage for popup to check when reopened
    console.log("[Background] Bluetooth device configured:", message.device)
    pendingBluetoothDevice = {
      publicKey: message.publicKey,
      device: message.device,
      timestamp: Date.now()
    }
    // Also store in session for persistence
    chrome.storage.session.set({
      pendingBluetoothDevice: pendingBluetoothDevice
    })
    sendResponse({ success: true })
    return true
  }

  if (message.type === "BLUETOOTH_VERIFIED") {
    // Relay verification result to popup
    console.log("[Background] Bluetooth verification result:", message.success)
    // Broadcast to all extension views
    chrome.runtime.sendMessage({
      type: "BLUETOOTH_VERIFIED",
      publicKey: message.publicKey,
      device: message.device,
      success: message.success,
      error: message.error
    }).catch(() => {
      // Popup might not be open, that's fine
    })
    sendResponse({ success: true })
    return true
  }

  if (message.type === "GET_PENDING_BLUETOOTH_DEVICE") {
    console.log("[Background] GET_PENDING_BLUETOOTH_DEVICE called, pendingBluetoothDevice:", pendingBluetoothDevice)
    
    // Check in-memory first, then fall back to session storage
    const checkAndRespond = async () => {
      let device = pendingBluetoothDevice
      
      // If not in memory, check session storage (background might have restarted)
      if (!device) {
        const stored = await chrome.storage.session.get('pendingBluetoothDevice')
        if (stored.pendingBluetoothDevice) {
          device = stored.pendingBluetoothDevice
          pendingBluetoothDevice = device // Restore to memory
          console.log("[Background] Restored pendingBluetoothDevice from session:", device)
        }
      }
      
      if (device && (Date.now() - device.timestamp) < 60000) {
        sendResponse({ success: true, data: device })
        // Clear it after reading
        pendingBluetoothDevice = null
        chrome.storage.session.remove('pendingBluetoothDevice')
      } else {
        sendResponse({ success: false })
      }
    }
    
    checkAndRespond()
    return true
  }

  if (message.type === "CLEAR_PENDING_BLUETOOTH_DEVICE") {
    pendingBluetoothDevice = null
    sendResponse({ success: true })
    return true
  }

  // USB Verification Complete - from usb-verify tab
  if (message.type === "USB_VERIFY_COMPLETE") {
    console.log("[Background] USB_VERIFY_COMPLETE received:", message)
    
    // Store the result for popup to retrieve when reopened
    chrome.storage.session.set({
      usbVerifyResult: {
        requestId: message.requestId,
        success: message.success,
        error: message.error,
        timestamp: Date.now()
      }
    })
    
    // Broadcast to any open popup
    chrome.runtime.sendMessage({
      type: "USB_VERIFY_RESULT",
      requestId: message.requestId,
      success: message.success,
      error: message.error
    }).catch(() => {
      // Popup might not be open, that's fine
    })
    
    // Try to reopen the popup
    if (message.reopenPopup) {
      chrome.action.openPopup().catch((err) => {
        console.log("[Background] Could not auto-reopen popup:", err)
      })
      
      // Also close the verify tab
      if (sender.tab?.id) {
        setTimeout(() => {
          chrome.tabs.remove(sender.tab!.id!).catch(() => {})
        }, 300)
      }
    }
    
    sendResponse({ success: true })
    return true
  }

  // Bluetooth Verification Complete - from bluetooth-verify tab
  if (message.type === "BLUETOOTH_VERIFY_COMPLETE") {
    console.log("[Background] BLUETOOTH_VERIFY_COMPLETE received:", message)
    
    // Store the result for popup to retrieve when reopened
    chrome.storage.session.set({
      bluetoothVerifyResult: {
        requestId: message.requestId,
        success: message.success,
        error: message.error,
        timestamp: Date.now()
      }
    })
    
    // Broadcast to any open popup
    chrome.runtime.sendMessage({
      type: "BLUETOOTH_VERIFY_RESULT",
      requestId: message.requestId,
      success: message.success,
      error: message.error
    }).catch(() => {
      // Popup might not be open, that's fine
    })
    
    // Try to reopen the popup
    if (message.reopenPopup) {
      chrome.action.openPopup().catch((err) => {
        console.log("[Background] Could not auto-reopen popup:", err)
      })
      
      // Also close the verify tab
      if (sender.tab?.id) {
        setTimeout(() => {
          chrome.tabs.remove(sender.tab!.id!).catch(() => {})
        }, 300)
      }
    }
    
    sendResponse({ success: true })
    return true
  }

  // Open vault after USB/Bluetooth setup - stores the vault to open and reopens popup
  if (message.type === "OPEN_VAULT_AFTER_SETUP") {
    console.log("[Background] OPEN_VAULT_AFTER_SETUP received for vault:", message.publicKey)
    
    // Store which vault to open when popup opens
    chrome.storage.session.set({
      openVaultAfterSetup: {
        publicKey: message.publicKey,
        timestamp: Date.now()
      }
    })
    
    // Try to open the popup
    chrome.action.openPopup().catch((err) => {
      console.log("[Background] Could not auto-open popup:", err)
    })
    
    sendResponse({ success: true })
    return true
  }

  // Get vault to open after setup (called by popup on mount)
  if (message.type === "GET_OPEN_VAULT_AFTER_SETUP") {
    chrome.storage.session.get('openVaultAfterSetup').then((result) => {
      if (result.openVaultAfterSetup && (Date.now() - result.openVaultAfterSetup.timestamp) < 30000) {
        sendResponse({ success: true, publicKey: result.openVaultAfterSetup.publicKey })
        // Clear it after reading
        chrome.storage.session.remove('openVaultAfterSetup')
      } else {
        sendResponse({ success: false })
      }
    })
    return true
  }
  
  if (message.type === "LOCK_WALLET") {
    lockWallet()
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, error: error.message })
      })
    return true
  }

  if (message.type === "OPEN_POPUP") {
    console.log("[Background] OPEN_POPUP received from tab:", sender.tab?.id)
    
    // Set a badge to indicate the user should click the extension icon
    chrome.action.setBadgeText({ text: "✓" })
    chrome.action.setBadgeBackgroundColor({ color: "#22c55e" })
    
    // Clear badge after 5 seconds
    setTimeout(() => {
      chrome.action.setBadgeText({ text: "" })
    }, 5000)
    
    // Close the setup tab
    if (sender.tab?.id) {
      chrome.tabs.remove(sender.tab.id).catch(() => {})
    }
    
    sendResponse({ success: true })
    return true
  }

  // Open popup and close the calling tab - used by USB/Bluetooth verify pages
  if (message.type === "OPEN_POPUP_AND_CLOSE_TAB") {
    console.log("[Background] OPEN_POPUP_AND_CLOSE_TAB called from tab:", sender.tab?.id)
    
    // Set a badge to indicate the user should click the extension icon
    chrome.action.setBadgeText({ text: "✓" })
    chrome.action.setBadgeBackgroundColor({ color: "#22c55e" })
    
    // Clear badge after 5 seconds
    setTimeout(() => {
      chrome.action.setBadgeText({ text: "" })
    }, 5000)
    
    // Close the verify tab
    if (sender.tab?.id) {
      chrome.tabs.remove(sender.tab.id).catch(() => {})
    }
    
    sendResponse({ success: true })
    return true
  }

  // ==========================================
  // dApp Connection Handlers
  // ==========================================

  if (message.type === "GEOARGUS_CONNECT") {
    handleConnect(message.data, message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === "GEOARGUS_DISCONNECT") {
    handleDisconnect(message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === "GEOARGUS_SIGN_TRANSACTION") {
    handleSignTransaction(message.data, message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === "GEOARGUS_SIGN_ALL_TRANSACTIONS") {
    handleSignAllTransactions(message.data, message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === "GEOARGUS_SIGN_MESSAGE") {
    handleSignMessage(message.data, message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === "GEOARGUS_SIGN_AND_SEND_TRANSACTION") {
    handleSignAndSendTransaction(message.data, message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  // Approval popup responses
  if (message.type === "APPROVAL_RESPONSE") {
    const pending = pendingRequests.get(message.requestId)
    if (pending) {
      if (message.approved) {
        pending.resolve(message.data)
      } else {
        pending.reject(new Error("User rejected the request"))
      }
      pendingRequests.delete(message.requestId)
    }
    sendResponse({ success: true })
    return true
  }

  if (message.type === "GET_PENDING_REQUEST") {
    const pending = pendingRequests.get(message.requestId)
    if (pending) {
      sendResponse({
        id: pending.id,
        type: pending.type,
        origin: pending.origin,
        title: pending.title,
        icon: pending.icon,
        data: pending.data
      })
    } else {
      sendResponse({ error: "Request not found" })
    }
    return true
  }

  if (message.type === "GET_CONNECTED_SITES") {
    getConnectedSites()
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === "DISCONNECT_SITE") {
    disconnectSite(message.origin)
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }
})

// ==========================================
// dApp Connection Functions
// ==========================================

async function getConnectedSites(): Promise<ConnectedSite[]> {
  const sites = await storage.get<ConnectedSite[]>("connectedSites")
  return sites || []
}

async function isConnected(origin: string): Promise<boolean> {
  const sites = await getConnectedSites()
  return sites.some(site => site.origin === origin)
}

async function addConnectedSite(site: ConnectedSite): Promise<void> {
  const sites = await getConnectedSites()
  const existing = sites.findIndex(s => s.origin === site.origin)
  if (existing >= 0) {
    sites[existing] = site
  } else {
    sites.push(site)
  }
  await storage.set("connectedSites", sites)
}

async function disconnectSite(origin: string): Promise<{ success: boolean }> {
  const sites = await getConnectedSites()
  const filtered = sites.filter(s => s.origin !== origin)
  await storage.set("connectedSites", filtered)
  return { success: true }
}

async function handleConnect(data: any, origin: string): Promise<any> {
  // Check if wallet is locked (use session storage - clears on browser close)
  const isLocked = await sessionStorage.get<boolean>("locked")
  if (isLocked !== true) {
    throw new Error("Wallet is locked")
  }

  // Check if already connected
  if (data.onlyIfTrusted) {
    const connected = await isConnected(origin)
    if (connected) {
      const publicKey = await storage.get("publicKey")
      return { publicKey }
    }
    throw new Error("Not connected")
  }

  // Check if already connected
  const alreadyConnected = await isConnected(origin)
  if (alreadyConnected) {
    const publicKey = await storage.get("publicKey")
    return { publicKey }
  }

  // Need user approval - open approval popup
  return new Promise((resolve, reject) => {
    const requestId = generateRequestId()
    
    pendingRequests.set(requestId, {
      id: requestId,
      type: 'connect',
      origin: data.origin,
      title: data.title,
      icon: data.icon,
      data: {},
      resolve: async (result) => {
        // Save connected site
        await addConnectedSite({
          origin: data.origin,
          title: data.title,
          icon: data.icon,
          connectedAt: Date.now()
        })
        const publicKey = await storage.get("publicKey")
        resolve({ publicKey })
      },
      reject
    })

    // Open approval popup
    openApprovalPopup(requestId)
  })
}

async function handleDisconnect(origin: string): Promise<any> {
  await disconnectSite(origin)
  return { success: true }
}

async function handleSignTransaction(data: any, origin: string): Promise<any> {
  // Verify connected
  const connected = await isConnected(origin)
  if (!connected) {
    throw new Error("Not connected")
  }

  // Check if locked (session storage - clears on browser close)
  const isLocked = await sessionStorage.get<boolean>("locked")
  if (isLocked !== true) {
    throw new Error("Wallet is locked")
  }

  // Get keypair
  const secretKeyBase58 = await storage.get<string>("geo_vault_secret")
  if (!secretKeyBase58) {
    throw new Error("No wallet found")
  }

  // Request user approval for transaction
  return new Promise((resolve, reject) => {
    const requestId = generateRequestId()
    
    pendingRequests.set(requestId, {
      id: requestId,
      type: 'sign_transaction',
      origin,
      title: 'Sign Transaction',
      icon: '',
      data: { transaction: data.transaction },
      resolve: async () => {
        try {
          // Sign the transaction
          const secretKey = bs58.decode(secretKeyBase58)
          const keypair = Keypair.fromSecretKey(secretKey)
          
          const txBuffer = Uint8Array.from(Buffer.from(data.transaction, 'base64'))
          let signedTx: string
          
          // Try to determine if it's a versioned transaction
          try {
            const transaction = Transaction.from(txBuffer)
            transaction.partialSign(keypair)
            const serialized = transaction.serialize()
            signedTx = btoa(String.fromCharCode(...new Uint8Array(serialized)))
          } catch {
            // Try versioned transaction
            const versionedTx = VersionedTransaction.deserialize(txBuffer as Uint8Array)
            versionedTx.sign([keypair])
            const serialized = versionedTx.serialize()
            signedTx = btoa(String.fromCharCode(...new Uint8Array(serialized)))
          }
          
          resolve({ signedTransaction: signedTx })
        } catch (error) {
          reject(error)
        }
      },
      reject
    })

    openApprovalPopup(requestId)
  })
}

async function handleSignAllTransactions(data: any, origin: string): Promise<any> {
  // Verify connected
  const connected = await isConnected(origin)
  if (!connected) {
    throw new Error("Not connected")
  }

  const isLocked = await sessionStorage.get<boolean>("locked")
  if (isLocked !== true) {
    throw new Error("Wallet is locked")
  }

  const secretKeyBase58 = await storage.get<string>("geo_vault_secret")
  if (!secretKeyBase58) {
    throw new Error("No wallet found")
  }

  return new Promise((resolve, reject) => {
    const requestId = generateRequestId()
    
    pendingRequests.set(requestId, {
      id: requestId,
      type: 'sign_transaction',
      origin,
      title: `Sign ${data.transactions.length} Transactions`,
      icon: '',
      data: { transactions: data.transactions },
      resolve: async () => {
        try {
          const secretKey = bs58.decode(secretKeyBase58)
          const keypair = Keypair.fromSecretKey(secretKey)
          
          const signedTransactions = data.transactions.map((txBase64: string) => {
            const txBuffer = Uint8Array.from(Buffer.from(txBase64, 'base64'))
            try {
              const transaction = Transaction.from(txBuffer)
              transaction.partialSign(keypair)
              const serialized = transaction.serialize()
              return btoa(String.fromCharCode(...new Uint8Array(serialized)))
            } catch {
              const versionedTx = VersionedTransaction.deserialize(txBuffer as Uint8Array)
              versionedTx.sign([keypair])
              const serialized = versionedTx.serialize()
              return btoa(String.fromCharCode(...new Uint8Array(serialized)))
            }
          })
          
          resolve({ signedTransactions })
        } catch (error) {
          reject(error)
        }
      },
      reject
    })

    openApprovalPopup(requestId)
  })
}

async function handleSignMessage(data: any, origin: string): Promise<any> {
  const connected = await isConnected(origin)
  if (!connected) {
    throw new Error("Not connected")
  }

  const isLocked = await sessionStorage.get<boolean>("locked")
  if (isLocked !== true) {
    throw new Error("Wallet is locked")
  }

  const secretKeyBase58 = await storage.get<string>("geo_vault_secret")
  if (!secretKeyBase58) {
    throw new Error("No wallet found")
  }

  return new Promise((resolve, reject) => {
    const requestId = generateRequestId()
    
    pendingRequests.set(requestId, {
      id: requestId,
      type: 'sign_message',
      origin,
      title: 'Sign Message',
      icon: '',
      data: { message: data.message },
      resolve: async () => {
        try {
          const secretKey = bs58.decode(secretKeyBase58)
          const messageBytes = new Uint8Array(Buffer.from(data.message, 'base64'))
          const signature = nacl.sign.detached(messageBytes, secretKey)
          resolve({ signature: Buffer.from(signature).toString('base64') })
        } catch (error) {
          reject(error)
        }
      },
      reject
    })

    openApprovalPopup(requestId)
  })
}

async function handleSignAndSendTransaction(data: any, origin: string): Promise<any> {
  const connected = await isConnected(origin)
  if (!connected) {
    throw new Error("Not connected")
  }

  const isLocked = await sessionStorage.get<boolean>("locked")
  if (isLocked !== true) {
    throw new Error("Wallet is locked")
  }

  const secretKeyBase58 = await storage.get<string>("geo_vault_secret")
  if (!secretKeyBase58) {
    throw new Error("No wallet found")
  }

  return new Promise((resolve, reject) => {
    const requestId = generateRequestId()
    
    pendingRequests.set(requestId, {
      id: requestId,
      type: 'sign_and_send',
      origin,
      title: 'Sign & Send Transaction',
      icon: '',
      data: { transaction: data.transaction, options: data.options },
      resolve: async () => {
        try {
          const secretKey = bs58.decode(secretKeyBase58)
          const keypair = Keypair.fromSecretKey(secretKey)
          const connection = new Connection(RPC_URL)
          
          const txBuffer = Uint8Array.from(Buffer.from(data.transaction, 'base64'))
          let signature: string
          
          try {
            const transaction = Transaction.from(txBuffer)
            transaction.partialSign(keypair)
            signature = await connection.sendRawTransaction(transaction.serialize(), {
              skipPreflight: data.options?.skipPreflight || false
            })
          } catch {
            const versionedTx = VersionedTransaction.deserialize(txBuffer as Uint8Array)
            versionedTx.sign([keypair])
            signature = await connection.sendRawTransaction(versionedTx.serialize(), {
              skipPreflight: data.options?.skipPreflight || false
            })
          }
          
          resolve({ signature })
        } catch (error) {
          reject(error)
        }
      },
      reject
    })

    openApprovalPopup(requestId)
  })
}

function generateRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
}

function openApprovalPopup(requestId: string): void {
  const width = 400
  const height = 600
  
  chrome.windows.create({
    url: chrome.runtime.getURL(`tabs/approval/index.html?requestId=${requestId}`),
    type: 'popup',
    width,
    height,
    left: Math.round((screen.width - width) / 2),
    top: Math.round((screen.height - height) / 2)
  })
}

// Generate new wallet
async function generateWallet(password: string) {
  try {
    // Generate mnemonic
    const mnemonic = bip39.generateMnemonic()
    
    // Derive keypair from mnemonic
    const seed = await bip39.mnemonicToSeed(mnemonic)
    const keypair = Keypair.fromSeed(Uint8Array.from(seed.slice(0, 32)))
    
    return {
      success: true,
      seedPhrase: mnemonic,
      publicKey: keypair.publicKey.toBase58(),
      secretKey: Buffer.from(keypair.secretKey).toString("base64")
    }
  } catch (error) {
    console.error("Generate wallet error:", error)
    throw error
  }
}

// Import wallet from seed phrase or private key
async function importWallet(seedPhrase: string | null, privateKey: string | null, password: string) {
  try {
    let keypair: Keypair
    let mnemonic: string | null = null
    
    if (seedPhrase) {
      // Import from seed phrase
      if (!bip39.validateMnemonic(seedPhrase)) {
        throw new Error("Invalid recovery phrase")
      }
      mnemonic = seedPhrase
      const seed = await bip39.mnemonicToSeed(seedPhrase)
      keypair = Keypair.fromSeed(Uint8Array.from(seed.slice(0, 32)))
    } else if (privateKey) {
      // Import from private key (base58 or base64)
      try {
        // Try base58 first
        const decoded = bs58.decode(privateKey)
        keypair = Keypair.fromSecretKey(decoded)
      } catch {
        // Try base64
        try {
          const decoded = Uint8Array.from(Buffer.from(privateKey, "base64"))
          keypair = Keypair.fromSecretKey(decoded)
        } catch {
          throw new Error("Invalid private key format")
        }
      }
    } else {
      throw new Error("No seed phrase or private key provided")
    }
    
    const publicKey = keypair.publicKey.toBase58()
    
    // Check if this wallet already has a password set on server (vault protection)
    const serverCheck = await checkServerPassword(publicKey)
    if (serverCheck.hasPassword) {
      // Wallet has existing password - verify it matches
      const verifyResult = await verifyServerPassword(publicKey, password)
      if (!verifyResult.success) {
        throw new Error("This wallet is protected. Please enter the original password used when creating the vault.")
      }
    } else {
      // New wallet or no password - set password on server
      await setServerPassword(publicKey, password)
    }
    
    // Encrypt and store
    const encryptedPrivateKey = await encryptData(
      Buffer.from(keypair.secretKey).toString("base64"),
      password
    )
    
    if (mnemonic) {
      const encryptedMnemonic = await encryptData(mnemonic, password)
      await storage.set("encryptedMnemonic", encryptedMnemonic)
    }
    
    // Store in format popup expects (bs58 encoded secret key)
    await storage.set("geo_vault_secret", bs58.encode(keypair.secretKey))
    
    await storage.set("encryptedPrivateKey", encryptedPrivateKey)
    await storage.set("publicKey", publicKey)
    await storage.set("onboarded", true)
    await sessionStorage.set("locked", true) // Session exists = unlocked
    await sessionStorage.set("sessionKey", password) // Store session key for seed phrase access
    
    return {
      success: true,
      publicKey
    }
  } catch (error) {
    console.error("Import wallet error:", error)
    throw error
  }
}

// Derive public key from seed phrase or private key (without creating wallet)
async function derivePublicKey(seedPhrase: string | null, privateKey: string | null) {
  console.log("[ARGUS BG] derivePublicKey called, seedPhrase:", !!seedPhrase, "privateKey length:", privateKey?.length)
  try {
    let keypair: Keypair
    
    if (seedPhrase) {
      // Derive from seed phrase
      console.log("[ARGUS BG] Validating mnemonic...")
      if (!bip39.validateMnemonic(seedPhrase)) {
        throw new Error("Invalid recovery phrase")
      }
      const seed = await bip39.mnemonicToSeed(seedPhrase)
      keypair = Keypair.fromSeed(Uint8Array.from(seed.slice(0, 32)))
      console.log("[ARGUS BG] Keypair from seed phrase created")
    } else if (privateKey) {
      // Derive from private key (base58 or base64)
      console.log("[ARGUS BG] Trying to decode private key...")
      try {
        // Try base58 first
        const decoded = bs58.decode(privateKey)
        console.log("[ARGUS BG] Base58 decoded, length:", decoded.length)
        keypair = Keypair.fromSecretKey(decoded)
        console.log("[ARGUS BG] Keypair from base58 created")
      } catch (e1) {
        console.log("[ARGUS BG] Base58 failed, trying base64...", e1)
        // Try base64
        try {
          const decoded = Uint8Array.from(Buffer.from(privateKey, "base64"))
          console.log("[ARGUS BG] Base64 decoded, length:", decoded.length)
          keypair = Keypair.fromSecretKey(decoded)
          console.log("[ARGUS BG] Keypair from base64 created")
        } catch (e2) {
          console.error("[ARGUS BG] Base64 also failed:", e2)
          throw new Error("Invalid private key format")
        }
      }
    } else {
      throw new Error("No seed phrase or private key provided")
    }
    
    const publicKey = keypair.publicKey.toBase58()
    console.log("[ARGUS BG] Public key derived:", publicKey)
    return {
      success: true,
      publicKey
    }
  } catch (error) {
    console.error("[ARGUS BG] Derive public key error:", error)
    throw error
  }
}

// Import wallet with existing password (wallet already exists on server)
async function importWalletExisting(seedPhrase: string | null, privateKey: string | null, password: string) {
  try {
    let keypair: Keypair
    let mnemonic: string | null = null
    
    if (seedPhrase) {
      // Import from seed phrase
      if (!bip39.validateMnemonic(seedPhrase)) {
        throw new Error("Invalid recovery phrase")
      }
      mnemonic = seedPhrase
      const seed = await bip39.mnemonicToSeed(seedPhrase)
      keypair = Keypair.fromSeed(Uint8Array.from(seed.slice(0, 32)))
    } else if (privateKey) {
      // Import from private key (base58 or base64)
      try {
        // Try base58 first
        const decoded = bs58.decode(privateKey)
        keypair = Keypair.fromSecretKey(decoded)
      } catch {
        // Try base64
        try {
          const decoded = Uint8Array.from(Buffer.from(privateKey, "base64"))
          keypair = Keypair.fromSecretKey(decoded)
        } catch {
          throw new Error("Invalid private key format")
        }
      }
    } else {
      throw new Error("No seed phrase or private key provided")
    }
    
    const publicKey = keypair.publicKey.toBase58()
    
    // Verify password against server
    const verifyResult = await verifyServerPassword(publicKey, password)
    if (!verifyResult.success) {
      throw new Error("Incorrect password. Please enter your original password.")
    }
    
    // Encrypt and store with the verified password
    const encryptedPrivateKey = await encryptData(
      Buffer.from(keypair.secretKey).toString("base64"),
      password
    )
    
    if (mnemonic) {
      const encryptedMnemonic = await encryptData(mnemonic, password)
      await storage.set("encryptedMnemonic", encryptedMnemonic)
    }
    
    // Store password hash locally
    const hashedPassword = await hashPassword(password)
    await storage.set("hashedPassword", hashedPassword)
    
    // Store in format popup expects (bs58 encoded secret key)
    await storage.set("geo_vault_secret", bs58.encode(keypair.secretKey))
    
    await storage.set("encryptedPrivateKey", encryptedPrivateKey)
    await storage.set("publicKey", publicKey)
    await storage.set("onboarded", true)
    await sessionStorage.set("locked", true) // Session exists = unlocked
    await sessionStorage.set("sessionKey", password) // Store session key for seed phrase access
    
    return {
      success: true,
      publicKey
    }
  } catch (error) {
    console.error("Import wallet existing error:", error)
    throw error
  }
}

// Get mnemonic for deriving additional wallets (requires wallet to be unlocked)
async function getMnemonicForDerivation() {
  try {
    const isLocked = await sessionStorage.get<boolean>("locked")
    if (isLocked !== true) {
      throw new Error("Wallet is locked")
    }

    const encryptedMnemonic = await storage.get<string>("encryptedMnemonic")
    if (!encryptedMnemonic) {
      throw new Error("No seed phrase stored. This wallet may have been imported with a private key only.")
    }

    // We need the password to decrypt, but since wallet is unlocked, we can use a session approach
    // Session key is stored in session storage - clears on browser close
    const sessionKey = await sessionStorage.get<string>("sessionKey")
    if (!sessionKey) {
      throw new Error("Session expired. Please unlock your wallet again.")
    }

    const mnemonic = await decryptData(encryptedMnemonic, sessionKey)
    return { success: true, mnemonic }
  } catch (error) {
    console.error("Get mnemonic error:", error)
    throw error
  }
}

// Link a seed phrase to an existing wallet (for wallets created before seed storage was implemented)
async function linkSeedPhrase(seedPhrase: string, password: string) {
  try {
    // Validate the seed phrase
    if (!bip39.validateMnemonic(seedPhrase)) {
      throw new Error("Invalid recovery phrase")
    }

    // Verify the password by trying to decrypt the existing private key
    const encryptedPrivateKey = await storage.get<string>("encryptedPrivateKey")
    if (!encryptedPrivateKey) {
      throw new Error("No wallet found")
    }

    try {
      await decryptData(encryptedPrivateKey, password)
    } catch {
      throw new Error("Invalid password")
    }

    // Verify the seed phrase matches the current wallet's public key
    const storedPublicKey = await storage.get<string>("publicKey")
    const seed = await bip39.mnemonicToSeed(seedPhrase)
    const keypair = Keypair.fromSeed(Uint8Array.from(seed.slice(0, 32)))
    
    if (keypair.publicKey.toBase58() !== storedPublicKey) {
      throw new Error("Seed phrase does not match current wallet. The derived address is different.")
    }

    // Encrypt and store the seed phrase
    const encryptedMnemonic = await encryptData(seedPhrase, password)
    await storage.set("encryptedMnemonic", encryptedMnemonic)

    return { success: true }
  } catch (error) {
    console.error("Link seed phrase error:", error)
    throw error
  }
}

// Derive a new wallet from the seed phrase at a specific index
// If no seed phrase exists (private key import), generate a random wallet
async function deriveNewWallet(index: number) {
  try {
    const isLocked = await sessionStorage.get<boolean>("locked")
    if (isLocked !== true) {
      throw new Error("Wallet is locked")
    }

    const encryptedMnemonic = await storage.get<string>("encryptedMnemonic")
    
    // If no seed phrase, generate a random wallet instead of deriving
    if (!encryptedMnemonic) {
      console.log("No seed phrase stored, generating random wallet for index:", index)
      const keypair = Keypair.generate()
      return {
        success: true,
        publicKey: keypair.publicKey.toBase58(),
        secretKey: bs58.encode(keypair.secretKey),
        isRandom: true // Flag to indicate this was randomly generated
      }
    }

    const sessionKey = await sessionStorage.get<string>("sessionKey")
    if (!sessionKey) {
      throw new Error("Session expired. Please unlock your wallet again.")
    }

    const mnemonic = await decryptData(encryptedMnemonic, sessionKey)
    const seed = await bip39.mnemonicToSeed(mnemonic)
    
    // Simple derivation: use different 32-byte slices of the seed for each account
    // For index 0: bytes 0-32, index 1: hash(seed + index), etc.
    let derivedSeed: Uint8Array
    
    if (index === 0) {
      derivedSeed = Uint8Array.from(seed.slice(0, 32))
    } else {
      // For additional accounts, create a unique seed by hashing seed + index
      const encoder = new TextEncoder()
      const indexBytes = encoder.encode(index.toString())
      const combined = new Uint8Array(seed.length + indexBytes.length)
      combined.set(seed, 0)
      combined.set(indexBytes, seed.length)
      
      // Use SHA-256 to derive a unique 32-byte seed
      const hashBuffer = await crypto.subtle.digest('SHA-256', combined)
      derivedSeed = new Uint8Array(hashBuffer)
    }
    
    const keypair = Keypair.fromSeed(derivedSeed)
    
    return {
      success: true,
      publicKey: keypair.publicKey.toBase58(),
      secretKey: bs58.encode(keypair.secretKey)
    }
  } catch (error) {
    console.error("Derive wallet error:", error)
    throw error
  }
}

// Complete onboarding after seed verification
async function completeOnboarding(username: string, password: string, publicKey: string, secretKey: string, seedPhrase?: string) {
  try {
    const encryptedPrivateKey = await encryptData(secretKey, password)
    
    // Store in format popup expects (secretKey is already base64, convert to bs58)
    const secretKeyBytes = Uint8Array.from(Buffer.from(secretKey, "base64"))
    await storage.set("geo_vault_secret", bs58.encode(secretKeyBytes))
    
    // Store encrypted seed phrase if provided (needed for wallet derivation)
    if (seedPhrase) {
      const encryptedMnemonic = await encryptData(seedPhrase, password)
      await storage.set("encryptedMnemonic", encryptedMnemonic)
    }
    
    await storage.set("username", username)
    await storage.set("encryptedPrivateKey", encryptedPrivateKey)
    await storage.set("publicKey", publicKey)
    await storage.set("onboarded", true)
    await sessionStorage.set("locked", true) // Session exists = unlocked
    await sessionStorage.set("sessionKey", password) // Store session key for seed phrase access
    
    // Also set password on server (for security layer protection)
    await setServerPassword(publicKey, password)
    
    return { success: true }
  } catch (error) {
    console.error("Complete onboarding error:", error)
    throw error
  }
}

async function encryptData(data: string, password: string): Promise<string> {
  const encoder = new TextEncoder()
  const dataBuffer = encoder.encode(data)
  
  // Derive key from password
  const passwordBuffer = encoder.encode(password)
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    passwordBuffer,
    "PBKDF2",
    false,
    ["deriveBits", "deriveKey"]
  )
  
  const salt = crypto.getRandomValues(new Uint8Array(16))
  
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256"
    },
    passwordKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  )
  
  const iv = crypto.getRandomValues(new Uint8Array(12))
  
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    dataBuffer
  )
  
  // Combine salt + iv + encrypted data
  const combined = new Uint8Array(salt.length + iv.length + encrypted.byteLength)
  combined.set(salt, 0)
  combined.set(iv, salt.length)
  combined.set(new Uint8Array(encrypted), salt.length + iv.length)
  
  return Buffer.from(combined).toString("base64")
}

async function decryptData(encryptedData: string, password: string): Promise<string> {
  const encoder = new TextEncoder()
  const combined = new Uint8Array(Buffer.from(encryptedData, "base64"))
  
  const salt = combined.slice(0, 16)
  const iv = combined.slice(16, 28)
  const data = combined.slice(28)
  
  const passwordBuffer = encoder.encode(password)
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    passwordBuffer,
    "PBKDF2",
    false,
    ["deriveBits", "deriveKey"]
  )
  
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256"
    },
    passwordKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  )
  
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    data
  )
  
  const decoder = new TextDecoder()
  return decoder.decode(decrypted)
}

async function unlockWallet(password: string) {
  try {
    const encryptedPrivateKey = await storage.get("encryptedPrivateKey")
    
    if (!encryptedPrivateKey) {
      throw new Error("No wallet found")
    }
    
    // Try to decrypt - will throw if password is wrong
    await decryptData(encryptedPrivateKey, password)
    
    // If successful, unlock and store session key (session storage - clears on browser close)
    await sessionStorage.set("locked", true) // true = unlocked (session exists)
    await sessionStorage.set("sessionKey", password) // Store for wallet derivation
    
    return { success: true }
  } catch (error) {
    throw new Error("Invalid password")
  }
}

async function verifyPassword(password: string) {
  try {
    const encryptedPrivateKey = await storage.get("encryptedPrivateKey")
    
    if (!encryptedPrivateKey) {
      throw new Error("No wallet found")
    }
    
    // Try to decrypt - will throw if password is wrong
    await decryptData(encryptedPrivateKey, password)
    
    // Password is correct
    return { success: true }
  } catch (error) {
    throw new Error("Invalid password")
  }
}

async function lockWallet() {
  await sessionStorage.remove("locked") // Remove session = locked
  await sessionStorage.remove("sessionKey") // Clear session key on lock
  return { success: true }
}

// Check wallet status for popup
async function checkWalletStatus() {
  const isOnboarded = await storage.get<boolean>("onboarded")
  const isUnlocked = await sessionStorage.get<boolean>("locked") // session exists = unlocked
  const publicKey = await storage.get<string>("publicKey")
  
  return {
    success: true,
    isOnboarded: !!isOnboarded,
    isLocked: isUnlocked !== true, // If session doesn't exist or is not true, wallet is locked
    publicKey: publicKey || null
  }
}

// Auto-lock after 15 minutes of inactivity
let lockTimer: NodeJS.Timeout | null = null

function resetLockTimer() {
  if (lockTimer) {
    clearTimeout(lockTimer)
  }
  
  lockTimer = setTimeout(async () => {
    await lockWallet()
  }, 15 * 60 * 1000) // 15 minutes
}

// Reset timer on any activity
chrome.runtime.onMessage.addListener(() => {
  resetLockTimer()
})

// Handle external messages (from injected scripts in web pages)
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  console.log("[Background] External message received:", message.type, "from:", sender.origin)
  
  if (message.type === "SET_PENDING_USB_DEVICE") {
    pendingUsbDevice = {
      publicKey: message.publicKey,
      walletIndex: message.walletIndex ?? 0,
      device: message.device,
      timestamp: Date.now()
    }
    console.log("[Background] Stored pending USB device from external:", pendingUsbDevice)
    // User will reopen the extension manually to see the confirmation
    sendResponse({ success: true })
    return true
  }

  if (message.type === "SET_PENDING_BLUETOOTH_DEVICE") {
    // Store pending Bluetooth device in memory (same as USB)
    pendingBluetoothDevice = {
      publicKey: message.publicKey,
      walletIndex: message.walletIndex ?? 0,
      device: message.device,
      timestamp: Date.now()
    }
    console.log("[Background] Stored pending Bluetooth device from external:", pendingBluetoothDevice)
    sendResponse({ success: true })
    return true
  }
  
  if (message.type === "VOICE_ENROLLMENT_COMPLETE") {
    // Forward to voice-auth module via internal message
    console.log("[Background] Voice enrollment complete from external:", message.success)
    chrome.runtime.sendMessage({
      type: 'VOICE_ENROLLMENT_COMPLETE',
      requestId: message.requestId,
      success: message.success,
      fingerprint: message.fingerprint,
      error: message.error
    })
    sendResponse({ success: true })
    return true
  }
  
  // Don't handle other external messages
  sendResponse({ error: "Unknown message type" })
  return true
})

// ==========================================
// DEGEN MODE: Side Panel & Sniper Features
// ==========================================

// Trading sites for degen mode
const TRADING_SITES = [
  'dexscreener.com',
  'pump.fun',
  'birdeye.so',
  'raydium.io',
  'jup.ag',
  'orca.so',
  'photon-sol.tinyastro.io',
  'bullx.io',
  'defined.fi',
  'dextools.io'
];

// Check if URL is a trading site
function isTradingSite(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const hostname = new URL(url).hostname;
    return TRADING_SITES.some(site => hostname.includes(site));
  } catch {
    return false;
  }
}

// Extract pair/token address from URL
function extractPairFromUrl(url: string): { pairAddress?: string; tokenAddress?: string } {
  try {
    // DexScreener: https://dexscreener.com/solana/PAIR_ADDRESS
    const dexMatch = url.match(/dexscreener\.com\/solana\/([a-zA-Z0-9]+)/);
    if (dexMatch) return { pairAddress: dexMatch[1] };
    
    // Pump.fun: https://pump.fun/coin/TOKEN_ADDRESS
    const pumpMatch = url.match(/pump\.fun\/coin\/([a-zA-Z0-9]+)/);
    if (pumpMatch) return { tokenAddress: pumpMatch[1] };
    
    // Birdeye: https://birdeye.so/token/TOKEN_ADDRESS
    const birdeyeMatch = url.match(/birdeye\.so\/token\/([a-zA-Z0-9]+)/);
    if (birdeyeMatch) return { tokenAddress: birdeyeMatch[1] };
    
    return {};
  } catch {
    return {};
  }
}

// Store last detected pair to avoid duplicate messages
let lastDetectedPair = '';

// Update side panel behavior based on current tab
async function updateDegenMode(tabId: number, url: string | undefined) {
  try {
    const result = await chrome.storage.sync.get('degen_settings');
    const settings = result.degen_settings || {};
    
    if (!settings.degenMode) {
      // Ensure popup behavior when disabled
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
      return;
    }
    
    if (isTradingSite(url)) {
      // Enable side panel for trading sites
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      console.log('[Degen] Side panel enabled for trading site:', url);
      
      // Extract and send pair/token info to popup
      const extracted = extractPairFromUrl(url!);
      const identifier = extracted.pairAddress || extracted.tokenAddress || '';
      
      if (identifier && identifier !== lastDetectedPair) {
        lastDetectedPair = identifier;
        console.log('[Degen] Detected pair/token:', extracted);
        
        // Send message to popup (if open)
        chrome.runtime.sendMessage({
          type: 'DEGEN_URL_CHANGED',
          pairAddress: extracted.pairAddress,
          tokenAddress: extracted.tokenAddress,
          url: url
        }).catch(() => {
          // Popup might not be open, that's okay
        });
      }
    } else {
      // Use popup for other sites
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
    }
  } catch (e) {
    console.error('[Degen] Error updating degen mode:', e);
  }
}

// Listen for tab updates
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    await updateDegenMode(tabId, tab.url);
  }
  
  // Also check on URL change (even before complete)
  if (changeInfo.url) {
    const result = await chrome.storage.sync.get('degen_settings');
    if (result.degen_settings?.degenMode && isTradingSite(changeInfo.url)) {
      const extracted = extractPairFromUrl(changeInfo.url);
      if (extracted.pairAddress || extracted.tokenAddress) {
        const identifier = extracted.pairAddress || extracted.tokenAddress || '';
        if (identifier !== lastDetectedPair) {
          lastDetectedPair = identifier;
          chrome.runtime.sendMessage({
            type: 'DEGEN_URL_CHANGED',
            pairAddress: extracted.pairAddress,
            tokenAddress: extracted.tokenAddress,
            url: changeInfo.url
          }).catch(() => {});
        }
      }
    }
  }
});

// Listen for tab activation
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    await updateDegenMode(activeInfo.tabId, tab.url);
  } catch (e) {
    // Tab might not exist
  }
});

// Refresh context menu based on settings
async function refreshContextMenu() {
  try {
    await chrome.contextMenus.removeAll();
    
    // Always create the ARGUS Quick Trade option (doesn't require sniper shortcuts)
    chrome.contextMenus.create({
      id: 'argus_quick_trade',
      title: '⚡ ARGUS Quick Trade',
      contexts: ['selection']
    });
    
    const result = await chrome.storage.sync.get('degen_settings');
    const settings = result.degen_settings || {};
    
    if (!settings.sniperShortcuts) {
      console.log('[Degen] Sniper shortcuts disabled, only Quick Trade available');
      return;
    }
    
    const amounts = settings.snipeAmounts || ['0.1', '0.5', '1.0', '5.0'];
    
    // Create root menu for snipe options
    chrome.contextMenus.create({
      id: 'argus_snipe_root',
      title: '🎯 ARGUS Snipe',
      contexts: ['selection']
    });
    
    // Create amount options
    amounts.forEach((amount: string, index: number) => {
      if (amount && parseFloat(amount) > 0) {
        chrome.contextMenus.create({
          parentId: 'argus_snipe_root',
          id: `argus_snipe_${index}_${amount}`,
          title: `Buy ${amount} SOL`,
          contexts: ['selection']
        });
      }
    });
    
    console.log('[Degen] Context menu refreshed with amounts:', amounts);
  } catch (e) {
    console.error('[Degen] Error refreshing context menu:', e);
  }
}

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const menuId = info.menuItemId.toString();
  const selectedText = info.selectionText?.trim() || '';
  
  // Handle Quick Trade click
  if (menuId === 'argus_quick_trade') {
    console.log('[Degen] Quick Trade clicked, selected text:', selectedText);
    
    // Validate Solana address (32-44 characters, base58)
    const solanaAddressRegex = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
    if (!solanaAddressRegex.test(selectedText)) {
      console.log('[Degen] Invalid Solana address:', selectedText);
      return;
    }
    
    // Store the quick trade request
    await chrome.storage.local.set({
      quick_trade_request: {
        tokenAddress: selectedText,
        timestamp: Date.now()
      }
    });
    
    // Send message to popup/side panel to load the token (if already open)
    // The popup listens for this and will switch to degen mode with the token
    chrome.runtime.sendMessage({
      type: 'QUICK_TRADE_TOKEN',
      tokenAddress: selectedText
    }).then(() => {
      console.log('[Degen] Quick Trade message sent to popup');
    }).catch(() => {
      // Popup not open - that's fine, the storage will be read on next open
      console.log('[Degen] Popup not open, token stored for next open');
    });
    
    return;
  }
  
  // Handle Snipe clicks
  if (!menuId.startsWith('argus_snipe_')) return;
  console.log('[Degen] Snipe clicked, selected text:', selectedText);
  
  // Validate Solana address (32-44 characters, base58)
  const solanaAddressRegex = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  if (!solanaAddressRegex.test(selectedText)) {
    console.log('[Degen] Invalid Solana address');
    // Could show a notification here
    return;
  }
  
  // Extract amount from menu ID (format: argus_snipe_INDEX_AMOUNT)
  const parts = info.menuItemId.toString().split('_');
  const amount = parts[parts.length - 1];
  
  console.log('[Degen] Sniping token:', selectedText, 'amount:', amount);
  
  // Store the snipe request
  await chrome.storage.local.set({
    snipe_request: {
      tokenAddress: selectedText,
      amount: amount,
      timestamp: Date.now()
    }
  });
  
  // Open the extension (side panel if on trading site, otherwise popup)
  const result = await chrome.storage.sync.get('degen_settings');
  const settings = result.degen_settings || {};
  
  if (settings.degenMode && tab?.id && isTradingSite(tab.url)) {
    // Open side panel
    await chrome.sidePanel.open({ tabId: tab.id });
  } else {
    // Open popup by creating a new window or opening the extension action
    chrome.action.openPopup().catch(() => {
      // If openPopup fails (not supported in all contexts), create a popup window
      chrome.windows.create({
        url: 'popup.html',
        type: 'popup',
        width: 380,
        height: 600
      });
    });
  }
});

// Listen for settings changes
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.degen_settings) {
    console.log('[Degen] Settings changed:', changes.degen_settings.newValue);
    if (FEATURES.SNIPER_CONTEXT_MENU) {
      refreshContextMenu();
    }
    
    // Update side panel behavior for current tab
    chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => {
      if (tabs[0]?.id) {
        updateDegenMode(tabs[0].id, tabs[0].url);
      }
    });
  }
});

// Listen for scraped DexScreener data from content script and forward to popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'DEXSCREENER_LIVE_DATA') {
    console.log('[Degen] Received live DexScreener data from scraper:', message.data);
    
    // Store the latest data
    chrome.storage.local.set({ 
      dexscreener_live_data: {
        ...message.data,
        timestamp: Date.now(),
        source: 'scraper'
      }
    });
    
    // Forward to popup (if open)
    chrome.runtime.sendMessage({
      type: 'DEXSCREENER_LIVE_UPDATE',
      data: message.data
    }).catch(() => {
      // Popup not open
    });
    
    return true;
  }
});

// Initialize context menu on install/startup
chrome.runtime.onInstalled.addListener(() => {
  if (FEATURES.SNIPER_CONTEXT_MENU) {
    refreshContextMenu();
  }
});

chrome.runtime.onStartup.addListener(() => {
  if (FEATURES.SNIPER_CONTEXT_MENU) {
    refreshContextMenu();
  }
});

// Initial setup
if (FEATURES.SNIPER_CONTEXT_MENU) {
  refreshContextMenu();
}

resetLockTimer()
