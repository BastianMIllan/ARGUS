// GeoArgus Wallet Provider - Injected into web pages
// This implements the Solana Wallet Standard

import type { PlasmoCSConfig } from "plasmo"

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  world: "MAIN",
  run_at: "document_start"
}

interface ConnectOptions {
  onlyIfTrusted?: boolean
}

class GeoArgusWalletProvider {
  private _publicKey: string | null = null
  private _connected: boolean = false
  private _listeners: Map<string, Set<Function>> = new Map()
  private _requestId: number = 0

  isGeoArgus: boolean = true
  isConnected: boolean = false

  get publicKey() {
    if (!this._publicKey) return null
    return {
      toBase58: () => this._publicKey,
      toString: () => this._publicKey,
      toBytes: () => {
        // Convert base58 to bytes
        const bs58chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
        let result: number[] = []
        for (let i = 0; i < this._publicKey!.length; i++) {
          let carry = bs58chars.indexOf(this._publicKey![i])
          for (let j = 0; j < result.length; j++) {
            carry += result[j] * 58
            result[j] = carry & 0xff
            carry >>= 8
          }
          while (carry > 0) {
            result.push(carry & 0xff)
            carry >>= 8
          }
        }
        // Add leading zeros
        for (let i = 0; i < this._publicKey!.length && this._publicKey![i] === '1'; i++) {
          result.push(0)
        }
        return new Uint8Array(result.reverse())
      }
    }
  }

  constructor() {
    this._setupMessageListener()
  }

  private _setupMessageListener() {
    window.addEventListener('message', (event) => {
      if (event.source !== window) return
      if (!event.data || event.data.target !== 'geoargus-inpage') return

      const { type, data } = event.data

      switch (type) {
        case 'GEOARGUS_CONNECT_RESPONSE':
          if (data.publicKey) {
            this._publicKey = data.publicKey
            this._connected = true
            this.isConnected = true
            this._emit('connect', this.publicKey)
          }
          break

        case 'GEOARGUS_DISCONNECT_RESPONSE':
          this._publicKey = null
          this._connected = false
          this.isConnected = false
          this._emit('disconnect')
          break

        case 'GEOARGUS_ACCOUNT_CHANGED':
          if (data.publicKey) {
            this._publicKey = data.publicKey
            this._emit('accountChanged', this.publicKey)
          }
          break
      }
    })
  }

  private _sendMessage(type: string, data: any = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const requestId = ++this._requestId

      const handler = (event: MessageEvent) => {
        if (event.source !== window) return
        if (!event.data || event.data.target !== 'geoargus-inpage') return
        if (event.data.requestId !== requestId) return

        window.removeEventListener('message', handler)

        if (event.data.error) {
          reject(new Error(event.data.error))
        } else {
          resolve(event.data.data)
        }
      }

      window.addEventListener('message', handler)

      window.postMessage({
        target: 'geoargus-content',
        type,
        data,
        requestId
      }, '*')

      // Timeout after 5 minutes (for user interaction)
      setTimeout(() => {
        window.removeEventListener('message', handler)
        reject(new Error('Request timeout'))
      }, 5 * 60 * 1000)
    })
  }

  async connect(options: ConnectOptions = {}): Promise<{ publicKey: any }> {
    try {
      const response = await this._sendMessage('GEOARGUS_CONNECT', {
        origin: window.location.origin,
        title: document.title,
        icon: this._getFavicon(),
        onlyIfTrusted: options.onlyIfTrusted
      })

      if (response.publicKey) {
        this._publicKey = response.publicKey
        this._connected = true
        this.isConnected = true
        this._emit('connect', this.publicKey)
        return { publicKey: this.publicKey }
      }

      throw new Error('Connection rejected')
    } catch (error) {
      throw error
    }
  }

  async disconnect(): Promise<void> {
    await this._sendMessage('GEOARGUS_DISCONNECT', {
      origin: window.location.origin
    })
    this._publicKey = null
    this._connected = false
    this.isConnected = false
    this._emit('disconnect')
  }

  async signTransaction(transaction: any): Promise<any> {
    if (!this._connected) {
      throw new Error('Wallet not connected')
    }

    // Serialize transaction to base64
    const serialized = this._bufferToBase64(transaction.serialize({ requireAllSignatures: false }))

    const response = await this._sendMessage('GEOARGUS_SIGN_TRANSACTION', {
      transaction: serialized,
      origin: window.location.origin
    })

    if (response.signedTransaction) {
      // Return the signed transaction - dApp will deserialize
      return {
        ...transaction,
        _signedByGeoArgus: true,
        _signedData: response.signedTransaction
      }
    }

    throw new Error('Transaction signing failed')
  }

  async signAllTransactions(transactions: any[]): Promise<any[]> {
    if (!this._connected) {
      throw new Error('Wallet not connected')
    }

    const serialized = transactions.map(tx => 
      this._bufferToBase64(tx.serialize({ requireAllSignatures: false }))
    )

    const response = await this._sendMessage('GEOARGUS_SIGN_ALL_TRANSACTIONS', {
      transactions: serialized,
      origin: window.location.origin
    })

    if (response.signedTransactions) {
      return transactions.map((tx, i) => ({
        ...tx,
        _signedByGeoArgus: true,
        _signedData: response.signedTransactions[i]
      }))
    }

    throw new Error('Transaction signing failed')
  }

  async signMessage(message: Uint8Array): Promise<{ signature: Uint8Array }> {
    if (!this._connected) {
      throw new Error('Wallet not connected')
    }

    const response = await this._sendMessage('GEOARGUS_SIGN_MESSAGE', {
      message: this._bufferToBase64(message),
      origin: window.location.origin
    })

    if (response.signature) {
      return {
        signature: this._base64ToBuffer(response.signature)
      }
    }

    throw new Error('Message signing failed')
  }

  async signAndSendTransaction(transaction: any, options?: any): Promise<{ signature: string }> {
    if (!this._connected) {
      throw new Error('Wallet not connected')
    }

    const serialized = this._bufferToBase64(transaction.serialize({ requireAllSignatures: false }))

    const response = await this._sendMessage('GEOARGUS_SIGN_AND_SEND_TRANSACTION', {
      transaction: serialized,
      options,
      origin: window.location.origin
    })

    if (response.signature) {
      return { signature: response.signature }
    }

    throw new Error('Transaction failed')
  }

  // Event handling
  on(event: string, callback: Function): void {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set())
    }
    this._listeners.get(event)!.add(callback)
  }

  off(event: string, callback: Function): void {
    if (this._listeners.has(event)) {
      this._listeners.get(event)!.delete(callback)
    }
  }

  removeListener(event: string, callback: Function): void {
    this.off(event, callback)
  }

  addListener(event: string, callback: Function): void {
    this.on(event, callback)
  }

  private _emit(event: string, data?: any): void {
    if (this._listeners.has(event)) {
      this._listeners.get(event)!.forEach(callback => {
        try {
          callback(data)
        } catch (e) {
          console.error('GeoArgus event handler error:', e)
        }
      })
    }
  }

  private _getFavicon(): string {
    const link = document.querySelector("link[rel*='icon']") as HTMLLinkElement
    return link?.href || `${window.location.origin}/favicon.ico`
  }

  private _bufferToBase64(buffer: Uint8Array | ArrayBuffer): string {
    const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer
    let binary = ''
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i])
    }
    return btoa(binary)
  }

  private _base64ToBuffer(base64: string): Uint8Array {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  }
}

// Create and expose the provider
const geoargus = new GeoArgusWalletProvider()

// Expose as multiple names for compatibility
;(window as any).geoargus = geoargus
;(window as any).solana = geoargus  // For Phantom compatibility

// Announce wallet for wallet-standard detection
window.dispatchEvent(new CustomEvent('wallet-standard:app-ready'))

// Also dispatch for older detection methods
window.dispatchEvent(new Event('geoargus#initialized'))

console.log('🛡️ GeoArgus Wallet Provider initialized')

