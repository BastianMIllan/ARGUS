import "./utils/polyfill"
import { useState, useEffect, useRef } from "react"
import { Keypair, PublicKey } from "@solana/web3.js"
import { connection, createNewWallet, getKeypairFromSecret, SimpleWallet, getBalance, sendSol } from "./utils/solana"
import { createSquad, createTransferProposal, approveProposal, executeProposal, getTransactionPda, getNextTransactionIndex } from "./utils/squads"
import { getBrowserLocation } from "./utils/geo"
import { getServerConfig, requestServerApproval, activateGeoGuard, registerVault, checkVaultExists, registerUser } from "./utils/api"
import { fetchTransactionHistory, type Transaction } from "./utils/transactions"
import { useStorage } from "@plasmohq/storage/hook"
import bs58 from "bs58"
import { QRCodeSVG } from "qrcode.react"
import { fetchUserTokens, getSolanaPrice, type TokenData } from "./utils/tokens"

// --- Styles (Phantom-like) ---
const styles = {
  container: {
    width: 360,
    height: 600,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    backgroundColor: '#1C1C1C', // Phantom-like dark gray
    color: '#fff',
    display: 'flex',
    flexDirection: 'column' as const,
    overflowY: 'auto' as const,
    overflowX: 'hidden' as const
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    background: '#1C1C1C'
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 600,
    color: '#fff',
    display: 'flex',
    alignItems: 'center',
    gap: 8
  },
  balanceContainer: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    padding: '30px 20px 20px 20px'
  },
  balanceLabel: {
    fontSize: 14,
    color: '#777',
    marginBottom: 8
  },
  balanceValue: {
    fontSize: 42,
    fontWeight: 700,
    color: '#fff',
    letterSpacing: '-0.02em'
  },
  balanceChange: {
    fontSize: 14,
    color: '#00E096', // Green for positive change
    marginTop: 4,
    fontWeight: 500,
    background: 'rgba(0, 224, 150, 0.1)',
    padding: '4px 8px',
    borderRadius: 12
  },
  actionButtons: {
    display: 'flex',
    justifyContent: 'space-around',
    padding: '0 20px 30px 20px'
  },
  actionButton: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    gap: 8
  },
  actionIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#333',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 20,
    color: '#AB9FF2', // Phantom purple accent
    transition: 'background 0.2s'
  },
  actionLabel: {
    fontSize: 12,
    color: '#fff',
    fontWeight: 500
  },
  tabs: {
    display: 'flex',
    padding: '0 20px',
    gap: 20,
    marginBottom: 10
  },
  tab: {
    fontSize: 16,
    fontWeight: 600,
    color: '#fff',
    paddingBottom: 8,
    borderBottom: '2px solid #AB9FF2',
    cursor: 'pointer'
  },
  inactiveTab: {
    fontSize: 16,
    fontWeight: 600,
    color: '#777',
    paddingBottom: 8,
    cursor: 'pointer'
  },
  tokenList: {
    padding: '0 20px'
  },
  tokenItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 0',
    borderBottom: '1px solid #2C2C2C',
    cursor: 'pointer'
  },
  tokenIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#333',
    marginRight: 12,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 20
  },
  tokenInfo: {
    flex: 1
  },
  tokenName: {
    fontSize: 16,
    fontWeight: 600,
    color: '#fff',
    marginBottom: 4
  },
  tokenAmount: {
    fontSize: 14,
    color: '#777'
  },
  tokenValue: {
    textAlign: 'right' as const
  },
  tokenValueText: {
    fontSize: 16,
    fontWeight: 600,
    color: '#fff',
    marginBottom: 4
  },
  tokenChange: {
    fontSize: 14,
    color: '#00E096',
    textAlign: 'right' as const
  },
  card: {
    background: '#2C2C2C',
    padding: 16,
    borderRadius: 16,
    marginBottom: 16
  },
  button: {
    width: '100%',
    padding: 16,
    background: '#AB9FF2',
    color: '#1C1C1C',
    border: 'none',
    borderRadius: 12,
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: 16,
    marginTop: 10,
    transition: 'opacity 0.2s'
  },
  secondaryButton: {
    background: 'transparent',
    border: '1px solid #555',
    color: '#aaa'
  },
  input: {
    width: '100%',
    padding: 14,
    marginBottom: 12,
    borderRadius: 12,
    border: '1px solid #333',
    background: '#2C2C2C',
    color: '#fff',
    fontSize: 16,
    boxSizing: 'border-box' as const
  },
  label: {
    fontSize: 12,
    color: '#aaa',
    marginBottom: 6,
    display: 'block'
  },
  value: {
    fontSize: 14,
    wordBreak: 'break-all' as const,
    fontFamily: 'monospace',
    color: '#ddd'
  },
  seedBox: {
    background: '#2C2C2C',
    padding: 12,
    borderRadius: 12,
    border: '1px solid #333',
    marginBottom: 16,
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: 8
  },
  seedWord: {
    background: '#1C1C1C',
    padding: 8,
    borderRadius: 6,
    fontSize: 12,
    textAlign: 'center' as const,
    color: '#ccc'
  },
  addressPill: {
    background: '#2C2C2C',
    padding: '4px 12px',
    borderRadius: 16,
    fontSize: 12,
    color: '#ccc',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    border: '1px solid #333',
    marginLeft: 0
  },
  tooltip: {
    position: 'absolute' as const,
    top: '100%',
    left: 0,
    marginTop: 8,
    background: '#252525',
    border: '1px solid #333',
    borderRadius: 12,
    padding: 8,
    width: 240,
    zIndex: 100,
    boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
  },
  tooltipRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px',
    borderRadius: 8,
    cursor: 'pointer',
    transition: 'background 0.2s'
  },
  tooltipLabel: {
    fontSize: 11,
    color: '#777',
    marginBottom: 2
  },
  tooltipValue: {
    fontSize: 13,
    color: '#fff',
    fontFamily: 'monospace'
  }
}

const shortenAddress = (address: string) => {
    if (!address) return "";
    return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

function IndexPopup() {
  // Persistent Storage
  const [storedSecret, setStoredSecret] = useStorage<string>("geo_vault_secret")
  const [multisigPda, setMultisigPda] = useStorage<string>("geo_vault_multisig")
  const [vaultPda, setVaultPda] = useStorage<string>("geo_vault_vault")

  // Inject Global Styles for Scrollbar & Body Reset
  useEffect(() => {
    const style = document.createElement('style');
    style.innerHTML = `
      * {
        box-sizing: border-box;
      }
      ::-webkit-scrollbar {
        display: none;
      }
      body, html {
        margin: 0;
        padding: 0;
        background-color: #1C1C1C;
      }
      body {
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        width: 360px;
        height: 600px;
        overflow: hidden;
      }
    `;
    document.head.appendChild(style);
    return () => {
      document.head.removeChild(style);
    };
  }, []);

  // Local State
  const [view, setView] = useState<"onboarding" | "seed" | "main" | "settings" | "import" | "send" | "receive" | "swap" | "activity" | "activation_disclosure">("onboarding")
  const [wallet, setWallet] = useState<Keypair | null>(null)
  const [mnemonic, setMnemonic] = useState<string>("")
  const [importSeed, setImportSeed] = useState("")
  const [status, setStatus] = useState("")
  const [recipient, setRecipient] = useState("")
  const [amount, setAmount] = useState("0.1")
  const [balance, setBalance] = useState<number>(0)
  const [vaultBalance, setVaultBalance] = useState<number>(0)
  const [isLoading, setIsLoading] = useState(false)
  const [showPrivateKey, setShowPrivateKey] = useState(false)
  const [tokens, setTokens] = useState<TokenData[]>([])
  const [solPrice, setSolPrice] = useState<number>(0)
  const [showAddressTooltip, setShowAddressTooltip] = useState(false)
  const [copiedState, setCopiedState] = useState<"master" | "vault" | null>(null)
  const [activeTab, setActiveTab] = useState<"tokens" | "activity">("tokens")
  const [activeWallet, setActiveWallet] = useState<"master" | "vault">("master")
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loadingTxs, setLoadingTxs] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowAddressTooltip(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [])

  // Hydrate Wallet from Storage
  useEffect(() => {
    if (storedSecret) {
      try {
        const kp = getKeypairFromSecret(storedSecret)
        setWallet(kp)
        setView("main")
        
        // Ensure user is registered (Retroactive fix for existing users)
        registerUser(kp.publicKey.toBase58()).catch(e => console.error("Background reg failed", e))

        // Check for existing vault (Recovery Mode)
        if (!multisigPda) {
            checkVaultExists(kp.publicKey.toBase58()).then(res => {
                if (res && res.exists) {
                    console.log("Recovered Vault:", res)
                    setMultisigPda(res.multisigPda)
                    setVaultPda(res.vaultPda)
                }
            })
        } else {
            // Verify the Vault actually exists on-chain (Fix for "Ghost Vaults")
            connection.getAccountInfo(new PublicKey(multisigPda)).then(info => {
                // STRICT CHECK: If it's not owned by Squads, it is NOT a valid vault.
                // This catches "Burnt" addresses that are owned by System Program (1111...)
                const SQUADS_V4_PROGRAM_ID = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";
                
                // FIX: If info is null, it might just be RPC lag. Do NOT reset.
                // Only reset if info exists AND owner is wrong.
                if (info && info.owner.toBase58() !== SQUADS_V4_PROGRAM_ID) {
                    console.warn(`Detected Invalid Vault (Owner: ${info.owner.toBase58()}). Resetting state to force re-discovery.`);
                    setMultisigPda("")
                    setVaultPda("")
                }
            }).catch(e => console.error("Failed to verify vault:", e))
        }
      } catch (e) {
        console.error("Invalid stored key", e)
      }
    }
  }, [storedSecret])

  // Fetch Balances
  useEffect(() => {
    const fetchBalances = async () => {
      if (wallet) {
        const b = await getBalance(wallet.publicKey)
        setBalance(b)
        
        // Fetch SOL Price
        const price = await getSolanaPrice()
        setSolPrice(price)

        // Fetch Tokens (Default to wallet, override if vault exists below)
        if (activeWallet === "master") {
            const userTokens = await fetchUserTokens(connection, wallet.publicKey)
            setTokens(userTokens)
        }
      }
      if (vaultPda) {
        const vb = await getBalance(new PublicKey(vaultPda))
        setVaultBalance(vb)

        // Fetch Vault Tokens
        if (activeWallet === "vault") {
            const vaultTokens = await fetchUserTokens(connection, new PublicKey(vaultPda))
            setTokens(vaultTokens)
        }
      }
    }
    if (view === "main") {
      fetchBalances()
      const interval = setInterval(fetchBalances, 10000)
      return () => clearInterval(interval)
    }
  }, [wallet, vaultPda, view, activeWallet])

  // Fetch Transaction History
  useEffect(() => {
    const fetchTxHistory = async () => {
      if (!wallet) return
      
      setLoadingTxs(true)
      try {
        let address: PublicKey
        
        if (activeWallet === "master") {
          address = wallet.publicKey
        } else if (activeWallet === "vault" && vaultPda) {
          address = new PublicKey(vaultPda)
        } else {
          setTransactions([])
          setLoadingTxs(false)
          return
        }
        
        const txs = await fetchTransactionHistory(connection, address, 20)
        setTransactions(txs)
      } catch (error) {
        console.error("Failed to fetch transactions:", error)
        setTransactions([])
      } finally {
        setLoadingTxs(false)
      }
    }
    
    if (view === "main" && activeTab === "activity") {
      fetchTxHistory()
    }
  }, [wallet, vaultPda, activeWallet, activeTab, view])

  const handleCreateWallet = () => {
    const { mnemonic, keypair, secretKey } = createNewWallet()
    setMnemonic(mnemonic)
    setWallet(keypair)
    // Don't save yet, wait for user to confirm they saved seed
    setView("seed")
  }

  const handleImportWallet = async () => {
    try {
        // Basic validation - in prod use bip39.validateMnemonic
        if (importSeed.split(" ").length !== 12) {
            // Try as private key
            const kp = getKeypairFromSecret(importSeed.trim())
            setWallet(kp)
            
            try {
                // Register user in DB immediately upon import
                await registerUser(kp.publicKey.toBase58())
            } catch (e) {
                console.error("Failed to register user in DB", e)
            }

            setStoredSecret(bs58.encode(kp.secretKey))
            setView("main")
            return
        }
        // TODO: Implement Mnemonic Import
        setStatus("Mnemonic import not supported in MVP. Use Private Key.")
    } catch (e) {
        setStatus("Invalid Private Key")
    }
  }

  const confirmSeedSaved = async () => {
    if (wallet) {
      try {
        // Register user in DB immediately
        await registerUser(wallet.publicKey.toBase58())
        console.log("User registered in DB")
      } catch (e) {
        console.error("Failed to register user in DB", e)
        // We continue anyway, as the user has the seed
      }
      setStoredSecret(bs58.encode(wallet.secretKey))
      setView("main")
    }
  }

  const executeActivation = async () => {
    if (!wallet) return
    setIsLoading(true)
    setStatus("Acquiring Location...")
    try {
      // 1. Get Real Location
      const location = await getBrowserLocation()
      setStatus(`Location Found: ${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`)
      
      // 2. Register with Server
      setStatus("Registering Home Base...")
      await activateGeoGuard(wallet.publicKey.toBase58(), location)

      const config = await getServerConfig()
      const serverKey = new PublicKey(config.serverPublicKey)
      
      setStatus("Creating Vault...")

      const { multisigPda: mPda, vaultPda: vPda } = await createSquad(connection, wallet, serverKey)
      
      // 3. Register Vault with Server (For Recovery)
      await registerVault(wallet.publicKey.toBase58(), mPda.toBase58(), vPda.toBase58())

      setMultisigPda(mPda.toBase58())
      setVaultPda(vPda.toBase58())
      
      setStatus("Security Activated!")
      setTimeout(() => setView("main"), 1500)
    } catch (e: any) {
      console.error(e)
      setStatus("Activation Failed: " + e.message)
    } finally {
      setIsLoading(false)
    }
  }

  const activateSecurity = () => {
      setView("activation_disclosure")
  }

  const handleTransfer = async () => {
    if (!wallet) return
    setIsLoading(true)
    setStatus("Processing Transfer...")
    try {
      if (activeWallet === "master") {
          setStatus("Sending SOL...")
          await sendSol(wallet, recipient, parseFloat(amount))
          setStatus("Transfer Complete!")
      } else {
          if (!multisigPda || !vaultPda) throw new Error("Vault not initialized")

          const multisigKey = new PublicKey(multisigPda)
          const vaultKey = new PublicKey(vaultPda)
          const recipientKey = new PublicKey(recipient)
          const lamports = parseFloat(amount) * 1e9
          
          // Get the actual next transaction index from the multisig
          setStatus("Getting transaction index...")
          const txIndex = await getNextTransactionIndex(connection, multisigKey)
          console.log("[Squads] Using transaction index:", txIndex.toString())

          setStatus("1/3: Creating Proposal...")
          await createTransferProposal(connection, wallet, multisigKey, vaultKey, recipientKey, lamports, txIndex)

          // Wait for RPC to sync proposal creation
          console.log("⏱️ Waiting 2 seconds for RPC to sync proposal...")
          await new Promise(resolve => setTimeout(resolve, 2000))

          setStatus("2/3: Verifying Location & GPS Approval...")
          // Get Real Location
          const location = await getBrowserLocation()
          
          // Server approves (only signature needed with threshold=1)
          await requestServerApproval(multisigPda, wallet.publicKey.toBase58(), txIndex.toString(), location)
          
          setStatus("3/3: Executing Transaction...")
          await executeProposal(connection, wallet, multisigKey, txIndex)
          
          setStatus("Transfer Complete!")
      }

      setRecipient("")
      setAmount("")
    } catch (e: any) {
      console.error(e)
      setStatus("Error: " + e.message)
    } finally {
      setIsLoading(false)
    }
  }

  // --- Views ---

  if (view === "onboarding") {
    return (
      <div style={styles.container}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
          <h2 style={{ fontSize: 24, marginBottom: 10 }}>GeoVault</h2>
          <div style={{ background: '#AB9FF2', color: '#000', padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 'bold', marginBottom: 10 }}>V1.2.1 - SQUADS V4 (FIXED)</div>
          <p style={{ color: '#aaa', textAlign: 'center', marginBottom: 30 }}>
            The secure, location-aware wallet for Solana.
          </p>
          <button style={styles.button} onClick={handleCreateWallet}>
            Create New Wallet
          </button>
          <button 
            style={{ ...styles.button, background: 'transparent', border: '1px solid #444', color: '#fff', marginTop: 10 }} 
            onClick={() => setView("import")}
          >
            I have a Private Key
          </button>
        </div>
      </div>
    )
  }

  if (view === "import") {
    return (
      <div style={styles.container}>
        <h3 style={styles.headerTitle}>Import Wallet</h3>
        <p style={{ color: '#aaa', fontSize: 13, marginBottom: 20 }}>
          Paste your Private Key (Base58) below.
        </p>
        
        <textarea 
            style={{ ...styles.input, height: 100, fontFamily: 'monospace' }}
            placeholder="5Maik..."
            value={importSeed}
            onChange={e => setImportSeed(e.target.value)}
        />

        {status && <div style={{ color: '#ff5252', fontSize: 12, marginBottom: 10 }}>{status}</div>}

        <div style={{ marginTop: 'auto' }}>
          <button style={styles.button} onClick={handleImportWallet}>
            Import Wallet
          </button>
          <button 
            style={{ ...styles.button, background: 'transparent', color: '#fff', marginTop: 10 }} 
            onClick={() => setView("onboarding")}
          >
            Back
          </button>
        </div>
      </div>
    )
  }

  if (view === "seed") {
    return (
      <div style={styles.container}>
        <h3 style={styles.headerTitle}>Secret Recovery Phrase</h3>
        <p style={{ color: '#aaa', fontSize: 13, marginBottom: 20 }}>
          Save these words in a safe place. This is the only way to recover your wallet.
        </p>
        
        <div style={styles.seedBox}>
          {mnemonic.split(" ").map((word, i) => (
            <div key={i} style={styles.seedWord}>{i+1}. {word}</div>
          ))}
        </div>

        <div style={{ marginTop: 'auto' }}>
          <button style={styles.button} onClick={confirmSeedSaved}>
            I Saved My Secret Phrase
          </button>
        </div>
      </div>
    )
  }

  if (view === "settings") {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 style={styles.headerTitle}>Settings</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 14 }}
          >
            Close
          </button>
        </div>

        <div style={styles.card}>
          <span style={styles.label}>Private Key</span>
          {showPrivateKey ? (
            <div style={{ ...styles.value, fontSize: 12, marginBottom: 10 }}>
              {bs58.encode(wallet!.secretKey)}
            </div>
          ) : (
            <div style={{ ...styles.value, filter: 'blur(4px)', marginBottom: 10 }}>
              5Maik...hidden...key
            </div>
          )}
          <button 
            style={{ ...styles.button, ...styles.secondaryButton, padding: 8, fontSize: 12 }}
            onClick={() => setShowPrivateKey(!showPrivateKey)}
          >
            {showPrivateKey ? "Hide" : "Show"} Private Key
          </button>
        </div>

        <div style={styles.card}>
          <span style={styles.label}>Network</span>
          <div style={styles.value}>Solana Mainnet</div>
        </div>
        
        <div style={styles.card}>
           <span style={styles.label}>Geo-Vault</span>
           <div style={{...styles.value, fontSize: 12, marginBottom: 10}}>
             {multisigPda ? `Active: ${multisigPda.slice(0, 8)}...` : "Not Created"}
           </div>
           <button 
             style={{ ...styles.button, background: '#ff9800', padding: 8, fontSize: 12, marginBottom: 10 }}
             onClick={async () => {
                 if (!confirm("Reset vault? This will create a fresh multisig. Any funds in the old vault will be lost if you don't have both keys!")) return;
                 setIsLoading(true);
                 setStatus("Creating fresh vault...");
                 try {
                   const config = await getServerConfig();
                   const serverKey = new PublicKey(config.serverPublicKey);
                   const { multisigPda: mPda, vaultPda: vPda } = await createSquad(connection, wallet!, serverKey);
                   
                   // Update storage
                   setMultisigPda(mPda.toBase58());
                   setVaultPda(vPda.toBase58());
                   
                   // Register new vault
                   await registerVault(wallet!.publicKey.toBase58(), mPda.toBase58(), vPda.toBase58());
                   
                   setStatus("Fresh vault created!");
                   
                   // Force reload to clear any cached state
                   setTimeout(() => {
                     window.location.reload();
                   }, 1500);
                 } catch (e: any) {
                   setStatus("Failed: " + e.message);
                   setIsLoading(false);
                 }
             }}
           >
             🔄 Reset Vault (Create Fresh)
           </button>
        </div>
        
        <div style={styles.card}>
           <span style={styles.label}>Version</span>
           <div style={styles.value}>V1.2.3 (Squads V4 Treasury Fix)</div>
           <button 
             style={{ ...styles.button, background: '#ff5252', marginTop: 10 }}
             onClick={() => {
                 setStoredSecret("")
                 setMultisigPda("")
                 setVaultPda("")
                 window.location.reload()
             }}
           >
             Reset Wallet (Clear Data)
           </button>
        </div>
      </div>
    )
  }

  if (view === "send") {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 style={styles.headerTitle}>Send SOL</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 14 }}
          >
            Cancel
          </button>
        </div>

        <div style={{ padding: 20 }}>
            <div style={styles.card}>
            <span style={styles.label}>From</span>
            <div 
                style={{ ...styles.input, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                onClick={() => setActiveWallet(activeWallet === "master" ? "vault" : "master")}
            >
                <span>{activeWallet === "master" ? "Master Key (Hot Wallet)" : "Geo-Vault (Secure)"}</span>
                <span style={{ fontSize: 12, color: '#AB9FF2' }}>Switch ⇄</span>
            </div>

            <span style={styles.label}>Recipient</span>
            <input 
                style={styles.input}
                placeholder="Address" 
                value={recipient} 
                onChange={e => setRecipient(e.target.value)}
            />
            
            <span style={styles.label}>Amount</span>
            <input 
                style={styles.input}
                placeholder="0.00" 
                value={amount} 
                onChange={e => setAmount(e.target.value)}
            />
            
            <button 
                style={styles.button}
                onClick={handleTransfer}
                disabled={isLoading}
            >
                {isLoading ? "Processing..." : (activeWallet === "master" ? "Send Now" : "Propose Secure Transfer")}
            </button>
            
            {status && (
                <div style={{ marginTop: 12, fontSize: 12, color: '#aaa', textAlign: 'center' }}>
                {status}
                </div>
            )}
            </div>
        </div>
      </div>
    )
  }

  if (view === "receive") {
    const displayAddress = multisigPda ? vaultPda : wallet?.publicKey.toBase58() || ""
    
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 style={styles.headerTitle}>Receive SOL</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 14 }}
          >
            Close
          </button>
        </div>

        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ background: '#fff', padding: 16, borderRadius: 16, marginBottom: 20 }}>
                <QRCodeSVG value={displayAddress} size={200} />
            </div>
            
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
                <div style={{ fontSize: 14, color: '#aaa', marginBottom: 8 }}>
                    {multisigPda ? "Your Secure Vault Address" : "Your Address"}
                </div>
                <div style={{ fontSize: 14, fontFamily: 'monospace', background: '#2C2C2C', padding: 12, borderRadius: 8, wordBreak: 'break-all' }}>
                    {displayAddress}
                </div>
            </div>

            <button 
                style={styles.button}
                onClick={() => {
                    navigator.clipboard.writeText(displayAddress)
                    setStatus("Copied to clipboard!")
                    setTimeout(() => setStatus(""), 2000)
                }}
            >
                Copy Address
            </button>
            
            {status && (
                <div style={{ marginTop: 12, fontSize: 12, color: '#00E096', textAlign: 'center' }}>
                {status}
                </div>
            )}
        </div>
      </div>
    )
  }

  if (view === "swap") {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 style={styles.headerTitle}>Swap</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 14 }}
          >
            Cancel
          </button>
        </div>

        <div style={{ padding: 20 }}>
            <div style={styles.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={styles.label}>You pay</span>
                    <span style={styles.label}>Balance: {(multisigPda ? vaultBalance : balance).toFixed(4)} SOL</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#1C1C1C', padding: '8px 12px', borderRadius: 20 }}>
                        <div style={{ width: 24, height: 24, borderRadius: 12, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10 }}>S</div>
                        <span style={{ fontWeight: 600 }}>SOL</span>
                        <span style={{ fontSize: 10 }}>▼</span>
                    </div>
                    <input 
                        style={{ ...styles.input, marginBottom: 0, textAlign: 'right', fontSize: 24, fontWeight: 600, background: 'transparent', border: 'none' }}
                        placeholder="0" 
                    />
                </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', margin: '-24px 0 8px 0', position: 'relative', zIndex: 1 }}>
                <div style={{ width: 32, height: 32, borderRadius: 16, background: '#2C2C2C', border: '4px solid #1C1C1C', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#AB9FF2' }}>
                    ↓
                </div>
            </div>

            <div style={styles.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={styles.label}>You receive</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#1C1C1C', padding: '8px 12px', borderRadius: 20 }}>
                        <div style={{ width: 24, height: 24, borderRadius: 12, background: '#2775CA', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#fff' }}>U</div>
                        <span style={{ fontWeight: 600 }}>USDC</span>
                        <span style={{ fontSize: 10 }}>▼</span>
                    </div>
                    <input 
                        style={{ ...styles.input, marginBottom: 0, textAlign: 'right', fontSize: 24, fontWeight: 600, background: 'transparent', border: 'none' }}
                        placeholder="0" 
                        readOnly
                    />
                </div>
            </div>
            
            <button style={styles.button} disabled>
                Enter an amount
            </button>
        </div>
      </div>
    )
  }

  if (view === "activation_disclosure") {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 style={styles.headerTitle}>Enable Geo-Protection</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 14 }}
          >
            Cancel
          </button>
        </div>

        <div style={{ padding: 20 }}>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
                <div style={{ fontSize: 48, marginBottom: 10 }}>🛡️</div>
                <h2 style={{ fontSize: 18, margin: 0 }}>Secure Your Vault</h2>
            </div>

            <div style={{ background: '#2C2C2C', padding: 16, borderRadius: 12, marginBottom: 20, fontSize: 13, lineHeight: '1.5', color: '#ddd' }}>
                <p style={{ marginTop: 0 }}>You are about to upgrade your wallet to a <strong>Geo-Locked Vault</strong>.</p>
                <ul style={{ paddingLeft: 20, margin: '10px 0' }}>
                    <li style={{ marginBottom: 8 }}>We will capture your current physical location as your "Home Base".</li>
                    <li style={{ marginBottom: 8 }}>A Multisig Smart Account will be deployed on Solana.</li>
                    <li>Future withdrawals will require you to be physically present at this location.</li>
                </ul>
                <p style={{ marginBottom: 0, color: '#aaa', fontSize: 12 }}>Estimated Network Fee: ~0.02 SOL</p>
            </div>

            <button 
                style={styles.button}
                onClick={executeActivation}
                disabled={isLoading}
            >
                {isLoading ? "Activating..." : "I Understand, Activate Now"}
            </button>
            
             {status && (
                <div style={{ marginTop: 12, fontSize: 12, color: '#aaa', textAlign: 'center' }}>
                {status}
                </div>
            )}
        </div>
      </div>
    )
  }

  // Main View
  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerTitle}>
          
          {/* Address Pill & Tooltip */}
          <div style={{ position: 'relative' }} ref={dropdownRef}>
            <div 
                style={styles.addressPill}
                onClick={() => setShowAddressTooltip(!showAddressTooltip)}
            >
                <div style={{width: 8, height: 8, borderRadius: 4, background: activeWallet === "vault" ? '#00E096' : '#AB9FF2'}}></div>
                {shortenAddress(activeWallet === "vault" ? vaultPda : wallet?.publicKey.toBase58() || "")}
                <span style={{ opacity: 0.5 }}>{showAddressTooltip ? "▲" : "▼"}</span>
            </div>

            {showAddressTooltip && (
                <div style={styles.tooltip}>
                    {/* Master Row */}
                    <div 
                        style={{
                            ...styles.tooltipRow,
                            background: activeWallet === "master" ? '#333' : 'transparent'
                        }}
                        onClick={() => {
                            setActiveWallet("master")
                            setShowAddressTooltip(false)
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#333'}
                        onMouseLeave={(e) => e.currentTarget.style.background = activeWallet === "master" ? '#333' : 'transparent'}
                    >
                        <div>
                            <div style={styles.tooltipLabel}>Master Key (Hot Wallet)</div>
                            <div style={styles.tooltipValue}>{shortenAddress(wallet?.publicKey.toBase58() || "")}</div>
                        </div>
                        <div 
                            style={{ color: '#AB9FF2', cursor: 'pointer', padding: 4 }}
                            onClick={(e) => {
                                e.stopPropagation()
                                navigator.clipboard.writeText(wallet?.publicKey.toBase58() || "")
                                setCopiedState("master")
                                setTimeout(() => setCopiedState(null), 2000)
                            }}
                        >
                            {copiedState === "master" ? (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            ) : (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            )}
                        </div>
                    </div>

                    {/* Vault Row */}
                    {multisigPda && (
                        <div 
                            style={{ 
                                ...styles.tooltipRow, 
                                marginTop: 4,
                                background: activeWallet === "vault" ? '#333' : 'transparent'
                            }}
                            onClick={() => {
                                setActiveWallet("vault")
                                setShowAddressTooltip(false)
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.background = '#333'}
                            onMouseLeave={(e) => e.currentTarget.style.background = activeWallet === "vault" ? '#333' : 'transparent'}
                        >
                            <div>
                                <div style={styles.tooltipLabel}>Geo-Vault (Secure)</div>
                                <div style={styles.tooltipValue}>{shortenAddress(vaultPda)}</div>
                            </div>
                            <div 
                                style={{ color: '#00E096', cursor: 'pointer', padding: 4 }}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    navigator.clipboard.writeText(vaultPda)
                                    setCopiedState("vault")
                                    setTimeout(() => setCopiedState(null), 2000)
                                }}
                            >
                                {copiedState === "vault" ? (
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                ) : (
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {/* Geo-Protection Toggle */}
            <div 
                style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: 8, 
                    opacity: (!multisigPda && balance <= 0.02) ? 0.3 : 1,
                    cursor: (!multisigPda && balance <= 0.02) ? 'not-allowed' : 'pointer',
                    filter: (!multisigPda && balance <= 0.02) ? 'grayscale(100%)' : 'none'
                }}
                title={multisigPda ? "Geo-Protection Active" : (balance <= 0.02 ? "Insufficient funds to activate protection" : "Enable Geo-Protection")}
                onClick={() => {
                    if (multisigPda) return; // Already active
                    if (balance > 0.02 && !isLoading) {
                        activateSecurity();
                    }
                }}
            >
                <span style={{ fontSize: 16 }}>🌍</span>
                <div style={{
                    width: 36,
                    height: 20,
                    background: multisigPda ? '#00E096' : '#333',
                    borderRadius: 10,
                    position: 'relative',
                    transition: 'background 0.2s',
                    border: '1px solid #444'
                }}>
                    <div style={{
                        width: 16,
                        height: 16,
                        background: '#fff',
                        borderRadius: 8,
                        position: 'absolute',
                        top: 1,
                        left: multisigPda ? 17 : 1,
                        transition: 'left 0.2s'
                    }} />
                </div>
            </div>

            <button 
            onClick={() => setView("settings")}
            style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 18, padding: 0 }}
            >
            ⚙️
            </button>
        </div>
      </div>

      {/* Balance Section */}
      <div style={styles.balanceContainer}>
        <div style={styles.balanceLabel}>Total Balance</div>
        <div style={styles.balanceValue}>
          ${((activeWallet === "vault" ? vaultBalance : balance) * (solPrice || 0)).toFixed(2)}
        </div>
        <div style={styles.balanceChange}>
          +${((activeWallet === "vault" ? vaultBalance : balance) * (solPrice || 0) * 0.01).toFixed(2)} +1.00%
        </div>
      </div>

      {/* Action Buttons */}
      <div style={styles.actionButtons}>
        <button style={styles.actionButton} onClick={() => setView("receive")}>
          <div style={styles.actionIcon}>↓</div>
          <span style={styles.actionLabel}>Receive</span>
        </button>
        <button style={styles.actionButton} onClick={() => setView("send")}>
          <div style={styles.actionIcon}>↑</div>
          <span style={styles.actionLabel}>Send</span>
        </button>
        <button style={styles.actionButton} onClick={() => setView("swap")}>
          <div style={styles.actionIcon}>⇄</div>
          <span style={styles.actionLabel}>Swap</span>
        </button>
        <button style={styles.actionButton}>
          <div style={styles.actionIcon}>$</div>
          <span style={styles.actionLabel}>Buy</span>
        </button>
      </div>

      {/* Tabs */}
      <div style={styles.tabs}>
        <div style={activeTab === 'tokens' ? styles.tab : styles.inactiveTab} onClick={() => setActiveTab('tokens')}>Tokens</div>
        <div style={activeTab === 'activity' ? styles.tab : styles.inactiveTab} onClick={() => setActiveTab('activity')}>Activity</div>
      </div>

      {/* Content */}
      {activeTab === 'tokens' ? (
        <div style={styles.tokenList}>
            <div style={styles.tokenItem}>
            <div style={styles.tokenIcon}>
                {/* Placeholder for SOL Icon */}
                <div style={{width: '100%', height: '100%', borderRadius: '50%', background: '#000', border: '1px solid #333', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>S</div>
            </div>
            <div style={styles.tokenInfo}>
                <div style={styles.tokenName}>Solana</div>
                <div style={styles.tokenAmount}>{(activeWallet === "vault" ? vaultBalance : balance).toFixed(4)} SOL</div>
            </div>
            <div style={styles.tokenValue}>
                <div style={styles.tokenValueText}>${((activeWallet === "vault" ? vaultBalance : balance) * (solPrice || 0)).toFixed(2)}</div>
                <div style={styles.tokenChange}>+0.00%</div>
            </div>
            </div>
            
            {/* SPL Tokens */}
            {tokens.map((token) => (
                <div key={token.mint} style={styles.tokenItem}>
                    <div style={styles.tokenIcon}>
                        {token.logoURI ? (
                            <img src={token.logoURI} alt={token.symbol} style={{width: '100%', height: '100%', borderRadius: '50%'}} />
                        ) : (
                            <div style={{width: '100%', height: '100%', borderRadius: '50%', background: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10}}>{token.symbol[0]}</div>
                        )}
                    </div>
                    <div style={styles.tokenInfo}>
                        <div style={styles.tokenName}>{token.name}</div>
                        <div style={styles.tokenAmount}>{token.amount.toFixed(4)} {token.symbol}</div>
                    </div>
                    <div style={styles.tokenValue}>
                        <div style={styles.tokenValueText}>${token.value.toFixed(2)}</div>
                        <div style={styles.tokenChange}>0.00%</div>
                    </div>
                </div>
            ))}
        </div>
      ) : (
        <div style={{ padding: 20 }}>
          {loadingTxs ? (
            <div style={{ textAlign: 'center', color: '#777', marginTop: 40 }}>
              <div style={{ fontSize: 14, marginBottom: 16 }}>Loading transactions...</div>
            </div>
          ) : transactions.length > 0 ? (
            <div>
              {transactions.map((tx, i) => (
                <div
                  key={tx.signature}
                  style={{
                    padding: '12px 16px',
                    marginBottom: '8px',
                    background: '#2A2A2A',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    transition: 'background 0.2s',
                  }}
                  onClick={() => window.open(`https://solscan.io/tx/${tx.signature}`, '_blank')}
                  onMouseEnter={(e) => e.currentTarget.style.background = '#333'}
                  onMouseLeave={(e) => e.currentTarget.style.background = '#2A2A2A'}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>
                        {tx.type === 'receive' ? 'Received' : tx.type === 'send' ? 'Sent' : 'Transaction'}
                      </div>
                      <div style={{ fontSize: '11px', color: '#888' }}>
                        {new Date(tx.timestamp).toLocaleDateString()} {new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{
                        fontSize: '14px',
                        fontWeight: '600',
                        color: tx.type === 'receive' ? '#4ade80' : tx.type === 'send' ? '#f87171' : '#fff',
                        marginBottom: '4px'
                      }}>
                        {tx.type === 'receive' ? '+' : tx.type === 'send' ? '-' : ''}{tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })} SOL
                      </div>
                      <div style={{ fontSize: '11px', color: tx.status === 'success' ? '#4ade80' : '#f87171' }}>
                        {tx.status === 'success' ? 'Success' : 'Failed'}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', color: '#777', marginTop: 40 }}>
              <div style={{ fontSize: 14 }}>No recent transactions</div>
            </div>
          )}
        </div>
      )}

      {/* Security Status (GeoVault Specific) */}
      {!multisigPda && (
        <div style={{ padding: 20 }}>
            <div style={{ ...styles.card, border: '1px solid #AB9FF2', background: 'rgba(171, 159, 242, 0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <h4 style={{ margin: 0, fontSize: 14, color: '#fff' }}>Enable Geo-Protection</h4>
                <span style={{ fontSize: 18 }}>🛡️</span>
            </div>
            <p style={{ fontSize: 12, color: '#ccc', margin: '0 0 12px 0', lineHeight: '1.4' }}>
                Lock your funds to your location.
            </p>
            {balance > 0.02 ? (
                <button style={{ ...styles.button, padding: 10 }} onClick={activateSecurity} disabled={isLoading}>
                {isLoading ? "Securing..." : "Turn On Protection"}
                </button>
            ) : (
                <div style={{ fontSize: 12, color: '#ff5252', textAlign: 'center' }}>
                Deposit ~0.05 SOL to enable
                </div>
            )}
            </div>
        </div>
      )}

      <div style={{
          position: "absolute",
          bottom: 5,
          right: 10,
          fontSize: "10px",
          color: "#666"
        }}>
          V1.2.3 (Squads V4 Treasury Fix)
        </div>
    </div>
  )
}

export default IndexPopup
