// Content Script - Bridge between inpage provider and background script
import type { PlasmoCSConfig } from "plasmo"

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  run_at: "document_start"
}

// Forward messages from inpage to background
window.addEventListener('message', async (event) => {
  if (event.source !== window) return
  
  // Handle Bluetooth device selection from injected script
  if (event.data?.type === 'ARGUS_BLUETOOTH_DEVICE_SELECTED') {
    console.log('[Bridge] Bluetooth device selected, forwarding to background:', event.data.device)
    try {
      await chrome.runtime.sendMessage({
        type: 'SET_PENDING_BLUETOOTH_DEVICE',
        publicKey: event.data.publicKey,
        walletIndex: event.data.walletIndex,
        device: event.data.device
      })
      console.log('[Bridge] Bluetooth device forwarded successfully')
    } catch (e) {
      console.error('[Bridge] Failed to forward Bluetooth device:', e)
    }
    return
  }
  
  // Handle USB device selection from injected script (same pattern)
  if (event.data?.type === 'ARGUS_USB_DEVICE_SELECTED') {
    console.log('[Bridge] USB device selected, forwarding to background:', event.data.device)
    try {
      await chrome.runtime.sendMessage({
        type: 'SET_PENDING_USB_DEVICE',
        publicKey: event.data.publicKey,
        walletIndex: event.data.walletIndex,
        device: event.data.device
      })
      console.log('[Bridge] USB device forwarded successfully')
    } catch (e) {
      console.error('[Bridge] Failed to forward USB device:', e)
    }
    return
  }
  
  if (!event.data || event.data.target !== 'geoargus-content') return

  const { type, data, requestId } = event.data

  try {
    // Send to background script
    const response = await chrome.runtime.sendMessage({
      type,
      data,
      origin: window.location.origin
    })

    // Forward response back to inpage
    window.postMessage({
      target: 'geoargus-inpage',
      requestId,
      data: response,
      error: response?.error
    }, '*')
  } catch (error) {
    window.postMessage({
      target: 'geoargus-inpage',
      requestId,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, '*')
  }
})

// Listen for messages from background (e.g., account changes)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target === 'geoargus-content-broadcast') {
    window.postMessage({
      target: 'geoargus-inpage',
      type: message.type,
      data: message.data
    }, '*')
  }
  sendResponse({ received: true })
  return true
})

console.log('🛡️ GeoArgus Content Script loaded')
