// Content Script - Bridge between inpage provider and background script
import type { PlasmoCSConfig } from "plasmo"

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  run_at: "document_start"
}

// Forward messages from inpage to background
window.addEventListener('message', async (event) => {
  if (event.source !== window) return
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
