// Background Service Worker for ARGUS Extension
import { Keypair } from "@solana/web3.js";
import * as bip39 from "bip39";
import { derivePath } from "ed25519-hd-key";
import bs58 from "bs58";

// Open onboarding on first install
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.tabs.create({
      url: chrome.runtime.getURL('onboarding/index.html')
    });
  }
});

// Message handlers
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'GENERATE_WALLET') {
    handleGenerateWallet(request.password)
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  }
  
  if (request.type === 'COMPLETE_ONBOARDING') {
    handleCompleteOnboarding(request)
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  
  if (request.type === 'UNLOCK_WALLET') {
    handleUnlockWallet(request.password)
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  
  if (request.type === 'LOCK_WALLET') {
    handleLockWallet()
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  
  if (request.type === 'CHECK_WALLET_STATUS') {
    handleCheckWalletStatus()
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  
  if (request.type === 'OPEN_POPUP') {
    chrome.action.openPopup();
    sendResponse({ success: true });
  }
});

// Generate new wallet
async function handleGenerateWallet(password) {
  try {
    // Generate mnemonic
    const mnemonic = bip39.generateMnemonic(128); // 12 words
    
    // Derive seed
    const seed = await bip39.mnemonicToSeed(mnemonic);
    const derivedSeed = derivePath("m/44'/501'/0'/0'", seed.toString('hex')).key;
    
    // Create keypair
    const keypair = Keypair.fromSeed(derivedSeed);
    
    return {
      success: true,
      seedPhrase: mnemonic,
      publicKey: keypair.publicKey.toBase58(),
      secretKey: bs58.encode(keypair.secretKey)
    };
  } catch (error) {
    console.error('Error generating wallet:', error);
    throw error;
  }
}

// Complete onboarding - encrypt and save
async function handleCompleteOnboarding({ username, password, publicKey, secretKey }) {
  try {
    // Encrypt secret key with password
    const encrypted = await encryptData(secretKey, password);
    
    // Save to chrome.storage.local
    await chrome.storage.local.set({
      username,
      publicKey,
      encryptedSecretKey: encrypted,
      isOnboarded: true,
      isLocked: false,
      hasPassword: true
    });
    
    return { success: true };
  } catch (error) {
    console.error('Error completing onboarding:', error);
    throw error;
  }
}

// Unlock wallet
async function handleUnlockWallet(password) {
  try {
    const { encryptedSecretKey, publicKey, username } = await chrome.storage.local.get([
      'encryptedSecretKey',
      'publicKey',
      'username'
    ]);
    
    if (!encryptedSecretKey) {
      throw new Error('No wallet found');
    }
    
    // Try to decrypt
    const secretKey = await decryptData(encryptedSecretKey, password);
    
    // If successful, mark as unlocked
    await chrome.storage.local.set({ isLocked: false });
    
    return {
      success: true,
      publicKey,
      username,
      secretKey
    };
  } catch (error) {
    console.error('Error unlocking wallet:', error);
    throw new Error('Invalid password');
  }
}

// Lock wallet
async function handleLockWallet() {
  await chrome.storage.local.set({ isLocked: true });
  return { success: true };
}

// Check wallet status
async function handleCheckWalletStatus() {
  const data = await chrome.storage.local.get([
    'isOnboarded',
    'isLocked',
    'publicKey',
    'username'
  ]);
  
  return {
    success: true,
    isOnboarded: data.isOnboarded || false,
    isLocked: data.isLocked !== false, // Default to locked
    publicKey: data.publicKey,
    username: data.username
  };
}

// Encryption/Decryption using Web Crypto API
async function encryptData(data, password) {
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  
  // Derive key from password
  const passwordBuffer = encoder.encode(password);
  const importedKey = await crypto.subtle.importKey(
    'raw',
    passwordBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );
  
  // Generate salt
  const salt = crypto.getRandomValues(new Uint8Array(16));
  
  // Derive encryption key
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256'
    },
    importedKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  
  // Generate IV
  const iv = crypto.getRandomValues(new Uint8Array(12));
  
  // Encrypt
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    dataBuffer
  );
  
  // Combine salt + iv + encrypted data
  const combined = new Uint8Array(salt.length + iv.length + encryptedBuffer.byteLength);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(new Uint8Array(encryptedBuffer), salt.length + iv.length);
  
  // Return as base64
  return btoa(String.fromCharCode(...combined));
}

async function decryptData(encryptedBase64, password) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  
  // Decode base64
  const combined = Uint8Array.from(atob(encryptedBase64), c => c.charCodeAt(0));
  
  // Extract salt, iv, and encrypted data
  const salt = combined.slice(0, 16);
  const iv = combined.slice(16, 28);
  const encryptedData = combined.slice(28);
  
  // Derive key from password
  const passwordBuffer = encoder.encode(password);
  const importedKey = await crypto.subtle.importKey(
    'raw',
    passwordBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );
  
  // Derive decryption key
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256'
    },
    importedKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  
  // Decrypt
  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    encryptedData
  );
  
  return decoder.decode(decryptedBuffer);
}

// Auto-lock after 15 minutes of inactivity
let autoLockTimer;
function resetAutoLockTimer() {
  clearTimeout(autoLockTimer);
  autoLockTimer = setTimeout(async () => {
    const { isOnboarded } = await chrome.storage.local.get('isOnboarded');
    if (isOnboarded) {
      await handleLockWallet();
    }
  }, 15 * 60 * 1000); // 15 minutes
}

// Reset timer on user activity
chrome.runtime.onMessage.addListener(() => {
  resetAutoLockTimer();
});

resetAutoLockTimer();
