import type { PlasmoCSConfig } from "plasmo"

export const config: PlasmoCSConfig = {
  matches: ["https://dexscreener.com/*"],
  run_at: "document_idle"
}

interface DexScreenerData {
  tokenAddress: string
  tokenSymbol: string
  tokenName: string
  pairAddress: string
  price: string
  priceUsd: number
  marketCap: number
  volume24h: number
  liquidity: number
  priceChange5m: number
  priceChange1h: number
  priceChange6h: number
  priceChange24h: number
  txns24h: { buys: number; sells: number }
  fdv: number
  pairCreatedAt: string
  baseToken: { address: string; symbol: string; name: string }
  quoteToken: { address: string; symbol: string; name: string }
}

// Store last scraped data to detect changes
let lastScrapedData: DexScreenerData | null = null
let lastPriceUsd: number = 0
let scrapingInterval: NodeJS.Timeout | null = null

// Utility to parse number from string (handles K, M, B suffixes)
function parseCompactNumber(str: string): number {
  if (!str) return 0
  str = str.replace(/[$,]/g, '').trim()
  
  const multipliers: { [key: string]: number } = {
    'K': 1_000,
    'M': 1_000_000,
    'B': 1_000_000_000,
    'T': 1_000_000_000_000
  }
  
  const match = str.match(/^([\d.]+)\s*([KMBT])?$/i)
  if (match) {
    const num = parseFloat(match[1])
    const suffix = match[2]?.toUpperCase()
    return suffix ? num * (multipliers[suffix] || 1) : num
  }
  
  return parseFloat(str) || 0
}

// Extract pair address from URL
function getPairAddressFromUrl(): string | null {
  const match = window.location.pathname.match(/\/solana\/([a-zA-Z0-9]+)/)
  return match ? match[1] : null
}

// Scrape data from the DexScreener page
function scrapePageData(): DexScreenerData | null {
  try {
    const pairAddress = getPairAddressFromUrl()
    if (!pairAddress) return null

    // Get all text content for regex matching
    const bodyText = document.body.innerText

    // ==== PRICE ====
    // The price is usually displayed prominently, look for $ followed by numbers
    let priceText = ''
    let priceUsd = 0
    
    // Try to find the main price display - usually in a larger font
    const priceElements = document.querySelectorAll('span, div, p')
    for (const el of priceElements) {
      const text = el.textContent?.trim() || ''
      // Match prices like $0.001234 or $0.00001234
      if (/^\$[\d.]+$/.test(text) && text.length < 15) {
        const style = window.getComputedStyle(el)
        const fontSize = parseFloat(style.fontSize)
        // The main price is usually larger
        if (fontSize >= 18) {
          priceText = text
          priceUsd = parseFloat(text.replace('$', ''))
          break
        }
      }
    }
    
    // Fallback: look for price pattern in body text
    if (!priceUsd) {
      const priceMatch = bodyText.match(/\$(\d+\.?\d*)/g)
      if (priceMatch && priceMatch.length > 0) {
        // First occurrence is usually the price
        priceText = priceMatch[0]
        priceUsd = parseFloat(priceMatch[0].replace('$', ''))
      }
    }

    // ==== TOKEN SYMBOL & NAME ====
    // Usually in the page title or header
    let tokenSymbol = ''
    let tokenName = ''
    
    // Try to get from page title: "TOKEN / SOL - Raydium | DEX Screener"
    const titleMatch = document.title.match(/^([A-Z0-9]+)\s*\//)
    if (titleMatch) {
      tokenSymbol = titleMatch[1]
    }
    
    // Also look in the DOM
    const symbolElements = document.querySelectorAll('[class*="symbol"], [class*="Symbol"]')
    for (const el of symbolElements) {
      const text = el.textContent?.trim()
      if (text && text.length <= 10 && /^[A-Z0-9]+$/i.test(text)) {
        tokenSymbol = tokenSymbol || text
        break
      }
    }

    // ==== MARKET CAP ====
    let marketCap = 0
    const mcapPatterns = [
      /(?:Market\s*Cap|MC|MCAP)[:\s]*\$?([\d.]+[KMBT]?)/i,
      /\$?([\d.]+[KMBT]?)\s*(?:Market\s*Cap|MC|MCAP)/i
    ]
    for (const pattern of mcapPatterns) {
      const match = bodyText.match(pattern)
      if (match) {
        marketCap = parseCompactNumber(match[1])
        break
      }
    }

    // ==== FDV ====
    let fdv = 0
    const fdvMatch = bodyText.match(/FDV[:\s]*\$?([\d.]+[KMBT]?)/i)
    if (fdvMatch) fdv = parseCompactNumber(fdvMatch[1])

    // ==== VOLUME 24H ====
    let volume24h = 0
    const volPatterns = [
      /(?:24H?\s*VOL(?:UME)?|VOL(?:UME)?\s*24H?)[:\s]*\$?([\d.]+[KMBT]?)/i,
      /\$?([\d.]+[KMBT]?)\s*(?:24H?\s*VOL|VOL\s*24H)/i
    ]
    for (const pattern of volPatterns) {
      const match = bodyText.match(pattern)
      if (match) {
        volume24h = parseCompactNumber(match[1])
        break
      }
    }

    // ==== LIQUIDITY ====
    let liquidity = 0
    const liqPatterns = [
      /(?:LIQ(?:UIDITY)?)[:\s]*\$?([\d.]+[KMBT]?)/i,
      /\$?([\d.]+[KMBT]?)\s*(?:LIQ(?:UIDITY)?)/i
    ]
    for (const pattern of liqPatterns) {
      const match = bodyText.match(pattern)
      if (match) {
        liquidity = parseCompactNumber(match[1])
        break
      }
    }

    // ==== PRICE CHANGES ====
    let priceChange5m = 0
    let priceChange1h = 0
    let priceChange6h = 0
    let priceChange24h = 0

    // Look for percentage values with time indicators
    const change5mMatch = bodyText.match(/5\s*[mM][:\s]*([-+]?[\d.]+)\s*%/i) || 
                          bodyText.match(/([-+]?[\d.]+)\s*%\s*5\s*[mM]/i)
    const change1hMatch = bodyText.match(/1\s*[hH][:\s]*([-+]?[\d.]+)\s*%/i) ||
                          bodyText.match(/([-+]?[\d.]+)\s*%\s*1\s*[hH]/i)
    const change6hMatch = bodyText.match(/6\s*[hH][:\s]*([-+]?[\d.]+)\s*%/i) ||
                          bodyText.match(/([-+]?[\d.]+)\s*%\s*6\s*[hH]/i)
    const change24hMatch = bodyText.match(/24\s*[hH][:\s]*([-+]?[\d.]+)\s*%/i) ||
                           bodyText.match(/([-+]?[\d.]+)\s*%\s*24\s*[hH]/i)

    if (change5mMatch) priceChange5m = parseFloat(change5mMatch[1])
    if (change1hMatch) priceChange1h = parseFloat(change1hMatch[1])
    if (change6hMatch) priceChange6h = parseFloat(change6hMatch[1])
    if (change24hMatch) priceChange24h = parseFloat(change24hMatch[1])

    // ==== TRANSACTIONS ====
    let buys = 0
    let sells = 0
    const buysMatch = bodyText.match(/(?:BUYS?|Buys?)[:\s]*([\d,]+)/i)
    const sellsMatch = bodyText.match(/(?:SELLS?|Sells?)[:\s]*([\d,]+)/i)
    if (buysMatch) buys = parseInt(buysMatch[1].replace(/,/g, ''))
    if (sellsMatch) sells = parseInt(sellsMatch[1].replace(/,/g, ''))

    // ==== TOKEN ADDRESS ====
    let tokenAddress = ''
    
    // Look for Solana address in links to Solscan/Solana Explorer
    const addressLinks = document.querySelectorAll('a[href*="solscan.io"], a[href*="solana.fm"], a[href*="explorer.solana"]')
    for (const link of addressLinks) {
      const href = link.getAttribute('href') || ''
      const addrMatch = href.match(/(?:token|address)\/([1-9A-HJ-NP-Za-km-z]{32,44})/)
      if (addrMatch) {
        tokenAddress = addrMatch[1]
        break
      }
    }
    
    // Also look for copy buttons with addresses
    if (!tokenAddress) {
      const copyButtons = document.querySelectorAll('[class*="copy"], [class*="Copy"], button')
      for (const btn of copyButtons) {
        const text = btn.getAttribute('data-clipboard-text') || 
                     btn.getAttribute('data-copy') ||
                     btn.textContent || ''
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text.trim())) {
          tokenAddress = text.trim()
          break
        }
      }
    }

    const data: DexScreenerData = {
      tokenAddress,
      tokenSymbol: tokenSymbol || 'Unknown',
      tokenName: tokenName || tokenSymbol || 'Unknown Token',
      pairAddress,
      price: priceText,
      priceUsd,
      marketCap,
      volume24h,
      liquidity,
      priceChange5m,
      priceChange1h,
      priceChange6h,
      priceChange24h,
      txns24h: { buys, sells },
      fdv: fdv || marketCap,
      pairCreatedAt: '',
      baseToken: { address: tokenAddress, symbol: tokenSymbol, name: tokenName },
      quoteToken: { address: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Solana' }
    }

    return data
  } catch (e) {
    console.error('[ARGUS Scraper] Error scraping page:', e)
    return null
  }
}

// Send scraped data to the extension
function sendDataToExtension(data: DexScreenerData, force: boolean = false) {
  // Only send if price actually changed (prevents spam) unless forced
  if (!force && data.priceUsd === lastPriceUsd) return
  lastPriceUsd = data.priceUsd
  
  console.log('[ARGUS Scraper] LIVE:', data.price, 'MC:', data.marketCap)
  
  chrome.runtime.sendMessage({
    type: 'DEXSCREENER_LIVE_DATA',
    data
  }).catch(() => {
    // Extension might not be listening
  })
}

// Initial scrape and setup
function init() {
  console.log('[ARGUS Scraper] Initializing on DexScreener...')
  
  // Check if we're on a Solana pair page
  if (!window.location.pathname.includes('/solana/')) {
    console.log('[ARGUS Scraper] Not a Solana pair page, skipping')
    return
  }

  // Wait for page to fully render
  setTimeout(() => {
    // Initial scrape
    const initialData = scrapePageData()
    if (initialData) {
      lastScrapedData = initialData
      lastPriceUsd = initialData.priceUsd
      sendDataToExtension(initialData, true) // Force send initial data
      console.log('[ARGUS Scraper] Initial data sent')
    }

    // Poll every 1 second to catch price updates
    scrapingInterval = setInterval(() => {
      const data = scrapePageData()
      if (data && data.priceUsd > 0) {
        // Send update if price changed
        if (data.priceUsd !== lastPriceUsd) {
          lastScrapedData = data
          sendDataToExtension(data)
        }
      }
    }, 1000)

  }, 2000) // Wait 2s for page to load

  // Listen for navigation changes (DexScreener is a SPA)
  let lastUrl = window.location.href
  
  const checkUrlChange = () => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href
      console.log('[ARGUS Scraper] URL changed to:', lastUrl)
      
      // Clear old interval
      if (scrapingInterval) {
        clearInterval(scrapingInterval)
      }
      
      // Reset state
      lastPriceUsd = 0
      
      // Wait for new page to load and re-init
      setTimeout(() => {
        const data = scrapePageData()
        if (data) {
          lastScrapedData = data
          lastPriceUsd = data.priceUsd
          sendDataToExtension(data)
        }
        
        // Resume polling
        scrapingInterval = setInterval(() => {
          const newData = scrapePageData()
          if (newData && newData.priceUsd > 0 && newData.priceUsd !== lastPriceUsd) {
            lastScrapedData = newData
            sendDataToExtension(newData)
          }
        }, 1000)
      }, 2000)
    }
  }

  // Check URL changes periodically (more reliable than MutationObserver for SPA)
  setInterval(checkUrlChange, 500)
}

// Listen for requests from the extension
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'REQUEST_DEXSCREENER_DATA') {
    console.log('[ARGUS Scraper] Data requested from popup')
    const data = scrapePageData()
    if (data) {
      console.log('[ARGUS Scraper] Sending scraped data:', data.tokenSymbol, data.price)
      // Also update last price so future updates work
      lastPriceUsd = data.priceUsd
      lastScrapedData = data
    } else {
      console.log('[ARGUS Scraper] No data available to send')
    }
    sendResponse({ success: !!data, data })
    return true
  }
  
  if (message.type === 'PING_SCRAPER') {
    sendResponse({ active: true, url: window.location.href })
    return true
  }
})

// Start
init()

console.log('[ARGUS] DexScreener scraper content script loaded')
