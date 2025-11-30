import "./utils/polyfill"
import { useState, useEffect, useRef } from "react"
import { Keypair, PublicKey } from "@solana/web3.js"
import { connection, createNewWallet, getKeypairFromSecret, SimpleWallet, getBalance, sendSol } from "./utils/solana"
import { createSquad, createTransferProposal, approveProposal, executeProposal, getTransactionPda, getNextTransactionIndex } from "./utils/squads"
import { getBrowserLocation } from "./utils/geo"
import { getServerConfig, requestServerApproval, activateGeoGuard, registerVault, checkVaultExists, registerUser, getSecuritySettings, updateSecurityLayer, getExchangeRates, CURRENCY_INFO, type ExchangeRates, enrollVoiceFingerprint, getVoiceFingerprint, checkVoiceEnabled, disableVoiceAuth } from "./utils/api"
import { fetchTransactionHistory, type Transaction } from "./utils/transactions"
import { useStorage } from "@plasmohq/storage/hook"
import bs58 from "bs58"
import { QRCodeSVG } from "qrcode.react"
import { fetchUserTokens, getSolanaPrice, fetchTokenDetailData, type TokenData, type TokenDetailData, cacheSuccessfulLogo, cacheFailedLogo } from "./utils/tokens"
import UnlockScreen from "./components/UnlockScreen"
import PlanetAvatar from "./components/PlanetAvatar"
import SecretParticles from "./components/SecretParticles"
import Globe from "./components/Globe"
import { subscribeToAccountChanges, unsubscribeFromAccountChanges, subscribeToLogs } from "./utils/subscriptions"
import { t, LANGUAGE_FROM_NAME, type Language } from "./utils/i18n"
import { 
  enrollVoiceSample, 
  completeVoiceEnrollment, 
  verifyVoice, 
  checkMicrophonePermission, 
  requestMicrophonePermission,
  VOICE_SETUP_CONFIG 
} from "./utils/voice-auth"
import { 
  getSwapQuote, 
  buildSwapTransaction, 
  executeSwap, 
  formatAmount,
  formatAmountDisplay, 
  formatRoute, 
  calculateRate, 
  getRouteDexes,
  getPriceImpactLevel, 
  estimateNetworkFee,
  getSwapErrorMessage,
  SLIPPAGE_PRESETS, 
  PRIORITY_LEVELS,
  type SwapQuote,
  type PriceImpactLevel,
} from "./utils/swap"

// WebUSB type declarations
interface USBDevice {
  vendorId: number
  productId: number
  serialNumber?: string
  productName?: string
  manufacturerName?: string
  open(): Promise<void>
  close(): Promise<void>
}

interface USB {
  requestDevice(options: { filters: any[] }): Promise<USBDevice>
  getDevices(): Promise<USBDevice[]>
}

declare global {
  interface Navigator {
    usb?: USB
  }
}

// Wallet account interface for HD wallets
interface WalletAccount {
  index: number
  name: string
  publicKey: string
  secretKey: string // bs58 encoded
  isWatchOnly?: boolean // For tracked wallets (no private key)
}

// --- Styles (GeoArgus Elegant Dark Theme) ---
const styles = {
  container: {
    width: 360,
    height: 600,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    backgroundColor: '#121216',
    color: '#fff',
    display: 'flex',
    flexDirection: 'column' as const,
    overflowY: 'auto' as const,
    overflowX: 'hidden' as const,
    position: 'relative' as const
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px 20px 10px 20px',
    background: 'rgba(18, 18, 22, 0.9)',
    backdropFilter: 'blur(20px)',
    borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
    position: 'relative' as const,
    zIndex: 1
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
    padding: '20px 20px 16px 20px',
    background: 'transparent',
    position: 'relative' as const,
    zIndex: 1
  },
  balanceLabel: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.5)',
    marginBottom: 8,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px'
  },
  balanceValue: {
    fontSize: 44,
    fontWeight: 700,
    color: '#fff',
    letterSpacing: '-0.02em'
  },
  balanceChange: {
    fontSize: 13,
    color: '#10b981',
    marginTop: 8,
    fontWeight: 500,
    background: 'rgba(16, 185, 129, 0.1)',
    padding: '6px 12px',
    borderRadius: 20,
    border: '1px solid rgba(16, 185, 129, 0.2)'
  },
  actionButtons: {
    display: 'flex',
    justifyContent: 'space-around',
    padding: '0 20px 16px 20px',
    position: 'relative' as const,
    zIndex: 1
  },
  actionButton: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    gap: 8,
    transition: 'transform 0.2s ease'
  },
  actionIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 20,
    color: '#fff',
    transition: 'all 0.2s ease'
  },
  actionLabel: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: 500
  },
  tabs: {
    display: 'flex',
    padding: '0 20px',
    gap: 24,
    marginBottom: 12,
    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
    position: 'relative' as const,
    zIndex: 1,
    background: 'rgba(10, 10, 15, 0.6)'
  },
  tab: {
    fontSize: 14,
    fontWeight: 600,
    color: '#fff',
    paddingBottom: 12,
    borderBottom: '2px solid #fff',
    cursor: 'pointer',
    marginBottom: -1
  },
  inactiveTab: {
    fontSize: 14,
    fontWeight: 500,
    color: 'rgba(255, 255, 255, 0.4)',
    paddingBottom: 12,
    cursor: 'pointer',
    marginBottom: -1,
    transition: 'color 0.2s ease'
  },
  tokenList: {
    padding: '0 20px',
    position: 'relative' as const,
    zIndex: 1
  },
  tokenItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 16px',
    marginBottom: 8,
    background: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 12,
    border: '1px solid rgba(255, 255, 255, 0.06)',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  tokenIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    marginRight: 12,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 18
  },
  tokenInfo: {
    flex: 1
  },
  tokenName: {
    fontSize: 15,
    fontWeight: 600,
    color: '#fff',
    marginBottom: 4
  },
  tokenAmount: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.5)'
  },
  tokenValue: {
    textAlign: 'right' as const
  },
  tokenValueText: {
    fontSize: 15,
    fontWeight: 600,
    color: '#fff',
    marginBottom: 4
  },
  tokenChange: {
    fontSize: 13,
    color: '#10b981',
    textAlign: 'right' as const
  },
  card: {
    background: '#1a1a1f',
    padding: 20,
    borderRadius: 16,
    marginBottom: 16,
    border: '1px solid rgba(255, 255, 255, 0.1)',
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.6)'
  },
  button: {
    width: '100%',
    padding: 16,
    background: 'linear-gradient(90deg, #ffffff 0%, #e0e0e0 100%)',
    color: '#000000',
    border: 'none',
    borderRadius: 16,
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: 16,
    marginTop: 12,
    transition: 'all 0.3s ease',
    boxShadow: '0 4px 20px rgba(255, 255, 255, 0.15)'
  },
  secondaryButton: {
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.15)',
    color: '#fff',
    boxShadow: 'none'
  },
  input: {
    width: '100%',
    padding: 14,
    marginBottom: 12,
    borderRadius: 12,
    border: '1px solid rgba(255, 255, 255, 0.1)',
    background: 'rgba(255, 255, 255, 0.05)',
    color: '#fff',
    fontSize: 16,
    boxSizing: 'border-box' as const,
    transition: 'all 0.3s ease'
  },
  label: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.6)',
    marginBottom: 8,
    display: 'block',
    fontWeight: 500
  },
  value: {
    fontSize: 14,
    wordBreak: 'break-all' as const,
    fontFamily: 'monospace',
    color: 'rgba(255, 255, 255, 0.8)'
  },
  seedBox: {
    background: 'rgba(0, 0, 0, 0.5)',
    padding: 16,
    borderRadius: 16,
    border: '1px solid rgba(255, 255, 255, 0.05)',
    marginBottom: 16,
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: 10
  },
  seedWord: {
    background: 'rgba(255, 255, 255, 0.05)',
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
    textAlign: 'center' as const,
    color: 'rgba(255, 255, 255, 0.8)',
    fontFamily: 'monospace',
    border: '1px solid rgba(255, 255, 255, 0.05)'
  },
  addressPill: {
    background: 'rgba(255, 255, 255, 0.05)',
    padding: '6px 14px',
    borderRadius: 20,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    border: '1px solid rgba(255, 255, 255, 0.1)',
    marginLeft: 0,
    transition: 'all 0.2s ease'
  },
  tooltip: {
    position: 'absolute' as const,
    top: 'calc(100% + 24px)',
    left: -52,
    background: '#131318',
    border: '1px solid rgba(255, 255, 255, 0.15)',
    borderRadius: 16,
    padding: 8,
    width: 260,
    zIndex: 9999,
    boxShadow: '0 12px 40px rgba(0, 0, 0, 1)'
  },
  tooltipRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '10px 12px',
    borderRadius: 12,
    cursor: 'pointer',
    transition: 'background 0.2s ease',
    background: '#131318'
  },
  tooltipLabel: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.5)',
    marginBottom: 3,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.3px'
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
        background-color: #121216;
      }
      body {
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        width: 360px;
        height: 600px;
        overflow: hidden;
        position: relative;
      }
      body::before {
        content: '';
        position: fixed;
        inset: 0;
        background-image: radial-gradient(rgba(255, 255, 255, 0.15) 1px, transparent 1px);
        background-size: 24px 24px;
        mask-image: radial-gradient(ellipse 80% 50% at 50% 0%, black 20%, transparent 70%);
        -webkit-mask-image: radial-gradient(ellipse 80% 50% at 50% 0%, black 20%, transparent 70%);
        pointer-events: none;
        z-index: 0;
        animation: dotGlow 4s ease-in-out infinite;
      }
      @keyframes dotGlow {
        0%, 100% { opacity: 0.3; }
        50% { opacity: 0.6; }
      }
      input:focus, textarea:focus {
        outline: none;
        border-color: rgba(255, 255, 255, 0.3) !important;
        box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.08);
      }
      button:hover:not(:disabled) {
        transform: translateY(-1px);
      }
      button:active:not(:disabled) {
        transform: translateY(0);
      }
    `;
    document.head.appendChild(style);
    return () => {
      document.head.removeChild(style);
    };
  }, []);

  // Address Book types
  interface SavedAddress {
    address: string
    label: string
    lastUsed?: number
  }

  // Local State
  const [walletStatus, setWalletStatus] = useState<{ isOnboarded: boolean; isLocked: boolean } | null>(null)
  const [view, setView] = useState<"onboarding" | "seed" | "main" | "settings" | "import" | "send" | "receive" | "swap" | "buy" | "activity" | "vault_rules" | "activation_disclosure" | "activation_loading" | "manage-wallets" | "edit-wallet" | "token-detail" | "address-book">("onboarding")
  const [wallet, setWallet] = useState<Keypair | null>(null)
  const [selectedToken, setSelectedToken] = useState<TokenData | null>(null)
  const [tokenDetailLoading, setTokenDetailLoading] = useState(false)
  const [tokenDetailData, setTokenDetailData] = useState<TokenDetailData | null>(null)
  const [mnemonic, setMnemonic] = useState<string>("")
  const [importSeed, setImportSeed] = useState("")
  const [status, setStatus] = useState("")
  const [recipient, setRecipient] = useState("")
  const [amount, setAmount] = useState("")
  const [balance, setBalance] = useState<number>(0)
  const [vaultBalance, setVaultBalance] = useState<number>(0)
  const [isLoading, setIsLoading] = useState(false)
  const [showPrivateKey, setShowPrivateKey] = useState(false)
  const [tokens, setTokens] = useState<TokenData[]>([])
  const [solPrice, setSolPrice] = useState<number>(0)
  // Send/Receive/Swap flow state
  const [sendStep, setSendStep] = useState<"select" | "details">("select")
  const [receiveSelectedToken, setReceiveSelectedToken] = useState<TokenData | null>(null)
  const [tokenSearchQuery, setTokenSearchQuery] = useState("")
  // Swap state
  const [swapFromToken, setSwapFromToken] = useState<TokenData | null>(null)
  const [swapToToken, setSwapToToken] = useState<{ mint: string; symbol: string; name: string; logoURI?: string; decimals?: number; bannerURI?: string; price?: number; marketCap?: number; liquidity?: number; volume24h?: number; priceChange24h?: number; dexId?: string; socials?: { twitter?: string; telegram?: string; discord?: string; website?: string } } | null>(null)
  const [swapAmount, setSwapAmount] = useState("")
  const [swapQuote, setSwapQuote] = useState<SwapQuote | null>(null)
  const [swapLoading, setSwapLoading] = useState(false)
  const [swapSelectingToken, setSwapSelectingToken] = useState<"from" | "to" | null>(null)
  const [searchedToken, setSearchedToken] = useState<{ mint: string; symbol: string; name: string; logoURI?: string; decimals?: number; bannerURI?: string; price?: number; marketCap?: number; liquidity?: number; volume24h?: number; priceChange24h?: number; dexId?: string; socials?: { twitter?: string; telegram?: string; discord?: string; website?: string } } | null>(null)
  const [searchingToken, setSearchingToken] = useState(false)
  // Swap token detail data (for rich info cards)
  const [swapFromTokenDetail, setSwapFromTokenDetail] = useState<TokenDetailData | null>(null)
  const [swapToTokenDetail, setSwapToTokenDetail] = useState<TokenDetailData | null>(null)
  const [loadingSwapTokenDetail, setLoadingSwapTokenDetail] = useState<"from" | "to" | null>(null)
  // Enhanced swap settings
  const [swapSlippage, setSwapSlippage] = useState<number>(SLIPPAGE_PRESETS.NORMAL) // 50 bps = 0.5%
  const [swapCustomSlippage, setSwapCustomSlippage] = useState<string>("")
  const [swapPriorityLevel, setSwapPriorityLevel] = useState<keyof typeof PRIORITY_LEVELS>("NONE")
  const [swapShowSettings, setSwapShowSettings] = useState(false)
  // Swap execution state
  const [swapConfirming, setSwapConfirming] = useState(false)  // Confirmation modal
  const [swapExecuting, setSwapExecuting] = useState(false)    // Transaction in progress
  const [swapResult, setSwapResult] = useState<{ success: boolean; signature?: string; error?: string } | null>(null)
  // Buy crypto state
  const [buySelectedToken, setBuySelectedToken] = useState<{ symbol: string; name: string; logoURI: string } | null>(null)
  const [buyAmount, setBuyAmount] = useState<string>("50")
  const [buyPaymentMethod, setBuyPaymentMethod] = useState<"card" | "apple_pay" | "google_pay">("card")
  // Tokens available to buy via MoonPay on Solana
  const buyableTokens = [
    { symbol: "SOL", name: "Solana", logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png", moonpayCode: "sol" },
    { symbol: "USDC", name: "USD Coin", logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png", moonpayCode: "usdc_sol" },
  ]
  // ARGUS token info
  const ARGUS_TOKEN = {
    mint: "ARGUSmfQsLFZyiBbVrPks6C2cUsonmb3kFqqRghqpump",
    symbol: "ARGUS", 
    name: "ARGUS Protocol",
    logoURI: chrome.runtime?.getURL?.("assets/arguslogo.png") || "",
    decimals: 9
  }
  const [popularTokens] = useState([
    { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana", logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png", decimals: 9 },
    ARGUS_TOKEN,
    { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin", logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png", decimals: 6 },
    { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether USD", logoURI: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png", decimals: 6 },
    { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", logoURI: "https://static.jup.ag/jup/icon.png", decimals: 6 },
    { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk", logoURI: "https://arweave.net/hQiPZOsRZXGXBJd_82PhVdlM_hACsT_q6wqwf5cSY7I", decimals: 5 },
  ])
  const [showAddressTooltip, setShowAddressTooltip] = useState(false)
  const [copiedState, setCopiedState] = useState<"master" | "vault" | null>(null)
  const [activeTab, setActiveTab] = useState<"tokens" | "activity">("tokens")
  const [activeWallet, setActiveWallet] = useState<"master" | "vault">("master")
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loadingTxs, setLoadingTxs] = useState(false)
  const [showGeoTooltip, setShowGeoTooltip] = useState(false)
  const [showSidebar, setShowSidebar] = useState(false)
  const [failedLogos, setFailedLogos] = useState<Set<string>>(new Set())
  const [walletAccounts, setWalletAccounts] = useState<WalletAccount[]>([])
  const [activeAccountIndex, setActiveAccountIndex] = useState(0)
  const [isAddingWallet, setIsAddingWallet] = useState(false)
  const [showAddWalletModal, setShowAddWalletModal] = useState(false)
  const [addWalletView, setAddWalletView] = useState<"menu" | "import-seed" | "import-pk" | "create" | "track">("menu")
  const [importInput, setImportInput] = useState("")
  const [trackAddressInput, setTrackAddressInput] = useState("")
  const [newWalletName, setNewWalletName] = useState("")
  const [showSeedPhrase, setShowSeedPhrase] = useState(false)
  const [seedPhrase, setSeedPhrase] = useState("")
  const [editingWallet, setEditingWallet] = useState<WalletAccount | null>(null)
  const [editWalletName, setEditWalletName] = useState("")
  const [isEditingName, setIsEditingName] = useState(false)
  const [showEditPrivateKey, setShowEditPrivateKey] = useState(false)
  const [copiedSeed, setCopiedSeed] = useState(false)
  const [copiedKey, setCopiedKey] = useState(false)
  const [showLinkSeedModal, setShowLinkSeedModal] = useState(false)
  const [linkSeedInput, setLinkSeedInput] = useState("")
  const [linkSeedPassword, setLinkSeedPassword] = useState("")
  const [isLinkingSeed, setIsLinkingSeed] = useState(false)
  const [noSeedStored, setNoSeedStored] = useState(false)
  // Change Password state
  const [showChangePassword, setShowChangePassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmNewPassword, setConfirmNewPassword] = useState("")
  const [changePasswordError, setChangePasswordError] = useState("")
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [changePasswordSuccess, setChangePasswordSuccess] = useState(false)
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [currentPasswordShake, setCurrentPasswordShake] = useState(false)
  const [currentPasswordVerified, setCurrentPasswordVerified] = useState(false)
  const [verifyingCurrentPassword, setVerifyingCurrentPassword] = useState(false)
  // Voice Unlock state
  const [voiceUnlockEnabled, setVoiceUnlockEnabled] = useState(false)
  const [showVoiceSetup, setShowVoiceSetup] = useState(false)
  const [voiceSetupStep, setVoiceSetupStep] = useState(0) // 0-2 for 3 samples
  const [voiceSetupStatus, setVoiceSetupStatus] = useState("")
  const [isRecordingVoice, setIsRecordingVoice] = useState(false)
  const [voiceSamplesCollected, setVoiceSamplesCollected] = useState<boolean[]>([false, false, false])
  const [voiceSetupError, setVoiceSetupError] = useState("")
  const [voiceWaveformBars, setVoiceWaveformBars] = useState<number[]>([0.3, 0.5, 0.7, 0.4, 0.6, 0.8, 0.5, 0.3, 0.6, 0.4, 0.7, 0.5])
  // Preferences state (persisted)
  const [showPreferences, setShowPreferences] = useState<false | 'language' | 'currency'>(false)
  const [preferredLanguage, setPreferredLanguage] = useStorage("preferredLanguage", "English")
  const [preferredCurrency, setPreferredCurrency] = useStorage("preferredCurrency", "United States Dollar")
  // Exchange rates cache
  const [exchangeRates, setExchangeRates] = useState<ExchangeRates | null>(null)
  // Address Book state (persisted)
  const [addressBook, setAddressBook] = useStorage<SavedAddress[]>("addressBook", [])
  const [recentAddresses, setRecentAddresses] = useStorage<SavedAddress[]>("recentAddresses", [])
  const [showAddressModal, setShowAddressModal] = useState(false)
  const [editingAddress, setEditingAddress] = useState<SavedAddress | null>(null)
  const [addressLabelInput, setAddressLabelInput] = useState("")
  const [addressInput, setAddressInput] = useState("")
  const [addressBookSearch, setAddressBookSearch] = useState("")
  const [addressBookReturnView, setAddressBookReturnView] = useState<"settings" | "send">("settings")
  // Get current language code for translations
  const lang: Language = LANGUAGE_FROM_NAME[preferredLanguage] || 'en'
  
  // Editing wallet's vault data (for showing vault address & security in edit-wallet view)
  const [editingWalletVault, setEditingWalletVault] = useState<{ multisigPda: string; vaultPda: string } | null>(null)
  const [loadingEditingWalletVault, setLoadingEditingWalletVault] = useState(false)
  // Security Settings for edit-wallet view
  const [securitySettings, setSecuritySettings] = useState<{
    geoEnabled: boolean
    geoRange: number
    wifiEnabled: boolean
    wifiDevice: { bssid: string; ssid: string; userAgent: string } | null  // 2FA Mobile with WiFi
    bluetoothEnabled: boolean
    bluetoothDevice: { id: string; name: string } | null
    usbEnabled: boolean
    usbDevice: { vendorId: number; productId: number; serialNumber: string; productName: string } | null
    biometricEnabled: boolean
    biometricCredentialId: string | null
  } | null>(null)
  const [loadingSecuritySettings, setLoadingSecuritySettings] = useState(false)
  const [updatingSecurityLayer, setUpdatingSecurityLayer] = useState<string | null>(null)
  // Vault Rules Configuration
  const [vaultRules, setVaultRules] = useState({
    geoEnabled: true,
    geoRange: 0.5, // km
    wifiEnabled: false,
    wifiDevice: null as { bssid: string; ssid: string; userAgent: string } | null,
    bluetoothEnabled: false,
    bluetoothDevice: null as { id: string; name: string } | null,
    usbEnabled: false,
    usbDevice: null as { vendorId: number; productId: number; serialNumber: string; productName: string } | null
  })
  const [showUsbPicker, setShowUsbPicker] = useState(false)
  const [availableUsbDevices, setAvailableUsbDevices] = useState<USBDevice[]>([])
  const [confirmModal, setConfirmModal] = useState<{ show: boolean; title: string; message: string; onConfirm: (password?: string) => void; confirmText?: string; danger?: boolean; requirePassword?: boolean; iconType?: 'shield' | 'usb' | 'warning'; highlightText?: string }>({ show: false, title: '', message: '', onConfirm: () => {} })
  const [successModal, setSuccessModal] = useState<{ show: boolean; deviceName: string; type: 'enabled' | 'disabled'; deviceType?: 'usb' | 'bluetooth' | 'mobile' | 'biometric' }>({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' })
  const [usbErrorModal, setUsbErrorModal] = useState<{ show: boolean; deviceName: string }>({ show: false, deviceName: '' })
  const [bluetoothErrorModal, setBluetoothErrorModal] = useState<{ show: boolean; deviceName: string }>({ show: false, deviceName: '' })
  // 2FA Mobile QR Modal (supports wifi and biometric)
  const [mobileQRModal, setMobileQRModal] = useState<{
    show: boolean
    mode: 'setup' | 'verify'
    layerType: 'wifi' | 'biometric'  // Which security layer this is for
    sessionId: string | null
    qrData: string | null
    status: 'pending' | 'verified' | 'failed' | 'expired'
    publicKey: string | null
  }>({
    show: false,
    mode: 'setup',
    layerType: 'wifi',
    sessionId: null,
    qrData: null,
    status: 'pending',
    publicKey: null
  })
  // Transaction Verification Modal with animated beams
  const [txVerificationModal, setTxVerificationModal] = useState<{
    show: boolean;
    enabledLayers: { geo: boolean; usb: boolean; wifi: boolean; bluetooth: boolean };
    completedLayers: { geo: boolean; usb: boolean; wifi: boolean; bluetooth: boolean };
    currentLayer: 'geo' | 'usb' | 'wifi' | 'bluetooth' | 'proposal' | 'approval' | 'execute' | 'done' | null;
    error: string | null;
  }>({
    show: false,
    enabledLayers: { geo: true, usb: false, wifi: false, bluetooth: false },
    completedLayers: { geo: false, usb: false, wifi: false, bluetooth: false },
    currentLayer: null,
    error: null
  })
  const [confirmPassword, setConfirmPassword] = useState("")
  const [confirmPasswordError, setConfirmPasswordError] = useState("")
  const dropdownRef = useRef<HTMLDivElement>(null)
  const walletDropdownMenuRef = useRef<HTMLDivElement>(null)
  const geoToggleRef = useRef<HTMLDivElement>(null)
  const sidebarRef = useRef<HTMLDivElement>(null)
  const swapQuoteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const swapAmountRef = useRef<string>("")

  // Currency conversion helper function
  const formatCurrency = (usdValue: number): string => {
    const currencyInfo = CURRENCY_INFO[preferredCurrency]
    if (!currencyInfo || preferredCurrency === 'United States Dollar') {
      return `$${usdValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    }
    
    const rate = exchangeRates?.[currencyInfo.code as keyof ExchangeRates] || 1
    const convertedValue = usdValue * rate
    
    // Format based on currency
    if (['JPY', 'KRW'].includes(currencyInfo.code)) {
      // No decimals for Yen and Won
      return `${currencyInfo.symbol}${Math.round(convertedValue).toLocaleString()}`
    }
    return `${currencyInfo.symbol}${convertedValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  // Load wallet accounts from storage
  const [storedAccounts, setStoredAccounts] = useStorage<WalletAccount[]>("wallet_accounts")
  const [storedActiveIndex, setStoredActiveIndex] = useStorage<number>("active_account_index")
  const [storedUsername] = useStorage<string>("username")

  // Check wallet status on mount
  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'CHECK_WALLET_STATUS' }).then((response) => {
      if (response.success) {
        setWalletStatus(response)
        
        // If not onboarded, redirect to onboarding page
        if (!response.isOnboarded) {
          chrome.tabs.create({ url: chrome.runtime.getURL('tabs/onboarding/index.html') })
          window.close()
        }
      }
    })
  }, [])

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node
      // Check if click is outside both the trigger and the dropdown menu
      if (dropdownRef.current && !dropdownRef.current.contains(target) &&
          walletDropdownMenuRef.current && !walletDropdownMenuRef.current.contains(target)) {
        setShowAddressTooltip(false)
      }
      // Also close if click is outside and menu ref doesn't exist yet
      if (dropdownRef.current && !dropdownRef.current.contains(target) && !walletDropdownMenuRef.current) {
        setShowAddressTooltip(false)
      }
      if (sidebarRef.current && !sidebarRef.current.contains(target)) {
        setShowSidebar(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [])

  // Load wallet accounts from storage
  useEffect(() => {
    if (storedAccounts && storedAccounts.length > 0) {
      // Check if we need to update the first account name with username
      if (storedUsername && storedAccounts[0]?.name === "Account 1") {
        const updatedAccounts = [...storedAccounts]
        updatedAccounts[0] = { ...updatedAccounts[0], name: storedUsername }
        setWalletAccounts(updatedAccounts)
        setStoredAccounts(updatedAccounts)
      } else {
        setWalletAccounts(storedAccounts)
      }
      if (storedActiveIndex !== undefined) {
        setActiveAccountIndex(storedActiveIndex)
      }
    } else if (storedSecret && wallet) {
      // Initialize with the current wallet as the first account
      // Use stored username if available, otherwise default to "Account 1"
      const initialAccount: WalletAccount = {
        index: 0,
        name: storedUsername || "Account 1",
        publicKey: wallet.publicKey.toBase58(),
        secretKey: storedSecret
      }
      setWalletAccounts([initialAccount])
      setStoredAccounts([initialAccount])
    }
  }, [storedAccounts, storedSecret, wallet, storedUsername])

  // Check for pending USB device on popup open (e.g., after USB picker closed popup)
  useEffect(() => {
    // Only run when we have wallet accounts loaded and we're on main view
    if (walletAccounts.length > 0 && view === 'main') {
      chrome.runtime.sendMessage({ type: 'GET_PENDING_USB_DEVICE' }).then(response => {
        if (response?.success && response?.data) {
          const pendingUsb = response.data
          console.log('[USB] Found pending USB device on popup open:', pendingUsb)
          
          // Find the wallet that matches this public key
          const walletToEdit = walletAccounts.find(w => w.publicKey === pendingUsb.publicKey)
          
          if (walletToEdit) {
            console.log('[USB] Navigating to edit-wallet for:', walletToEdit.name)
            
            // Set up the editing wallet and navigate to edit-wallet view
            setEditingWallet(walletToEdit)
            setEditWalletName(walletToEdit.name)
            setShowEditPrivateKey(false)
            setView('edit-wallet')
            
            // The edit-wallet useEffect will then detect the pending USB and show the modal
          } else {
            console.log('[USB] Could not find wallet with publicKey:', pendingUsb.publicKey)
            // Clear it since we can't find the wallet
            chrome.runtime.sendMessage({ type: 'CLEAR_PENDING_USB_DEVICE' })
          }
        }
      }).catch(err => {
        console.log('[USB] Error checking for pending USB:', err)
      })

      // Also check for pending Bluetooth device on popup open
      chrome.runtime.sendMessage({ type: 'GET_PENDING_BLUETOOTH_DEVICE' }).then(response => {
        if (response?.success && response?.data) {
          const pendingBt = response.data
          console.log('[Bluetooth] Found pending Bluetooth device on popup open:', pendingBt)
          
          // Find the wallet that matches this public key
          const walletToEdit = walletAccounts.find(w => w.publicKey === pendingBt.publicKey)
          
          if (walletToEdit) {
            console.log('[Bluetooth] Navigating to edit-wallet for:', walletToEdit.name)
            
            // Set up the editing wallet and navigate to edit-wallet view
            setEditingWallet(walletToEdit)
            setEditWalletName(walletToEdit.name)
            setShowEditPrivateKey(false)
            setView('edit-wallet')
            
            // Show password confirmation modal directly
            setTimeout(() => {
              setConfirmPassword("")
              setConfirmPasswordError("")
              setConfirmModal({
                show: true,
                title: 'Enable Bluetooth',
                message: 'Enter your password to enable this Bluetooth device as a security layer.',
                highlightText: pendingBt.device.name,
                iconType: 'shield',
                confirmText: 'Enable',
                danger: false,
                requirePassword: true,
                onConfirm: async (password?: string) => {
                  if (!password) {
                    setConfirmPasswordError("Password is required")
                    return
                  }
                  try {
                    const verifyResponse = await chrome.runtime.sendMessage({
                      type: "VERIFY_SERVER_PASSWORD",
                      password: password,
                      publicKey: pendingBt.publicKey
                    })
                    if (verifyResponse.success) {
                      setUpdatingSecurityLayer('bluetooth')
                      await updateSecurityLayer(pendingBt.publicKey, 'bluetooth', true, pendingBt.device)
                      setSecuritySettings(prev => prev ? { ...prev, bluetoothEnabled: true, bluetoothDevice: pendingBt.device } : null)
                      setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                      setSuccessModal({ show: true, deviceName: pendingBt.device.name || 'Bluetooth Device', type: 'enabled', deviceType: 'bluetooth' })
                      setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                    } else {
                      setConfirmPasswordError("Incorrect password")
                    }
                  } catch (error: any) {
                    setConfirmPasswordError(error.message || "Failed to update")
                  } finally {
                    setUpdatingSecurityLayer(null)
                  }
                }
              })
            }, 100)
          } else {
            console.log('[Bluetooth] Could not find wallet with publicKey:', pendingBt.publicKey)
          }
        }
      }).catch(err => {
        console.log('[Bluetooth] Error checking for pending Bluetooth:', err)
      })
    }
  }, [walletAccounts, view])

  // Poll for 2FA Mobile/Biometric session status when QR modal is open
  useEffect(() => {
    if (!mobileQRModal.show || !mobileQRModal.sessionId || mobileQRModal.status !== 'pending') {
      return
    }
    
    let isCancelled = false
    const pollInterval = setInterval(async () => {
      if (isCancelled) return
      
      try {
        // Use appropriate check function based on layer type
        if (mobileQRModal.layerType === 'biometric') {
          const { checkBiometricSession } = await import('./utils/qr-verify')
          const result = await checkBiometricSession(mobileQRModal.sessionId!)
          
          if (isCancelled) return
          
          if (result.status === 'verified') {
            setMobileQRModal(prev => ({ ...prev, status: 'verified' }))
            
            // Save biometric to security settings
            if (mobileQRModal.publicKey) {
              setUpdatingSecurityLayer('biometric')
              await updateSecurityLayer(mobileQRModal.publicKey, 'biometric', true, {
                credentialId: mobileQRModal.sessionId // Using session ID as reference
              })
              setSecuritySettings(prev => prev ? { 
                ...prev, 
                biometricEnabled: true, 
                biometricCredentialId: mobileQRModal.sessionId
              } : null)
              setUpdatingSecurityLayer(null)
              
              // Show success and close modal
              setTimeout(() => {
                setMobileQRModal(prev => ({ ...prev, show: false }))
                setSuccessModal({ 
                  show: true, 
                  deviceName: 'Biometric (FaceID/TouchID)', 
                  type: 'enabled', 
                  deviceType: 'biometric' 
                })
                setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'biometric' }), 3500)
              }, 1000)
            }
          } else if (result.status === 'failed') {
            setMobileQRModal(prev => ({ ...prev, status: 'failed' }))
          }
        } else {
          // WiFi 2FA flow
          const { checkMobileSession } = await import('./utils/qr-verify')
          const result = await checkMobileSession(mobileQRModal.sessionId!)
          
          if (isCancelled) return
          
          if (result.status === 'verified' && result.device) {
            setMobileQRModal(prev => ({ ...prev, status: 'verified' }))
            
            // Save the device to security settings
            if (mobileQRModal.publicKey) {
              setUpdatingSecurityLayer('wifi')
              await updateSecurityLayer(mobileQRModal.publicKey, 'wifi', true, {
                bssid: result.device.bssid || 'unknown',
                ssid: result.device.ssid || 'WiFi Network',
                userAgent: result.device.userAgent
              })
              setSecuritySettings(prev => prev ? { 
                ...prev, 
                wifiEnabled: true, 
                wifiDevice: {
                  bssid: result.device!.bssid || 'unknown',
                  ssid: result.device!.ssid || 'WiFi Network',
                  userAgent: result.device!.userAgent
                }
              } : null)
              setUpdatingSecurityLayer(null)
              
              // Show success and close modal
              setTimeout(() => {
                setMobileQRModal(prev => ({ ...prev, show: false }))
                setSuccessModal({ 
                  show: true, 
                  deviceName: result.device!.ssid || '2FA Mobile', 
                  type: 'enabled', 
                  deviceType: 'mobile' 
                })
                setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
              }, 1000)
            }
          } else if (result.status === 'failed') {
            setMobileQRModal(prev => ({ ...prev, status: 'failed' }))
          }
        }
      } catch (e) {
        console.error('Error polling session:', e)
      }
    }, 2000) // Poll every 2 seconds
    
    // Timeout after 2 minutes
    const timeout = setTimeout(() => {
      if (!isCancelled) {
        setMobileQRModal(prev => prev.status === 'pending' ? { ...prev, status: 'expired' } : prev)
      }
    }, 120000)
    
    return () => {
      isCancelled = true
      clearInterval(pollInterval)
      clearTimeout(timeout)
    }
  }, [mobileQRModal.show, mobileQRModal.sessionId, mobileQRModal.status, mobileQRModal.publicKey, mobileQRModal.layerType])

  // Load vault data and security settings when entering edit-wallet view
  useEffect(() => {
    if (view === 'edit-wallet' && editingWallet) {
      // Reset state
      setEditingWalletVault(null)
      setSecuritySettings(null)
      setLoadingEditingWalletVault(true)
      
      // Check if this specific wallet has a vault
      checkVaultExists(editingWallet.publicKey)
        .then(vaultRes => {
          if (vaultRes && vaultRes.exists) {
            setEditingWalletVault({
              multisigPda: vaultRes.multisigPda,
              vaultPda: vaultRes.vaultPda
            })
            // Load security settings for this wallet
            setLoadingSecuritySettings(true)
            return getSecuritySettings(editingWallet.publicKey)
          }
          return null
        })
        .then(settings => {
          if (settings) {
            setSecuritySettings(settings)
          }
        })
        .catch(err => {
          console.error('Failed to load vault/security settings:', err)
        })
        .finally(() => {
          setLoadingEditingWalletVault(false)
          setLoadingSecuritySettings(false)
        })
      
      // Check if voice unlock is enabled for this wallet
      checkVoiceEnabled(editingWallet.publicKey).then(result => {
        setVoiceUnlockEnabled(result.enabled || false)
      }).catch(err => {
        console.error('Failed to check voice unlock status:', err)
      })
      
      // Check for pending USB device selection (from when popup closed during USB picker)
      chrome.runtime.sendMessage({ type: 'GET_PENDING_USB_DEVICE' }).then(response => {
        if (response?.success && response?.data) {
          const pendingUsb = response.data
          // Only process if it's for the same wallet
          if (pendingUsb.publicKey === editingWallet.publicKey) {
            console.log('[USB] Found pending USB device:', pendingUsb.device)
            
            // Clear it so it doesn't show again
            chrome.runtime.sendMessage({ type: 'CLEAR_PENDING_USB_DEVICE' })
            
            // Show password confirmation modal
            setConfirmPassword("")
            setConfirmPasswordError("")
            setConfirmModal({
              show: true,
              title: 'Enable USB Key',
              message: 'Enter your password to enable this USB device as a security layer.',
              highlightText: pendingUsb.device.productName,
              iconType: 'usb',
              confirmText: 'Enable',
              danger: false,
              requirePassword: true,
              onConfirm: async (password?: string) => {
                if (!password) {
                  setConfirmPasswordError("Password is required")
                  return
                }
                try {
                  const verifyResponse = await chrome.runtime.sendMessage({
                    type: "VERIFY_SERVER_PASSWORD",
                    password: password,
                    publicKey: pendingUsb.publicKey
                  })
                  if (verifyResponse.success) {
                    setUpdatingSecurityLayer('usb')
                    await updateSecurityLayer(pendingUsb.publicKey, 'usb', true, pendingUsb.device)
                    setSecuritySettings(prev => prev ? { ...prev, usbEnabled: true, usbDevice: pendingUsb.device } : null)
                    setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                    // Show beautiful success modal
                    setSuccessModal({ show: true, deviceName: pendingUsb.device.productName || 'USB Device', type: 'enabled', deviceType: 'usb' })
                    // Auto-close after 3 seconds
                    setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                  } else {
                    setConfirmPasswordError("Incorrect password")
                  }
                } catch (error: any) {
                  setConfirmPasswordError(error.message || "Failed to update")
                } finally {
                  setUpdatingSecurityLayer(null)
                }
              }
            })
          }
        }
      }).catch(err => {
        console.log('No pending USB device:', err)
      })

      // Check for pending Bluetooth device setup (from when popup closed during Bluetooth picker)
      chrome.runtime.sendMessage({ type: 'GET_PENDING_BLUETOOTH_DEVICE' }).then(response => {
        if (response?.success && response?.data) {
          const pendingBt = response.data
          // Only process if it's for the same wallet
          if (pendingBt.publicKey === editingWallet.publicKey) {
            console.log('[Bluetooth] Found pending Bluetooth device:', pendingBt.device)
            
            // Show password confirmation modal (like USB)
            setConfirmPassword("")
            setConfirmPasswordError("")
            setConfirmModal({
              show: true,
              title: 'Enable Bluetooth',
              message: 'Enter your password to enable this Bluetooth device as a security layer.',
              highlightText: pendingBt.device.name,
              iconType: 'shield',
              confirmText: 'Enable',
              danger: false,
              requirePassword: true,
              onConfirm: async (password?: string) => {
                if (!password) {
                  setConfirmPasswordError("Password is required")
                  return
                }
                try {
                  const verifyResponse = await chrome.runtime.sendMessage({
                    type: "VERIFY_SERVER_PASSWORD",
                    password: password,
                    publicKey: pendingBt.publicKey
                  })
                  if (verifyResponse.success) {
                    setUpdatingSecurityLayer('bluetooth')
                    await updateSecurityLayer(pendingBt.publicKey, 'bluetooth', true, pendingBt.device)
                    setSecuritySettings(prev => prev ? { ...prev, bluetoothEnabled: true, bluetoothDevice: pendingBt.device } : null)
                    setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                    // Show success modal
                    setSuccessModal({ show: true, deviceName: pendingBt.device.name || 'Bluetooth Device', type: 'enabled', deviceType: 'bluetooth' })
                    setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                  } else {
                    setConfirmPasswordError("Incorrect password")
                  }
                } catch (error: any) {
                  setConfirmPasswordError(error.message || "Failed to update")
                } finally {
                  setUpdatingSecurityLayer(null)
                }
              }
            })
          }
        }
      }).catch(err => {
        console.log('No pending Bluetooth device:', err)
      })
    }
  }, [view, editingWallet])

  // Function to derive a new wallet from seed phrase
  const createNewWalletFromSeed = async () => {
    setIsAddingWallet(true)
    try {
      const nextIndex = walletAccounts.length
      
      // Request background to derive a new wallet
      const response = await chrome.runtime.sendMessage({ 
        type: 'DERIVE_NEW_WALLET',
        index: nextIndex
      })
      
      if (!response.success) {
        throw new Error(response.error || "Failed to derive wallet")
      }

      const newAccount: WalletAccount = {
        index: nextIndex,
        name: newWalletName || `Account ${nextIndex + 1}`,
        publicKey: response.publicKey,
        secretKey: response.secretKey
      }
      
      const updatedAccounts = [...walletAccounts, newAccount]
      setWalletAccounts(updatedAccounts)
      setStoredAccounts(updatedAccounts)
      
      // Switch to the new account
      switchToAccount(nextIndex, newAccount)
      closeAddWalletModal()
      
    } catch (error) {
      console.error("Failed to add new wallet:", error)
      setStatus("Failed to create wallet: " + (error as Error).message)
    } finally {
      setIsAddingWallet(false)
    }
  }

  // Function to import wallet from private key
  const importWalletFromPrivateKey = async () => {
    setIsAddingWallet(true)
    try {
      if (!importInput.trim()) {
        throw new Error("Please enter a private key")
      }

      let keypair: Keypair
      try {
        // Try base58 first
        const decoded = bs58.decode(importInput.trim())
        keypair = Keypair.fromSecretKey(decoded)
      } catch {
        // Try base64
        try {
          const decoded = Buffer.from(importInput.trim(), "base64")
          keypair = Keypair.fromSecretKey(new Uint8Array(decoded))
        } catch {
          throw new Error("Invalid private key format")
        }
      }

      const nextIndex = walletAccounts.length
      const newAccount: WalletAccount = {
        index: nextIndex,
        name: newWalletName || `Imported ${nextIndex + 1}`,
        publicKey: keypair.publicKey.toBase58(),
        secretKey: bs58.encode(keypair.secretKey)
      }
      
      const updatedAccounts = [...walletAccounts, newAccount]
      setWalletAccounts(updatedAccounts)
      setStoredAccounts(updatedAccounts)
      
      switchToAccount(nextIndex, newAccount)
      closeAddWalletModal()
      
    } catch (error) {
      console.error("Failed to import wallet:", error)
      setStatus((error as Error).message)
    } finally {
      setIsAddingWallet(false)
    }
  }

  // Function to import wallet from seed phrase
  const importWalletFromSeedPhrase = async () => {
    setIsAddingWallet(true)
    try {
      if (!importInput.trim()) {
        throw new Error("Please enter a seed phrase")
      }

      const bip39 = await import('bip39')
      if (!bip39.validateMnemonic(importInput.trim())) {
        throw new Error("Invalid seed phrase")
      }

      const seed = await bip39.mnemonicToSeed(importInput.trim())
      const keypair = Keypair.fromSeed(new Uint8Array(seed.slice(0, 32)))

      const nextIndex = walletAccounts.length
      const newAccount: WalletAccount = {
        index: nextIndex,
        name: newWalletName || `Imported ${nextIndex + 1}`,
        publicKey: keypair.publicKey.toBase58(),
        secretKey: bs58.encode(keypair.secretKey)
      }
      
      const updatedAccounts = [...walletAccounts, newAccount]
      setWalletAccounts(updatedAccounts)
      setStoredAccounts(updatedAccounts)
      
      switchToAccount(nextIndex, newAccount)
      closeAddWalletModal()
      
    } catch (error) {
      console.error("Failed to import wallet:", error)
      setStatus((error as Error).message)
    } finally {
      setIsAddingWallet(false)
    }
  }

  // Close add wallet modal and reset state
  const closeAddWalletModal = () => {
    setShowAddWalletModal(false)
    setAddWalletView("menu")
    setImportInput("")
    setNewWalletName("")
    setStatus("")
  }

  // Function to switch active account
  const switchToAccount = async (index: number, account?: WalletAccount) => {
    const acc = account || walletAccounts[index]
    if (!acc) return
    
    setActiveAccountIndex(index)
    setStoredActiveIndex(index)
    
    // Reset state
    setMultisigPda(null)
    setVaultPda(null)
    setBalance(0)
    setVaultBalance(0)
    setTokens([])
    
    // Handle watch-only wallets differently
    if (acc.isWatchOnly) {
      setStoredSecret('') // Clear secret for watch-only
      // Create a "fake" wallet object for display purposes only
      // We use a dummy keypair but will fetch balance using the tracked address
      setWallet(null as any) // Clear wallet - we'll use publicKey directly from account
      setShowSidebar(false)
      
      // Fetch balance for the tracked wallet
      try {
        const trackedPubKey = new PublicKey(acc.publicKey)
        const bal = await getBalance(trackedPubKey)
        setBalance(bal)
        
        // Fetch tokens
        const trackedTokens = await fetchUserTokens(connection, trackedPubKey)
        setTokens(trackedTokens)
      } catch (e) {
        console.error("Error fetching tracked wallet data:", e)
      }
      return
    }
    
    // Normal wallet with secret key
    setStoredSecret(acc.secretKey)
    
    const kp = getKeypairFromSecret(acc.secretKey)
    setWallet(kp)
    
    // Check for vault
    const vaultRes = await checkVaultExists(kp.publicKey.toBase58())
    if (vaultRes && vaultRes.exists) {
      setMultisigPda(vaultRes.multisigPda)
      setVaultPda(vaultRes.vaultPda)
    }
    
    setShowSidebar(false)
  }

  // Hydrate Wallet from Storage
  useEffect(() => {
    if (storedSecret) {
      try {
        const kp = getKeypairFromSecret(storedSecret)
        setWallet(kp)
        setView("main")
        
        // Ensure user is registered (Retroactive fix for existing users)
        registerUser(kp.publicKey.toBase58()).catch(e => console.error("Background reg failed", e))

        // Check voice unlock status
        checkVoiceEnabled(kp.publicKey.toBase58()).then(result => {
          setVoiceUnlockEnabled(result.enabled || false)
        }).catch(e => console.error("Failed to check voice status:", e))

        // Check for existing vault (Recovery Mode)
        if (!multisigPda) {
            checkVaultExists(kp.publicKey.toBase58()).then(res => {
                if (res && res.exists) {
                    console.log("Recovered Vault:", res)
                    setMultisigPda(res.multisigPda)
                    setVaultPda(res.vaultPda)
                    // Fetch security settings for this wallet
                    getSecuritySettings(kp.publicKey.toBase58()).then(settings => {
                        if (settings) {
                            setSecuritySettings(settings)
                        }
                    }).catch(e => console.error("Failed to fetch security settings:", e))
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
            
            // Fetch security settings for existing vault
            getSecuritySettings(kp.publicKey.toBase58()).then(settings => {
                if (settings) {
                    setSecuritySettings(settings)
                }
            }).catch(e => console.error("Failed to fetch security settings:", e))
        }
      } catch (e) {
        console.error("Invalid stored key", e)
      }
    }
  }, [storedSecret])

  // Fetch Balances with WebSocket subscriptions for real-time updates
  useEffect(() => {
    const currentAccount = walletAccounts[activeAccountIndex]
    const isWatchOnly = currentAccount?.isWatchOnly
    
    const fetchBalances = async () => {
      // Handle watch-only wallets
      if (isWatchOnly && currentAccount) {
        try {
          const trackedPubKey = new PublicKey(currentAccount.publicKey)
          const b = await getBalance(trackedPubKey)
          setBalance(b)
          
          // Fetch SOL Price
          const price = await getSolanaPrice()
          setSolPrice(price)
          
          // Fetch Tokens
          const trackedTokens = await fetchUserTokens(connection, trackedPubKey)
          setTokens(trackedTokens)
        } catch (e) {
          console.error("Error fetching watch-only wallet:", e)
        }
        return
      }
      
      // Normal wallet handling
      if (wallet) {
        const b = await getBalance(wallet.publicKey)
        setBalance(b)
        
        // Fetch SOL Price
        const price = await getSolanaPrice()
        setSolPrice(price)

        // Fetch Exchange Rates for currency conversion
        try {
          const rates = await getExchangeRates()
          setExchangeRates(rates)
        } catch (e) {
          console.error("Error fetching exchange rates:", e)
        }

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

    // Handle watch-only wallet subscriptions
    if (view === "main" && isWatchOnly && currentAccount) {
      fetchBalances()
      
      const trackedPubKey = new PublicKey(currentAccount.publicKey)
      
      // WebSocket subscription for watch-only wallet
      subscribeToAccountChanges(
        connection,
        trackedPubKey,
        (lamports) => {
          const newBalance = lamports / 1e9
          console.log(`[WebSocket] Tracked wallet balance updated: ${newBalance} SOL`)
          setBalance(newBalance)
          fetchUserTokens(connection, trackedPubKey).then(setTokens)
        }
      )
      
      subscribeToLogs(
        connection,
        trackedPubKey,
        (logs) => {
          console.log(`[WebSocket] Transaction detected for tracked wallet:`, logs.signature)
          fetchTransactionHistory(connection, trackedPubKey).then(setTransactions)
        }
      )
      
      const interval = setInterval(fetchBalances, 30000)
      
      return () => {
        clearInterval(interval)
        unsubscribeFromAccountChanges(connection, trackedPubKey)
      }
    }

    if (view === "main" && wallet) {
      // Initial fetch
      fetchBalances()

      // Set up WebSocket subscription for master wallet
      subscribeToAccountChanges(
        connection,
        wallet.publicKey,
        (lamports) => {
          const newBalance = lamports / 1e9
          console.log(`[WebSocket] Master wallet balance updated: ${newBalance} SOL`)
          setBalance(newBalance)
          // Also refresh tokens when balance changes
          fetchUserTokens(connection, wallet.publicKey).then(setTokens)
        }
      )

      // Subscribe to logs for transaction notifications
      subscribeToLogs(
        connection,
        wallet.publicKey,
        (logs) => {
          console.log(`[WebSocket] Transaction detected for master wallet:`, logs.signature)
          // Refresh transaction history when new tx is detected
          if (activeWallet === "master") {
            fetchTransactionHistory(connection, wallet.publicKey).then(setTransactions)
          }
        }
      )

      // Set up WebSocket subscription for vault if it exists
      if (vaultPda) {
        subscribeToAccountChanges(
          connection,
          new PublicKey(vaultPda),
          (lamports) => {
            const newBalance = lamports / 1e9
            console.log(`[WebSocket] Vault balance updated: ${newBalance} SOL`)
            setVaultBalance(newBalance)
            // Also refresh tokens when balance changes
            if (activeWallet === "vault") {
              fetchUserTokens(connection, new PublicKey(vaultPda)).then(setTokens)
            }
          }
        )

        subscribeToLogs(
          connection,
          new PublicKey(vaultPda),
          (logs) => {
            console.log(`[WebSocket] Transaction detected for vault:`, logs.signature)
            // Refresh transaction history when new tx is detected
            if (activeWallet === "vault") {
              fetchTransactionHistory(connection, new PublicKey(vaultPda)).then(setTransactions)
            }
          }
        )
      }

      // Fallback: Still poll every 30 seconds as backup (reduced frequency since we have WebSocket)
      const interval = setInterval(fetchBalances, 30000)
      
      return () => {
        clearInterval(interval)
        // Clean up WebSocket subscriptions
        if (wallet) {
          unsubscribeFromAccountChanges(connection, wallet.publicKey)
        }
        if (vaultPda) {
          unsubscribeFromAccountChanges(connection, new PublicKey(vaultPda))
        }
      }
    }
  }, [wallet, vaultPda, view, activeWallet, walletAccounts, activeAccountIndex])

  // Fetch Token Detail Data when viewing a token
  useEffect(() => {
    if (view === "token-detail" && selectedToken) {
      const fetchDetail = async () => {
        setTokenDetailLoading(true);
        const detail = await fetchTokenDetailData(selectedToken.mint, selectedToken);
        setTokenDetailData(detail);
        setTokenDetailLoading(false);
      };
      fetchDetail();
    } else {
      setTokenDetailData(null);
    }
  }, [view, selectedToken?.mint])

  // Fetch Transaction History
  useEffect(() => {
    const currentAccount = walletAccounts[activeAccountIndex]
    const isWatchOnly = currentAccount?.isWatchOnly
    
    const fetchTxHistory = async () => {
      setLoadingTxs(true)
      try {
        let address: PublicKey
        
        // Handle watch-only wallets
        if (isWatchOnly && currentAccount) {
          address = new PublicKey(currentAccount.publicKey)
        } else if (!wallet) {
          setTransactions([])
          setLoadingTxs(false)
          return
        } else if (activeWallet === "master") {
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
  }, [wallet, vaultPda, activeWallet, activeTab, view, walletAccounts, activeAccountIndex])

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
    setView("activation_loading") // Switch to globe loading view
    setStatus("Acquiring GPS coordinates...")
    try {
      // 1. Get Real Location
      const location = await getBrowserLocation()
      setStatus("Location secured")
      
      // Small delay to show the secured message
      await new Promise(resolve => setTimeout(resolve, 800))
      setStatus("Encrypting location with ZK proof...")
      
      // 2. Register with Server (include geo range and USB device from vault rules)
      await new Promise(resolve => setTimeout(resolve, 1000))
      setStatus("Generating zero-knowledge proof...")
      await activateGeoGuard(wallet.publicKey.toBase58(), location, vaultRules.geoRange, vaultRules.usbDevice)

      const config = await getServerConfig()
      const serverKey = new PublicKey(config.serverPublicKey)
      
      setStatus("Deploying secure vault contract...")

      const { multisigPda: mPda, vaultPda: vPda } = await createSquad(connection, wallet, serverKey)
      
      // 3. Register Vault with Server (For Recovery)
      setStatus("Finalizing vault encryption...")
      await registerVault(wallet.publicKey.toBase58(), mPda.toBase58(), vPda.toBase58())

      setMultisigPda(mPda.toBase58())
      setVaultPda(vPda.toBase58())
      
      setStatus("Geo-Vault Activated ✓")
      setTimeout(() => setView("main"), 2000)
    } catch (e: any) {
      console.error(e)
      setStatus("Activation Failed: " + e.message)
      // Stay on loading screen to show error, then go back
      setTimeout(() => setView("activation_disclosure"), 3000)
    } finally {
      setIsLoading(false)
    }
  }

  // Test function to preview the globe loading screen (for development)
  const testGlobeLoading = () => {
    setView("activation_loading")
    setStatus("Acquiring GPS coordinates...")
    
    // Simulate the ZK loading sequence
    setTimeout(() => setStatus("Location secured"), 2000)
    setTimeout(() => setStatus("Encrypting location with ZK proof..."), 3000)
    setTimeout(() => setStatus("Generating zero-knowledge proof..."), 5000)
    setTimeout(() => setStatus("Deploying secure vault contract..."), 7000)
    setTimeout(() => setStatus("Finalizing vault encryption..."), 9000)
    setTimeout(() => setStatus("Geo-Vault Activated ✓"), 11000)
    setTimeout(() => setView("main"), 13000)
  }

  // Test function to preview the vault rules modal (for development)
  const testVaultRules = () => {
    setVaultRules({
      geoEnabled: true,
      geoRange: 0.5,
      wifiEnabled: false,
      wifiDevice: null,
      bluetoothEnabled: false,
      bluetoothDevice: null,
      usbEnabled: false,
      usbDevice: null
    })
    setView("vault_rules")
  }

  const activateSecurity = () => {
      // Reset vault rules to defaults when starting new activation
      setVaultRules({
        geoEnabled: true,
        geoRange: 0.5,
        wifiEnabled: false,
        wifiDevice: null,
        bluetoothEnabled: false,
        bluetoothDevice: null,
        usbEnabled: false,
        usbDevice: null
      })
      setView("vault_rules")
  }

  // USB Device Selection
  const handleUsbToggle = async () => {
    if (vaultRules.usbEnabled) {
      // Turning off - clear device
      setVaultRules(prev => ({ ...prev, usbEnabled: false, usbDevice: null }))
    } else {
      // Turning on - request USB device
      try {
        const device = await navigator.usb.requestDevice({ filters: [] })
        if (device) {
          await device.open()
          setVaultRules(prev => ({
            ...prev,
            usbEnabled: true,
            usbDevice: {
              vendorId: device.vendorId,
              productId: device.productId,
              serialNumber: device.serialNumber || '',
              productName: device.productName || `USB Device (${device.vendorId.toString(16)}:${device.productId.toString(16)})`
            }
          }))
          await device.close()
        }
      } catch (e: any) {
        console.log('USB selection cancelled or failed:', e.message)
      }
    }
  }

  // Verify USB device is connected (for transaction approval)
  const verifyUsbDevice = async (settings: typeof securitySettings): Promise<boolean> => {
    if (!settings?.usbEnabled || !settings?.usbDevice) return true // USB not required
    
    try {
      // Get all connected USB devices the browser has permission for
      const devices = await navigator.usb.getDevices()
      
      // Check if the registered device is connected
      const requiredDevice = {
        vendorId: settings.usbDevice.vendorId,
        productId: settings.usbDevice.productId,
        serialNumber: settings.usbDevice.serialNumber
      }
      
      const isConnected = devices.some(device => 
        device.vendorId === requiredDevice.vendorId &&
        device.productId === requiredDevice.productId &&
        (requiredDevice.serialNumber ? device.serialNumber === requiredDevice.serialNumber : true)
      )
      
      return isConnected
    } catch (e) {
      console.error('USB verification failed:', e)
      return false
    }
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
          
          // Add recipient to recent addresses
          const existingIndex = recentAddresses.findIndex(a => a.address === recipient)
          const savedEntry = addressBook.find(a => a.address === recipient)
          const newRecentAddress: SavedAddress = {
            address: recipient,
            label: savedEntry?.label || '',
            lastUsed: Date.now()
          }
          if (existingIndex >= 0) {
            setRecentAddresses(prev => prev.map((a, i) => i === existingIndex ? newRecentAddress : a))
          } else {
            setRecentAddresses(prev => [newRecentAddress, ...prev].slice(0, 10))
          }
      } else {
          if (!multisigPda || !vaultPda) throw new Error("Vault not initialized")

          // === SECURITY LAYER VERIFICATION ===
          // All checks happen BEFORE creating proposal (to avoid wasting gas)
          
          // Layer 1: Geo-Location (MANDATORY - always on, cannot be disabled)
          setStatus("Verifying Geo-Location...")
          const location = await getBrowserLocation()
          console.log("[Security] ✓ Location acquired:", location.latitude.toFixed(4), location.longitude.toFixed(4))
          
          // Layer 2: USB Key (optional, if enabled)
          if (securitySettings?.usbEnabled && securitySettings?.usbDevice) {
            setStatus("Verifying USB security key...")
            const usbConnected = await verifyUsbDevice(securitySettings)
            if (!usbConnected) {
              setIsLoading(false)
              setStatus("")
              setUsbErrorModal({ 
                show: true, 
                deviceName: securitySettings.usbDevice.productName || 'USB Device' 
              })
              return
            }
            console.log("[Security] ✓ USB key verified")
          }
          
          // Layer 3: Bluetooth (optional, if enabled)
          if (securitySettings?.bluetoothEnabled && securitySettings?.bluetoothDevice) {
            setStatus("Verifying Bluetooth device...")
            try {
              const expectedDeviceName = securitySettings.bluetoothDevice.name
              const expectedDeviceId = securitySettings.bluetoothDevice.id
              
              // Get the current active tab
              const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
              
              if (!tab?.id || tab.url?.startsWith('chrome://') || tab.url?.startsWith('chrome-extension://') || tab.url?.startsWith('about:')) {
                throw new Error("Please navigate to a regular webpage to verify Bluetooth")
              }
              
              // Inject script that requests Bluetooth device selection
              const results = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: async (expectedName: string, expectedId: string) => {
                  try {
                    if (!navigator.bluetooth) {
                      return { success: false, error: 'Bluetooth not supported' }
                    }
                    
                    const device = await navigator.bluetooth.requestDevice({
                      acceptAllDevices: true
                    })
                    
                    // Check if selected device matches
                    const nameMatch = device.name === expectedName
                    const idMatch = device.id === expectedId
                    
                    if (nameMatch || idMatch) {
                      return { success: true, deviceName: device.name }
                    } else {
                      return { success: false, error: `Wrong device. Expected "${expectedName}" but got "${device.name}"` }
                    }
                  } catch (e: any) {
                    if (e.name === 'NotFoundError') {
                      return { success: false, error: 'cancelled' }
                    }
                    return { success: false, error: e.message }
                  }
                },
                args: [expectedDeviceName, expectedDeviceId]
              })
              
              const result = results[0]?.result
              
              if (!result || !result.success) {
                if (result?.error === 'cancelled') {
                  setIsLoading(false)
                  setStatus("")
                  return // User cancelled, don't show error modal
                }
                throw new Error(result?.error || "Bluetooth verification failed")
              }
              
              console.log("[Security] ✓ Bluetooth device verified:", result.deviceName)
            } catch (error: any) {
              setIsLoading(false)
              setStatus("")
              setBluetoothErrorModal({ 
                show: true, 
                deviceName: securitySettings.bluetoothDevice.name || 'Bluetooth Device' 
              })
              return
            }
          }

          // [Future layers: WiFi would go here]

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

          // Server validates geo-fence and approves if within range
          setStatus("2/3: Server Approval...")
          await requestServerApproval(multisigPda, wallet.publicKey.toBase58(), txIndex.toString(), location)
          console.log("[Security] ✓ Server approved (geo-fence verified)")
          
          setStatus("3/3: Executing Transaction...")
          await executeProposal(connection, wallet, multisigKey, txIndex)
          
          setStatus("Transfer Complete!")
          
          // Add recipient to recent addresses
          const existingIndex = recentAddresses.findIndex(a => a.address === recipient)
          const savedEntry = addressBook.find(a => a.address === recipient)
          const newRecentAddress: SavedAddress = {
            address: recipient,
            label: savedEntry?.label || '',
            lastUsed: Date.now()
          }
          if (existingIndex >= 0) {
            // Update existing entry
            setRecentAddresses(prev => prev.map((a, i) => i === existingIndex ? newRecentAddress : a))
          } else {
            // Add new entry (keep max 10)
            setRecentAddresses(prev => [newRecentAddress, ...prev].slice(0, 10))
          }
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

  // Handle unlock - defined before views that use it
  const handleUnlock = (response: any) => {
    const kp = getKeypairFromSecret(response.secretKey)
    setWallet(kp)
    setWalletStatus({ ...walletStatus, isLocked: false } as any)
    setView("main")
  }

  // --- Views ---

  // Show unlock screen if wallet is locked
  if (walletStatus?.isLocked) {
    return <UnlockScreen onUnlock={handleUnlock} />
  }

  // If wallet exists (storedSecret), skip onboarding and show main
  // This prevents flash of onboarding when reopening the popup
  if (view === "onboarding" && storedSecret) {
    // Wallet exists but view hasn't updated yet - wait for useEffect to set view to "main"
    return (
      <div style={{...styles.container, justifyContent: 'center', alignItems: 'center'}}>
        <div style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.5)' }}>{t('loading', lang)}</div>
      </div>
    )
  }

  if (view === "onboarding") {
    return (
      <div style={styles.container}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: 30 }}>
          <h2 style={{ fontSize: 26, marginBottom: 12, fontWeight: 600 }}>GeoArgus Protocol</h2>
          <div style={{ background: 'rgba(255, 255, 255, 0.1)', color: '#fff', padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 500, marginBottom: 16, border: '1px solid rgba(255, 255, 255, 0.1)' }}>V1.2.3 - SQUADS V4</div>
          <p style={{ color: 'rgba(255, 255, 255, 0.5)', textAlign: 'center', marginBottom: 40, fontSize: 14, lineHeight: '1.5' }}>
            The secure, location-aware wallet for Solana.
          </p>
          <button style={styles.button} onClick={handleCreateWallet}>
            {t('createNewWallet', lang)}
          </button>
          <button 
            style={{ ...styles.button, ...styles.secondaryButton, marginTop: 12 }} 
            onClick={() => setView("import")}
          >
            {t('importPrivateKey', lang)}
          </button>
        </div>
      </div>
    )
  }

  if (view === "import") {
    return (
      <div style={styles.container}>
        <div style={{ padding: 30 }}>
          <h3 style={{ ...styles.headerTitle, marginBottom: 12 }}>Import Wallet</h3>
          <p style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: 14, marginBottom: 24, lineHeight: '1.5' }}>
            Paste your Private Key (Base58) below.
          </p>
          
          <textarea 
              style={{ ...styles.input, height: 120, fontFamily: 'monospace', resize: 'none' as const }}
              placeholder="5Maik..."
              value={importSeed}
              onChange={e => setImportSeed(e.target.value)}
          />

          {status && <div style={{ color: '#ef4444', fontSize: 13, marginBottom: 12, padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 12, border: '1px solid rgba(239, 68, 68, 0.2)' }}>{status}</div>}

          <div style={{ marginTop: 20 }}>
            <button style={styles.button} onClick={handleImportWallet}>
              Import Wallet
            </button>
            <button 
              style={{ ...styles.button, ...styles.secondaryButton, marginTop: 12 }} 
              onClick={() => setView("onboarding")}
            >
              Back
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (view === "seed") {
    return (
      <div style={styles.container}>
        <div style={{ padding: 30 }}>
          <h3 style={{ ...styles.headerTitle, marginBottom: 12 }}>Secret Recovery Phrase</h3>
          <p style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: 14, marginBottom: 24, lineHeight: '1.5' }}>
            Save these words in a safe place. This is the only way to recover your wallet.
          </p>
          
          <div style={styles.seedBox}>
            {mnemonic.split(" ").map((word, i) => (
              <div key={i} style={styles.seedWord}>
                <span style={{ color: 'rgba(255, 255, 255, 0.3)', marginRight: 6, fontSize: 10 }}>{i+1}.</span>
                {word}
              </div>
            ))}
          </div>

          <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 12, padding: 14, marginBottom: 20 }}>
            <p style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.7)', lineHeight: '1.5', margin: 0 }}>
              ⚠️ Never share your recovery phrase. Anyone with these words can access your funds.
            </p>
          </div>

          <button style={styles.button} onClick={confirmSeedSaved}>
            I Saved My Secret Phrase
          </button>
        </div>
      </div>
    )
  }

  if (view === "settings") {
    const fetchSeedPhrase = async () => {
      try {
        const response = await chrome.runtime.sendMessage({ type: "GET_MNEMONIC_FOR_DERIVATION" })
        if (response && response.mnemonic) {
          setSeedPhrase(response.mnemonic)
          setShowSeedPhrase(true)
          setNoSeedStored(false)
        } else if (response && response.error && response.error.includes("No seed phrase stored")) {
          setNoSeedStored(true)
          setShowLinkSeedModal(true)
        } else {
          setStatus("Unable to retrieve seed phrase")
        }
      } catch (e: any) {
        if (e.message && e.message.includes("No seed phrase stored")) {
          setNoSeedStored(true)
          setShowLinkSeedModal(true)
        } else {
          setStatus("Error retrieving seed phrase")
        }
      }
    }

    const handleLinkSeedPhrase = async () => {
      setIsLinkingSeed(true)
      try {
        const response = await chrome.runtime.sendMessage({
          type: "LINK_SEED_PHRASE",
          seedPhrase: linkSeedInput.trim(),
          password: linkSeedPassword
        })
        
        if (response && response.success) {
          setStatus("Seed phrase linked successfully!")
          setShowLinkSeedModal(false)
          setLinkSeedInput("")
          setLinkSeedPassword("")
          setNoSeedStored(false)
        } else {
          setStatus(response?.error || "Failed to link seed phrase")
        }
      } catch (e: any) {
        setStatus(e.message || "Error linking seed phrase")
      } finally {
        setIsLinkingSeed(false)
      }
    }

    const copyToClipboard = async (text: string, type: 'seed' | 'key') => {
      await navigator.clipboard.writeText(text)
      if (type === 'seed') {
        setCopiedSeed(true)
        setTimeout(() => setCopiedSeed(false), 2000)
      } else {
        setCopiedKey(true)
        setTimeout(() => setCopiedKey(false), 2000)
      }
    }

    return (
      <div style={styles.container}>
        {/* Confirm Modal */}
        {confirmModal.show && (
          <>
            <div 
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0, 0, 0, 0.8)',
                backdropFilter: 'blur(8px)',
                zIndex: 2000
              }} 
              onClick={() => setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })} 
            />
            <div style={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 300,
              background: '#1a1a1f',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 20,
              padding: 24,
              zIndex: 2001
            }}>
              <div style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: confirmModal.danger ? 'rgba(239, 68, 68, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px auto'
              }}>
                {confirmModal.danger ? (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/>
                    <line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                ) : (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                  </svg>
                )}
              </div>
              <h3 style={{ 
                margin: '0 0 8px 0', 
                fontSize: 16, 
                fontWeight: 600, 
                color: '#fff',
                textAlign: 'center'
              }}>
                {confirmModal.title}
              </h3>
              <p style={{ 
                margin: '0 0 16px 0', 
                fontSize: 13, 
                color: 'rgba(255, 255, 255, 0.5)',
                textAlign: 'center',
                lineHeight: 1.5
              }}>
                {confirmModal.message}
              </p>
              {confirmModal.requirePassword && (
                <div style={{ marginBottom: 16 }}>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value)
                      setConfirmPasswordError("")
                    }}
                    placeholder="Enter your password"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: confirmPasswordError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 10,
                      fontSize: 14,
                      color: '#fff',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && confirmPassword) {
                        confirmModal.onConfirm(confirmPassword)
                      }
                    }}
                    autoFocus
                  />
                  {confirmPasswordError && (
                    <div style={{ fontSize: 11, color: '#ef4444', marginTop: 6 }}>
                      {confirmPasswordError}
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => {
                    setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                  }}
                  style={{
                    flex: 1,
                    padding: '12px 16px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 12,
                    color: 'rgba(255, 255, 255, 0.7)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={() => confirmModal.onConfirm(confirmPassword)}
                  disabled={confirmModal.requirePassword && !confirmPassword}
                  style={{
                    flex: 1,
                    padding: '12px 16px',
                    background: confirmModal.danger ? '#ef4444' : (confirmModal.requirePassword && !confirmPassword) ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.1)',
                    border: 'none',
                    borderRadius: 12,
                    color: (confirmModal.requirePassword && !confirmPassword) ? 'rgba(255, 255, 255, 0.3)' : '#fff',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: (confirmModal.requirePassword && !confirmPassword) ? 'not-allowed' : 'pointer'
                  }}
                >
                  {confirmModal.confirmText || 'Confirm'}
                </button>
              </div>
            </div>
          </>
        )}

        {/* Transaction Verification Modal with Animated Beams */}
        {txVerificationModal.show && (
          <>
            <style>
              {`
                @keyframes txModalFadeIn {
                  from { opacity: 0; }
                  to { opacity: 1; }
                }
                @keyframes txModalScaleIn {
                  from { opacity: 0; transform: scale(0.9); }
                  to { opacity: 1; transform: scale(1); }
                }
                @keyframes beamFlow {
                  0% { stroke-dashoffset: 100; opacity: 0.3; }
                  50% { opacity: 1; }
                  100% { stroke-dashoffset: 0; opacity: 0.3; }
                }
                @keyframes beamFlowReverse {
                  0% { stroke-dashoffset: 0; opacity: 0.3; }
                  50% { opacity: 1; }
                  100% { stroke-dashoffset: -100; opacity: 0.3; }
                }
                @keyframes beamPulse {
                  0%, 100% { opacity: 0.2; }
                  50% { opacity: 0.8; }
                }
                @keyframes nodeGlow {
                  0%, 100% { box-shadow: 0 0 0 rgba(16, 185, 129, 0); }
                  50% { box-shadow: 0 0 20px rgba(16, 185, 129, 0.5); }
                }
                @keyframes checkPop {
                  0% { transform: scale(0); }
                  50% { transform: scale(1.2); }
                  100% { transform: scale(1); }
                }
                @keyframes spinPulse {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
                }
                @keyframes successBurst {
                  0% { transform: scale(0.8); opacity: 0; }
                  50% { transform: scale(1.1); opacity: 1; }
                  100% { transform: scale(1); opacity: 1; }
                }
              `}
            </style>
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.92)',
              backdropFilter: 'blur(20px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              animation: 'txModalFadeIn 0.3s ease-out forwards'
            }}>
              <div style={{
                background: 'linear-gradient(180deg, #0d1117 0%, #0a0f14 100%)',
                borderRadius: 24,
                padding: '28px 24px',
                width: '92%',
                maxWidth: 340,
                border: '1px solid rgba(255, 255, 255, 0.08)',
                animation: 'txModalScaleIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}>
                {/* Title */}
                <div style={{ textAlign: 'center', marginBottom: 24 }}>
                  <h3 style={{
                    fontSize: 16,
                    fontWeight: 600,
                    color: '#fff',
                    margin: '0 0 4px 0'
                  }}>
                    {txVerificationModal.currentLayer === 'done' ? 'Transaction Complete' : 'Verifying Transaction'}
                  </h3>
                  <p style={{
                    fontSize: 12,
                    color: 'rgba(255, 255, 255, 0.4)',
                    margin: 0
                  }}>
                    {txVerificationModal.currentLayer === 'done' 
                      ? 'All security checks passed'
                      : 'Authenticating security layers'}
                  </p>
                </div>

                {/* Animated Beam Visualization */}
                <div style={{
                  position: 'relative',
                  height: 200,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 20
                }}>
                  {/* SVG for beams */}
                  <svg
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      overflow: 'visible'
                    }}
                    viewBox="0 0 300 200"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <defs>
                      <linearGradient id="beamGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0" />
                        <stop offset="50%" stopColor="#10b981" stopOpacity="1" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                      </linearGradient>
                      <linearGradient id="beamGradientGray" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#6b7280" stopOpacity="0" />
                        <stop offset="50%" stopColor="#6b7280" stopOpacity="0.3" />
                        <stop offset="100%" stopColor="#6b7280" stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    {/* Left side beams (Geo & USB) */}
                    {/* Geo beam - top left to center */}
                    {txVerificationModal.enabledLayers.geo && (
                      <path
                        d={`M 45 55 Q 100 55 150 100`}
                        fill="none"
                        stroke={txVerificationModal.completedLayers.geo ? '#10b981' : (txVerificationModal.currentLayer === 'geo' ? 'url(#beamGradient)' : 'rgba(107, 114, 128, 0.2)')}
                        strokeWidth="2"
                        strokeDasharray={txVerificationModal.currentLayer === 'geo' ? "10 5" : "none"}
                        style={{
                          animation: txVerificationModal.currentLayer === 'geo' ? 'beamFlow 1.5s linear infinite' : 'none',
                          filter: txVerificationModal.completedLayers.geo ? 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.5))' : 'none'
                        }}
                      />
                    )}
                    
                    {/* USB beam - bottom left to center */}
                    {txVerificationModal.enabledLayers.usb && (
                      <path
                        d={`M 45 145 Q 100 145 150 100`}
                        fill="none"
                        stroke={txVerificationModal.completedLayers.usb ? '#10b981' : (txVerificationModal.currentLayer === 'usb' ? 'url(#beamGradient)' : 'rgba(107, 114, 128, 0.2)')}
                        strokeWidth="2"
                        strokeDasharray={txVerificationModal.currentLayer === 'usb' ? "10 5" : "none"}
                        style={{
                          animation: txVerificationModal.currentLayer === 'usb' ? 'beamFlow 1.5s linear infinite' : 'none',
                          filter: txVerificationModal.completedLayers.usb ? 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.5))' : 'none'
                        }}
                      />
                    )}

                    {/* Right side beams (WiFi & Bluetooth) */}
                    {/* WiFi beam - center to top right */}
                    {txVerificationModal.enabledLayers.wifi && (
                      <path
                        d={`M 150 100 Q 200 55 255 55`}
                        fill="none"
                        stroke={txVerificationModal.completedLayers.wifi ? '#10b981' : (txVerificationModal.currentLayer === 'wifi' ? 'url(#beamGradient)' : 'rgba(107, 114, 128, 0.2)')}
                        strokeWidth="2"
                        strokeDasharray={txVerificationModal.currentLayer === 'wifi' ? "10 5" : "none"}
                        style={{
                          animation: txVerificationModal.currentLayer === 'wifi' ? 'beamFlowReverse 1.5s linear infinite' : 'none',
                          filter: txVerificationModal.completedLayers.wifi ? 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.5))' : 'none'
                        }}
                      />
                    )}

                    {/* Bluetooth beam - center to bottom right */}
                    {txVerificationModal.enabledLayers.bluetooth && (
                      <path
                        d={`M 150 100 Q 200 145 255 145`}
                        fill="none"
                        stroke={txVerificationModal.completedLayers.bluetooth ? '#10b981' : (txVerificationModal.currentLayer === 'bluetooth' ? 'url(#beamGradient)' : 'rgba(107, 114, 128, 0.2)')}
                        strokeWidth="2"
                        strokeDasharray={txVerificationModal.currentLayer === 'bluetooth' ? "10 5" : "none"}
                        style={{
                          animation: txVerificationModal.currentLayer === 'bluetooth' ? 'beamFlowReverse 1.5s linear infinite' : 'none',
                          filter: txVerificationModal.completedLayers.bluetooth ? 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.5))' : 'none'
                        }}
                      />
                    )}
                  </svg>

                  {/* Node circles */}
                  {/* Top Left - Geo */}
                  {txVerificationModal.enabledLayers.geo && (
                    <div style={{
                      position: 'absolute',
                      left: 15,
                      top: 30,
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: txVerificationModal.completedLayers.geo 
                        ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(16, 185, 129, 0.1) 100%)'
                        : 'rgba(255, 255, 255, 0.03)',
                      border: `2px solid ${txVerificationModal.completedLayers.geo ? '#10b981' : (txVerificationModal.currentLayer === 'geo' ? '#10b981' : 'rgba(255, 255, 255, 0.1)')}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      animation: txVerificationModal.currentLayer === 'geo' ? 'nodeGlow 1.5s ease-in-out infinite' : 'none',
                      transition: 'all 0.3s ease'
                    }}>
                      {txVerificationModal.completedLayers.geo ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" style={{ animation: 'checkPop 0.3s ease-out' }}>
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={txVerificationModal.currentLayer === 'geo' ? '#10b981' : 'rgba(255, 255, 255, 0.4)'} strokeWidth="2">
                          <circle cx="12" cy="10" r="3"/>
                          <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 10-16 0c0 3 2.7 6.9 8 11.7z"/>
                        </svg>
                      )}
                    </div>
                  )}

                  {/* Bottom Left - USB */}
                  {txVerificationModal.enabledLayers.usb && (
                    <div style={{
                      position: 'absolute',
                      left: 15,
                      bottom: 30,
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: txVerificationModal.completedLayers.usb 
                        ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(16, 185, 129, 0.1) 100%)'
                        : 'rgba(255, 255, 255, 0.03)',
                      border: `2px solid ${txVerificationModal.completedLayers.usb ? '#10b981' : (txVerificationModal.currentLayer === 'usb' ? '#10b981' : 'rgba(255, 255, 255, 0.1)')}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      animation: txVerificationModal.currentLayer === 'usb' ? 'nodeGlow 1.5s ease-in-out infinite' : 'none',
                      transition: 'all 0.3s ease'
                    }}>
                      {txVerificationModal.completedLayers.usb ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" style={{ animation: 'checkPop 0.3s ease-out' }}>
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={txVerificationModal.currentLayer === 'usb' ? '#10b981' : 'rgba(255, 255, 255, 0.4)'} strokeWidth="2">
                          <path d="M12 18v-6"/>
                          <path d="M8 18v-1"/>
                          <path d="M16 18v-1"/>
                          <rect x="6" y="18" width="12" height="4" rx="1"/>
                          <circle cx="12" cy="8" r="2"/>
                          <path d="M12 2v4"/>
                        </svg>
                      )}
                    </div>
                  )}

                  {/* Center - ARGUS Logo */}
                  <div style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    background: txVerificationModal.currentLayer === 'done'
                      ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.3) 0%, rgba(16, 185, 129, 0.1) 100%)'
                      : 'linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 100%)',
                    border: `2px solid ${txVerificationModal.currentLayer === 'done' ? '#10b981' : 'rgba(255, 255, 255, 0.15)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: txVerificationModal.currentLayer === 'done' 
                      ? '0 0 40px rgba(16, 185, 129, 0.4)' 
                      : '0 8px 32px rgba(0, 0, 0, 0.4)',
                    position: 'relative',
                    zIndex: 10,
                    animation: txVerificationModal.currentLayer === 'done' ? 'successBurst 0.5s ease-out' : 'none',
                    transition: 'all 0.3s ease'
                  }}>
                    {txVerificationModal.currentLayer === 'done' ? (
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                    ) : ['proposal', 'approval', 'execute'].includes(txVerificationModal.currentLayer || '') ? (
                      <div style={{ animation: 'spinPulse 1s linear infinite' }}>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <path d="M21 12a9 9 0 11-6.219-8.56"/>
                        </svg>
                      </div>
                    ) : (
                      <img 
                        src={chrome.runtime.getURL("assets/arguslogo.png")}
                        style={{ width: 32, height: 32, borderRadius: 8 }}
                        alt="ARGUS"
                      />
                    )}
                  </div>

                  {/* Top Right - WiFi */}
                  {txVerificationModal.enabledLayers.wifi && (
                    <div style={{
                      position: 'absolute',
                      right: 15,
                      top: 30,
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: txVerificationModal.completedLayers.wifi 
                        ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(16, 185, 129, 0.1) 100%)'
                        : 'rgba(255, 255, 255, 0.03)',
                      border: `2px solid ${txVerificationModal.completedLayers.wifi ? '#10b981' : (txVerificationModal.currentLayer === 'wifi' ? '#10b981' : 'rgba(255, 255, 255, 0.1)')}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      animation: txVerificationModal.currentLayer === 'wifi' ? 'nodeGlow 1.5s ease-in-out infinite' : 'none',
                      transition: 'all 0.3s ease'
                    }}>
                      {txVerificationModal.completedLayers.wifi ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" style={{ animation: 'checkPop 0.3s ease-out' }}>
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={txVerificationModal.currentLayer === 'wifi' ? '#10b981' : 'rgba(255, 255, 255, 0.4)'} strokeWidth="2">
                          <path d="M5 12.55a11 11 0 0114 0"/>
                          <path d="M8.53 16.11a6 6 0 016.95 0"/>
                          <circle cx="12" cy="20" r="1"/>
                        </svg>
                      )}
                    </div>
                  )}

                  {/* Bottom Right - Bluetooth */}
                  {txVerificationModal.enabledLayers.bluetooth && (
                    <div style={{
                      position: 'absolute',
                      right: 15,
                      bottom: 30,
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: txVerificationModal.completedLayers.bluetooth 
                        ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(16, 185, 129, 0.1) 100%)'
                        : 'rgba(255, 255, 255, 0.03)',
                      border: `2px solid ${txVerificationModal.completedLayers.bluetooth ? '#10b981' : (txVerificationModal.currentLayer === 'bluetooth' ? '#10b981' : 'rgba(255, 255, 255, 0.1)')}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      animation: txVerificationModal.currentLayer === 'bluetooth' ? 'nodeGlow 1.5s ease-in-out infinite' : 'none',
                      transition: 'all 0.3s ease'
                    }}>
                      {txVerificationModal.completedLayers.bluetooth ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" style={{ animation: 'checkPop 0.3s ease-out' }}>
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={txVerificationModal.currentLayer === 'bluetooth' ? '#10b981' : 'rgba(255, 255, 255, 0.4)'} strokeWidth="2">
                          <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
                        </svg>
                      )}
                    </div>
                  )}

                  {/* Labels under nodes */}
                  {txVerificationModal.enabledLayers.geo && (
                    <div style={{
                      position: 'absolute',
                      left: 15,
                      top: 80,
                      width: 44,
                      textAlign: 'center',
                      fontSize: 9,
                      color: txVerificationModal.completedLayers.geo ? '#10b981' : 'rgba(255, 255, 255, 0.4)',
                      fontWeight: 500
                    }}>
                      GEO
                    </div>
                  )}
                  {txVerificationModal.enabledLayers.usb && (
                    <div style={{
                      position: 'absolute',
                      left: 15,
                      bottom: 12,
                      width: 44,
                      textAlign: 'center',
                      fontSize: 9,
                      color: txVerificationModal.completedLayers.usb ? '#10b981' : 'rgba(255, 255, 255, 0.4)',
                      fontWeight: 500
                    }}>
                      USB
                    </div>
                  )}
                  {txVerificationModal.enabledLayers.wifi && (
                    <div style={{
                      position: 'absolute',
                      right: 15,
                      top: 80,
                      width: 44,
                      textAlign: 'center',
                      fontSize: 9,
                      color: txVerificationModal.completedLayers.wifi ? '#10b981' : 'rgba(255, 255, 255, 0.4)',
                      fontWeight: 500
                    }}>
                      WIFI
                    </div>
                  )}
                  {txVerificationModal.enabledLayers.bluetooth && (
                    <div style={{
                      position: 'absolute',
                      right: 15,
                      bottom: 12,
                      width: 44,
                      textAlign: 'center',
                      fontSize: 9,
                      color: txVerificationModal.completedLayers.bluetooth ? '#10b981' : 'rgba(255, 255, 255, 0.4)',
                      fontWeight: 500
                    }}>
                      BT
                    </div>
                  )}
                </div>

                {/* Status text */}
                <div style={{
                  textAlign: 'center',
                  marginBottom: 20
                }}>
                  <div style={{
                    fontSize: 13,
                    fontWeight: 500,
                    color: txVerificationModal.currentLayer === 'done' ? '#10b981' : '#fff',
                    marginBottom: 4
                  }}>
                    {txVerificationModal.currentLayer === 'geo' && 'Verifying Location...'}
                    {txVerificationModal.currentLayer === 'usb' && 'Checking USB Key...'}
                    {txVerificationModal.currentLayer === 'wifi' && 'Verifying WiFi...'}
                    {txVerificationModal.currentLayer === 'bluetooth' && 'Checking Bluetooth...'}
                    {txVerificationModal.currentLayer === 'proposal' && 'Creating Proposal (1/3)...'}
                    {txVerificationModal.currentLayer === 'approval' && 'Server Approval (2/3)...'}
                    {txVerificationModal.currentLayer === 'execute' && 'Executing Transaction (3/3)...'}
                    {txVerificationModal.currentLayer === 'done' && 'Transaction Successful!'}
                  </div>
                  <div style={{
                    fontSize: 11,
                    color: 'rgba(255, 255, 255, 0.35)'
                  }}>
                    {txVerificationModal.currentLayer === 'done' 
                      ? 'Your transfer has been completed securely'
                      : 'Please wait while we verify your security layers'}
                  </div>
                </div>

                {/* Close button (only when done) */}
                {txVerificationModal.currentLayer === 'done' && (
                  <button
                    onClick={() => setTxVerificationModal(prev => ({ ...prev, show: false }))}
                    style={{
                      width: '100%',
                      padding: '14px 20px',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      border: 'none',
                      borderRadius: 14,
                      color: '#fff',
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.2s'
                    }}
                  >
                    Done
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button 
              onClick={() => setView("main")}
              style={{ 
                background: 'rgba(255, 255, 255, 0.05)', 
                border: 'none', 
                color: 'rgba(255, 255, 255, 0.7)', 
                cursor: 'pointer', 
                fontSize: 18,
                width: 36,
                height: 36,
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s'
              }}
            >
              ←
            </button>
            <h3 style={{ 
              margin: 0, 
              fontSize: 18, 
              fontWeight: 600,
              color: '#fff'
            }}>{t('settings', lang)}</h3>
          </div>
          <div style={{
            fontSize: 11,
            color: 'rgba(255, 255, 255, 0.3)',
            fontWeight: 500
          }}>
            v1.2.3
          </div>
        </div>

        <div style={{ padding: '16px 20px', overflowY: 'auto', flex: 1 }}>
          {/* Preferences Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                <circle cx="12" cy="12" r="3"/>
                <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('preferences', lang)}</span>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              overflow: 'hidden'
            }}>
              {/* Language Option */}
              <button
                onClick={() => setShowPreferences(showPreferences === 'language' ? false : 'language')}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                  color: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s'
                }}
              >
                <span style={{ color: 'rgba(255, 255, 255, 0.7)' }}>{t('displayLanguage', lang)}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: 13 }}>{preferredLanguage}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </div>
              </button>

              {/* Language Dropdown */}
              {showPreferences === 'language' && (
                <div style={{ background: 'rgba(0, 0, 0, 0.2)', borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
                  {['English', 'Español', '中文', '日本語', '한국어', 'Français', 'Deutsch', 'Português'].map((langName) => (
                    <button
                      key={langName}
                      onClick={() => {
                        setPreferredLanguage(langName)
                        setShowPreferences(false)
                      }}
                      style={{
                        width: '100%',
                        padding: '12px 16px',
                        background: preferredLanguage === langName ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                        border: 'none',
                        color: preferredLanguage === langName ? '#10b981' : 'rgba(255, 255, 255, 0.7)',
                        fontSize: 13,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        textAlign: 'left'
                      }}
                    >
                      {langName}
                      {preferredLanguage === langName && (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Currency Option */}
              <button
                onClick={() => setShowPreferences(showPreferences === 'currency' ? false : 'currency')}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s'
                }}
              >
                <span style={{ color: 'rgba(255, 255, 255, 0.7)' }}>{t('currency', lang)}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: 13 }}>{preferredCurrency}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </div>
              </button>

              {/* Currency Dropdown */}
              {showPreferences === 'currency' && (
                <div style={{ background: 'rgba(0, 0, 0, 0.2)' }}>
                  {[
                    'United States Dollar',
                    'Euro',
                    'British Pound',
                    'Japanese Yen',
                    'Chinese Yuan',
                    'Korean Won',
                    'Canadian Dollar',
                    'Australian Dollar',
                    'Swiss Franc',
                    'Mexican Peso'
                  ].map((currency) => (
                    <button
                      key={currency}
                      onClick={() => {
                        setPreferredCurrency(currency)
                        setShowPreferences(false)
                      }}
                      style={{
                        width: '100%',
                        padding: '12px 16px',
                        background: preferredCurrency === currency ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                        border: 'none',
                        color: preferredCurrency === currency ? '#10b981' : 'rgba(255, 255, 255, 0.7)',
                        fontSize: 13,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        textAlign: 'left'
                      }}
                    >
                      {currency}
                      {preferredCurrency === currency && (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Manage Accounts Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 00-3-3.87"/>
                <path d="M16 3.13a4 4 0 010 7.75"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('accounts', lang)}</span>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16
            }}>
              <button
                onClick={() => setView("manage-wallets")}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 12,
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.6)" strokeWidth="2">
                      <rect x="2" y="5" width="20" height="14" rx="2"/>
                      <path d="M2 10h20"/>
                    </svg>
                  </div>
                  <span>{t('manageAccounts', lang)}</span>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                  <polyline points="9 18 15 12 9 6"/>
                </svg>
              </button>
            </div>
          </div>

          {/* Address Book Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16
            }}>
              <button
                onClick={() => { setAddressBookReturnView("settings"); setView("address-book"); }}
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 12,
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.6)" strokeWidth="2">
                      <path d="M4 19.5A2.5 2.5 0 016.5 17H20"/>
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>
                      <circle cx="12" cy="10" r="2"/>
                      <path d="M12 12c-2 0-3.5 1-3.5 2.5"/>
                    </svg>
                  </div>
                  <span>{t('addressBook', lang)}</span>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                  <polyline points="9 18 15 12 9 6"/>
                </svg>
              </button>
            </div>
          </div>

          {/* Change Password Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                <path d="M7 11V7a5 5 0 0110 0v4"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('security', lang)}</span>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16
            }}>
              {!showChangePassword ? (
                <button
                  onClick={() => {
                    setShowChangePassword(true)
                    setCurrentPassword("")
                    setNewPassword("")
                    setConfirmNewPassword("")
                    setChangePasswordError("")
                    setChangePasswordSuccess(false)
                  }}
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    transition: 'all 0.2s'
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
                  </svg>
                  {t('changePassword', lang)}
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255, 255, 255, 0.9)' }}>{t('changePassword', lang)}</span>
                    <button
                      onClick={() => {
                        setShowChangePassword(false)
                        setChangePasswordError("")
                        setChangePasswordSuccess(false)
                        setCurrentPasswordVerified(false)
                        setShowCurrentPassword(false)
                        setShowNewPassword(false)
                        setShowConfirmPassword(false)
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'rgba(255, 255, 255, 0.5)',
                        cursor: 'pointer',
                        padding: 4
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="18" y1="6" x2="6" y2="18"/>
                        <line x1="6" y1="6" x2="18" y2="18"/>
                      </svg>
                    </button>
                  </div>

                  {changePasswordSuccess ? (
                    <div style={{
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.2)',
                      borderRadius: 10,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8
                    }}>
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                        <path d="M22 11.08V12a10 10 0 11-5.93-9.14"/>
                        <polyline points="22 4 12 14.01 9 11.01"/>
                      </svg>
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#10b981' }}>Password Changed!</span>
                      <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', textAlign: 'center' }}>
                        Your password has been updated successfully.
                      </span>
                    </div>
                  ) : (
                    <>
                      {/* Current Password */}
                      <div style={{ 
                        position: 'relative',
                        animation: currentPasswordShake ? 'shake 0.5s ease-in-out' : 'none'
                      }}>
                        <input
                          type={showCurrentPassword ? "text" : "password"}
                          placeholder="Current Password"
                          value={currentPassword}
                          onChange={(e) => {
                            setCurrentPassword(e.target.value)
                            setChangePasswordError("")
                            setCurrentPasswordVerified(false)
                          }}
                          onBlur={async () => {
                            if (currentPassword.length >= 6) {
                              setVerifyingCurrentPassword(true)
                              try {
                                const response = await chrome.runtime.sendMessage({
                                  type: "VERIFY_PASSWORD",
                                  password: currentPassword
                                })
                                if (response.success) {
                                  setCurrentPasswordVerified(true)
                                } else {
                                  setCurrentPasswordShake(true)
                                  setCurrentPassword("")
                                  setTimeout(() => setCurrentPasswordShake(false), 500)
                                }
                              } catch {
                                setCurrentPasswordShake(true)
                                setCurrentPassword("")
                                setTimeout(() => setCurrentPasswordShake(false), 500)
                              } finally {
                                setVerifyingCurrentPassword(false)
                              }
                            }
                          }}
                          style={{
                            width: '100%',
                            padding: '12px 40px 12px 12px',
                            background: 'rgba(0, 0, 0, 0.3)',
                            border: currentPasswordVerified 
                              ? '1px solid rgba(16, 185, 129, 0.5)' 
                              : '1px solid rgba(255, 255, 255, 0.1)',
                            borderRadius: 8,
                            color: '#fff',
                            fontSize: 13,
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                        {/* Eye toggle & verification icons */}
                        <div style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          {verifyingCurrentPassword ? (
                            <div style={{
                              width: 16,
                              height: 16,
                              border: '2px solid rgba(255, 255, 255, 0.2)',
                              borderTopColor: 'rgba(255, 255, 255, 0.6)',
                              borderRadius: '50%',
                              animation: 'spin 1s linear infinite'
                            }} />
                          ) : currentPasswordVerified ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5">
                              <polyline points="20 6 9 17 4 12"/>
                            </svg>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center' }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="2">
                              {showCurrentPassword ? (
                                <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>
                              ) : (
                                <><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></>
                              )}
                            </svg>
                          </button>
                        </div>
                      </div>

                      {/* New Password */}
                      <div style={{ position: 'relative' }}>
                        <input
                          type={showNewPassword ? "text" : "password"}
                          placeholder="New Password (min 6 characters)"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value)
                            setChangePasswordError("")
                          }}
                          style={{
                            width: '100%',
                            padding: '12px 40px 12px 12px',
                            background: 'rgba(0, 0, 0, 0.3)',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            borderRadius: 8,
                            color: '#fff',
                            fontSize: 13,
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center' }}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="2">
                            {showNewPassword ? (
                              <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>
                            ) : (
                              <><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></>
                            )}
                          </svg>
                        </button>
                      </div>
                      {/* Confirm New Password */}
                      <div style={{ position: 'relative' }}>
                        <input
                          type={showConfirmPassword ? "text" : "password"}
                          placeholder="Confirm New Password"
                          value={confirmNewPassword}
                          onChange={(e) => {
                            setConfirmNewPassword(e.target.value)
                            setChangePasswordError("")
                          }}
                          style={{
                            width: '100%',
                            padding: '12px 40px 12px 12px',
                            background: 'rgba(0, 0, 0, 0.3)',
                            border: confirmNewPassword && newPassword !== confirmNewPassword 
                              ? '1px solid rgba(239, 68, 68, 0.5)' 
                              : confirmNewPassword && newPassword === confirmNewPassword 
                                ? '1px solid rgba(16, 185, 129, 0.5)'
                                : '1px solid rgba(255, 255, 255, 0.1)',
                            borderRadius: 8,
                            color: '#fff',
                            fontSize: 13,
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                        <div style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          {confirmNewPassword && newPassword === confirmNewPassword && (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5">
                              <polyline points="20 6 9 17 4 12"/>
                            </svg>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center' }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="2">
                              {showConfirmPassword ? (
                                <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>
                              ) : (
                                <><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></>
                              )}
                            </svg>
                          </button>
                        </div>
                      </div>

                      {changePasswordError && (
                        <div style={{
                          background: 'rgba(239, 68, 68, 0.1)',
                          border: '1px solid rgba(239, 68, 68, 0.2)',
                          borderRadius: 8,
                          padding: '10px 12px',
                          fontSize: 12,
                          color: '#ef4444'
                        }}>
                          {changePasswordError}
                        </div>
                      )}

                      <button
                        onClick={async () => {
                          if (!currentPassword) {
                            setChangePasswordError("Please enter your current password")
                            return
                          }
                          if (!newPassword || newPassword.length < 6) {
                            setChangePasswordError("New password must be at least 6 characters")
                            return
                          }
                          if (newPassword !== confirmNewPassword) {
                            setChangePasswordError("New passwords do not match")
                            return
                          }
                          if (currentPassword === newPassword) {
                            setChangePasswordError("New password must be different from current password")
                            return
                          }

                          setIsChangingPassword(true)
                          setChangePasswordError("")

                          try {
                            const response = await chrome.runtime.sendMessage({
                              type: "CHANGE_PASSWORD",
                              publicKey: wallet?.publicKey.toBase58(),
                              oldPassword: currentPassword,
                              newPassword: newPassword
                            })

                            if (response.success) {
                              setChangePasswordSuccess(true)
                              setCurrentPassword("")
                              setNewPassword("")
                              setConfirmNewPassword("")
                              // Auto-close after success
                              setTimeout(() => {
                                setShowChangePassword(false)
                                setChangePasswordSuccess(false)
                              }, 2500)
                            } else {
                              setChangePasswordError(response.error || "Failed to change password")
                            }
                          } catch (error: any) {
                            setChangePasswordError(error.message || "An error occurred")
                          } finally {
                            setIsChangingPassword(false)
                          }
                        }}
                        disabled={isChangingPassword || !currentPassword || !newPassword || !confirmNewPassword}
                        style={{
                          width: '100%',
                          padding: '12px',
                          background: isChangingPassword || !currentPassword || !newPassword || !confirmNewPassword 
                            ? 'rgba(255, 255, 255, 0.05)' 
                            : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                          border: 'none',
                          borderRadius: 10,
                          color: isChangingPassword || !currentPassword || !newPassword || !confirmNewPassword 
                            ? 'rgba(255, 255, 255, 0.3)' 
                            : '#fff',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: isChangingPassword || !currentPassword || !newPassword || !confirmNewPassword 
                            ? 'not-allowed' 
                            : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          transition: 'all 0.2s'
                        }}
                      >
                        {isChangingPassword ? (
                          <>
                            <div style={{
                              width: 14,
                              height: 14,
                              border: '2px solid rgba(255, 255, 255, 0.3)',
                              borderTopColor: '#fff',
                              borderRadius: '50%',
                              animation: 'spin 1s linear infinite'
                            }} />
                            Updating...
                          </>
                        ) : (
                          'Update Password'
                        )}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Security Section */}
          <div style={{
            marginBottom: 24
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('security', lang)}</span>
            </div>

            {/* Private Key Card */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16,
              marginBottom: 12
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.6)" strokeWidth="2">
                    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
                  </svg>
                  <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255, 255, 255, 0.9)' }}>{t('privateKey', lang)}</span>
                </div>
                <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.4)', fontWeight: 500 }}>BASE58</span>
              </div>

              {showPrivateKey ? (
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 12,
                  wordBreak: 'break-all',
                  fontSize: 11,
                  color: 'rgba(255, 255, 255, 0.8)',
                  fontFamily: 'monospace',
                  lineHeight: 1.5
                }}>
                  {bs58.encode(wallet!.secretKey)}
                </div>
              ) : (
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 12,
                  position: 'relative',
                  overflow: 'hidden'
                }}>
                  <SecretParticles height={35} />
                  <div style={{ 
                    fontSize: 11, 
                    color: 'rgba(255, 255, 255, 0.15)',
                    filter: 'blur(4px)',
                    fontFamily: 'monospace',
                    userSelect: 'none',
                    position: 'relative',
                    zIndex: 0
                  }}>
                    5Maik9GdeRKNUfZFFxYfJhzXdY7J...
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button 
                  style={{
                    flex: 1,
                    padding: '10px 16px',
                    background: showPrivateKey ? 'rgba(255, 255, 255, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onClick={() => {
                    if (showPrivateKey) {
                      setShowPrivateKey(false)
                    } else {
                      setConfirmPassword("")
                      setConfirmPasswordError("")
                      setConfirmModal({
                        show: true,
                        title: t('revealPrivateKey', lang),
                        message: t('enterPasswordRevealKey', lang),
                        confirmText: t('reveal', lang),
                        danger: false,
                        requirePassword: true,
                        onConfirm: async (password?: string) => {
                          if (!password) {
                            setConfirmPasswordError(t('passwordRequired', lang))
                            return
                          }
                          try {
                            const response = await chrome.runtime.sendMessage({
                              type: "VERIFY_SERVER_PASSWORD",
                              password: password,
                              publicKey: editingWallet.publicKey
                            })
                            if (response.success) {
                              setShowPrivateKey(true)
                              setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            } else {
                              setConfirmPasswordError(t('incorrectPassword', lang))
                            }
                          } catch (error) {
                            setConfirmPasswordError(t('incorrectPassword', lang))
                          }
                        }
                      })
                    }
                  }}
                >
                  {showPrivateKey ? t('hideKey', lang) : t('revealKey', lang)}
                </button>
                {showPrivateKey && (
                  <button 
                    style={{
                      padding: '10px 16px',
                      background: copiedKey ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.1)',
                      border: copiedKey ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 10,
                      color: copiedKey ? '#10b981' : '#fff',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                    onClick={() => copyToClipboard(bs58.encode(wallet!.secretKey), 'key')}
                  >
                    {copiedKey ? (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                        {t('copied', lang)}
                      </>
                    ) : (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                          <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                        </svg>
                        {t('copy', lang)}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Seed Phrase Card */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                    <path d="M7 11V7a5 5 0 0110 0v4"/>
                  </svg>
                  <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255, 255, 255, 0.9)' }}>{t('recoveryPhrase', lang)}</span>
                </div>
                <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.3)', fontWeight: 500 }}>12 {t('words', lang).toUpperCase()}</span>
              </div>

              {showSeedPhrase && seedPhrase ? (
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 12,
                  padding: 12,
                  marginBottom: 12
                }}>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 8
                  }}>
                    {seedPhrase.split(' ').map((word, i) => (
                      <div key={i} style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 8px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        borderRadius: 6,
                        fontSize: 11
                      }}>
                        <span style={{ color: 'rgba(255, 255, 255, 0.3)', fontWeight: 500, minWidth: 16 }}>{i + 1}.</span>
                        <span style={{ color: 'rgba(255, 255, 255, 0.9)' }}>{word}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 12,
                  textAlign: 'center',
                  position: 'relative',
                  overflow: 'hidden'
                }}>
                  <SecretParticles height={45} />
                  <div style={{ 
                    fontSize: 12, 
                    color: 'rgba(255, 255, 255, 0.15)',
                    filter: 'blur(4px)',
                    userSelect: 'none',
                    position: 'relative',
                    zIndex: 0
                  }}>
                    word word word word word word word word word word word word
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button 
                  style={{
                    flex: 1,
                    padding: '10px 16px',
                    background: showSeedPhrase ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.1)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onClick={() => {
                    if (showSeedPhrase) {
                      setShowSeedPhrase(false)
                      setSeedPhrase("")
                    } else {
                      setConfirmPassword("")
                      setConfirmPasswordError("")
                      setConfirmModal({
                        show: true,
                        title: t('revealRecoveryPhrase', lang),
                        message: t('enterPasswordRevealPhrase', lang),
                        confirmText: t('reveal', lang),
                        danger: false,
                        requirePassword: true,
                        onConfirm: async (password?: string) => {
                          if (!password) {
                            setConfirmPasswordError(t('passwordRequired', lang))
                            return
                          }
                          try {
                            const response = await chrome.runtime.sendMessage({ type: 'VERIFY_SERVER_PASSWORD', password, publicKey: editingWallet.publicKey })
                            if (response && response.success) {
                              fetchSeedPhrase()
                              setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                              setConfirmPassword("")
                              setConfirmPasswordError("")
                            } else {
                              setConfirmPasswordError(t('incorrectPassword', lang))
                            }
                          } catch (e) {
                            setConfirmPasswordError(t('incorrectPassword', lang))
                          }
                        }
                      })
                    }
                  }}
                >
                  {showSeedPhrase ? t('hidePhrase', lang) : t('revealPhrase', lang)}
                </button>
                {showSeedPhrase && seedPhrase && (
                  <button 
                    style={{
                      padding: '10px 16px',
                      background: copiedSeed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.1)',
                      border: copiedSeed ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 10,
                      color: copiedSeed ? '#10b981' : '#fff',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                    onClick={() => copyToClipboard(seedPhrase, 'seed')}
                  >
                    {copiedSeed ? (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                        {t('copied', lang)}
                      </>
                    ) : (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                          <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                        </svg>
                        {t('copy', lang)}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Voice Unlock Card */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16,
              marginTop: 12
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: showVoiceSetup ? 16 : 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: voiceUnlockEnabled ? 'rgba(34, 197, 94, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={voiceUnlockEnabled ? '#22c55e' : 'rgba(255, 255, 255, 0.5)'} strokeWidth="2">
                      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                      <line x1="12" y1="19" x2="12" y2="23"/>
                      <line x1="8" y1="23" x2="16" y2="23"/>
                    </svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>Voice Unlock</div>
                    <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.4)' }}>
                      {voiceUnlockEnabled ? 'Enabled' : 'Unlock wallet with your voice'}
                    </div>
                  </div>
                </div>
                
                {!showVoiceSetup && (
                  <button
                    onClick={async () => {
                      if (voiceUnlockEnabled) {
                        // Disable voice unlock
                        setConfirmPassword("")
                        setConfirmPasswordError("")
                        setConfirmModal({
                          show: true,
                          title: 'Disable Voice Unlock',
                          message: 'Enter your password to disable voice unlock.',
                          confirmText: 'Disable',
                          danger: true,
                          requirePassword: true,
                          onConfirm: async (password?: string) => {
                            if (!password) {
                              setConfirmPasswordError('Password required')
                              return
                            }
                            try {
                              await disableVoiceAuth(wallet?.publicKey.toBase58() || '', password)
                              setVoiceUnlockEnabled(false)
                              setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                              setStatus('Voice unlock disabled')
                            } catch (e: any) {
                              setConfirmPasswordError(e.message || 'Failed to disable')
                            }
                          }
                        })
                      } else {
                        // Must have password set before enabling voice unlock
                        setConfirmPassword("")
                        setConfirmPasswordError("")
                        setConfirmModal({
                          show: true,
                          title: 'Enable Voice Unlock',
                          message: 'Enter your password to set up voice unlock. You can always use your password as a backup if voice unlock fails.',
                          confirmText: 'Continue',
                          danger: false,
                          requirePassword: true,
                          onConfirm: async (password?: string) => {
                            if (!password) {
                              setConfirmPasswordError('Password required')
                              return
                            }
                            // Verify password first
                            const result = await chrome.runtime.sendMessage({ type: 'VERIFY_PASSWORD', password })
                            if (!result.success) {
                              setConfirmPasswordError('Incorrect password')
                              return
                            }
                            setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            
                            // Now check microphone
                            const hasMic = await checkMicrophonePermission()
                            if (!hasMic) {
                              const granted = await requestMicrophonePermission()
                              if (!granted) {
                                setStatus('Microphone access required for voice unlock')
                                return
                              }
                            }
                            setShowVoiceSetup(true)
                            setVoiceSetupStep(0)
                            setVoiceSamplesCollected([false, false, false])
                            setVoiceSetupError('')
                            setVoiceSetupStatus('')
                          }
                        })
                      }
                    }}
                    style={{
                      padding: '8px 14px',
                      background: voiceUnlockEnabled ? 'rgba(239, 68, 68, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                      border: voiceUnlockEnabled ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 10,
                      color: voiceUnlockEnabled ? '#ef4444' : 'rgba(255, 255, 255, 0.7)',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer'
                    }}
                  >
                    {voiceUnlockEnabled ? 'Disable' : 'Set Up'}
                  </button>
                )}
              </div>

              {/* Voice Setup UI */}
              {showVoiceSetup && (
                <div style={{ marginTop: 8 }}>
                  {/* Progress */}
                  <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        style={{
                          flex: 1,
                          height: 4,
                          borderRadius: 2,
                          background: voiceSamplesCollected[i] 
                            ? '#22c55e' 
                            : i === voiceSetupStep 
                              ? 'rgba(34, 197, 94, 0.4)' 
                              : 'rgba(255, 255, 255, 0.1)'
                        }}
                      />
                    ))}
                  </div>

                  <div style={{ textAlign: 'center', marginBottom: 16 }}>
                    <div style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.6)', marginBottom: 8 }}>
                      Sample {voiceSetupStep + 1} of 3
                    </div>
                    <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                      Say: <strong style={{ color: '#fff' }}>"{VOICE_SETUP_CONFIG.passphrase}"</strong>
                    </div>
                  </div>

                  {/* Waveform Visualizer */}
                  {isRecordingVoice && (
                    <div style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      gap: 3,
                      height: 60,
                      marginBottom: 16,
                      padding: '0 20px'
                    }}>
                      {voiceWaveformBars.map((height, i) => (
                        <div
                          key={i}
                          style={{
                            width: 4,
                            borderRadius: 2,
                            background: 'linear-gradient(to top, #22c55e, #4ade80)',
                            height: `${height * 100}%`,
                            minHeight: 8,
                            transition: 'height 0.1s ease',
                            animation: `waveform-bar ${0.3 + (i % 4) * 0.1}s ease-in-out infinite alternate`,
                            animationDelay: `${i * 0.05}s`
                          }}
                        />
                      ))}
                    </div>
                  )}
                  
                  <style>{`
                    @keyframes waveform-bar {
                      0% { transform: scaleY(0.3); opacity: 0.6; }
                      100% { transform: scaleY(1); opacity: 1; }
                    }
                  `}</style>

                  {/* Record Button */}
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                    <button
                      onClick={async () => {
                        if (isRecordingVoice) return
                        
                        setIsRecordingVoice(true)
                        setVoiceSetupError('')
                        setVoiceSetupStatus('Listening...')
                        
                        try {
                          const result = await enrollVoiceSample(voiceSetupStep)
                          
                          if (result.success) {
                            if (result.isPassphraseMatch) {
                              // Sample accepted
                              const newSamples = [...voiceSamplesCollected]
                              newSamples[voiceSetupStep] = true
                              setVoiceSamplesCollected(newSamples)
                              setVoiceSetupStatus('Sample recorded!')
                              
                              // Move to next step or complete
                              if (voiceSetupStep < 2) {
                                setTimeout(() => {
                                  setVoiceSetupStep(voiceSetupStep + 1)
                                  setVoiceSetupStatus('')
                                }, 1000)
                              } else {
                                // All samples collected - complete enrollment
                                setVoiceSetupStatus('Finalizing voice profile...')
                                const enrollResult = await completeVoiceEnrollment(wallet?.publicKey.toBase58() || '')
                                
                                if (enrollResult.success && enrollResult.fingerprint) {
                                  // Save fingerprint to server
                                  await enrollVoiceFingerprint(wallet?.publicKey.toBase58() || '', enrollResult.fingerprint)
                                  setVoiceUnlockEnabled(true)
                                  setShowVoiceSetup(false)
                                  setStatus('Voice unlock enabled!')
                                } else {
                                  setVoiceSetupError(enrollResult.error || 'Failed to create voice profile')
                                }
                              }
                            } else {
                              setVoiceSetupError('Please say the exact phrase clearly')
                              setVoiceSetupStatus('')
                            }
                          } else {
                            setVoiceSetupError(result.error || 'Recording failed')
                            setVoiceSetupStatus('')
                          }
                        } catch (e: any) {
                          setVoiceSetupError(e.message || 'Recording failed')
                          setVoiceSetupStatus('')
                        } finally {
                          setIsRecordingVoice(false)
                        }
                      }}
                      disabled={isRecordingVoice}
                      style={{
                        width: 80,
                        height: 80,
                        borderRadius: '50%',
                        background: isRecordingVoice 
                          ? 'linear-gradient(135deg, rgba(34, 197, 94, 0.3), rgba(34, 197, 94, 0.1))' 
                          : 'rgba(255, 255, 255, 0.05)',
                        border: isRecordingVoice 
                          ? '2px solid rgba(34, 197, 94, 0.5)' 
                          : '2px solid rgba(255, 255, 255, 0.1)',
                        cursor: isRecordingVoice ? 'default' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.3s ease'
                      }}
                    >
                      <svg 
                        width="32" 
                        height="32" 
                        viewBox="0 0 24 24" 
                        fill="none" 
                        stroke={isRecordingVoice ? '#22c55e' : 'rgba(255, 255, 255, 0.5)'} 
                        strokeWidth="2"
                      >
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                        <line x1="12" y1="19" x2="12" y2="23"/>
                        <line x1="8" y1="23" x2="16" y2="23"/>
                      </svg>
                    </button>
                  </div>

                  {voiceSetupStatus && (
                    <div style={{ textAlign: 'center', fontSize: 12, color: '#22c55e', marginBottom: 8 }}>
                      {voiceSetupStatus}
                    </div>
                  )}

                  {voiceSetupError && (
                    <div style={{ textAlign: 'center', fontSize: 12, color: '#ef4444', marginBottom: 8 }}>
                      {voiceSetupError}
                    </div>
                  )}

                  <button
                    onClick={() => {
                      setShowVoiceSetup(false)
                      setVoiceSetupStep(0)
                      setVoiceSamplesCollected([false, false, false])
                    }}
                    style={{
                      width: '100%',
                      padding: '10px',
                      background: 'transparent',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 10,
                      color: 'rgba(255, 255, 255, 0.5)',
                      fontSize: 12,
                      cursor: 'pointer'
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Network Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="2" y1="12" x2="22" y2="12"/>
                <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('network', lang)}</span>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <img 
                    src="https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png"
                    style={{ width: 24, height: 24, borderRadius: 6 }}
                    alt="SOL"
                  />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>{t('solanaMainnet', lang)}</div>
                  <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)' }}>mainnet-beta.solana.com</div>
                </div>
              </div>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}>
                <div style={{ width: 6, height: 6, borderRadius: 3, background: '#10b981' }}></div>
                <span style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.5)', fontWeight: 500 }}>{t('connected', lang)}</span>
              </div>
            </div>
          </div>

          {/* GeoArgus Vault Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2">
                <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/>
                <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
                <line x1="12" y1="22.08" x2="12" y2="12"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(255, 255, 255, 0.5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('geoArgusVault', lang)}</span>
            </div>

            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                      <path d="M7 11V7a5 5 0 0110 0v4"/>
                    </svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>
                      {multisigPda ? t('vaultActive', lang) : t('notConfigured', lang)}
                    </div>
                    {multisigPda && (
                      <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', fontFamily: 'monospace' }}>
                        {multisigPda.slice(0, 8)}...{multisigPda.slice(-6)}
                      </div>
                    )}
                  </div>
                </div>
                <span style={{
                  fontSize: 11,
                  color: 'rgba(255, 255, 255, 0.4)',
                  fontWeight: 500
                }}>
                  {multisigPda ? t('active', lang) : t('vaultInactive', lang)}
                </span>
              </div>
            </div>
          </div>

          {/* Danger Zone */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              padding: 16
            }}>
              <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)', marginBottom: 12, lineHeight: 1.5 }}>
                {t('backupWarning', lang)}
              </div>
              <button 
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  background: 'transparent',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: 10,
                  color: '#ef4444',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}
                onClick={() => {
                  setConfirmModal({
                    show: true,
                    title: t('deleteAllData', lang),
                    message: t('deleteWarning', lang),
                    confirmText: t('deleteEverything', lang),
                    danger: true,
                    onConfirm: () => {
                      setStoredSecret("")
                      setMultisigPda("")
                      setVaultPda("")
                      window.location.reload()
                    }
                  })
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                  <line x1="10" y1="11" x2="10" y2="17"/>
                  <line x1="14" y1="11" x2="14" y2="17"/>
                </svg>
                {t('resetWallet', lang)} ({t('deleteAllData', lang)})
              </button>
            </div>
          </div>

          {/* Dev Test Section */}
          <div style={{ marginBottom: 24 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 12
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(251, 191, 36, 0.6)" strokeWidth="2">
                <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>
              </svg>
              <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(251, 191, 36, 0.6)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Dev Tools</span>
            </div>

            <div style={{
              background: 'rgba(251, 191, 36, 0.05)',
              border: '1px solid rgba(251, 191, 36, 0.2)',
              borderRadius: 16,
              padding: 16
            }}>
              <div style={{ fontSize: 11, color: 'rgba(251, 191, 36, 0.7)', marginBottom: 12 }}>
                Test UI flows without creating actual vaults
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button 
                  style={{
                    flex: 1,
                    minWidth: 90,
                    padding: '10px 12px',
                    background: 'rgba(251, 191, 36, 0.1)',
                    border: '1px solid rgba(251, 191, 36, 0.3)',
                    borderRadius: 10,
                    color: '#fbbf24',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={testVaultRules}
                >
                  Test Rules
                </button>
                <button 
                  style={{
                    flex: 1,
                    minWidth: 90,
                    padding: '10px 12px',
                    background: 'rgba(251, 191, 36, 0.1)',
                    border: '1px solid rgba(251, 191, 36, 0.3)',
                    borderRadius: 10,
                    color: '#fbbf24',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={testGlobeLoading}
                >
                  Test Globe
                </button>
                <button 
                  style={{
                    flex: 1,
                    minWidth: 90,
                    padding: '10px 12px',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    borderRadius: 10,
                    color: '#10b981',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    // Test the Transaction Verification Modal (2 layers)
                    setTxVerificationModal({
                      show: true,
                      enabledLayers: { geo: true, usb: true, wifi: false, bluetooth: false },
                      completedLayers: { geo: false, usb: false, wifi: false, bluetooth: false },
                      currentLayer: 'geo',
                      error: null
                    })
                    // Simulate progress through layers
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, geo: true },
                        currentLayer: 'usb'
                      }))
                    }, 2000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, usb: true },
                        currentLayer: 'proposal'
                      }))
                    }, 4000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'approval'
                      }))
                    }, 5500)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'execute'
                      }))
                    }, 7000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'done'
                      }))
                    }, 8500)
                  }}
                >
                  Test TX Flow
                </button>
              </div>
              {/* Second row of test buttons */}
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button 
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    background: 'rgba(139, 92, 246, 0.1)',
                    border: '1px solid rgba(139, 92, 246, 0.3)',
                    borderRadius: 10,
                    color: '#8b5cf6',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    // Test with ALL 4 layers enabled
                    setTxVerificationModal({
                      show: true,
                      enabledLayers: { geo: true, usb: true, wifi: true, bluetooth: true },
                      completedLayers: { geo: false, usb: false, wifi: false, bluetooth: false },
                      currentLayer: 'geo',
                      error: null
                    })
                    // Simulate progress through all 4 layers
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, geo: true },
                        currentLayer: 'usb'
                      }))
                    }, 1500)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, usb: true },
                        currentLayer: 'wifi'
                      }))
                    }, 3000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, wifi: true },
                        currentLayer: 'bluetooth'
                      }))
                    }, 4500)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, bluetooth: true },
                        currentLayer: 'proposal'
                      }))
                    }, 6000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'approval'
                      }))
                    }, 7000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'execute'
                      }))
                    }, 8000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'done'
                      }))
                    }, 9000)
                  }}
                >
                  Test 4 Layers
                </button>
                <button 
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    borderRadius: 10,
                    color: '#3b82f6',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    // Test with ONLY geo (minimum case)
                    setTxVerificationModal({
                      show: true,
                      enabledLayers: { geo: true, usb: false, wifi: false, bluetooth: false },
                      completedLayers: { geo: false, usb: false, wifi: false, bluetooth: false },
                      currentLayer: 'geo',
                      error: null
                    })
                    // Simulate progress
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        completedLayers: { ...prev.completedLayers, geo: true },
                        currentLayer: 'proposal'
                      }))
                    }, 2000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'approval'
                      }))
                    }, 3500)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'execute'
                      }))
                    }, 5000)
                    setTimeout(() => {
                      setTxVerificationModal(prev => ({
                        ...prev,
                        currentLayer: 'done'
                      }))
                    }, 6500)
                  }}
                >
                  Test Geo Only
                </button>
              </div>
            </div>
          </div>

          {/* About */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 16,
            padding: 20,
            textAlign: 'center'
          }}>
            <div style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: 'rgba(255, 255, 255, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 12px auto'
            }}>
              <img 
                src={chrome.runtime.getURL("assets/arguslogo.png")}
                style={{ width: 28, height: 28, borderRadius: 6 }}
                alt="ARGUS-1"
              />
            </div>
            <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 4 }}>ARGUS-1</div>
            <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)' }}>Version 1.2.3 • Squads V4</div>
          </div>
        </div>

        {/* Link Seed Phrase Modal */}
        {showLinkSeedModal && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 20
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #1a1a1a 0%, #0d0d0d 100%)',
              borderRadius: 20,
              padding: 24,
              width: '100%',
              maxWidth: 340,
              border: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#fff' }}>Link Recovery Phrase</h3>
                <button
                  onClick={() => {
                    setShowLinkSeedModal(false)
                    setLinkSeedInput("")
                    setLinkSeedPassword("")
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'rgba(255, 255, 255, 0.5)',
                    fontSize: 20,
                    cursor: 'pointer'
                  }}
                >
                  ×
                </button>
              </div>

              <div style={{
                background: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.2)',
                borderRadius: 12,
                padding: 12,
                marginBottom: 20,
                fontSize: 12,
                color: '#f59e0b',
                lineHeight: 1.5
              }}>
                <strong>⚠️ Important:</strong> Your wallet was created before seed phrase storage was implemented. Enter your backed-up 12-word recovery phrase to enable wallet derivation features.
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.6)', marginBottom: 8, display: 'block' }}>
                  Recovery Phrase (12 words)
                </label>
                <textarea
                  value={linkSeedInput}
                  onChange={(e) => setLinkSeedInput(e.target.value)}
                  placeholder="Enter your 12-word recovery phrase..."
                  style={{
                    width: '100%',
                    padding: 12,
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    color: '#fff',
                    fontSize: 13,
                    resize: 'none',
                    height: 80,
                    fontFamily: 'monospace'
                  }}
                />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.6)', marginBottom: 8, display: 'block' }}>
                  Wallet Password
                </label>
                <input
                  type="password"
                  value={linkSeedPassword}
                  onChange={(e) => setLinkSeedPassword(e.target.value)}
                  placeholder="Enter your wallet password"
                  style={{
                    width: '100%',
                    padding: 12,
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    color: '#fff',
                    fontSize: 13
                  }}
                />
              </div>

              <button
                onClick={handleLinkSeedPhrase}
                disabled={isLinkingSeed || !linkSeedInput.trim() || !linkSeedPassword}
                style={{
                  width: '100%',
                  padding: '14px 20px',
                  background: isLinkingSeed || !linkSeedInput.trim() || !linkSeedPassword
                    ? 'rgba(255, 255, 255, 0.1)'
                    : 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)',
                  border: 'none',
                  borderRadius: 12,
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: isLinkingSeed || !linkSeedInput.trim() || !linkSeedPassword ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                {isLinkingSeed ? "Linking..." : "Link Seed Phrase"}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  // Manage Wallets View
  if (view === "manage-wallets") {
    return (
      <div style={styles.container}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <button 
            onClick={() => setView("main")}
            style={{ 
              background: 'none', 
              border: 'none', 
              color: 'rgba(255, 255, 255, 0.7)', 
              cursor: 'pointer', 
              fontSize: 18,
              padding: 4
            }}
          >
            ×
          </button>
          <h3 style={{ 
            margin: 0, 
            fontSize: 16, 
            fontWeight: 600,
            color: '#fff'
          }}>Manage Accounts</h3>
          <button 
            onClick={() => {
              setShowAddWalletModal(true)
            }}
            style={{ 
              background: 'none', 
              border: 'none', 
              color: 'rgba(255, 255, 255, 0.7)', 
              cursor: 'pointer', 
              fontSize: 20,
              padding: 4
            }}
          >
            +
          </button>
        </div>

        {/* Wallet List */}
        <div style={{ padding: '12px 16px', flex: 1, overflowY: 'auto' }}>
          {walletAccounts.map((account, index) => (
            <button
              key={account.publicKey}
              onClick={() => {
                setEditingWallet(account)
                setEditWalletName(account.name)
                setShowEditPrivateKey(false)
                setShowSeedPhrase(false)
                setSeedPhrase("")
                setIsEditingName(false)
                setView("edit-wallet")
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 12,
                marginBottom: 8,
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  overflow: 'hidden',
                  border: index === activeAccountIndex 
                    ? '2px solid #10b981'
                    : '2px solid transparent',
                  boxSizing: 'content-box',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}>
                  <PlanetAvatar seed={account.publicKey} size={40} />
                  {account.isWatchOnly && (
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(0, 0, 0, 0.35)',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>{account.name}</div>
                  <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                    {account.publicKey.slice(0, 4)}...{account.publicKey.slice(-4)}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {index === activeAccountIndex && (
                  <div style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    background: '#10b981'
                  }} />
                )}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                  <circle cx="12" cy="12" r="1"/>
                  <circle cx="12" cy="5" r="1"/>
                  <circle cx="12" cy="19" r="1"/>
                </svg>
              </div>
            </button>
          ))}
        </div>

        {/* Add Account Button */}
        <div style={{ padding: '16px' }}>
          <button
            onClick={() => setShowAddWalletModal(true)}
            style={{
              width: '100%',
              padding: '16px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 12,
              color: '#fff',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            Add Account
          </button>
        </div>

        {/* Add Wallet Modal - for manage-wallets view */}
        {showAddWalletModal && (
          <>
            {/* Modal Backdrop */}
            <div 
              onClick={closeAddWalletModal}
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0, 0, 0, 0.8)',
                backdropFilter: 'blur(8px)',
                zIndex: 2000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {/* Modal Content */}
              <div 
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: 320,
                  background: '#131318',
                  borderRadius: 16,
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  overflow: 'hidden',
                  boxShadow: '0 8px 32px rgba(0, 0, 0, 0.9)'
                }}
              >
                {/* Modal Header */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '20px 20px 16px 20px',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {addWalletView !== 'menu' && (
                      <button
                        onClick={() => {
                          setAddWalletView('menu')
                          setImportInput('')
                          setNewWalletName('')
                          setStatus('')
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'rgba(255, 255, 255, 0.5)',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center'
                        }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M15 18l-6-6 6-6" />
                        </svg>
                      </button>
                    )}
                    <span style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>
                      {addWalletView === 'menu' && t('addWallet', lang)}
                      {addWalletView === 'import-pk' && t('importPrivateKey', lang)}
                      {addWalletView === 'import-seed' && t('importSeedPhrase', lang)}
                      {addWalletView === 'create' && t('createNewWallet', lang)}
                      {addWalletView === 'track' && t('trackWallet', lang)}
                    </span>
                  </div>
                  <button
                    onClick={closeAddWalletModal}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'rgba(255, 255, 255, 0.5)',
                      cursor: 'pointer',
                      padding: 4
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                {/* Modal Body */}
                <div style={{ padding: '16px 20px 20px 20px' }}>
                  {/* Menu View */}
                  {addWalletView === 'menu' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {/* Import Private Key Option */}
                      <button
                        onClick={() => setAddWalletView('import-pk')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 14,
                          padding: '16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: 14,
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          textAlign: 'left'
                        }}
                      >
                        <div style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: 'rgba(34, 211, 238, 0.1)',
                          border: '1px solid rgba(34, 211, 238, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="2">
                            <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                          </svg>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                            Import Private Key
                          </div>
                          <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                            Add an existing wallet
                          </div>
                        </div>
                      </button>

                      {/* Import Seed Phrase Option */}
                      <button
                        onClick={() => setAddWalletView('import-seed')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 14,
                          padding: '16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: 14,
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          textAlign: 'left'
                        }}
                      >
                        <div style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: 'rgba(168, 85, 247, 0.1)',
                          border: '1px solid rgba(168, 85, 247, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a855f7" strokeWidth="2">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                          </svg>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                            Import Seed Phrase
                          </div>
                          <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                            Recover with 12/24 words
                          </div>
                        </div>
                      </button>

                      {/* Create New Wallet Option */}
                      <button
                        onClick={() => setAddWalletView('create')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 14,
                          padding: '16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: 14,
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          textAlign: 'left'
                        }}
                      >
                        <div style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: 'rgba(16, 185, 129, 0.1)',
                          border: '1px solid rgba(16, 185, 129, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                          </svg>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                            {t('createNewWallet', lang)}
                          </div>
                          <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                            {t('deriveFromSeed', lang)}
                          </div>
                        </div>
                      </button>

                      {/* Track Wallet Option */}
                      <button
                        onClick={() => setAddWalletView('track')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 14,
                          padding: '16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: 14,
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          textAlign: 'left'
                        }}
                      >
                        <div style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: 'rgba(59, 130, 246, 0.1)',
                          border: '1px solid rgba(59, 130, 246, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                            Track Wallet
                          </div>
                          <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                            Watch any address (view only)
                          </div>
                        </div>
                      </button>
                    </div>
                  )}

                  {/* Import Private Key View */}
                  {addWalletView === 'import-pk' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <input
                        type="password"
                        value={importInput}
                        onChange={(e) => setImportInput(e.target.value)}
                        placeholder="Enter private key (Base58)"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          fontFamily: 'monospace',
                          boxSizing: 'border-box'
                        }}
                      />
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder="Wallet name (optional)"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                      <button
                        onClick={importWalletFromPrivateKey}
                        disabled={isAddingWallet || !importInput.trim()}
                        style={{
                          width: '100%',
                          padding: '14px',
                          background: importInput.trim() ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(255, 255, 255, 0.1)',
                          border: 'none',
                          borderRadius: 12,
                          fontSize: 14,
                          fontWeight: 600,
                          color: importInput.trim() ? '#000' : 'rgba(255, 255, 255, 0.3)',
                          cursor: isAddingWallet || !importInput.trim() ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isAddingWallet ? 'Importing...' : 'Import Wallet'}
                      </button>
                    </div>
                  )}

                  {/* Import Seed Phrase View */}
                  {addWalletView === 'import-seed' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <textarea
                        value={importInput}
                        onChange={(e) => setImportInput(e.target.value)}
                        placeholder="Enter seed phrase (12 or 24 words)"
                        rows={3}
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          resize: 'none',
                          fontFamily: 'monospace',
                          boxSizing: 'border-box'
                        }}
                      />
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder="Wallet name (optional)"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                      <button
                        onClick={importWalletFromSeedPhrase}
                        disabled={isAddingWallet || !importInput.trim()}
                        style={{
                          width: '100%',
                          padding: '14px',
                          background: importInput.trim() ? 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)' : 'rgba(255, 255, 255, 0.1)',
                          border: 'none',
                          borderRadius: 12,
                          fontSize: 14,
                          fontWeight: 600,
                          color: importInput.trim() ? '#fff' : 'rgba(255, 255, 255, 0.3)',
                          cursor: isAddingWallet || !importInput.trim() ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isAddingWallet ? 'Importing...' : 'Import Wallet'}
                      </button>
                    </div>
                  )}

                  {/* Create New Wallet View */}
                  {addWalletView === 'create' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div style={{
                        padding: '12px',
                        background: 'rgba(16, 185, 129, 0.08)',
                        border: '1px solid rgba(16, 185, 129, 0.2)',
                        borderRadius: 12,
                        fontSize: 12,
                        color: 'rgba(255, 255, 255, 0.6)',
                        lineHeight: 1.5
                      }}>
                        Creates a new wallet derived from your existing seed phrase.
                      </div>
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder={`Account ${walletAccounts.length + 1}`}
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                      <button
                        onClick={createNewWalletFromSeed}
                        disabled={isAddingWallet}
                        style={{
                          width: '100%',
                          padding: '14px',
                          background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                          border: 'none',
                          borderRadius: 12,
                          fontSize: 14,
                          fontWeight: 600,
                          color: '#000',
                          cursor: isAddingWallet ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isAddingWallet ? 'Creating...' : 'Create Wallet'}
                      </button>
                    </div>
                  )}

                  {/* Track Wallet View */}
                  {addWalletView === 'track' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', lineHeight: 1.5 }}>
                        Track any Solana wallet address. You'll be able to view balance, tokens, and activity, but won't be able to make transactions.
                      </div>
                      <input
                        type="text"
                        value={trackAddressInput}
                        onChange={(e) => setTrackAddressInput(e.target.value)}
                        placeholder="Enter wallet address"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          fontFamily: 'monospace',
                          boxSizing: 'border-box'
                        }}
                      />
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder="Wallet name (e.g. Whale Wallet)"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                      <button
                        onClick={async () => {
                          if (!trackAddressInput.trim()) {
                            setStatus("Please enter a wallet address")
                            return
                          }
                          
                          // Validate the address
                          try {
                            new PublicKey(trackAddressInput.trim())
                          } catch {
                            setStatus("Invalid wallet address")
                            return
                          }
                          
                          // Check if already tracking this address
                          if (walletAccounts.some(acc => acc.publicKey === trackAddressInput.trim())) {
                            setStatus("This wallet is already added")
                            return
                          }
                          
                          setIsAddingWallet(true)
                          
                          const newAccount: WalletAccount = {
                            index: -1, // Watch-only wallets don't have an index
                            name: newWalletName.trim() || `Tracked ${walletAccounts.filter(a => a.isWatchOnly).length + 1}`,
                            publicKey: trackAddressInput.trim(),
                            secretKey: '', // No secret key for watch-only
                            isWatchOnly: true
                          }
                          
                          const updatedAccounts = [...walletAccounts, newAccount]
                          setWalletAccounts(updatedAccounts)
                          setStoredAccounts(updatedAccounts)
                          
                          // Switch to the tracked wallet
                          const newIndex = updatedAccounts.length - 1
                          setActiveAccountIndex(newIndex)
                          setStoredActiveIndex(newIndex)
                          
                          setStatus("Wallet added for tracking!")
                          setTrackAddressInput("")
                          setNewWalletName("")
                          setShowAddWalletModal(false)
                          setAddWalletView("menu")
                          setIsAddingWallet(false)
                        }}
                        disabled={isAddingWallet || !trackAddressInput.trim()}
                        style={{
                          width: '100%',
                          padding: '14px',
                          background: !trackAddressInput.trim() ? 'rgba(59, 130, 246, 0.3)' : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                          border: 'none',
                          borderRadius: 12,
                          fontSize: 14,
                          fontWeight: 600,
                          color: '#fff',
                          cursor: isAddingWallet || !trackAddressInput.trim() ? 'not-allowed' : 'pointer',
                          opacity: !trackAddressInput.trim() ? 0.5 : 1
                        }}
                      >
                        {isAddingWallet ? 'Adding...' : 'Track Wallet'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    )
  }

  // Token Detail View
  if (view === "token-detail" && selectedToken) {
    const formatNumber = (num: number | undefined): string => {
      if (num === undefined || num === null) return '-';
      if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
      if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
      if (num >= 1e3) return `$${(num / 1e3).toFixed(2)}K`;
      return `$${num.toFixed(2)}`;
    };

    const priceChange = tokenDetailData?.priceChange24h ?? selectedToken.change24h;
    const isPositiveChange = priceChange && priceChange >= 0;

    return (
      <div style={styles.container}>
        {/* Banner Background - More prominent */}
        {(tokenDetailData?.bannerURI || selectedToken.bannerURI) && (
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 220,
            backgroundImage: `url(${tokenDetailData?.bannerURI || selectedToken.bannerURI})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            opacity: 0.4,
            zIndex: 0
          }} />
        )}
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 250,
          background: 'linear-gradient(to bottom, transparent 0%, #121216 85%)',
          zIndex: 1
        }} />

        {/* Minimal Back Button */}
        <div style={{
          position: 'relative',
          zIndex: 2,
          padding: '16px 20px'
        }}>
          <button
            onClick={() => {
              setView("main");
              setSelectedToken(null);
              setTokenDetailData(null);
            }}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              opacity: 0.7,
              transition: 'opacity 0.2s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
            onMouseLeave={(e) => e.currentTarget.style.opacity = '0.7'}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
            <span style={{ color: '#fff', fontSize: 14, fontWeight: 400 }}>{t('back', lang)}</span>
          </button>
        </div>

        {/* Main Content */}
        <div style={{
          position: 'relative',
          zIndex: 2,
          padding: '0 20px'
        }}>
          {/* Token Header - Logo, Name, Price all together */}
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            {/* Logo */}
            <div style={{
              width: 72,
              height: 72,
              borderRadius: 18,
              overflow: 'hidden',
              background: 'rgba(255, 255, 255, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto',
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)'
            }}>
              {(tokenDetailData?.logoURI || selectedToken.logoURI) && !failedLogos.has(selectedToken.mint) ? (
                <img 
                  src={tokenDetailData?.logoURI || selectedToken.logoURI}
                  alt={selectedToken.symbol}
                  width={72}
                  height={72}
                  onError={() => setFailedLogos(prev => new Set(prev).add(selectedToken.mint))}
                />
              ) : (
                <span style={{ fontSize: 28, fontWeight: 700, color: 'rgba(255, 255, 255, 0.6)' }}>
                  {selectedToken.symbol?.[0] || '?'}
                </span>
              )}
            </div>
            
            {/* Name and Symbol with Socials */}
            <div style={{ fontSize: 22, fontWeight: 600, color: '#fff', marginBottom: 4 }}>
              {tokenDetailData?.name || selectedToken.name}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 20 }}>
              <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.4)', fontWeight: 500 }}>
                {tokenDetailData?.symbol || selectedToken.symbol}
              </span>
              {(tokenDetailData?.socials || selectedToken.socials) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {(tokenDetailData?.socials?.twitter || selectedToken.socials?.twitter) && (
                    <a href={tokenDetailData?.socials?.twitter || selectedToken.socials?.twitter} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', opacity: 0.4, transition: 'opacity 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.opacity = '1'} onMouseLeave={(e) => e.currentTarget.style.opacity = '0.4'}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                    </a>
                  )}
                  {(tokenDetailData?.socials?.telegram || selectedToken.socials?.telegram) && (
                    <a href={tokenDetailData?.socials?.telegram || selectedToken.socials?.telegram} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', opacity: 0.4, transition: 'opacity 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.opacity = '1'} onMouseLeave={(e) => e.currentTarget.style.opacity = '0.4'}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="#fff"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                    </a>
                  )}
                  {(tokenDetailData?.socials?.website || selectedToken.socials?.website) && (
                    <a href={tokenDetailData?.socials?.website || selectedToken.socials?.website} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', opacity: 0.4, transition: 'opacity 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.opacity = '1'} onMouseLeave={(e) => e.currentTarget.style.opacity = '0.4'}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Price - Large and centered */}
            <div style={{ fontSize: 36, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
              {formatCurrency(tokenDetailData?.price ?? selectedToken.price ?? 0)}
            </div>
            {priceChange !== undefined && (
              <div style={{
                display: 'inline-block',
                fontSize: 13,
                fontWeight: 600,
                color: isPositiveChange ? '#10b981' : '#ef4444',
                background: isPositiveChange ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                padding: '5px 12px',
                borderRadius: 20
              }}>
                {isPositiveChange ? '+' : ''}{priceChange.toFixed(2)}%
              </div>
            )}
          </div>

          {/* Your Holdings - Clean card */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 16,
            padding: '16px 18px',
            marginBottom: 12
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Your Balance</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: '#fff' }}>
                  {selectedToken.amount.toLocaleString(undefined, { maximumFractionDigits: 4 })} <span style={{ color: 'rgba(255, 255, 255, 0.5)', fontWeight: 400 }}>{selectedToken.symbol}</span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>Value</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: '#fff' }}>
                  {formatCurrency(selectedToken.value)}
                </div>
              </div>
            </div>
          </div>

          {/* Market Stats - Minimal grid */}
          {tokenDetailLoading ? (
            <div style={{ textAlign: 'center', padding: '24px 0', color: 'rgba(255, 255, 255, 0.3)', fontSize: 13 }}>
              {t('loading', lang)}
            </div>
          ) : tokenDetailData && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '1px',
              background: 'rgba(255, 255, 255, 0.06)',
              borderRadius: 16,
              overflow: 'hidden',
              marginBottom: 12
            }}>
              <div style={{ background: '#121216', padding: '14px 16px' }}>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', marginBottom: 4 }}>Market Cap</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{formatNumber(tokenDetailData.marketCap)}</div>
              </div>
              <div style={{ background: '#121216', padding: '14px 16px' }}>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', marginBottom: 4 }}>FDV</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{formatNumber(tokenDetailData.fdv)}</div>
              </div>
              <div style={{ background: '#121216', padding: '14px 16px' }}>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', marginBottom: 4 }}>24h Volume</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{formatNumber(tokenDetailData.volume24h)}</div>
              </div>
              <div style={{ background: '#121216', padding: '14px 16px' }}>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.35)', marginBottom: 4 }}>Liquidity</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{formatNumber(tokenDetailData.liquidity)}</div>
              </div>
            </div>
          )}

          {/* Trading On - Inline */}
          {tokenDetailData?.dexId && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '10px 0',
              marginBottom: 16
            }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.35)' }}>Trading on</span>
              <img 
                src={`https://dd.dexscreener.com/ds-data/dexes/${tokenDetailData.dexId}.png`}
                alt={tokenDetailData.dexId}
                width={16}
                height={16}
                style={{ borderRadius: 4 }}
                onError={(e) => (e.currentTarget.style.display = 'none')}
              />
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.6)', fontWeight: 500, textTransform: 'capitalize' }}>{tokenDetailData.dexId}</span>
            </div>
          )}

          {/* External Links - Cleaner buttons */}
          <div style={{ display: 'flex', gap: 10, paddingBottom: 20 }}>
            <a
              href={`https://solscan.io/token/${selectedToken.mint}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                padding: '12px',
                borderRadius: 12,
                color: 'rgba(255, 255, 255, 0.7)',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 500,
                transition: 'all 0.2s'
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                <polyline points="15 3 21 3 21 9"/>
                <line x1="10" y1="14" x2="21" y2="3"/>
              </svg>
              Solscan
            </a>
            <a
              href={`https://dexscreener.com/solana/${selectedToken.mint}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                padding: '12px',
                borderRadius: 12,
                color: 'rgba(255, 255, 255, 0.7)',
                textDecoration: 'none',
                fontSize: 13,
                fontWeight: 500,
                transition: 'all 0.2s'
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="20" x2="18" y2="10"/>
                <line x1="12" y1="20" x2="12" y2="4"/>
                <line x1="6" y1="20" x2="6" y2="14"/>
              </svg>
              DexScreener
            </a>
          </div>
        </div>
      </div>
    )
  }

  // Edit Wallet View
  if (view === "edit-wallet" && editingWallet) {
    const saveWalletName = () => {
      if (!editWalletName.trim()) return
      
      const updatedAccounts = walletAccounts.map(acc => 
        acc.publicKey === editingWallet.publicKey 
          ? { ...acc, name: editWalletName.trim() }
          : acc
      )
      setWalletAccounts(updatedAccounts)
      setStoredAccounts(updatedAccounts)
      setEditingWallet({ ...editingWallet, name: editWalletName.trim() })
      setStatus("Account name updated!")
    }

    const deleteWallet = () => {
      if (walletAccounts.length <= 1) {
        setStatus("Cannot delete the only account")
        return
      }
      
      setConfirmModal({
        show: true,
        title: 'Remove Account',
        message: `Are you sure you want to remove "${editingWallet.name}"? This will only remove it from this device.`,
        confirmText: 'Remove',
        danger: true,
        onConfirm: () => {
          setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
          const updatedAccounts = walletAccounts.filter(acc => acc.publicKey !== editingWallet.publicKey)
          setWalletAccounts(updatedAccounts)
          setStoredAccounts(updatedAccounts)
          
          // If we deleted the active account, switch to first one
          if (editingWallet.index === activeAccountIndex) {
            const newActive = updatedAccounts[0]
            setActiveAccountIndex(newActive.index)
            setStoredActiveIndex(newActive.index)
            const kp = getKeypairFromSecret(newActive.secretKey)
            setWallet(kp)
            setStoredSecret(newActive.secretKey)
          }
          
          setView("manage-wallets")
        }
      })
    }

    const copyPrivateKey = async () => {
      await navigator.clipboard.writeText(editingWallet.secretKey)
      setCopiedKey(true)
      setTimeout(() => setCopiedKey(false), 2000)
    }

    return (
      <div style={styles.container}>
        {/* Confirm Modal */}
        {confirmModal.show && (
          <>
            <div 
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0, 0, 0, 0.8)',
                backdropFilter: 'blur(8px)',
                zIndex: 2000
              }} 
              onClick={() => {
                setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                setConfirmPassword("")
                setConfirmPasswordError("")
              }} 
            />
            <div style={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 300,
              background: '#1a1a1f',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 20,
              padding: 24,
              zIndex: 2001
            }}>
              <div style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: confirmModal.danger ? 'rgba(239, 68, 68, 0.1)' : confirmModal.iconType === 'usb' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px auto'
              }}>
                {confirmModal.danger ? (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/>
                    <line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                ) : confirmModal.iconType === 'usb' ? (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                    <rect x="4" y="4" width="16" height="16" rx="2"/>
                    <rect x="9" y="9" width="6" height="6"/>
                    <line x1="9" y1="2" x2="9" y2="4"/>
                    <line x1="15" y1="2" x2="15" y2="4"/>
                    <line x1="9" y1="20" x2="9" y2="22"/>
                    <line x1="15" y1="20" x2="15" y2="22"/>
                  </svg>
                ) : (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                  </svg>
                )}
              </div>
              <h3 style={{ 
                margin: '0 0 8px 0', 
                fontSize: 16, 
                fontWeight: 600, 
                color: '#fff',
                textAlign: 'center'
              }}>
                {confirmModal.title}
              </h3>
              {confirmModal.highlightText ? (
                <div style={{ margin: '0 0 16px 0', textAlign: 'center' }}>
                  <div style={{ 
                    fontSize: 14, 
                    fontWeight: 600,
                    color: '#10b981',
                    marginBottom: 8
                  }}>
                    {confirmModal.highlightText}
                  </div>
                  <p style={{ 
                    margin: 0, 
                    fontSize: 13, 
                    color: 'rgba(255, 255, 255, 0.5)',
                    lineHeight: 1.5
                  }}>
                    {confirmModal.message}
                  </p>
                </div>
              ) : (
                <p style={{ 
                  margin: '0 0 16px 0', 
                  fontSize: 13, 
                  color: 'rgba(255, 255, 255, 0.5)',
                  textAlign: 'center',
                  lineHeight: 1.5
                }}>
                  {confirmModal.message}
                </p>
              )}
              {confirmModal.requirePassword && (
                <div style={{ marginBottom: 16 }}>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value)
                      setConfirmPasswordError("")
                    }}
                    placeholder="Enter your password"
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: confirmPasswordError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 10,
                      fontSize: 14,
                      color: '#fff',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && confirmPassword) {
                        confirmModal.onConfirm(confirmPassword)
                      }
                    }}
                    autoFocus
                  />
                  {confirmPasswordError && (
                    <div style={{ fontSize: 11, color: '#ef4444', marginTop: 6 }}>
                      {confirmPasswordError}
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => {
                    setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                  }}
                  style={{
                    flex: 1,
                    padding: '12px 16px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 12,
                    color: 'rgba(255, 255, 255, 0.7)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    console.log('[Edit-Wallet Modal] Continue clicked, password provided:', !!confirmPassword)
                    try {
                      await confirmModal.onConfirm(confirmPassword)
                    } catch (err) {
                      console.error('[Edit-Wallet Modal] onConfirm error:', err)
                    }
                  }}
                  disabled={confirmModal.requirePassword && !confirmPassword}
                  style={{
                    flex: 1,
                    padding: '12px 16px',
                    background: confirmModal.danger 
                      ? '#ef4444' 
                      : (confirmModal.requirePassword && !confirmPassword) 
                        ? 'rgba(255, 255, 255, 0.05)' 
                        : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    border: 'none',
                    borderRadius: 12,
                    color: (confirmModal.requirePassword && !confirmPassword) ? 'rgba(255, 255, 255, 0.3)' : '#fff',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: (confirmModal.requirePassword && !confirmPassword) ? 'not-allowed' : 'pointer'
                  }}
                >
                  {confirmModal.confirmText || 'Confirm'}
                </button>
              </div>
            </div>
          </>
        )}

        {/* USB Success/Disabled Modal - Clean & Elegant */}
        {successModal.show && (
          <>
            <style>
              {`
                @keyframes modalFadeIn {
                  from { opacity: 0; }
                  to { opacity: 1; }
                }
                @keyframes modalScaleIn {
                  from { 
                    opacity: 0; 
                    transform: scale(0.95);
                  }
                  to { 
                    opacity: 1; 
                    transform: scale(1);
                  }
                }
                @keyframes checkDraw {
                  to { stroke-dashoffset: 0; }
                }
                @keyframes circleFill {
                  from { transform: scale(0); opacity: 0; }
                  to { transform: scale(1); opacity: 1; }
                }
                @keyframes fadeUp {
                  from { opacity: 0; transform: translateY(8px); }
                  to { opacity: 1; transform: translateY(0); }
                }
              `}
            </style>
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.8)',
              backdropFilter: 'blur(12px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              animation: 'modalFadeIn 0.2s ease-out forwards'
            }}>
              <div style={{
                background: '#0a0f0a',
                borderRadius: 20,
                padding: '40px 32px 32px',
                width: '85%',
                maxWidth: 280,
                textAlign: 'center',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                animation: 'modalScaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}>
                {/* Icon Container */}
                <div style={{
                  width: 72,
                  height: 72,
                  margin: '0 auto 24px',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {/* Background Circle */}
                  <div style={{
                    position: 'absolute',
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    background: successModal.type === 'enabled' 
                      ? 'rgba(16, 185, 129, 0.1)' 
                      : 'rgba(239, 68, 68, 0.1)',
                    animation: 'circleFill 0.3s ease-out forwards'
                  }} />
                  
                  {/* Icon */}
                  {successModal.type === 'enabled' ? (
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" style={{ position: 'relative', zIndex: 1 }}>
                      <path 
                        d="M5 13l4 4L19 7" 
                        stroke="#10b981" 
                        strokeWidth="2.5" 
                        strokeLinecap="round" 
                        strokeLinejoin="round"
                        style={{
                          strokeDasharray: 24,
                          strokeDashoffset: 24,
                          animation: 'checkDraw 0.4s ease-out 0.2s forwards'
                        }}
                      />
                    </svg>
                  ) : (
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" style={{ position: 'relative', zIndex: 1 }}>
                      <path 
                        d="M18 6L6 18" 
                        stroke="#ef4444" 
                        strokeWidth="2.5" 
                        strokeLinecap="round"
                        style={{
                          strokeDasharray: 20,
                          strokeDashoffset: 20,
                          animation: 'checkDraw 0.3s ease-out 0.2s forwards'
                        }}
                      />
                      <path 
                        d="M6 6l12 12" 
                        stroke="#ef4444" 
                        strokeWidth="2.5" 
                        strokeLinecap="round"
                        style={{
                          strokeDasharray: 20,
                          strokeDashoffset: 20,
                          animation: 'checkDraw 0.3s ease-out 0.35s forwards'
                        }}
                      />
                    </svg>
                  )}
                </div>

                {/* Title */}
                <h3 style={{
                  fontSize: 17,
                  fontWeight: 600,
                  color: '#fff',
                  margin: '0 0 8px 0',
                  letterSpacing: '-0.01em',
                  animation: 'fadeUp 0.4s ease-out 0.15s both'
                }}>
                  {successModal.deviceType === 'mobile' 
                    ? (successModal.type === 'enabled' ? '2FA Mobile Enabled' : '2FA Mobile Disabled')
                    : successModal.deviceType === 'bluetooth' 
                    ? (successModal.type === 'enabled' ? 'Bluetooth Enabled' : 'Bluetooth Disabled')
                    : successModal.deviceType === 'biometric'
                    ? (successModal.type === 'enabled' ? 'Biometric Enabled' : 'Biometric Disabled')
                    : (successModal.type === 'enabled' ? 'USB Key Enabled' : 'USB Key Disabled')
                  }
                </h3>

                {/* Subtitle */}
                <p style={{
                  fontSize: 13,
                  color: 'rgba(255, 255, 255, 0.5)',
                  margin: '0 0 20px 0',
                  lineHeight: 1.5,
                  animation: 'fadeUp 0.4s ease-out 0.25s both'
                }}>
                  {successModal.type === 'enabled' ? (
                    <><span style={{ color: successModal.type === 'enabled' ? '#10b981' : '#ef4444', fontWeight: 500 }}>{successModal.deviceName}</span> is now required for transactions</>
                  ) : (
                    <>{successModal.deviceType === 'mobile' ? '2FA Mobile' : successModal.deviceType === 'bluetooth' ? 'Bluetooth' : successModal.deviceType === 'biometric' ? 'Biometric' : 'USB'} verification has been removed from your vault</>
                  )}
                </p>

                {/* Dismiss hint */}
                <div style={{
                  fontSize: 11,
                  color: 'rgba(255, 255, 255, 0.25)',
                  animation: 'fadeUp 0.4s ease-out 0.4s both'
                }}>
                  Auto-closing...
                </div>
              </div>
            </div>
          </>
        )}

        {/* 2FA Mobile QR Modal */}
        {mobileQRModal.show && (
          <>
            <div 
              style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: 'rgba(0, 0, 0, 0.9)',
                backdropFilter: 'blur(12px)',
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: 'modalFadeIn 0.2s ease-out'
              }}
              onClick={() => {
                setMobileQRModal(prev => ({ ...prev, show: false }))
              }}
            >
              <div 
                style={{
                  background: 'linear-gradient(180deg, #111114 0%, #0c0c0e 100%)',
                  borderRadius: 16,
                  padding: '28px 24px 24px',
                  width: 300,
                  textAlign: 'center',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
                  animation: 'modalSlideIn 0.3s ease-out'
                }}
                onClick={e => e.stopPropagation()}
              >
                <h3 style={{ 
                  fontSize: 17, 
                  fontWeight: 600, 
                  color: '#fff', 
                  margin: '0 0 6px',
                  letterSpacing: '-0.01em'
                }}>
                  {mobileQRModal.layerType === 'biometric' 
                    ? (mobileQRModal.mode === 'setup' ? 'Setup Biometric' : 'Verify Biometric')
                    : (mobileQRModal.mode === 'setup' ? 'Setup 2FA Mobile' : 'Verify with Phone')}
                </h3>
                
                <p style={{ 
                  fontSize: 12, 
                  color: 'rgba(255, 255, 255, 0.4)', 
                  margin: '0 0 20px',
                  lineHeight: 1.5
                }}>
                  {mobileQRModal.layerType === 'biometric'
                    ? (mobileQRModal.mode === 'setup' 
                        ? 'Scan with your phone to register FaceID or TouchID'
                        : 'Scan to verify with biometrics')
                    : (mobileQRModal.mode === 'setup' 
                        ? 'Scan this QR code with your phone to register your device'
                        : 'Scan to verify your network')}
                </p>
                
                {/* QR Code */}
                {mobileQRModal.qrData && mobileQRModal.status === 'pending' && (
                  <div style={{
                    background: '#fff',
                    borderRadius: 10,
                    padding: 12,
                    display: 'inline-block',
                    marginBottom: 16
                  }}>
                    <QRCodeSVG 
                      value={mobileQRModal.qrData} 
                      size={140}
                      level="M"
                    />
                  </div>
                )}
                
                {/* Status */}
                <div style={{
                  padding: '10px 14px',
                  background: mobileQRModal.status === 'verified' 
                    ? 'rgba(16, 185, 129, 0.1)' 
                    : mobileQRModal.status === 'failed'
                    ? 'rgba(239, 68, 68, 0.1)'
                    : 'rgba(16, 185, 129, 0.06)',
                  border: `1px solid ${mobileQRModal.status === 'verified' 
                    ? 'rgba(16, 185, 129, 0.2)' 
                    : mobileQRModal.status === 'failed'
                    ? 'rgba(239, 68, 68, 0.2)'
                    : 'rgba(16, 185, 129, 0.1)'}`,
                  borderRadius: 8,
                  marginBottom: 14
                }}>
                  {mobileQRModal.status === 'pending' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <div style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: '#10b981',
                        animation: 'pulse 1.5s infinite'
                      }}/>
                      <span style={{ fontSize: 12, color: 'rgba(16, 185, 129, 0.9)' }}>Waiting for phone scan...</span>
                    </div>
                  )}
                  {mobileQRModal.status === 'verified' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: '#10b981' }}>Device verified!</span>
                    </div>
                  )}
                  {mobileQRModal.status === 'failed' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: '#ef4444' }}>Verification failed</span>
                    </div>
                  )}
                </div>
                
                {/* Cancel button */}
                <button
                  onClick={() => {
                    setMobileQRModal(prev => ({ ...prev, show: false }))
                  }}
                  style={{
                    width: '100%',
                    padding: '11px',
                    background: 'transparent',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: 8,
                    color: 'rgba(255, 255, 255, 0.5)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </>
        )}

        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <button 
            onClick={() => setView("manage-wallets")}
            style={{ 
              background: 'none', 
              border: 'none', 
              color: 'rgba(255, 255, 255, 0.7)', 
              cursor: 'pointer', 
              fontSize: 16,
              padding: 4,
              display: 'flex',
              alignItems: 'center',
              gap: 4
            }}
          >
            ← 
          </button>
          <h3 style={{ 
            margin: 0, 
            fontSize: 16, 
            fontWeight: 600,
            color: '#fff'
          }}>Edit Account</h3>
          <div style={{ width: 24 }} />
        </div>

        {/* Avatar */}
        <div style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          padding: '32px 20px 24px 20px'
        }}>
          <div style={{
            width: 80,
            height: 80,
            borderRadius: '50%',
            overflow: 'hidden',
            marginBottom: 8,
            border: '3px solid rgba(255, 255, 255, 0.1)',
            boxSizing: 'content-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <PlanetAvatar seed={editingWallet.publicKey} size={80} />
          </div>
        </div>

        {/* Settings Cards */}
        <div style={{ padding: '0 16px' }}>
          {/* Account Name */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 12,
            marginBottom: 12,
            overflow: 'hidden'
          }}>
            {isEditingName ? (
              <div style={{ padding: '12px 16px' }}>
                <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>Account Name</div>
                <input
                  type="text"
                  value={editWalletName}
                  onChange={(e) => setEditWalletName(e.target.value)}
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 8,
                    color: '#fff',
                    fontSize: 14,
                    outline: 'none',
                    marginBottom: 12
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && editWalletName.trim()) {
                      const updatedAccounts = walletAccounts.map(acc => 
                        acc.publicKey === editingWallet.publicKey 
                          ? { ...acc, name: editWalletName.trim() }
                          : acc
                      )
                      setWalletAccounts(updatedAccounts)
                      setStoredAccounts(updatedAccounts)
                      setEditingWallet({ ...editingWallet, name: editWalletName.trim() })
                      setIsEditingName(false)
                      setStatus("Account name updated!")
                    } else if (e.key === 'Escape') {
                      setEditWalletName(editingWallet.name)
                      setIsEditingName(false)
                    }
                  }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => {
                      setEditWalletName(editingWallet.name)
                      setIsEditingName(false)
                    }}
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 8,
                      color: 'rgba(255, 255, 255, 0.6)',
                      fontSize: 13,
                      cursor: 'pointer'
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (editWalletName.trim()) {
                        const updatedAccounts = walletAccounts.map(acc => 
                          acc.publicKey === editingWallet.publicKey 
                            ? { ...acc, name: editWalletName.trim() }
                            : acc
                        )
                        setWalletAccounts(updatedAccounts)
                        setStoredAccounts(updatedAccounts)
                        setEditingWallet({ ...editingWallet, name: editWalletName.trim() })
                        setIsEditingName(false)
                        setStatus("Account name updated!")
                      }
                    }}
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      border: 'none',
                      borderRadius: 8,
                      color: '#fff',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setIsEditingName(true)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '16px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer'
                }}
              >
                <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.7)' }}>Account Name</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14, color: '#fff' }}>{editingWallet.name}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                    <path d="M12 20h9"/>
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
                  </svg>
                </div>
              </button>
            )}
            
            <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.06)' }} />
            
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(editingWallet.publicKey)
                setStatus("Address copied!")
                setTimeout(() => setStatus(""), 2000)
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px',
                background: 'none',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.7)' }}>Address</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 14, color: '#fff', fontFamily: 'monospace' }}>
                  {editingWallet.publicKey.slice(0, 4)}...{editingWallet.publicKey.slice(-4)}
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                  <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                </svg>
              </div>
            </button>
            
            {/* Vault Address - Only show if this account has a vault */}
            {editingWalletVault && (
              <>
                <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.06)' }} />
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(editingWalletVault.vaultPda)
                    setStatus("Vault address copied!")
                    setTimeout(() => setStatus(""), 2000)
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                      <path d="M7 11V7a5 5 0 0110 0v4"/>
                    </svg>
                    <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.7)' }}>Vault Address</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, color: '#10b981', fontFamily: 'monospace' }}>
                      {editingWalletVault.vaultPda.slice(0, 4)}...{editingWalletVault.vaultPda.slice(-4)}
                    </span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(16, 185, 129, 0.5)" strokeWidth="2">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                    </svg>
                  </div>
                </button>
              </>
            )}
            
            {/* Loading indicator for vault check */}
            {loadingEditingWalletVault && (
              <>
                <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.06)' }} />
                <div style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.4)' }}>Checking vault...</span>
                </div>
              </>
            )}
          </div>

          {/* Security Layers Section - Only show if this account has a vault */}
          {editingWalletVault && (
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 12,
            marginBottom: 12,
            overflow: 'hidden'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                </svg>
                <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255, 255, 255, 0.9)' }}>Security Layers</span>
              </div>
              {loadingSecuritySettings && (
                <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.3)' }}>{t('loading', lang)}</span>
              )}
            </div>

            {/* Geo-Fence Layer (Always Active) */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '12px 16px',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'rgba(16, 185, 129, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/>
                    <circle cx="12" cy="12" r="3"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: '#fff', fontWeight: 500 }}>Geo-Fence</div>
                  <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.4)' }}>
                    {securitySettings ? `${securitySettings.geoRange < 1 ? `${(securitySettings.geoRange * 1000).toFixed(0)}m` : `${securitySettings.geoRange.toFixed(1)}km`} range` : 'ZK encrypted coordinates'}
                  </div>
                </div>
              </div>
              <div style={{
                padding: '4px 8px',
                background: 'rgba(16, 185, 129, 0.1)',
                borderRadius: 6,
                fontSize: 10,
                color: '#10b981',
                fontWeight: 600
              }}>
                ALWAYS ON
              </div>
            </div>

            {/* 2FA Mobile (WiFi BSSID) Layer */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '12px 16px',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: securitySettings?.wifiEnabled ? 'rgba(168, 85, 247, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.wifiEnabled ? '#a855f7' : 'rgba(255,255,255,0.4)'} strokeWidth="2">
                    <rect x="5" y="2" width="14" height="20" rx="2" ry="2"/>
                    <path d="M12 18h.01"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: '#fff', fontWeight: 500 }}>2FA Mobile</div>
                  <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.3)' }}>
                    {securitySettings?.wifiEnabled && securitySettings?.wifiDevice 
                      ? `${securitySettings.wifiDevice.ssid || 'WiFi'} verified`
                      : 'Mobile ID + WiFi BSSID'}
                  </div>
                </div>
              </div>
              <button
                onClick={async () => {
                  if (updatingSecurityLayer) return
                  
                  if (securitySettings?.wifiEnabled) {
                    // Disable 2FA Mobile - requires password
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                    setConfirmModal({
                      show: true,
                      title: 'Disable 2FA Mobile',
                      message: 'Enter your password to disable 2FA Mobile verification.',
                      confirmText: 'Disable',
                      danger: true,
                      requirePassword: true,
                      onConfirm: async (password?: string) => {
                        if (!password) {
                          setConfirmPasswordError("Password is required")
                          return
                        }
                        try {
                          const response = await chrome.runtime.sendMessage({
                            type: "VERIFY_SERVER_PASSWORD",
                            password: password,
                            publicKey: editingWallet.publicKey
                          })
                          if (response.success) {
                            setUpdatingSecurityLayer('wifi')
                            const deviceName = securitySettings?.wifiDevice?.ssid || '2FA Mobile'
                            await updateSecurityLayer(editingWallet.publicKey, 'wifi', false)
                            setSecuritySettings(prev => prev ? { ...prev, wifiEnabled: false, wifiDevice: null } : null)
                            setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            setSuccessModal({ show: true, deviceName: deviceName, type: 'disabled', deviceType: 'mobile' })
                            setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                          } else {
                            setConfirmPasswordError("Incorrect password")
                          }
                        } catch (error: any) {
                          setConfirmPasswordError(error.message || "Failed to update")
                        } finally {
                          setUpdatingSecurityLayer(null)
                        }
                      }
                    })
                  } else {
                    // Enable 2FA Mobile - Show QR code modal
                    const { createMobileSession } = await import('./utils/qr-verify')
                    const session = await createMobileSession(editingWallet.publicKey, 'setup')
                    if (session) {
                      setMobileQRModal({
                        show: true,
                        mode: 'setup',
                        layerType: 'wifi',
                        sessionId: session.sessionId,
                        qrData: session.qrData,
                        status: 'pending',
                        publicKey: editingWallet.publicKey
                      })
                    }
                  }
                }}
                disabled={updatingSecurityLayer === 'wifi'}
                style={{
                  padding: '6px 12px',
                  background: securitySettings?.wifiEnabled ? 'rgba(239, 68, 68, 0.1)' : 'rgba(168, 85, 247, 0.1)',
                  border: `1px solid ${securitySettings?.wifiEnabled ? 'rgba(239, 68, 68, 0.2)' : 'rgba(168, 85, 247, 0.2)'}`,
                  borderRadius: 8,
                  fontSize: 11,
                  color: securitySettings?.wifiEnabled ? '#ef4444' : '#a855f7',
                  fontWeight: 600,
                  cursor: updatingSecurityLayer === 'wifi' ? 'not-allowed' : 'pointer',
                  opacity: updatingSecurityLayer === 'wifi' ? 0.5 : 1
                }}
              >
                {updatingSecurityLayer === 'wifi' ? '...' : (securitySettings?.wifiEnabled ? 'Disable' : 'Enable')}
              </button>
            </div>

            {/* Bluetooth Layer */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '12px 16px',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: securitySettings?.bluetoothEnabled ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.bluetoothEnabled ? '#3b82f6' : 'rgba(255,255,255,0.4)'} strokeWidth="2">
                    <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: '#fff', fontWeight: 500 }}>Bluetooth</div>
                  <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.4)' }}>
                    {securitySettings?.bluetoothEnabled && securitySettings?.bluetoothDevice 
                      ? securitySettings.bluetoothDevice.name || 'Paired Device'
                      : 'Not configured'}
                  </div>
                </div>
              </div>
              <button
                onClick={async () => {
                  console.log('[Bluetooth] Button clicked, updatingSecurityLayer:', updatingSecurityLayer)
                  console.log('[Bluetooth] securitySettings?.bluetoothEnabled:', securitySettings?.bluetoothEnabled)
                  
                  if (updatingSecurityLayer) return
                  
                  if (securitySettings?.bluetoothEnabled) {
                    // Disable Bluetooth - requires password
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                    setConfirmModal({
                      show: true,
                      title: 'Disable Bluetooth',
                      message: 'Enter your password to disable Bluetooth security layer.',
                      confirmText: 'Disable',
                      danger: true,
                      requirePassword: true,
                      onConfirm: async (password?: string) => {
                        if (!password) {
                          setConfirmPasswordError("Password is required")
                          return
                        }
                        try {
                          const response = await chrome.runtime.sendMessage({
                            type: "VERIFY_SERVER_PASSWORD",
                            password: password,
                            publicKey: editingWallet.publicKey
                          })
                          if (response.success) {
                            setUpdatingSecurityLayer('bluetooth')
                            const deviceName = securitySettings?.bluetoothDevice?.name || 'Bluetooth Device'
                            await updateSecurityLayer(editingWallet.publicKey, 'bluetooth', false)
                            setSecuritySettings(prev => prev ? { ...prev, bluetoothEnabled: false, bluetoothDevice: null } : null)
                            setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            setSuccessModal({ show: true, deviceName: deviceName, type: 'disabled', deviceType: 'bluetooth' })
                            setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                          } else {
                            setConfirmPasswordError("Incorrect password")
                          }
                        } catch (error: any) {
                          setConfirmPasswordError(error.message || "Failed to update")
                        } finally {
                          setUpdatingSecurityLayer(null)
                        }
                      }
                    })
                  } else {
                    // Enable Bluetooth - Inject script into current tab (like USB)
                    const publicKey = editingWallet.publicKey
                    const walletIdx = editingWallet.index
                    
                    try {
                      // Get the current active tab
                      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
                      console.log('[Bluetooth] Tab:', tab?.url)
                      
                      // Just check if we have a valid tab ID
                      if (!tab?.id) {
                        alert('No active tab found. Please open a webpage and try again.')
                        return
                      }
                      
                      const extensionId = chrome.runtime.id
                      
                      // Inject script that opens Bluetooth picker (same as USB)
                      await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        func: (extId: string, pubKey: string, walletIndex: number) => {
                          (async () => {
                            try {
                              if (!navigator.bluetooth) {
                                alert('Bluetooth not supported. Please use Chrome and enable Web Bluetooth in chrome://flags')
                                return
                              }
                              
                              const device = await navigator.bluetooth.requestDevice({
                                acceptAllDevices: true
                              })
                              
                              if (device) {
                                // Use postMessage to content script since we don't have chrome.runtime in page context
                                window.postMessage({
                                  type: 'ARGUS_BLUETOOTH_DEVICE_SELECTED',
                                  publicKey: pubKey,
                                  walletIndex: walletIndex,
                                  device: {
                                    id: device.id,
                                    name: device.name || 'Bluetooth Device'
                                  }
                                }, '*')
                                console.log('[Bluetooth] Device selected, posted to window:', device.name)
                              }
                            } catch (e: any) {
                              if (e.name !== 'NotFoundError') {
                                console.error('Bluetooth error:', e)
                                alert('Bluetooth error: ' + (e.message || 'Unknown error'))
                              }
                            }
                          })()
                        },
                        args: [extensionId, publicKey, walletIdx]
                      })
                      
                    } catch (error: any) {
                      console.error('Bluetooth injection error:', error)
                      alert('Could not open Bluetooth picker: ' + error.message)
                    }
                  }
                }}
                disabled={updatingSecurityLayer === 'bluetooth'}
                style={{
                  padding: '6px 12px',
                  background: securitySettings?.bluetoothEnabled ? 'rgba(239, 68, 68, 0.1)' : 'rgba(59, 130, 246, 0.1)',
                  border: `1px solid ${securitySettings?.bluetoothEnabled ? 'rgba(239, 68, 68, 0.2)' : 'rgba(59, 130, 246, 0.2)'}`,
                  borderRadius: 8,
                  fontSize: 11,
                  color: securitySettings?.bluetoothEnabled ? '#ef4444' : '#3b82f6',
                  fontWeight: 600,
                  cursor: updatingSecurityLayer === 'bluetooth' ? 'not-allowed' : 'pointer',
                  opacity: updatingSecurityLayer === 'bluetooth' ? 0.5 : 1
                }}
              >
                {updatingSecurityLayer === 'bluetooth' ? '...' : (securitySettings?.bluetoothEnabled ? 'Disable' : 'Enable')}
              </button>
            </div>

            {/* USB Device Layer */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '12px 16px',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: securitySettings?.usbEnabled ? 'rgba(16, 185, 129, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.usbEnabled ? '#10b981' : 'rgba(255,255,255,0.4)'} strokeWidth="2">
                    <path d="M12 18v-6"/>
                    <path d="M8 18v-1"/>
                    <path d="M16 18v-1"/>
                    <rect x="6" y="18" width="12" height="4" rx="1"/>
                    <path d="M12 12l-4-4h8l-4 4z"/>
                    <path d="M12 2v6"/>
                    <circle cx="12" cy="5" r="1"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: '#fff', fontWeight: 500 }}>USB Key</div>
                  <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.4)' }}>
                    {securitySettings?.usbEnabled && securitySettings?.usbDevice 
                      ? securitySettings.usbDevice.productName || `Device ${securitySettings.usbDevice.vendorId?.toString(16)}:${securitySettings.usbDevice.productId?.toString(16)}`
                      : 'Not configured'}
                  </div>
                </div>
              </div>
              <button
                onClick={async () => {
                  if (updatingSecurityLayer) return
                  
                  if (securitySettings?.usbEnabled) {
                    // Disable USB - requires password
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                    setConfirmModal({
                      show: true,
                      title: 'Disable USB Key',
                      message: 'Enter your password to disable USB key security layer.',
                      confirmText: 'Disable',
                      danger: true,
                      requirePassword: true,
                      onConfirm: async (password?: string) => {
                        if (!password) {
                          setConfirmPasswordError("Password is required")
                          return
                        }
                        try {
                          const response = await chrome.runtime.sendMessage({
                            type: "VERIFY_SERVER_PASSWORD",
                            password: password,
                            publicKey: editingWallet.publicKey
                          })
                          if (response.success) {
                            setUpdatingSecurityLayer('usb')
                            // Get device name before disabling
                            const deviceName = securitySettings?.usbDevice?.productName || 'USB Device'
                            await updateSecurityLayer(editingWallet.publicKey, 'usb', false)
                            setSecuritySettings(prev => prev ? { ...prev, usbEnabled: false, usbDevice: null } : null)
                            setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            // Show beautiful disabled modal
                            setSuccessModal({ show: true, deviceName: deviceName, type: 'disabled', deviceType: 'usb' })
                            // Auto-close after 3 seconds
                            setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                          } else {
                            setConfirmPasswordError("Incorrect password")
                          }
                        } catch (error: any) {
                          setConfirmPasswordError(error.message || "Failed to update")
                        } finally {
                          setUpdatingSecurityLayer(null)
                        }
                      }
                    })
                  } else {
                    // Enable USB - Inject script into current tab that sends result to background
                    // The popup will close when USB dialog opens, but background will store the result
                    const publicKey = editingWallet.publicKey
                    const walletIdx = editingWallet.index
                    
                    try {
                      // Get the current active tab
                      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
                      
                      if (!tab?.id || tab.url?.startsWith('chrome://') || tab.url?.startsWith('chrome-extension://') || tab.url?.startsWith('about:')) {
                        // Can't inject into restricted pages, fall back to tab
                        throw new Error('FALLBACK_TO_TAB')
                      }
                      
                      // Get extension ID for messaging
                      const extensionId = chrome.runtime.id
                      
                      // Inject script that calls requestDevice and sends result to background
                      // This script runs in the page context and can survive popup closing
                      await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        func: (extId: string, pubKey: string, walletIndex: number) => {
                          (async () => {
                            try {
                              let device = null
                              
                              // Try WebUSB first
                              if (navigator.usb) {
                                try {
                                  device = await navigator.usb.requestDevice({ filters: [] })
                                } catch (e) {
                                  console.log('WebUSB failed:', e)
                                }
                              }
                              
                              // Try WebHID as fallback
                              if (!device && (navigator as any).hid) {
                                try {
                                  const devices = await (navigator as any).hid.requestDevice({ filters: [] })
                                  if (devices && devices.length > 0) {
                                    device = devices[0]
                                  }
                                } catch (e) {
                                  console.log('WebHID failed:', e)
                                }
                              }
                              
                              if (device) {
                                // Send to background script via external messaging
                                chrome.runtime.sendMessage(extId, {
                                  type: 'SET_PENDING_USB_DEVICE',
                                  publicKey: pubKey,
                                  walletIndex: walletIndex,
                                  device: {
                                    vendorId: device.vendorId,
                                    productId: device.productId,
                                    serialNumber: device.serialNumber || '',
                                    productName: device.productName || `USB Device (${device.vendorId.toString(16)}:${device.productId.toString(16)})`
                                  }
                                })
                                console.log('[USB] Device selected, sent to extension:', device.productName)
                              }
                            } catch (e) {
                              console.error('USB selection error:', e)
                            }
                          })()
                        },
                        args: [extensionId, publicKey, walletIdx]
                      })
                      
                      // The popup will close when USB dialog appears
                      // User will need to reopen extension after selecting device
                      
                    } catch (error: any) {
                      console.log('USB inject error:', error.message)
                      
                      if (error.message === 'FALLBACK_TO_TAB' || error.message?.includes('Cannot access') || error.message?.includes('Cannot read')) {
                        // Fall back to opening a tab
                        chrome.tabs.create({
                          url: chrome.runtime.getURL(`tabs/usb-setup/index.html?publicKey=${encodeURIComponent(publicKey)}`),
                          active: true
                        })
                      } else {
                        setStatus(error.message || "Failed to open USB picker")
                        setTimeout(() => setStatus(""), 3000)
                      }
                    }
                  }
                }}
                disabled={updatingSecurityLayer === 'usb'}
                style={{
                  padding: '6px 12px',
                  background: securitySettings?.usbEnabled ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                  border: `1px solid ${securitySettings?.usbEnabled ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)'}`,
                  borderRadius: 8,
                  fontSize: 11,
                  color: securitySettings?.usbEnabled ? '#ef4444' : '#10b981',
                  fontWeight: 600,
                  cursor: updatingSecurityLayer === 'usb' ? 'not-allowed' : 'pointer',
                  opacity: updatingSecurityLayer === 'usb' ? 0.5 : 1
                }}
              >
                {updatingSecurityLayer === 'usb' ? '...' : (securitySettings?.usbEnabled ? 'Disable' : 'Enable')}
              </button>
            </div>

            {/* Biometric Layer (FaceID/TouchID) */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '12px 16px',
              borderTop: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: securitySettings?.biometricEnabled ? 'rgba(236, 72, 153, 0.1)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.biometricEnabled ? '#ec4899' : 'rgba(255,255,255,0.4)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M8 14s1.5 2 4 2 4-2 4-2"/>
                    <line x1="9" y1="9" x2="9.01" y2="9"/>
                    <line x1="15" y1="9" x2="15.01" y2="9"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: '#fff', fontWeight: 500 }}>Biometric</div>
                  <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.3)' }}>
                    {securitySettings?.biometricEnabled 
                      ? 'FaceID / TouchID'
                      : 'FaceID / TouchID'}
                  </div>
                </div>
              </div>
              <button
                onClick={async () => {
                  if (updatingSecurityLayer) return
                  
                  if (securitySettings?.biometricEnabled) {
                    // Disable Biometric - requires password
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                    setConfirmModal({
                      show: true,
                      title: 'Disable Biometric',
                      message: 'Enter your password to disable biometric (FaceID/TouchID) verification.',
                      confirmText: 'Disable',
                      danger: true,
                      requirePassword: true,
                      onConfirm: async (password?: string) => {
                        if (!password) {
                          setConfirmPasswordError("Password is required")
                          return
                        }
                        try {
                          const response = await chrome.runtime.sendMessage({
                            type: "VERIFY_SERVER_PASSWORD",
                            password: password,
                            publicKey: editingWallet.publicKey
                          })
                          if (response.success) {
                            setUpdatingSecurityLayer('biometric')
                            await updateSecurityLayer(editingWallet.publicKey, 'biometric', false)
                            setSecuritySettings(prev => prev ? { ...prev, biometricEnabled: false, biometricCredentialId: null } : null)
                            setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            setSuccessModal({ show: true, deviceName: 'Biometric', type: 'disabled', deviceType: 'mobile' })
                            setTimeout(() => setSuccessModal({ show: false, deviceName: '', type: 'enabled', deviceType: 'usb' }), 3500)
                          } else {
                            setConfirmPasswordError("Incorrect password")
                          }
                        } catch (error: any) {
                          setConfirmPasswordError(error.message || "Failed to update")
                        } finally {
                          setUpdatingSecurityLayer(null)
                        }
                      }
                    })
                  } else {
                    // Enable Biometric - Show QR code modal for mobile setup
                    const { createBiometricSession } = await import('./utils/qr-verify')
                    const session = await createBiometricSession(editingWallet.publicKey, 'register')
                    if (session) {
                      setMobileQRModal({
                        show: true,
                        mode: 'setup',
                        layerType: 'biometric',
                        sessionId: session.sessionId,
                        qrData: session.qrData,
                        status: 'pending',
                        publicKey: editingWallet.publicKey
                      })
                    }
                  }
                }}
                disabled={updatingSecurityLayer === 'biometric'}
                style={{
                  padding: '6px 12px',
                  background: securitySettings?.biometricEnabled ? 'rgba(239, 68, 68, 0.1)' : 'rgba(236, 72, 153, 0.1)',
                  border: `1px solid ${securitySettings?.biometricEnabled ? 'rgba(239, 68, 68, 0.2)' : 'rgba(236, 72, 153, 0.2)'}`,
                  borderRadius: 8,
                  fontSize: 11,
                  color: securitySettings?.biometricEnabled ? '#ef4444' : '#ec4899',
                  fontWeight: 600,
                  cursor: updatingSecurityLayer === 'biometric' ? 'not-allowed' : 'pointer',
                  opacity: updatingSecurityLayer === 'biometric' ? 0.5 : 1
                }}
              >
                {updatingSecurityLayer === 'biometric' ? '...' : (securitySettings?.biometricEnabled ? 'Disable' : 'Enable')}
              </button>
            </div>
          </div>
          )}

          {/* Show Private Key - Only for non-watch-only wallets */}
          {!editingWallet.isWatchOnly && (
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 12,
            marginBottom: 12,
            overflow: 'hidden'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                  <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
                </svg>
                <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255, 255, 255, 0.9)' }}>{t('privateKey', lang)}</span>
              </div>
              <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.3)', fontWeight: 500 }}>BASE58</span>
            </div>

            {showEditPrivateKey ? (
              <div style={{ padding: '0 16px 12px 16px' }}>
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 11,
                  fontFamily: 'monospace',
                  color: 'rgba(255, 255, 255, 0.8)',
                  wordBreak: 'break-all',
                  marginBottom: 12
                }}>
                  {editingWallet.secretKey}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => setShowEditPrivateKey(false)}
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 8,
                      color: '#fff',
                      fontSize: 12,
                      cursor: 'pointer'
                    }}
                  >
                    {t('hideKey', lang)}
                  </button>
                  <button
                    onClick={copyPrivateKey}
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: copiedKey ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                      border: copiedKey ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 8,
                      color: copiedKey ? '#10b981' : '#fff',
                      fontSize: 12,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    {copiedKey ? t('copied', lang) : t('copyKey', lang)}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ padding: '0 16px 12px 16px' }}>
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  marginBottom: 12,
                  position: 'relative',
                  overflow: 'hidden',
                  height: 32
                }}>
                  <SecretParticles height={32} />
                </div>
                <button
                  onClick={() => {
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                    setConfirmModal({
                      show: true,
                      title: t('revealPrivateKey', lang),
                      message: t('enterPasswordRevealKey', lang),
                      confirmText: t('reveal', lang),
                      danger: false,
                      requirePassword: true,
                      onConfirm: async (password?: string) => {
                        if (!password) {
                          setConfirmPasswordError(t('passwordRequired', lang))
                          return
                        }
                        try {
                          const response = await chrome.runtime.sendMessage({
                            type: "VERIFY_SERVER_PASSWORD",
                            password: password,
                            publicKey: editingWallet.publicKey
                          })
                          if (response.success) {
                            setShowEditPrivateKey(true)
                            setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                          } else {
                            setConfirmPasswordError(t('incorrectPassword', lang))
                          }
                        } catch (error) {
                          setConfirmPasswordError(t('incorrectPassword', lang))
                        }
                      }
                    })
                  }}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: 'rgba(255, 255, 255, 0.1)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 8,
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {t('revealKey', lang)}
                </button>
              </div>
            )}
          </div>
          )}

          {/* Seed Phrase Section - Only for non-watch-only wallets */}
          {!editingWallet.isWatchOnly && (
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 12,
            marginBottom: 12,
            overflow: 'hidden'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0110 0v4"/>
                </svg>
                <span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255, 255, 255, 0.9)' }}>{t('recoveryPhrase', lang)}</span>
              </div>
              <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.3)', fontWeight: 500 }}>12 {t('words', lang).toUpperCase()}</span>
            </div>

            {showSeedPhrase && seedPhrase ? (
              <div style={{ padding: '0 16px 12px 16px' }}>
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 8,
                  padding: 12,
                  marginBottom: 12
                }}>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 6
                  }}>
                    {seedPhrase.split(' ').map((word, i) => (
                      <div key={i} style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '4px 6px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        borderRadius: 4,
                        fontSize: 10
                      }}>
                        <span style={{ color: 'rgba(255, 255, 255, 0.3)', fontWeight: 500, minWidth: 14 }}>{i + 1}.</span>
                        <span style={{ color: 'rgba(255, 255, 255, 0.9)' }}>{word}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => {
                      setShowSeedPhrase(false)
                      setSeedPhrase("")
                    }}
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 8,
                      color: '#fff',
                      fontSize: 12,
                      cursor: 'pointer'
                    }}
                  >
                    {t('hidePhrase', lang)}
                  </button>
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(seedPhrase)
                      setCopiedSeed(true)
                      setTimeout(() => setCopiedSeed(false), 2000)
                    }}
                    style={{
                      flex: 1,
                      padding: '10px',
                      background: copiedSeed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                      border: copiedSeed ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 8,
                      color: copiedSeed ? '#10b981' : '#fff',
                      fontSize: 12,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    {copiedSeed ? t('copied', lang) : t('copySeedPhrase', lang)}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ padding: '0 16px 12px 16px' }}>
                <div style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  marginBottom: 12,
                  position: 'relative',
                  overflow: 'hidden',
                  height: 32
                }}>
                  <SecretParticles height={32} />
                </div>
                <button
                  onClick={() => {
                    setConfirmPassword("")
                    setConfirmPasswordError("")
                    setConfirmModal({
                      show: true,
                      title: t('revealRecoveryPhrase', lang),
                      message: t('enterPasswordRevealPhrase', lang),
                      confirmText: t('reveal', lang),
                      danger: false,
                      requirePassword: true,
                      onConfirm: async (password?: string) => {
                        if (!password) {
                          setConfirmPasswordError(t('passwordRequired', lang))
                          return
                        }
                        try {
                          const response = await chrome.runtime.sendMessage({
                            type: "VERIFY_SERVER_PASSWORD",
                            password: password,
                            publicKey: editingWallet.publicKey
                          })
                          if (response.success) {
                            // Get the seed phrase
                            const seedResponse = await chrome.runtime.sendMessage({ type: 'GET_SEED_PHRASE', password })
                            if (seedResponse && seedResponse.seedPhrase) {
                              setSeedPhrase(seedResponse.seedPhrase)
                              setShowSeedPhrase(true)
                              setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                            } else {
                              setConfirmPasswordError(t('incorrectPassword', lang))
                            }
                          } else {
                            setConfirmPasswordError(t('incorrectPassword', lang))
                          }
                        } catch (error) {
                          setConfirmPasswordError(t('incorrectPassword', lang))
                        }
                      }
                    })
                  }}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: 'rgba(255, 255, 255, 0.1)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 8,
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {t('revealPhrase', lang)}
                </button>
              </div>
            )}
          </div>
          )}

          {/* Delete Account */}
          <button
            onClick={deleteWallet}
            disabled={walletAccounts.length <= 1}
            style={{
              width: '100%',
              padding: '16px',
              background: 'none',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: 12,
              color: walletAccounts.length <= 1 ? 'rgba(239, 68, 68, 0.3)' : '#ef4444',
              fontSize: 14,
              cursor: walletAccounts.length <= 1 ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
              marginBottom: walletAccounts.length <= 1 ? 0 : 24
            }}
          >
            Remove Account
          </button>
          
          {walletAccounts.length <= 1 && (
            <div style={{ 
              fontSize: 11, 
              color: 'rgba(255, 255, 255, 0.3)', 
              textAlign: 'center',
              marginTop: 8,
              marginBottom: 24
            }}>
              Cannot remove the only account
            </div>
          )}
        </div>

        {/* Status */}
        {status && (
          <div style={{
            position: 'fixed',
            bottom: 20,
            left: 20,
            right: 20,
            padding: '12px 16px',
            background: 'rgba(16, 185, 129, 0.2)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            borderRadius: 12,
            color: '#10b981',
            fontSize: 13,
            textAlign: 'center'
          }}>
            {status}
          </div>
        )}
      </div>
    )
  }

  if (view === "send") {
    // Create SOL token data for display
    const solTokenData: TokenData = {
      mint: "So11111111111111111111111111111111111111112",
      symbol: "SOL",
      name: "Solana",
      amount: activeWallet === "master" ? balance : vaultBalance,
      decimals: 9,
      price: solPrice,
      value: (activeWallet === "master" ? balance : vaultBalance) * solPrice,
      logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png"
    }
    
    // All available tokens including SOL
    const allTokensForSend = [solTokenData, ...tokens].filter(t => t.amount > 0)
    const filteredTokensForSend = tokenSearchQuery 
      ? allTokensForSend.filter(t => 
          t.symbol.toLowerCase().includes(tokenSearchQuery.toLowerCase()) ||
          t.name.toLowerCase().includes(tokenSearchQuery.toLowerCase())
        )
      : allTokensForSend

    // Step 1: Select Token
    if (sendStep === "select") {
      return (
        <div style={styles.container}>
          {/* Header */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
          }}>
            <div style={{ width: 32 }} />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>{t('send', lang)}</h3>
            <button 
              onClick={() => { setView("main"); setSendStep("select"); setSelectedToken(null); setTokenSearchQuery(""); }}
              style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.5)', cursor: 'pointer', fontSize: 13 }}
            >
              {t('close', lang)}
            </button>
          </div>

          {/* Search */}
          <div style={{ padding: '16px 20px 0' }}>
            <div style={{ position: 'relative' }}>
              <svg 
                width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2"
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
              >
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                type="text"
                value={tokenSearchQuery}
                onChange={e => setTokenSearchQuery(e.target.value)}
                placeholder={t('searchAddress', lang).replace('...', '')}
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 42px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: 12,
                  color: '#fff',
                  fontSize: 14,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          {/* Token List */}
          <div style={{ padding: '16px 20px', flex: 1, overflowY: 'auto' }}>
            {filteredTokensForSend.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: 'rgba(255, 255, 255, 0.4)' }}>
                {t('noSavedAddresses', lang)}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {filteredTokensForSend.map(token => (
                  <button
                    key={token.mint}
                    onClick={() => { setSelectedToken(token); setSendStep("details"); setAmount(""); }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '14px 16px',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      borderRadius: 16,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      width: '100%',
                      textAlign: 'left'
                    }}
                  >
                    {/* Token Logo */}
                    <div style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: token.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : 'rgba(255, 255, 255, 0.1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0
                    }}>
                      {token.logoURI ? (
                        <img 
                          src={token.logoURI} 
                          alt={token.symbol}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                        />
                      ) : (
                        <span style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>{token.symbol.slice(0, 2)}</span>
                      )}
                    </div>
                    
                    {/* Token Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{token.symbol}</div>
                      <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                        {token.amount.toFixed(token.decimals > 4 ? 4 : token.decimals)} {token.symbol}
                      </div>
                    </div>

                    {/* Value */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>
                        {formatCurrency(token.value)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Close Button */}
          <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <button
              onClick={() => { setView("main"); setSendStep("select"); setSelectedToken(null); setTokenSearchQuery(""); }}
              style={{
                width: '100%',
                padding: '14px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: 14,
                color: 'rgba(255, 255, 255, 0.8)',
                fontSize: 15,
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              {t('close', lang)}
            </button>
          </div>
        </div>
      )
    }

    // Step 2: Enter Details
    return (
      <div style={styles.container}>
        {/* USB Device Not Connected Modal */}
        {usbErrorModal.show && (
          <>
            <style>
              {`
                @keyframes usbErrorFadeIn {
                  from { opacity: 0; }
                  to { opacity: 1; }
                }
                @keyframes usbErrorScaleIn {
                  from { opacity: 0; transform: scale(0.95); }
                  to { opacity: 1; transform: scale(1); }
                }
                @keyframes usbShake {
                  0%, 100% { transform: translateX(0); }
                  20% { transform: translateX(-4px); }
                  40% { transform: translateX(4px); }
                  60% { transform: translateX(-4px); }
                  80% { transform: translateX(4px); }
                }
              `}
            </style>
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.85)',
              backdropFilter: 'blur(12px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              animation: 'usbErrorFadeIn 0.2s ease-out forwards'
            }}>
              <div style={{
                background: '#0a0f0a',
                borderRadius: 20,
                padding: '32px 28px',
                width: '85%',
                maxWidth: 300,
                textAlign: 'center',
                border: '1px solid rgba(239, 68, 68, 0.2)',
                animation: 'usbErrorScaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}>
                <div style={{
                  width: 64,
                  height: 64,
                  margin: '0 auto 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(239, 68, 68, 0.1)',
                  borderRadius: '50%',
                  animation: 'usbShake 0.5s ease-out'
                }}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 18v-6"/>
                    <path d="M8 18v-1"/>
                    <path d="M16 18v-1"/>
                    <rect x="6" y="18" width="12" height="4" rx="1"/>
                    <path d="M12 12a2 2 0 100-4 2 2 0 000 4z"/>
                    <path d="M12 2v6"/>
                    <line x1="4" y1="4" x2="20" y2="20" stroke="#ef4444" strokeWidth="2.5"/>
                  </svg>
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 600, color: '#fff', margin: '0 0 8px 0' }}>USB Key Required</h3>
                <p style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.5)', margin: '0 0 8px 0', lineHeight: 1.5 }}>Please connect your security device</p>
                <p style={{ fontSize: 14, color: '#ef4444', fontWeight: 500, margin: '0 0 24px 0' }}>{usbErrorModal.deviceName}</p>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setUsbErrorModal({ show: false, deviceName: '' })} style={{ flex: 1, padding: '12px 16px', background: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: 12, color: 'rgba(255, 255, 255, 0.7)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>Cancel</button>
                  <button onClick={() => { setUsbErrorModal({ show: false, deviceName: '' }); handleTransfer(); }} style={{ flex: 1, padding: '12px 16px', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', border: 'none', borderRadius: 12, color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Retry</button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Bluetooth Device Not Found Modal */}
        {bluetoothErrorModal.show && (
          <>
            <style>{`@keyframes btErrorFadeIn { from { opacity: 0; } to { opacity: 1; } } @keyframes btErrorScaleIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } } @keyframes btPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }`}</style>
            <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0, 0, 0, 0.85)', backdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, animation: 'btErrorFadeIn 0.2s ease-out forwards' }}>
              <div style={{ background: '#0a0f0a', borderRadius: 20, padding: '32px 28px', width: '85%', maxWidth: 300, textAlign: 'center', border: '1px solid rgba(59, 130, 246, 0.2)', animation: 'btErrorScaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}>
                <div style={{ width: 64, height: 64, margin: '0 auto 20px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(59, 130, 246, 0.1)', borderRadius: '50%', animation: 'btPulse 1.5s ease-in-out infinite' }}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2"><path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/></svg>
                </div>
                <h3 style={{ fontSize: 17, fontWeight: 600, color: '#fff', margin: '0 0 8px 0' }}>Bluetooth Device Required</h3>
                <p style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.5)', margin: '0 0 8px 0', lineHeight: 1.5 }}>Please select your registered device</p>
                <p style={{ fontSize: 14, color: '#3b82f6', fontWeight: 500, margin: '0 0 24px 0' }}>{bluetoothErrorModal.deviceName}</p>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setBluetoothErrorModal({ show: false, deviceName: '' })} style={{ flex: 1, padding: '12px 16px', background: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: 12, color: 'rgba(255, 255, 255, 0.7)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>Cancel</button>
                  <button onClick={() => { setBluetoothErrorModal({ show: false, deviceName: '' }); handleTransfer(); }} style={{ flex: 1, padding: '12px 16px', background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)', border: 'none', borderRadius: 12, color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Retry</button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <button 
            onClick={() => setSendStep("select")}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 4 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <h3 style={{ flex: 1, textAlign: 'center', margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>
            {t('send', lang)} {selectedToken?.symbol || 'SOL'}
          </h3>
          <div style={{ width: 28 }} />
        </div>

        {/* Token Icon */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '24px 0 16px' }}>
          <div style={{
            width: 64,
            height: 64,
            borderRadius: 16,
            background: selectedToken?.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : 'rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)'
          }}>
            {selectedToken?.logoURI ? (
              <img src={selectedToken.logoURI} alt={selectedToken.symbol} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ fontSize: 24, fontWeight: 700, color: '#fff' }}>{selectedToken?.symbol.slice(0, 2)}</span>
            )}
          </div>
        </div>

        {/* Form */}
        <div style={{ padding: '0 20px', flex: 1 }}>
          {/* Recipient Input */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '14px 16px',
            marginBottom: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 12
          }}>
            <input
              type="text"
              value={recipient}
              onChange={e => setRecipient(e.target.value)}
              placeholder={t('enterAddress', lang)}
              style={{
                flex: 1,
                background: 'none',
                border: 'none',
                color: '#fff',
                fontSize: 14,
                outline: 'none'
              }}
            />
            <button
              onClick={() => { setAddressBookReturnView("send"); setView("address-book"); }}
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'rgba(255, 255, 255, 0.05)',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                <path d="M4 19.5A2.5 2.5 0 016.5 17H20"/>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>
              </svg>
            </button>
          </div>

          {/* Amount Input */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '14px 16px',
            marginBottom: 12
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>{t('amount', lang)}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>{selectedToken?.symbol || 'SOL'}</span>
                <button
                  onClick={() => setAmount(String(selectedToken?.amount || 0))}
                  style={{
                    padding: '4px 10px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: 'none',
                    borderRadius: 6,
                    color: 'rgba(255, 255, 255, 0.7)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  MAX
                </button>
              </div>
            </div>
            <input
              type="text"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="0"
              style={{
                width: '100%',
                background: 'none',
                border: 'none',
                color: '#fff',
                fontSize: 28,
                fontWeight: 600,
                outline: 'none'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                ~{formatCurrency(parseFloat(amount || '0') * (selectedToken?.price || solPrice))}
              </span>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                {t('available', lang) || 'Available'}: {(selectedToken?.amount || 0).toFixed(4)} {selectedToken?.symbol || 'SOL'}
              </span>
            </div>
          </div>

          {status && (
            <div style={{ marginBottom: 12, fontSize: 13, color: 'rgba(255, 255, 255, 0.6)', textAlign: 'center', padding: '10px 14px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: 12 }}>
              {status}
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div style={{ padding: '16px 20px', display: 'flex', gap: 12 }}>
          <button
            onClick={() => { setSendStep("select"); setSelectedToken(null); setAmount(""); setRecipient(""); }}
            style={{
              flex: 1,
              padding: '14px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 14,
              color: 'rgba(255, 255, 255, 0.8)',
              fontSize: 15,
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            {t('cancel', lang)}
          </button>
          <button
            onClick={handleTransfer}
            disabled={isLoading || !recipient || !amount || parseFloat(amount) <= 0}
            style={{
              flex: 1,
              padding: '14px',
              background: (recipient && amount && parseFloat(amount) > 0) ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.1)',
              border: 'none',
              borderRadius: 14,
              color: (recipient && amount && parseFloat(amount) > 0) ? '#000' : 'rgba(255, 255, 255, 0.3)',
              fontSize: 15,
              fontWeight: 600,
              cursor: (recipient && amount && parseFloat(amount) > 0) ? 'pointer' : 'not-allowed'
            }}
          >
            {isLoading ? t('processing', lang) : t('sendNow', lang)}
          </button>
        </div>
      </div>
    )
  }

  // Address Book View
  if (view === "address-book") {
    const filteredAddresses = addressBook.filter(addr => 
      addr.label.toLowerCase().includes(addressBookSearch.toLowerCase()) ||
      addr.address.toLowerCase().includes(addressBookSearch.toLowerCase())
    )
    const sortedRecentAddresses = [...recentAddresses].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, 5)

    const handleSelectAddress = (address: string) => {
      setRecipient(address)
      setView("send")
    }

    const handleSaveAddress = () => {
      if (!addressInput.trim()) return
      
      const newAddress: SavedAddress = {
        address: addressInput.trim(),
        label: addressLabelInput.trim() || '',
        lastUsed: Date.now()
      }

      if (editingAddress) {
        // Update existing
        setAddressBook(prev => prev.map(a => 
          a.address === editingAddress.address ? newAddress : a
        ))
      } else {
        // Check if already exists
        const exists = addressBook.some(a => a.address === addressInput.trim())
        if (!exists) {
          setAddressBook(prev => [...prev, newAddress])
        }
      }

      // Reset modal state
      setShowAddressModal(false)
      setEditingAddress(null)
      setAddressLabelInput("")
      setAddressInput("")
    }

    const handleDeleteAddress = (address: string) => {
      setAddressBook(prev => prev.filter(a => a.address !== address))
    }

    const openEditModal = (addr: SavedAddress) => {
      setEditingAddress(addr)
      setAddressLabelInput(addr.label)
      setAddressInput(addr.address)
      setShowAddressModal(true)
    }

    const openAddModal = () => {
      setEditingAddress(null)
      setAddressLabelInput("")
      setAddressInput("")
      setShowAddressModal(true)
    }

    return (
      <div style={styles.container}>
        {/* Add/Edit Address Modal */}
        {showAddressModal && (
          <>
            <style>
              {`
                @keyframes addressModalFadeIn {
                  from { opacity: 0; }
                  to { opacity: 1; }
                }
                @keyframes addressModalScaleIn {
                  from { opacity: 0; transform: scale(0.95); }
                  to { opacity: 1; transform: scale(1); }
                }
              `}
            </style>
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.85)',
              backdropFilter: 'blur(12px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              animation: 'addressModalFadeIn 0.2s ease-out forwards'
            }}>
              <div style={{
                background: '#0a0f0a',
                borderRadius: 20,
                padding: '24px',
                width: '90%',
                maxWidth: 320,
                border: '1px solid rgba(255, 255, 255, 0.1)',
                animation: 'addressModalScaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}>
                <h3 style={{
                  fontSize: 17,
                  fontWeight: 600,
                  color: '#fff',
                  margin: '0 0 20px 0',
                  textAlign: 'center'
                }}>
                  {editingAddress ? t('editAddress', lang) : t('addAddress', lang)}
                </h3>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 6, display: 'block' }}>
                    {t('addressLabel', lang)}
                  </label>
                  <input
                    type="text"
                    value={addressLabelInput}
                    onChange={e => setAddressLabelInput(e.target.value)}
                    placeholder={t('noLabel', lang)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 12,
                      color: '#fff',
                      fontSize: 14,
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div style={{ marginBottom: 24 }}>
                  <label style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 6, display: 'block' }}>
                    {t('walletAddress', lang)}
                  </label>
                  <input
                    type="text"
                    value={addressInput}
                    onChange={e => setAddressInput(e.target.value)}
                    placeholder={t('enterAddress', lang)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 12,
                      color: '#fff',
                      fontSize: 13,
                      fontFamily: 'monospace',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                    disabled={!!editingAddress}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => {
                      setShowAddressModal(false)
                      setEditingAddress(null)
                      setAddressLabelInput("")
                      setAddressInput("")
                    }}
                    style={{
                      flex: 1,
                      padding: '12px 16px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: 12,
                      color: 'rgba(255, 255, 255, 0.7)',
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: 'pointer'
                    }}
                  >
                    {t('cancel', lang)}
                  </button>
                  <button
                    onClick={handleSaveAddress}
                    disabled={!addressInput.trim()}
                    style={{
                      flex: 1,
                      padding: '12px 16px',
                      background: addressInput.trim() ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(255, 255, 255, 0.1)',
                      border: 'none',
                      borderRadius: 12,
                      color: addressInput.trim() ? '#fff' : 'rgba(255, 255, 255, 0.3)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: addressInput.trim() ? 'pointer' : 'not-allowed'
                    }}
                  >
                    {t('saveAddress', lang)}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        <div style={styles.header}>
          <button 
            onClick={() => setView(addressBookReturnView)}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 4 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <h3 style={styles.headerTitle}>{t('addressBook', lang)}</h3>
          <button 
            onClick={openAddModal}
            style={{ background: 'none', border: 'none', color: '#10b981', cursor: 'pointer', padding: 4 }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
        </div>

        <div style={{ padding: '0 16px 16px' }}>
          {/* Search Input */}
          <div style={{ position: 'relative', marginBottom: 20 }}>
            <svg 
              width="16" 
              height="16" 
              viewBox="0 0 24 24" 
              fill="none" 
              stroke="rgba(255, 255, 255, 0.4)" 
              strokeWidth="2"
              style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
            >
              <circle cx="11" cy="11" r="8"/>
              <line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              type="text"
              value={addressBookSearch}
              onChange={e => setAddressBookSearch(e.target.value)}
              placeholder={t('searchAddress', lang)}
              style={{
                width: '100%',
                padding: '12px 14px 12px 42px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 12,
                color: '#fff',
                fontSize: 14,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* My Wallets Section - Show vault if on masterkey, show masterkey if on vault */}
          {!addressBookSearch && multisigPda && vaultPda && wallet && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ 
                fontSize: 12, 
                fontWeight: 500, 
                color: 'rgba(255, 255, 255, 0.4)', 
                textTransform: 'uppercase', 
                letterSpacing: '0.5px',
                marginBottom: 12 
              }}>
                {t('myWallets', lang)}
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 16,
                overflow: 'hidden'
              }}>
                <div
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    transition: 'background 0.2s'
                  }}
                  onClick={() => handleSelectAddress(activeWallet === "master" ? vaultPda : wallet.publicKey.toBase58())}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                    <div style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: activeWallet === "master" 
                        ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(5, 150, 105, 0.2) 100%)'
                        : 'linear-gradient(135deg, rgba(153, 69, 255, 0.2) 0%, rgba(20, 241, 149, 0.2) 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      {activeWallet === "master" ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                          <path d="M7 11V7a5 5 0 0110 0v4"/>
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9945FF" strokeWidth="2">
                          <rect x="2" y="5" width="20" height="14" rx="2"/>
                          <path d="M2 10h20"/>
                        </svg>
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ 
                        fontSize: 14, 
                        fontWeight: 500, 
                        color: '#fff',
                        marginBottom: 2,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}>
                        {activeWallet === "master" ? t('myVault', lang) : t('myMasterKey', lang)}
                      </div>
                      <div style={{ 
                        fontSize: 12, 
                        color: 'rgba(255, 255, 255, 0.4)',
                        fontFamily: 'monospace',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}>
                        {activeWallet === "master" 
                          ? `${vaultPda.slice(0, 8)}...${vaultPda.slice(-8)}`
                          : `${wallet.publicKey.toBase58().slice(0, 8)}...${wallet.publicKey.toBase58().slice(-8)}`
                        }
                      </div>
                    </div>
                  </div>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.3)" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </div>
              </div>
            </div>
          )}

          {/* Recently Used Section */}
          {sortedRecentAddresses.length > 0 && !addressBookSearch && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ 
                fontSize: 12, 
                fontWeight: 500, 
                color: 'rgba(255, 255, 255, 0.4)', 
                textTransform: 'uppercase', 
                letterSpacing: '0.5px',
                marginBottom: 12 
              }}>
                {t('recentlyUsed', lang)}
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 16,
                overflow: 'hidden'
              }}>
                {sortedRecentAddresses.map((addr, idx) => (
                  <div
                    key={addr.address}
                    style={{
                      padding: '14px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: idx < sortedRecentAddresses.length - 1 ? '1px solid rgba(255, 255, 255, 0.06)' : 'none',
                      cursor: 'pointer',
                      transition: 'background 0.2s'
                    }}
                    onClick={() => handleSelectAddress(addr.address)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                      <div style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(5, 150, 105, 0.2) 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <path d="M12 8v4l3 3"/>
                          <circle cx="12" cy="12" r="10"/>
                        </svg>
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ 
                          fontSize: 14, 
                          fontWeight: 500, 
                          color: '#fff',
                          marginBottom: 2,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {addr.label || t('noLabel', lang)}
                        </div>
                        <div style={{ 
                          fontSize: 12, 
                          color: 'rgba(255, 255, 255, 0.4)',
                          fontFamily: 'monospace',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {addr.address.slice(0, 8)}...{addr.address.slice(-8)}
                        </div>
                      </div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.3)" strokeWidth="2">
                      <polyline points="9 18 15 12 9 6"/>
                    </svg>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Saved Addresses Section */}
          <div>
            <div style={{ 
              fontSize: 12, 
              fontWeight: 500, 
              color: 'rgba(255, 255, 255, 0.4)', 
              textTransform: 'uppercase', 
              letterSpacing: '0.5px',
              marginBottom: 12 
            }}>
              {t('savedAddresses', lang)}
            </div>

            {filteredAddresses.length === 0 ? (
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 16,
                padding: '40px 20px',
                textAlign: 'center'
              }}>
                <div style={{
                  width: 48,
                  height: 48,
                  margin: '0 auto 16px',
                  borderRadius: 12,
                  background: 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.3)" strokeWidth="2">
                    <path d="M4 19.5A2.5 2.5 0 016.5 17H20"/>
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>
                  </svg>
                </div>
                <p style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.5)', margin: 0 }}>
                  {t('noSavedAddresses', lang)}
                </p>
              </div>
            ) : (
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 16,
                overflow: 'hidden'
              }}>
                {filteredAddresses.map((addr, idx) => (
                  <div
                    key={addr.address}
                    style={{
                      padding: '14px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: idx < filteredAddresses.length - 1 ? '1px solid rgba(255, 255, 255, 0.06)' : 'none'
                    }}
                  >
                    <div 
                      style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, cursor: 'pointer' }}
                      onClick={() => handleSelectAddress(addr.address)}
                    >
                      <div style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: 'rgba(255, 255, 255, 0.05)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                          <rect x="2" y="5" width="20" height="14" rx="2"/>
                          <path d="M2 10h20"/>
                        </svg>
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ 
                          fontSize: 14, 
                          fontWeight: 500, 
                          color: '#fff',
                          marginBottom: 2,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {addr.label || t('noLabel', lang)}
                        </div>
                        <div style={{ 
                          fontSize: 12, 
                          color: 'rgba(255, 255, 255, 0.4)',
                          fontFamily: 'monospace',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {addr.address.slice(0, 8)}...{addr.address.slice(-8)}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        onClick={() => openEditModal(addr)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                          <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                          <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
                        </svg>
                      </button>
                      <button
                        onClick={() => handleDeleteAddress(addr.address)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: 'rgba(239, 68, 68, 0.1)',
                          border: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6"/>
                          <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (view === "receive") {
    const displayAddress = multisigPda ? vaultPda : wallet?.publicKey.toBase58() || ""
    
    // Create SOL token for receive list
    const solTokenForReceive = {
      mint: "So11111111111111111111111111111111111111112",
      symbol: "SOL",
      name: "Solana",
      logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png"
    }
    
    // All tokens available for receive (any SPL token)
    const allReceiveTokens = [solTokenForReceive, ...tokens.map(t => ({ mint: t.mint, symbol: t.symbol, name: t.name, logoURI: t.logoURI }))]
    const filteredReceiveTokens = tokenSearchQuery 
      ? allReceiveTokens.filter(t => 
          t.symbol.toLowerCase().includes(tokenSearchQuery.toLowerCase()) ||
          t.name.toLowerCase().includes(tokenSearchQuery.toLowerCase())
        )
      : allReceiveTokens

    // Step 1: Token Selection
    if (!receiveSelectedToken) {
      return (
        <div style={styles.container}>
          {/* Header */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
          }}>
            <div style={{ width: 32 }} />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>{t('receive', lang)}</h3>
            <button 
              onClick={() => { setView("main"); setReceiveSelectedToken(null); setTokenSearchQuery(""); }}
              style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.5)', cursor: 'pointer', fontSize: 13 }}
            >
              {t('close', lang)}
            </button>
          </div>

          {/* Search */}
          <div style={{ padding: '16px 20px 0' }}>
            <div style={{ position: 'relative' }}>
              <svg 
                width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2"
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
              >
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                type="text"
                value={tokenSearchQuery}
                onChange={e => setTokenSearchQuery(e.target.value)}
                placeholder={t('searchAddress', lang).replace('...', '')}
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 42px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: 12,
                  color: '#fff',
                  fontSize: 14,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          {/* Token List */}
          <div style={{ padding: '16px 20px', flex: 1, overflowY: 'auto' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredReceiveTokens.map(token => (
                <button
                  key={token.mint}
                  onClick={() => setReceiveSelectedToken(token as TokenData)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '14px 16px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                    borderRadius: 16,
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    width: '100%',
                    textAlign: 'left'
                  }}
                >
                  {/* Token Logo */}
                  <div style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: token.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : 'rgba(255, 255, 255, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0
                  }}>
                    {token.logoURI ? (
                      <img 
                        src={token.logoURI} 
                        alt={token.symbol}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                    ) : (
                      <span style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>{token.symbol.slice(0, 2)}</span>
                    )}
                  </div>
                  
                  {/* Token Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{token.symbol}</div>
                    <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {token.mint.slice(0, 8)}...{token.mint.slice(-4)}
                    </div>
                  </div>

                  {/* QR Icon + Copy Icon */}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <div style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: 'rgba(255, 255, 255, 0.05)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                        <rect x="3" y="3" width="7" height="7"/>
                        <rect x="14" y="3" width="7" height="7"/>
                        <rect x="14" y="14" width="7" height="7"/>
                        <rect x="3" y="14" width="7" height="7"/>
                      </svg>
                    </div>
                    <div style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: 'rgba(255, 255, 255, 0.05)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2"/>
                        <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                      </svg>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Close Button */}
          <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <button
              onClick={() => { setView("main"); setReceiveSelectedToken(null); setTokenSearchQuery(""); }}
              style={{
                width: '100%',
                padding: '14px',
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: 14,
                color: 'rgba(255, 255, 255, 0.8)',
                fontSize: 15,
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              {t('close', lang)}
            </button>
          </div>
        </div>
      )
    }

    // Step 2: Show QR Code for selected token
    return (
      <div style={styles.container}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <button 
            onClick={() => setReceiveSelectedToken(null)}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 4 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <h3 style={{ flex: 1, textAlign: 'center', margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>
            {t('receive', lang)}
          </h3>
          <div style={{ width: 28 }} />
        </div>

        <div style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {/* QR Code with logo overlay */}
          <div style={{ 
            position: 'relative',
            background: '#fff', 
            padding: 16, 
            borderRadius: 20, 
            marginBottom: 24,
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)'
          }}>
            <QRCodeSVG value={displayAddress} size={180} level="M" />
            {/* Token logo overlay in center */}
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 48,
              height: 48,
              borderRadius: 12,
              background: receiveSelectedToken.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              border: '3px solid #fff',
              boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
            }}>
              {receiveSelectedToken.logoURI ? (
                <img src={receiveSelectedToken.logoURI} alt={receiveSelectedToken.symbol} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ fontSize: 18, fontWeight: 700, color: receiveSelectedToken.symbol === "SOL" ? '#fff' : '#000' }}>
                  {receiveSelectedToken.symbol.slice(0, 2)}
                </span>
              )}
            </div>
          </div>
          
          {/* Token Info */}
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: '#fff', marginBottom: 4 }}>
              {receiveSelectedToken.symbol}
            </div>
            <div style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.5)' }}>
              {multisigPda ? t('yourSecureVaultAddress', lang) : t('yourAddress', lang)}
            </div>
          </div>

          {/* Address Display */}
          <div style={{ 
            width: '100%',
            background: 'rgba(255, 255, 255, 0.03)', 
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '16px',
            marginBottom: 20
          }}>
            <div style={{ 
              fontSize: 14, 
              fontFamily: 'monospace', 
              color: '#fff',
              wordBreak: 'break-all',
              textAlign: 'center',
              lineHeight: 1.6
            }}>
              {displayAddress}
            </div>
          </div>

          {/* Copy Button */}
          <button 
            onClick={() => {
              navigator.clipboard.writeText(displayAddress)
              setStatus(t('copiedToClipboard', lang))
              setTimeout(() => setStatus(""), 2000)
            }}
            style={{
              width: '100%',
              padding: '14px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 14,
              color: '#fff',
              fontSize: 15,
              fontWeight: 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="9" width="13" height="13" rx="2"/>
              <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
            </svg>
            {t('copyAddress', lang)}
          </button>
          
          {status && (
            <div style={{ marginTop: 16, fontSize: 13, color: '#10b981', textAlign: 'center' }}>
              {status}
            </div>
          )}

          {/* Info Note */}
          <p style={{ 
            marginTop: 20, 
            fontSize: 12, 
            color: 'rgba(255, 255, 255, 0.4)', 
            textAlign: 'center',
            lineHeight: 1.5
          }}>
            This address can only be used to receive compatible SPL tokens.
          </p>
        </div>
      </div>
    )
  }

  // ========== BUY CRYPTO VIEW ==========
  if (view === "buy") {
    const selectedWalletAddress = wallet?.publicKey.toBase58() || ''
    
    // Quick amount presets
    const amountPresets = ["50", "100", "250", "500"]
    
    const handleBuyConfirm = () => {
      if (!selectedWalletAddress) {
        setStatus('No wallet address available')
        return
      }
      if (!buySelectedToken) {
        setStatus('Please select a token to buy')
        return
      }
      
      // Transak URL with parameters - much easier approval process than MoonPay
      const transakParams = new URLSearchParams({
        apiKey: '5c846b39-6783-4dff-9433-182545fd76d0', // Transak staging key - get production key from dashboard.transak.com
        network: 'solana',
        defaultCryptoCurrency: buySelectedToken.symbol,
        cryptoCurrencyList: 'SOL,USDC',
        walletAddress: selectedWalletAddress,
        disableWalletAddressForm: 'true',
        defaultFiatAmount: buyAmount,
        defaultFiatCurrency: 'USD',
        themeColor: '22c55e',
        colorMode: 'DARK',
        productsAvailed: 'BUY',
        defaultPaymentMethod: buyPaymentMethod === 'card' ? 'credit_debit_card' : buyPaymentMethod === 'apple_pay' ? 'apple_pay' : 'google_pay',
        hideMenu: 'true',
        exchangeScreenTitle: 'Buy Crypto'
      })
      
      const transakUrl = `https://global.transak.com/?${transakParams.toString()}`
      
      // Open Transak in new tab
      chrome.tabs.create({ url: transakUrl })
    }
    
    return (
      <div style={styles.container}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <div style={{ width: 28 }} />
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>{t('buy', lang)}</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.5)', cursor: 'pointer', fontSize: 13 }}
          >
            {t('close', lang)}
          </button>
        </div>

        <div style={{ padding: '16px', flex: 1, overflowY: 'auto' }}>
          {/* Token Selection Card */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '12px 14px',
            marginBottom: 12
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>You're buying</span>
            </div>
            
            <div style={{ display: 'flex', gap: 8 }}>
              {buyableTokens.map((token) => (
                <button
                  key={token.symbol}
                  onClick={() => setBuySelectedToken(token)}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px',
                    borderRadius: 12,
                    border: buySelectedToken?.symbol === token.symbol 
                      ? '1px solid rgba(255, 255, 255, 0.2)' 
                      : '1px solid rgba(255, 255, 255, 0.06)',
                    background: buySelectedToken?.symbol === token.symbol 
                      ? 'rgba(255, 255, 255, 0.1)' 
                      : 'rgba(255, 255, 255, 0.03)',
                    color: '#fff',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: token.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF, #14F195)' : 'rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden'
                  }}>
                    <img 
                      src={token.logoURI} 
                      alt={token.symbol}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{token.symbol}</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>{token.name}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Amount Card */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '12px 14px',
            marginBottom: 12
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>Amount (USD)</span>
            </div>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <input
                type="text"
                inputMode="decimal"
                value={buyAmount}
                onChange={(e) => {
                  const value = e.target.value.replace(/[^0-9.]/g, '')
                  setBuyAmount(value)
                }}
                placeholder="0"
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  fontSize: 28,
                  fontWeight: 600,
                  color: '#fff',
                  padding: 0
                }}
              />
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                background: 'rgba(255, 255, 255, 0.05)',
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 600,
                color: '#fff'
              }}>
                <span style={{ color: 'rgba(255,255,255,0.6)' }}>$</span>
                USD
              </div>
            </div>
            
            {/* Amount Presets */}
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              {amountPresets.map((preset) => (
                <button
                  key={preset}
                  onClick={() => setBuyAmount(preset)}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: 10,
                    border: buyAmount === preset 
                      ? '1px solid rgba(255, 255, 255, 0.2)' 
                      : '1px solid rgba(255, 255, 255, 0.06)',
                    background: buyAmount === preset 
                      ? 'rgba(255, 255, 255, 0.1)' 
                      : 'transparent',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  ${preset}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Method Card */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '12px 14px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>Pay with</span>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/* Credit/Debit Card */}
              <button
                onClick={() => setBuyPaymentMethod("card")}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  background: buyPaymentMethod === "card" ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.03)',
                  border: buyPaymentMethod === "card" ? '1px solid rgba(255,255,255,0.2)' : '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 12,
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: buyPaymentMethod === "card" ? '#22c55e' : 'rgba(255,255,255,0.2)'
                  }} />
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>Credit or Debit Card</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>Visa, Mastercard, Discover</div>
                  </div>
                </div>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="2">
                  <rect x="1" y="4" width="22" height="16" rx="2"/>
                  <line x1="1" y1="10" x2="23" y2="10"/>
                </svg>
              </button>

              {/* Apple Pay */}
              <button
                onClick={() => setBuyPaymentMethod("apple_pay")}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  background: buyPaymentMethod === "apple_pay" ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.03)',
                  border: buyPaymentMethod === "apple_pay" ? '1px solid rgba(255,255,255,0.2)' : '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 12,
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: buyPaymentMethod === "apple_pay" ? '#22c55e' : 'rgba(255,255,255,0.2)'
                  }} />
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>Apple Pay</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>Fast and secure</div>
                  </div>
                </div>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="rgba(255,255,255,0.4)">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83"/>
                </svg>
              </button>

              {/* Google Pay */}
              <button
                onClick={() => setBuyPaymentMethod("google_pay")}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  background: buyPaymentMethod === "google_pay" ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.03)',
                  border: buyPaymentMethod === "google_pay" ? '1px solid rgba(255,255,255,0.2)' : '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 12,
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: buyPaymentMethod === "google_pay" ? '#22c55e' : 'rgba(255,255,255,0.2)'
                  }} />
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>Google Pay</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>Fast checkout</div>
                  </div>
                </div>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="rgba(255,255,255,0.4)"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="rgba(255,255,255,0.3)"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="rgba(255,255,255,0.3)"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="rgba(255,255,255,0.4)"/>
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Provider Badge + Continue Button */}
        <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            marginBottom: 14,
            fontSize: 11,
            color: 'rgba(255,255,255,0.35)'
          }}>
            <span>Powered by</span>
            <span style={{ fontWeight: 600, color: 'rgba(255,255,255,0.5)' }}>Transak</span>
          </div>
          
          <button
            onClick={handleBuyConfirm}
            disabled={!buySelectedToken || !buyAmount || parseFloat(buyAmount) <= 0}
            style={{
              width: '100%',
              padding: '16px',
              background: (!buySelectedToken || !buyAmount || parseFloat(buyAmount) <= 0) 
                ? 'rgba(255, 255, 255, 0.1)' 
                : 'rgba(255, 255, 255, 0.9)',
              border: 'none',
              borderRadius: 14,
              color: (!buySelectedToken || !buyAmount || parseFloat(buyAmount) <= 0) 
                ? 'rgba(255, 255, 255, 0.3)' 
                : '#000',
              fontSize: 16,
              fontWeight: 600,
              cursor: (!buySelectedToken || !buyAmount || parseFloat(buyAmount) <= 0) 
                ? 'not-allowed' 
                : 'pointer'
            }}
          >
            Continue
          </button>
        </div>

        {/* Status Message */}
        {status && (
          <div style={{
            padding: '0 20px 16px',
            textAlign: 'center',
            fontSize: 13,
            color: status.includes('error') || status.includes('Error') ? '#ef4444' : '#10b981'
          }}>
            {status}
          </div>
        )}
      </div>
    )
  }

  if (view === "swap") {
    // All available tokens including SOL for swap
    const solTokenForSwap = {
      mint: "So11111111111111111111111111111111111111112",
      symbol: "SOL",
      name: "Solana",
      amount: activeWallet === "master" ? balance : vaultBalance,
      decimals: 9,
      price: solPrice,
      value: (activeWallet === "master" ? balance : vaultBalance) * solPrice,
      logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png"
    }
    const allSwapTokens = [solTokenForSwap, ...tokens].filter(t => t.amount > 0)

    // Fetch Jupiter quote when amount changes - using enhanced swap module
    const fetchSwapQuote = async (amount?: string) => {
      const amountToUse = amount ?? swapAmount
      if (!swapFromToken || !swapToToken || !amountToUse || parseFloat(amountToUse) <= 0) {
        setSwapQuote(null)
        return
      }
      
      // Note: We allow quote fetching even with insufficient balance
      // so users can see the rates. Balance is validated at swap time.

      // Validate decimals
      const fromDecimals = swapFromToken.decimals ?? 9
      
      setSwapLoading(true)
      try {
        const amountInSmallestUnit = Math.floor(
          parseFloat(amountToUse) * Math.pow(10, fromDecimals)
        ).toString()
        
        const quote = await getSwapQuote({
          inputMint: swapFromToken.mint,
          outputMint: swapToToken.mint,
          amount: amountInSmallestUnit,
          slippageBps: swapSlippage,
          restrictIntermediateTokens: true,  // Safer routing
        })
        
        setSwapQuote(quote)
      } catch (error) {
        console.error('Error fetching swap quote:', error)
        setSwapQuote(null)
      }
      setSwapLoading(false)
    }
    
    // Execute the swap
    const handleExecuteSwap = async () => {
      if (!swapQuote || !swapFromToken || !swapToToken || !wallet) return
      
      setSwapExecuting(true)
      setSwapResult(null)
      
      try {
        // Build the swap transaction
        const swapTx = await buildSwapTransaction({
          quote: swapQuote,
          userPublicKey: wallet.publicKey.toBase58(),
          priorityLevel: swapPriorityLevel,
          dynamicComputeUnitLimit: true,
          wrapAndUnwrapSol: true,
        })
        
        // Sign and execute
        const result = await executeSwap(swapTx, wallet, connection)
        
        setSwapResult(result)
        
        if (result.success) {
          // Refresh balances after successful swap
          setTimeout(async () => {
            if (wallet) {
              const newBalance = await connection.getBalance(wallet.publicKey)
              setBalance(newBalance / 1e9)
            }
          }, 2000)
        }
      } catch (error) {
        console.error('Swap execution error:', error)
        setSwapResult({
          success: false,
          error: getSwapErrorMessage(error),
        })
      }
      
      setSwapExecuting(false)
      setSwapConfirming(false)
    }
    
    // Reset swap state
    const resetSwap = () => {
      setSwapFromToken(null)
      setSwapToToken(null)
      setSwapFromTokenDetail(null)
      setSwapToTokenDetail(null)
      setSwapAmount("")
      setSwapQuote(null)
      setSwapConfirming(false)
      setSwapExecuting(false)
      setSwapResult(null)
      setSwapShowSettings(false)
    }
    
    // Get output amount formatted for display
    const getOutputAmount = (): string => {
      if (!swapQuote) return "0"
      const outDecimals = swapToToken?.decimals || (swapToToken?.mint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" ? 6 : 9)
      return formatAmountDisplay(swapQuote.outAmount, outDecimals)
    }
    
    // Get minimum received (after slippage)
    const getMinimumReceived = (): string => {
      if (!swapQuote) return "0"
      const outDecimals = swapToToken?.decimals || (swapToToken?.mint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" ? 6 : 9)
      return formatAmountDisplay(swapQuote.otherAmountThreshold, outDecimals)
    }
    
    // Get price impact level for styling
    const priceImpactLevel: PriceImpactLevel = swapQuote 
      ? getPriceImpactLevel(swapQuote.priceImpactPct) 
      : "safe"
    
    // Format price impact percentage
    const getPriceImpactDisplay = (): string => {
      if (!swapQuote) return "0%"
      const impact = parseFloat(swapQuote.priceImpactPct)
      return `${impact < 0.01 ? "<0.01" : impact.toFixed(2)}%`
    }
    
    // Get slippage display text
    const getSlippageDisplay = (): string => {
      return `${(swapSlippage / 100).toFixed(1)}%`
    }

    // Token selector modal
    if (swapSelectingToken) {
      const tokenList = swapSelectingToken === "from" ? allSwapTokens : [...popularTokens, ...tokens]
      
      // Check if search query looks like a mint address (32-44 chars, base58)
      const isMintAddress = tokenSearchQuery.length >= 32 && tokenSearchQuery.length <= 44 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(tokenSearchQuery)
      
      const filteredSwapTokens = tokenSearchQuery 
        ? tokenList.filter(t => 
            t.symbol.toLowerCase().includes(tokenSearchQuery.toLowerCase()) ||
            t.name.toLowerCase().includes(tokenSearchQuery.toLowerCase()) ||
            t.mint.toLowerCase() === tokenSearchQuery.toLowerCase()
          )
        : tokenList
      
      // Add searched token to results if found and not already in list
      const displayTokens = searchedToken && !filteredSwapTokens.some(t => t.mint === searchedToken.mint)
        ? [searchedToken, ...filteredSwapTokens]
        : filteredSwapTokens
      
      // Look up token when mint address is pasted - try multiple sources
      const handleTokenSearch = async (query: string) => {
        // Validate it looks like a Solana address (base58, 32-44 chars)
        if (query.length >= 32 && query.length <= 44 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(query)) {
          setSearchingToken(true)
          setSearchedToken(null)
          
          try {
            // Try Jupiter's token API first
            let tokenData = null
            
            // Method 1: Jupiter token endpoint
            try {
              const jupResponse = await fetch(`https://tokens.jup.ag/token/${query}`)
              if (jupResponse.ok) {
                const data = await jupResponse.json()
                if (data && data.symbol) {
                  tokenData = {
                    mint: data.address || query,
                    symbol: data.symbol,
                    name: data.name || data.symbol,
                    logoURI: data.logoURI,
                    decimals: data.decimals || 9
                  }
                }
              }
            } catch (e) {
              console.log('Jupiter token lookup failed, trying alternatives...')
            }
            
            // Method 2: Try Jupiter strict token list search
            if (!tokenData) {
              try {
                const searchResponse = await fetch(`https://tokens.jup.ag/tokens?tags=verified&mint=${query}`)
                if (searchResponse.ok) {
                  const tokens = await searchResponse.json()
                  if (tokens && tokens.length > 0) {
                    const t = tokens[0]
                    tokenData = {
                      mint: t.address || query,
                      symbol: t.symbol,
                      name: t.name || t.symbol,
                      logoURI: t.logoURI,
                      decimals: t.decimals || 9
                    }
                  }
                }
              } catch (e) {
                console.log('Jupiter search failed...')
              }
            }
            
            // Method 3: Try DexScreener API (good for pump.fun tokens) - includes rich data
            if (!tokenData) {
              try {
                const dexResponse = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${query}`)
                if (dexResponse.ok) {
                  const dexData = await dexResponse.json()
                  if (dexData?.pairs && dexData.pairs.length > 0) {
                    // Find the pair where our token is either base or quote
                    const pair = dexData.pairs[0]
                    const isBase = pair.baseToken?.address?.toLowerCase() === query.toLowerCase()
                    const token = isBase ? pair.baseToken : pair.quoteToken
                    if (token) {
                      // Pump.fun tokens end with "pump" and have 6 decimals
                      const isPumpFun = query.toLowerCase().endsWith('pump')
                      tokenData = {
                        mint: query,
                        symbol: token.symbol || 'UNKNOWN',
                        name: token.name || token.symbol || 'Unknown Token',
                        logoURI: pair.info?.imageUrl || undefined,
                        bannerURI: pair.info?.header || undefined,
                        decimals: isPumpFun ? 6 : 9, // Pump.fun tokens have 6 decimals
                        price: isBase ? parseFloat(pair.priceUsd || '0') : undefined,
                        marketCap: pair.marketCap ? parseFloat(pair.marketCap) : (pair.fdv ? parseFloat(pair.fdv) : undefined),
                        liquidity: pair.liquidity?.usd ? parseFloat(pair.liquidity.usd) : undefined,
                        volume24h: pair.volume?.h24 ? parseFloat(pair.volume.h24) : undefined,
                        priceChange24h: pair.priceChange?.h24 ? parseFloat(pair.priceChange.h24) : undefined,
                        dexId: pair.dexId || undefined,
                        socials: pair.info?.socials ? {
                          twitter: pair.info.socials.find((s: any) => s.type === 'twitter')?.url,
                          telegram: pair.info.socials.find((s: any) => s.type === 'telegram')?.url,
                          discord: pair.info.socials.find((s: any) => s.type === 'discord')?.url,
                          website: pair.info.websites?.[0]?.url
                        } : undefined
                      }
                    }
                  }
                }
              } catch (e) {
                console.log('DexScreener lookup failed...')
              }
            }
            
            // Method 4: If all else fails, try to get token info from chain
            if (!tokenData) {
              try {
                // At minimum, create a basic entry so user can still try to swap
                // Jupiter might still be able to route it even if not in their token list
                // Pump.fun tokens end with "pump" and have 6 decimals
                const isPumpFun = query.toLowerCase().endsWith('pump')
                tokenData = {
                  mint: query,
                  symbol: query.slice(0, 4).toUpperCase() + '...',
                  name: `Token ${query.slice(0, 6)}...${query.slice(-4)}`,
                  logoURI: undefined,
                  decimals: isPumpFun ? 6 : 9
                }
              } catch (e) {
                console.log('Fallback failed...')
              }
            }
            
            if (tokenData) {
              setSearchedToken(tokenData)
            }
          } catch (error) {
            console.error('Error looking up token:', error)
          }
          setSearchingToken(false)
        }
      }

      return (
        <div style={styles.container}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
          }}>
            <button 
              onClick={() => { setSwapSelectingToken(null); setTokenSearchQuery(""); setSearchedToken(null); }}
              style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 4 }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="15 18 9 12 15 6"/>
              </svg>
            </button>
            <h3 style={{ flex: 1, textAlign: 'center', margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>
              {swapSelectingToken === "from" ? "You pay" : "You receive"}
            </h3>
            <div style={{ width: 28 }} />
          </div>

          <div style={{ padding: '16px 20px 0' }}>
            <div style={{ position: 'relative' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="2" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}>
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                type="text"
                value={tokenSearchQuery}
                onChange={e => {
                  const val = e.target.value
                  setTokenSearchQuery(val)
                  setSearchedToken(null)
                  // Auto-lookup if it looks like a mint address
                  if (val.length >= 32) {
                    handleTokenSearch(val)
                  }
                }}
                placeholder="Search or paste token address..."
                style={{ width: '100%', padding: '12px 14px 12px 42px', background: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 12, color: '#fff', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div style={{ padding: '16px 20px', flex: 1, overflowY: 'auto' }}>
            {searchingToken && (
              <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255, 255, 255, 0.5)' }}>
                <div style={{ marginBottom: 8 }}>Looking up token...</div>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {displayTokens.map(token => {
                const hasBanner = 'bannerURI' in token && token.bannerURI
                return (
                <button
                  key={token.mint}
                  onClick={async () => {
                    // Set the token first
                    if (swapSelectingToken === "from") {
                      setSwapFromToken(token as TokenData)
                      setSwapFromTokenDetail(null)
                      // Fetch detail data in background
                      setLoadingSwapTokenDetail("from")
                      try {
                        const detail = await fetchTokenDetailData(token.mint)
                        if (detail) setSwapFromTokenDetail(detail)
                      } catch (e) { console.log('Failed to fetch from token detail') }
                      setLoadingSwapTokenDetail(null)
                    } else {
                      setSwapToToken(token)
                      setSwapToTokenDetail(null)
                      // Fetch detail data in background
                      setLoadingSwapTokenDetail("to")
                      try {
                        const detail = await fetchTokenDetailData(token.mint)
                        if (detail) setSwapToTokenDetail(detail)
                      } catch (e) { console.log('Failed to fetch to token detail') }
                      setLoadingSwapTokenDetail(null)
                    }
                    setSwapSelectingToken(null)
                    setTokenSearchQuery("")
                    setSearchedToken(null)
                    setSwapQuote(null)
                  }}
                  style={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '14px 16px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                    borderRadius: 16,
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    overflow: 'hidden'
                  }}
                >
                  {/* Banner Background */}
                  {hasBanner && (
                    <div style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundImage: `url(${token.bannerURI})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      opacity: 0.15,
                      zIndex: 0
                    }} />
                  )}
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: token.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : 'rgba(255, 255, 255, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    position: 'relative',
                    zIndex: 1,
                    flexShrink: 0
                  }}>
                    {token.logoURI ? (
                      <img src={token.logoURI} alt={token.symbol} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>{token.symbol.slice(0, 2)}</span>
                    )}
                  </div>
                  <div style={{ flex: 1, position: 'relative', zIndex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{token.symbol}</div>
                    <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>{token.name}</div>
                  </div>
                  {'amount' in token && (
                    <div style={{ textAlign: 'right', position: 'relative', zIndex: 1 }}>
                      <div style={{ fontSize: 14, color: '#fff' }}>{(token as TokenData).amount.toFixed(4)}</div>
                    </div>
                  )}
                  {/* Show price if available */}
                  {'price' in token && token.price && !('amount' in token) && (
                    <div style={{ textAlign: 'right', position: 'relative', zIndex: 1 }}>
                      <div style={{ fontSize: 13, color: '#fff' }}>${token.price < 0.01 ? token.price.toExponential(2) : token.price.toFixed(4)}</div>
                      {'priceChange24h' in token && token.priceChange24h !== undefined && (
                        <div style={{ 
                          fontSize: 11, 
                          color: token.priceChange24h >= 0 ? '#22c55e' : '#ef4444' 
                        }}>
                          {token.priceChange24h >= 0 ? '+' : ''}{token.priceChange24h.toFixed(2)}%
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
              })}
              {!searchingToken && displayTokens.length === 0 && tokenSearchQuery && (
                <div style={{ textAlign: 'center', padding: 40, color: 'rgba(255, 255, 255, 0.4)' }}>
                  <div style={{ marginBottom: 8 }}>No tokens found</div>
                  <div style={{ fontSize: 12 }}>Try pasting a valid token address</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )
    }

    // Swap Result Screen (Success/Error)
    if (swapResult) {
      return (
        <div style={styles.container}>
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center'
          }}>
            {/* Status Icon */}
            <div style={{
              width: 80,
              height: 80,
              borderRadius: '50%',
              background: swapResult.success 
                ? 'rgba(34, 197, 94, 0.15)' 
                : 'rgba(239, 68, 68, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 24
            }}>
              {swapResult.success ? (
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              ) : (
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              )}
            </div>
            
            <h2 style={{ 
              margin: '0 0 8px', 
              fontSize: 22, 
              fontWeight: 700, 
              color: swapResult.success ? '#22c55e' : '#ef4444' 
            }}>
              {swapResult.success ? 'Swap Successful!' : 'Swap Failed'}
            </h2>
            
            {swapResult.success && swapFromToken && swapToToken && (
              <p style={{ margin: '0 0 16px', fontSize: 14, color: 'rgba(255, 255, 255, 0.6)' }}>
                Swapped {swapAmount} {swapFromToken.symbol} for ~{getOutputAmount()} {swapToToken.symbol}
              </p>
            )}
            
            {swapResult.error && (
              <p style={{ 
                margin: '0 0 16px', 
                fontSize: 14, 
                color: 'rgba(255, 255, 255, 0.6)',
                padding: '12px 16px',
                background: 'rgba(239, 68, 68, 0.1)',
                borderRadius: 12,
                maxWidth: 280
              }}>
                {swapResult.error}
              </p>
            )}
            
            {swapResult.signature && (
              <button
                onClick={() => window.open(`https://solscan.io/tx/${swapResult.signature}`, '_blank')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 16px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 10,
                  color: 'rgba(255, 255, 255, 0.7)',
                  fontSize: 13,
                  cursor: 'pointer',
                  marginBottom: 24
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
                View Transaction
              </button>
            )}
          </div>
          
          <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <button
              onClick={() => { resetSwap(); setView("main"); }}
              style={{
                width: '100%',
                padding: '16px',
                background: 'rgba(255, 255, 255, 0.9)',
                border: 'none',
                borderRadius: 14,
                color: '#000',
                fontSize: 16,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Done
            </button>
          </div>
        </div>
      )
    }

    // Swap Confirmation Modal
    if (swapConfirming && swapQuote) {
      return (
        <div style={styles.container}>
          {/* Header */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
          }}>
            <button 
              onClick={() => setSwapConfirming(false)}
              disabled={swapExecuting}
              style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 4 }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="15 18 9 12 15 6"/>
              </svg>
            </button>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>Confirm Swap</h3>
            <div style={{ width: 28 }} />
          </div>

          <div style={{ padding: 20, flex: 1, overflowY: 'auto' }}>
            {/* Swap Summary */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 16,
              padding: 16,
              marginBottom: 16
            }}>
              {/* From Token */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: swapFromToken?.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF, #14F195)' : 'rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden'
                  }}>
                    {swapFromToken?.logoURI ? (
                      <img src={swapFromToken.logoURI} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>{swapFromToken?.symbol.slice(0, 2)}</span>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>You pay</div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>{swapFromToken?.symbol}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 18, fontWeight: 600, color: '#fff' }}>{swapAmount}</div>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                    ~{formatCurrency(parseFloat(swapAmount || '0') * (swapFromToken?.price || 0))}
                  </div>
                </div>
              </div>
              
              {/* Arrow */}
              <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2">
                    <path d="M12 5v14M19 12l-7 7-7-7"/>
                  </svg>
                </div>
              </div>
              
              {/* To Token */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: swapToToken?.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF, #14F195)' : 'rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden'
                  }}>
                    {swapToToken?.logoURI ? (
                      <img src={swapToToken.logoURI} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#fff' }}>{swapToToken?.symbol.slice(0, 2)}</span>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>You receive</div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>{swapToToken?.symbol}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 18, fontWeight: 600, color: '#22c55e' }}>{getOutputAmount()}</div>
                </div>
              </div>
            </div>

            {/* Swap Details */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 12,
              padding: '12px 14px',
              marginBottom: 16
            }}>
              {/* Rate */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Rate</span>
                <span style={{ color: '#fff' }}>
                  1 {swapFromToken?.symbol} ≈ {(() => {
                    const rate = calculateRate(
                      swapQuote.inAmount, 
                      swapQuote.outAmount, 
                      swapFromToken?.decimals || 9, 
                      swapToToken?.decimals || 9
                    )
                    // Format with thousand separators for large rates
                    if (rate >= 1000) {
                      return rate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                    } else if (rate >= 1) {
                      return rate.toFixed(4)
                    } else {
                      return rate.toFixed(6)
                    }
                  })()} {swapToToken?.symbol}
                </span>
              </div>
              
              {/* Price Impact */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Price Impact</span>
                <span style={{ 
                  color: priceImpactLevel === 'safe' ? '#22c55e' : 
                         priceImpactLevel === 'warning' ? '#f59e0b' : 
                         priceImpactLevel === 'danger' ? '#ef4444' : '#ef4444',
                  fontWeight: priceImpactLevel !== 'safe' ? 600 : 400
                }}>
                  {getPriceImpactDisplay()}
                </span>
              </div>
              
              {/* Minimum Received */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Minimum Received</span>
                <span style={{ color: '#fff' }}>{getMinimumReceived()} {swapToToken?.symbol}</span>
              </div>
              
              {/* Slippage */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Slippage Tolerance</span>
                <span style={{ color: '#fff' }}>{getSlippageDisplay()}</span>
              </div>
              
              {/* Route */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Route</span>
                <span style={{ color: '#fff' }}>{formatRoute(swapQuote.routePlan)}</span>
              </div>
              
              {/* Network Fee */}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Network Fee</span>
                <span style={{ color: '#fff' }}>~{estimateNetworkFee(swapPriorityLevel).toFixed(6)} SOL</span>
              </div>
            </div>

            {/* Price Impact Warning */}
            {priceImpactLevel !== 'safe' && (
              <div style={{
                padding: '12px 14px',
                background: priceImpactLevel === 'warning' ? 'rgba(245, 158, 11, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                border: `1px solid ${priceImpactLevel === 'warning' ? 'rgba(245, 158, 11, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                borderRadius: 12,
                marginBottom: 16
              }}>
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: 8,
                  color: priceImpactLevel === 'warning' ? '#f59e0b' : '#ef4444',
                  fontSize: 13,
                  fontWeight: 500
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/>
                    <line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                  {priceImpactLevel === 'warning' 
                    ? 'Price impact is high. You may receive significantly less.' 
                    : priceImpactLevel === 'extreme'
                    ? 'Extremely high price impact! You will lose a significant amount.'
                    : 'High price impact. Proceed with caution.'}
                </div>
              </div>
            )}
          </div>

          {/* Confirm Button */}
          <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <button
              onClick={handleExecuteSwap}
              disabled={swapExecuting || priceImpactLevel === 'extreme'}
              style={{
                width: '100%',
                padding: '16px',
                background: swapExecuting 
                  ? 'rgba(255, 255, 255, 0.1)' 
                  : priceImpactLevel === 'extreme'
                  ? 'rgba(239, 68, 68, 0.3)'
                  : priceImpactLevel === 'danger'
                  ? 'linear-gradient(135deg, #ef4444, #dc2626)'
                  : 'rgba(255, 255, 255, 0.9)',
                border: 'none',
                borderRadius: 14,
                color: swapExecuting 
                  ? 'rgba(255, 255, 255, 0.3)' 
                  : priceImpactLevel === 'extreme' 
                  ? 'rgba(255, 255, 255, 0.3)'
                  : priceImpactLevel === 'danger'
                  ? '#fff'
                  : '#000',
                fontSize: 16,
                fontWeight: 600,
                cursor: swapExecuting || priceImpactLevel === 'extreme' ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8
              }}
            >
              {swapExecuting ? (
                <>
                  <div style={{
                    width: 18,
                    height: 18,
                    border: '2px solid rgba(255,255,255,0.3)',
                    borderTopColor: 'rgba(255,255,255,0.8)',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite'
                  }} />
                  Swapping...
                </>
              ) : priceImpactLevel === 'extreme' ? (
                'Price Impact Too High'
              ) : priceImpactLevel === 'danger' ? (
                'Swap Anyway'
              ) : (
                'Confirm Swap'
              )}
            </button>
            {priceImpactLevel === 'extreme' && (
              <p style={{ margin: '12px 0 0', fontSize: 11, color: 'rgba(239, 68, 68, 0.7)', textAlign: 'center' }}>
                Price impact exceeds 15%. This swap is blocked for your protection.
              </p>
            )}
          </div>
        </div>
      )
    }

    // Swap Settings Panel
    if (swapShowSettings) {
      return (
        <div style={styles.container}>
          {/* Header */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
          }}>
            <button 
              onClick={() => setSwapShowSettings(false)}
              style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 4 }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="15 18 9 12 15 6"/>
              </svg>
            </button>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>Swap Settings</h3>
            <div style={{ width: 28 }} />
          </div>

          <div style={{ padding: 20, flex: 1 }}>
            {/* Slippage Tolerance */}
            <div style={{ marginBottom: 24 }}>
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'space-between',
                marginBottom: 12
              }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 2 }}>Slippage Tolerance</div>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                    Maximum price change you're willing to accept
                  </div>
                </div>
              </div>
              
              {/* Preset Buttons */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                {[
                  { value: SLIPPAGE_PRESETS.LOW, label: '0.1%' },
                  { value: SLIPPAGE_PRESETS.NORMAL, label: '0.5%' },
                  { value: SLIPPAGE_PRESETS.HIGH, label: '1%' },
                  { value: SLIPPAGE_PRESETS.TURBO, label: '3%' },
                ].map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => { setSwapSlippage(value); setSwapCustomSlippage(""); setSwapQuote(null); }}
                    style={{
                      flex: 1,
                      padding: '10px 8px',
                      background: swapSlippage === value && !swapCustomSlippage 
                        ? 'rgba(255,255,255,0.15)' 
                        : 'rgba(255,255,255,0.05)',
                      border: swapSlippage === value && !swapCustomSlippage 
                        ? '1px solid rgba(255,255,255,0.3)' 
                        : '1px solid rgba(255,255,255,0.1)',
                      borderRadius: 10,
                      color: '#fff',
                      fontSize: 13,
                      fontWeight: swapSlippage === value && !swapCustomSlippage ? 600 : 400,
                      cursor: 'pointer'
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              
              {/* Custom Input */}
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Custom"
                  value={swapCustomSlippage}
                  onChange={e => {
                    const val = e.target.value.replace(/[^0-9.]/g, '')
                    setSwapCustomSlippage(val)
                    const num = parseFloat(val)
                    if (!isNaN(num) && num > 0 && num <= 50) {
                      setSwapSlippage(Math.round(num * 100))
                      setSwapQuote(null)
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '12px 40px 12px 14px',
                    background: 'rgba(255,255,255,0.05)',
                    border: swapCustomSlippage ? '1px solid rgba(255,255,255,0.3)' : '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 10,
                    color: '#fff',
                    fontSize: 14,
                    outline: 'none'
                  }}
                />
                <span style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'rgba(255,255,255,0.4)',
                  fontSize: 14
                }}>%</span>
              </div>
              
              {/* Warning for high slippage */}
              {swapSlippage > SLIPPAGE_PRESETS.HIGH && (
                <div style={{
                  marginTop: 8,
                  padding: '8px 12px',
                  background: 'rgba(245, 158, 11, 0.1)',
                  borderRadius: 8,
                  fontSize: 12,
                  color: '#f59e0b',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="8" x2="12" y2="12"/>
                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                  High slippage may result in an unfavorable trade
                </div>
              )}
            </div>

            {/* Transaction Speed / Priority */}
            <div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 2 }}>Transaction Speed</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                  Higher priority = faster confirmation
                </div>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(Object.keys(PRIORITY_LEVELS) as Array<keyof typeof PRIORITY_LEVELS>).map((key) => {
                  const { label, description, maxLamports } = PRIORITY_LEVELS[key]
                  const isSelected = swapPriorityLevel === key
                  const feeInSol = maxLamports / 1_000_000_000
                  
                  return (
                    <button
                      key={key}
                      onClick={() => setSwapPriorityLevel(key)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '14px 16px',
                        background: isSelected ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.03)',
                        border: isSelected ? '1px solid rgba(255,255,255,0.2)' : '1px solid rgba(255,255,255,0.06)',
                        borderRadius: 12,
                        cursor: 'pointer'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: isSelected ? '#22c55e' : 'rgba(255,255,255,0.2)'
                        }} />
                        <div style={{ textAlign: 'left' }}>
                          <div style={{ fontSize: 14, fontWeight: 500, color: '#fff' }}>{label}</div>
                          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>{description}</div>
                        </div>
                      </div>
                      {maxLamports > 0 && (
                        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>
                          +{feeInSol < 0.0001 ? '<0.0001' : feeInSol.toFixed(4)} SOL
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Save Button */}
          <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <button
              onClick={() => { setSwapShowSettings(false); if (swapFromToken && swapToToken && swapAmount) fetchSwapQuote(); }}
              style={{
                width: '100%',
                padding: '16px',
                background: 'rgba(255, 255, 255, 0.9)',
                border: 'none',
                borderRadius: 14,
                color: '#000',
                fontSize: 16,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Save Settings
            </button>
          </div>
        </div>
      )
    }

    return (
      <div style={styles.container}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
        }}>
          <button 
            onClick={() => setSwapShowSettings(true)}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.5)', cursor: 'pointer', padding: 4 }}
            title="Swap Settings"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/>
            </svg>
          </button>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#fff' }}>Swap</h3>
          <button 
            onClick={() => { resetSwap(); setView("main"); }}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.5)', cursor: 'pointer', fontSize: 13 }}
          >
            {t('close', lang)}
          </button>
        </div>

        <div style={{ padding: '16px', flex: 1, overflowY: 'auto' }}>
          {/* You Pay Card */}
          <div style={{
            position: 'relative',
            overflow: 'hidden',
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '12px 14px',
            marginBottom: 6
          }}>
            {/* Banner background for "from" token */}
            {(swapFromTokenDetail?.bannerURI || swapFromToken?.bannerURI) && (
              <>
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundImage: `url(${swapFromTokenDetail?.bannerURI || swapFromToken?.bannerURI})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  opacity: 0.12
                }} />
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'linear-gradient(135deg, rgba(10, 15, 10, 0.8) 0%, rgba(10, 15, 10, 0.6) 100%)'
                }} />
              </>
            )}
            <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>You pay</span>
              {swapFromToken && parseFloat(swapAmount) > swapFromToken.amount && (
                <span style={{ fontSize: 12, color: '#ef4444' }}>Insufficient balance</span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <input
                type="text"
                value={swapAmount}
                onChange={e => { 
                  const val = e.target.value
                  setSwapAmount(val)
                  swapAmountRef.current = val
                  setSwapQuote(null)
                  // Clear previous timeout
                  if (swapQuoteTimeoutRef.current) {
                    clearTimeout(swapQuoteTimeoutRef.current)
                  }
                  // Auto-fetch quote after short delay (debounce)
                  if (swapFromToken && swapToToken && val && parseFloat(val) > 0) {
                    swapQuoteTimeoutRef.current = setTimeout(() => {
                      // Only fetch if value hasn't changed
                      if (swapAmountRef.current === val) {
                        fetchSwapQuote(val)
                      }
                    }, 500)
                  }
                }}
                placeholder="0"
                style={{
                  flex: 1,
                  background: 'none',
                  border: 'none',
                  color: swapFromToken && parseFloat(swapAmount) > swapFromToken.amount ? '#ef4444' : '#fff',
                  fontSize: 28,
                  fontWeight: 600,
                  outline: 'none',
                  width: '50%',
                  caretColor: '#fff'
                }}
              />
              <button
                onClick={() => setSwapSelectingToken("from")}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: 'none',
                  borderRadius: 12,
                  cursor: 'pointer'
                }}
              >
                {swapFromToken ? (
                  <>
                    <div style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: swapFromToken.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : 'rgba(255, 255, 255, 0.1)',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {swapFromToken.logoURI ? (
                        <img src={swapFromToken.logoURI} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{ fontSize: 10, fontWeight: 600, color: '#fff' }}>{swapFromToken.symbol.slice(0, 2)}</span>
                      )}
                    </div>
                    <span style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{swapFromToken.symbol}</span>
                  </>
                ) : (
                  <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.6)' }}>Select</span>
                )}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                ~{formatCurrency(parseFloat(swapAmount || '0') * (swapFromToken?.price || 0))}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {/* Balance display */}
                {swapFromToken && (
                  <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                    {swapFromToken.amount.toFixed(swapFromToken.amount < 0.01 ? 6 : swapFromToken.amount < 1 ? 4 : 2)}
                  </span>
                )}
                {swapFromToken && ['50%', 'MAX'].map(pct => (
                  <button
                    key={pct}
                    onClick={() => {
                      const amt = pct === '50%' ? String(swapFromToken.amount / 2) : String(swapFromToken.amount)
                      setSwapAmount(amt)
                      setSwapQuote(null)
                      // Auto-fetch quote after setting amount
                      setTimeout(fetchSwapQuote, 100)
                    }}
                    style={{
                      padding: '2px 8px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: 'none',
                      borderRadius: 4,
                      color: 'rgba(255, 255, 255, 0.5)',
                      fontSize: 11,
                      cursor: 'pointer'
                    }}
                  >
                    {pct}
                  </button>
                ))}
              </div>
            </div>
            </div>
          </div>

          {/* Swap Direction Button */}
          <div style={{ display: 'flex', justifyContent: 'center', margin: '-16px 0', position: 'relative', zIndex: 1 }}>
            <button
              onClick={() => {
                // Swap tokens
                const tempToken = swapFromToken
                const tempDetail = swapFromTokenDetail
                setSwapFromToken(swapToToken as TokenData | null)
                setSwapFromTokenDetail(swapToTokenDetail)
                setSwapToToken(tempToken)
                setSwapToTokenDetail(tempDetail)
                setSwapQuote(null)
              }}
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: '#1a1a1f',
                border: '3px solid #0a0f0a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                <path d="M7 16V4M7 4L3 8M7 4l4 4M17 8v12m0 0l4-4m-4 4l-4-4"/>
              </svg>
            </button>
          </div>

          {/* You Receive Card */}
          <div style={{
            position: 'relative',
            overflow: 'hidden',
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 16,
            padding: '12px 14px',
            marginBottom: 10
          }}>
            {/* Banner background for "to" token */}
            {(swapToTokenDetail?.bannerURI || swapToToken?.bannerURI) && (
              <>
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundImage: `url(${swapToTokenDetail?.bannerURI || swapToToken?.bannerURI})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  opacity: 0.12
                }} />
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'linear-gradient(135deg, rgba(10, 15, 10, 0.8) 0%, rgba(10, 15, 10, 0.6) 100%)'
                }} />
              </>
            )}
            <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>You receive</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, fontSize: 28, fontWeight: 600, color: swapQuote ? '#22c55e' : 'rgba(255, 255, 255, 0.3)' }}>
                {swapLoading ? '...' : swapQuote ? getOutputAmount() : '0'}
              </div>
              <button
                onClick={() => setSwapSelectingToken("to")}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: 'none',
                  borderRadius: 12,
                  cursor: 'pointer'
                }}
              >
                {swapToToken ? (
                  <>
                    <div style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: swapToToken.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF 0%, #14F195 100%)' : 'rgba(255, 255, 255, 0.1)',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {swapToToken.logoURI ? (
                        <img src={swapToToken.logoURI} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{ fontSize: 10, fontWeight: 600, color: '#fff' }}>{swapToToken.symbol.slice(0, 2)}</span>
                      )}
                    </div>
                    <span style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{swapToToken.symbol}</span>
                  </>
                ) : (
                  <span style={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.6)' }}>Select</span>
                )}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </button>
            </div>
            
            {/* Price Impact Warning (inline) */}
            {swapQuote && priceImpactLevel !== 'safe' && (
              <div style={{ 
                marginTop: 8, 
                fontSize: 12, 
                color: priceImpactLevel === 'warning' ? '#f59e0b' : '#ef4444',
                fontWeight: 500 
              }}>
                ⚠️ Price impact: {getPriceImpactDisplay()}
              </div>
            )}
            </div>
          </div>

          {/* Token Info Card - "You receive" token - Elegant design */}
          {swapToToken && (swapToTokenDetail || swapToToken.marketCap || swapToToken.bannerURI || swapToToken.price) && (
            <div style={{
              position: 'relative',
              overflow: 'hidden',
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 14,
              marginBottom: 12
            }}>
              {/* Banner Background */}
              {(swapToTokenDetail?.bannerURI || swapToToken.bannerURI) && (
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 56,
                  backgroundImage: `url(${swapToTokenDetail?.bannerURI || swapToToken.bannerURI})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  opacity: 0.4
                }} />
              )}
              <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 56,
                background: 'linear-gradient(to bottom, transparent 0%, rgba(10, 15, 10, 0.95) 100%)'
              }} />
              
              {/* Token Header */}
              <div style={{
                position: 'relative',
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                borderBottom: '1px solid rgba(255, 255, 255, 0.05)'
              }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: swapToToken.symbol === "SOL" ? 'linear-gradient(135deg, #9945FF, #14F195)' : 'rgba(255,255,255,0.1)',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  border: '2px solid rgba(255,255,255,0.1)'
                }}>
                  {(swapToTokenDetail?.logoURI || swapToToken.logoURI) ? (
                    <img src={swapToTokenDetail?.logoURI || swapToToken.logoURI} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <span style={{ fontSize: 11, fontWeight: 600, color: '#fff' }}>{swapToToken.symbol.slice(0, 2)}</span>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>{swapToToken.symbol}</span>
                    {/* DEX Badge with Logo - Clean elegant style */}
                    {(swapToTokenDetail?.dexId || swapToToken.dexId) && (() => {
                      const dexId = swapToTokenDetail?.dexId || swapToToken.dexId || ''
                      // Get DEX display name
                      const getDexName = (id: string) => {
                        if (id.includes('pumpswap') || id.includes('pumpfun') || id.includes('pump')) return 'PumpSwap'
                        if (id.includes('raydium')) return 'Raydium'
                        if (id.includes('orca')) return 'Orca'
                        if (id.includes('meteora')) return 'Meteora'
                        if (id.includes('jupiter')) return 'Jupiter'
                        if (id.includes('lifinity')) return 'Lifinity'
                        if (id.includes('phoenix')) return 'Phoenix'
                        return id.charAt(0).toUpperCase() + id.slice(1)
                      }
                      const dexName = getDexName(dexId)
                      const logoUrl = `https://dd.dexscreener.com/ds-data/dexes/${dexId}.png`
                      return (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 6px 2px 4px',
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 6,
                          fontSize: 9,
                          fontWeight: 500,
                          color: 'rgba(255, 255, 255, 0.6)'
                        }}>
                          <img 
                            src={logoUrl} 
                            alt="" 
                            style={{ width: 12, height: 12, borderRadius: 2, opacity: 0.8 }}
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                          />
                          {dexName}
                        </div>
                      )
                    })()}
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {swapToTokenDetail?.name || swapToToken.name}
                  </div>
                </div>
                {/* Socials */}
                <div style={{ display: 'flex', gap: 4 }}>
                  {(swapToTokenDetail?.socials?.twitter || swapToToken.socials?.twitter) && (
                    <a 
                      href={swapToTokenDetail?.socials?.twitter || swapToToken.socials?.twitter}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'rgba(255,255,255,0.5)', padding: 3 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                      </svg>
                    </a>
                  )}
                  {(swapToTokenDetail?.socials?.telegram || swapToToken.socials?.telegram) && (
                    <a 
                      href={swapToTokenDetail?.socials?.telegram || swapToToken.socials?.telegram}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'rgba(255,255,255,0.5)', padding: 3 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
                      </svg>
                    </a>
                  )}
                  {(swapToTokenDetail?.socials?.website || swapToToken.socials?.website) && (
                    <a 
                      href={swapToTokenDetail?.socials?.website || swapToToken.socials?.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'rgba(255,255,255,0.5)', padding: 3 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="2" y1="12" x2="22" y2="12"/>
                        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                      </svg>
                    </a>
                  )}
                </div>
              </div>
              
              {/* Market Data Grid - 4 columns compact */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 1,
                background: 'rgba(255,255,255,0.03)'
              }}>
                {/* Price */}
                <div style={{ padding: '8px 10px', background: '#0a0f0a' }}>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', marginBottom: 1, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Price</div>
                  <div style={{ fontSize: 12, color: '#fff', fontWeight: 500 }}>
                    ${(() => {
                      const price = swapToTokenDetail?.price || swapToToken.price || 0
                      if (price === 0) return '–'
                      if (price < 0.00001) return price.toExponential(1)
                      if (price < 0.01) return price.toFixed(5)
                      if (price < 1) return price.toFixed(4)
                      return price.toFixed(2)
                    })()}
                  </div>
                </div>
                
                {/* 24h Change */}
                <div style={{ padding: '8px 10px', background: '#0a0f0a' }}>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', marginBottom: 1, textTransform: 'uppercase', letterSpacing: '0.5px' }}>24h</div>
                  <div style={{ 
                    fontSize: 12, 
                    fontWeight: 500,
                    color: (() => {
                      const change = swapToTokenDetail?.priceChange24h || swapToToken.priceChange24h
                      if (change === undefined) return 'rgba(255,255,255,0.4)'
                      return change >= 0 ? '#22c55e' : '#ef4444'
                    })()
                  }}>
                    {(() => {
                      const change = swapToTokenDetail?.priceChange24h || swapToToken.priceChange24h
                      if (change === undefined) return '–'
                      return `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`
                    })()}
                  </div>
                </div>
                
                {/* Market Cap */}
                <div style={{ padding: '8px 10px', background: '#0a0f0a' }}>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', marginBottom: 1, textTransform: 'uppercase', letterSpacing: '0.5px' }}>MCap</div>
                  <div style={{ fontSize: 12, color: '#fff', fontWeight: 500 }}>
                    {(() => {
                      const mcap = swapToTokenDetail?.marketCap || swapToToken.marketCap
                      if (!mcap) return '–'
                      if (mcap >= 1e9) return `$${(mcap / 1e9).toFixed(1)}B`
                      if (mcap >= 1e6) return `$${(mcap / 1e6).toFixed(1)}M`
                      if (mcap >= 1e3) return `$${(mcap / 1e3).toFixed(0)}K`
                      return `$${mcap.toFixed(0)}`
                    })()}
                  </div>
                </div>
                
                {/* Liquidity */}
                <div style={{ padding: '8px 10px', background: '#0a0f0a' }}>
                  <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', marginBottom: 1, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Liq</div>
                  <div style={{ fontSize: 12, color: '#fff', fontWeight: 500 }}>
                    {(() => {
                      const liq = swapToTokenDetail?.liquidity || swapToToken.liquidity
                      if (!liq) return '–'
                      if (liq >= 1e9) return `$${(liq / 1e9).toFixed(1)}B`
                      if (liq >= 1e6) return `$${(liq / 1e6).toFixed(1)}M`
                      if (liq >= 1e3) return `$${(liq / 1e3).toFixed(0)}K`
                      return `$${liq.toFixed(0)}`
                    })()}
                  </div>
                </div>
              </div>
              
              {/* Loading indicator */}
              {loadingSwapTokenDetail === "to" && (
                <div style={{
                  position: 'absolute',
                  top: 10,
                  right: 10,
                  width: 14,
                  height: 14,
                  border: '2px solid rgba(255,255,255,0.1)',
                  borderTopColor: '#fff',
                  borderRadius: '50%',
                  animation: 'swapSpin 1s linear infinite'
                }} />
              )}
            </div>
          )}

          {/* Swap Info Panel */}
          {swapFromToken && swapToToken && swapQuote && (
            <div style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: 12,
              padding: '12px 14px',
              marginBottom: 16
            }}>
              {/* Rate */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: 'rgba(255, 255, 255, 0.5)' }}>Rate</span>
                <span style={{ color: '#fff' }}>
                  1 {swapFromToken.symbol} ≈ {calculateRate(
                    swapQuote.inAmount, 
                    swapQuote.outAmount, 
                    swapFromToken.decimals, 
                    swapToToken?.decimals || 9
                  ).toFixed(6)} {swapToToken.symbol}
                </span>
              </div>
              
              {/* Route */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: 'rgba(255, 255, 255, 0.5)' }}>Route</span>
                <span style={{ color: 'rgba(255, 255, 255, 0.7)' }}>{formatRoute(swapQuote.routePlan)}</span>
              </div>
              
              {/* Slippage & Settings Link */}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'rgba(255, 255, 255, 0.5)' }}>Slippage</span>
                <button 
                  onClick={() => setSwapShowSettings(true)}
                  style={{ 
                    background: 'none', 
                    border: 'none', 
                    color: 'rgba(255, 255, 255, 0.7)', 
                    cursor: 'pointer',
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  {getSlippageDisplay()}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="9 18 15 12 9 6"/>
                  </svg>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Swap Button */}
        <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
          <button
            disabled={!swapFromToken || !swapToToken || !swapAmount || parseFloat(swapAmount) <= 0 || !swapQuote || (swapFromToken && parseFloat(swapAmount) > swapFromToken.amount)}
            onClick={() => setSwapConfirming(true)}
            style={{
              width: '100%',
              padding: '16px',
              background: (swapFromToken && swapToToken && swapAmount && parseFloat(swapAmount) > 0 && swapQuote && parseFloat(swapAmount) <= swapFromToken.amount) 
                ? 'rgba(255, 255, 255, 0.9)' 
                : 'rgba(255, 255, 255, 0.1)',
              border: 'none',
              borderRadius: 14,
              color: (swapFromToken && swapToToken && swapAmount && parseFloat(swapAmount) > 0 && swapQuote && parseFloat(swapAmount) <= swapFromToken.amount) 
                ? '#000' 
                : 'rgba(255, 255, 255, 0.3)',
              fontSize: 16,
              fontWeight: 600,
              cursor: (swapFromToken && swapToToken && swapAmount && parseFloat(swapAmount) > 0 && swapQuote && parseFloat(swapAmount) <= swapFromToken.amount) 
                ? 'pointer' 
                : 'not-allowed'
            }}
          >
            {!swapFromToken || !swapToToken 
              ? 'Select tokens' 
              : !swapAmount || parseFloat(swapAmount) <= 0 
              ? 'Enter amount' 
              : swapFromToken && parseFloat(swapAmount) > swapFromToken.amount
              ? 'Insufficient balance'
              : swapLoading 
              ? 'Loading...' 
              : 'Review Swap'}
          </button>
          <p style={{ margin: '12px 0 0', fontSize: 11, color: 'rgba(255, 255, 255, 0.4)', textAlign: 'center' }}>
            Powered by Jupiter · Slippage: {getSlippageDisplay()}
          </p>
        </div>
      </div>
    )
  }

  // Vault Rules Configuration Modal
  if (view === "vault_rules") {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 8 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>
          <h3 style={styles.headerTitle}>Vault Security Rules</h3>
          <div style={{ width: 36 }} />
        </div>

        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Description */}
          <div style={{ 
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(16, 185, 129, 0.02) 100%)',
            border: '1px solid rgba(16, 185, 129, 0.2)',
            borderRadius: 12,
            padding: 14,
            marginBottom: 8
          }}>
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(255, 255, 255, 0.7)', lineHeight: 1.5 }}>
              Configure the security rules for your Geo-Vault. These settings can only be set once during creation.
            </p>
          </div>

          {/* Geo Signature Rule */}
          <div style={{
            background: '#1a1a1f',
            borderRadius: 16,
            border: '1px solid rgba(255, 255, 255, 0.06)',
            overflow: 'hidden'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: vaultRules.geoEnabled ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s ease'
                }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={vaultRules.geoEnabled ? '#10b981' : 'rgba(255,255,255,0.4)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="10" r="3"/>
                    <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 6.9 8 11.7z"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>Geo Signature</div>
                  <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>Location-based approval</div>
                </div>
              </div>
              
              {/* Toggle */}
              <button
                onClick={() => setVaultRules(prev => ({ ...prev, geoEnabled: !prev.geoEnabled }))}
                style={{
                  width: 48,
                  height: 28,
                  borderRadius: 14,
                  background: vaultRules.geoEnabled ? '#10b981' : 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s ease'
                }}
              >
                <div style={{
                  position: 'absolute',
                  top: 2,
                  left: vaultRules.geoEnabled ? 22 : 2,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  background: '#fff',
                  transition: 'left 0.2s ease',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                }} />
              </button>
            </div>

            {/* Range Slider - Only visible when geo is enabled */}
            {vaultRules.geoEnabled && (
              <div style={{
                padding: '0 16px 16px 16px',
                borderTop: '1px solid rgba(255, 255, 255, 0.06)'
              }}>
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  marginBottom: 12,
                  marginTop: 14
                }}>
                  <span style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.6)' }}>Approval Range</span>
                  <span style={{ 
                    fontSize: 14, 
                    fontWeight: 600, 
                    color: '#10b981',
                    background: 'rgba(16, 185, 129, 0.1)',
                    padding: '4px 10px',
                    borderRadius: 8
                  }}>
                    {vaultRules.geoRange < 1 ? `${(vaultRules.geoRange * 1000).toFixed(0)}m` : `${vaultRules.geoRange.toFixed(1)}km`}
                  </span>
                </div>
                
                {/* Custom Range Slider */}
                <div style={{ position: 'relative', height: 32, display: 'flex', alignItems: 'center' }}>
                  <input
                    type="range"
                    min="0.1"
                    max="5"
                    step="0.1"
                    value={vaultRules.geoRange}
                    onChange={(e) => setVaultRules(prev => ({ ...prev, geoRange: parseFloat(e.target.value) }))}
                    style={{
                      width: '100%',
                      height: 6,
                      borderRadius: 3,
                      appearance: 'none',
                      background: `linear-gradient(to right, #10b981 0%, #10b981 ${((vaultRules.geoRange - 0.1) / 4.9) * 100}%, rgba(255,255,255,0.1) ${((vaultRules.geoRange - 0.1) / 4.9) * 100}%, rgba(255,255,255,0.1) 100%)`,
                      cursor: 'pointer',
                      outline: 'none'
                    }}
                  />
                </div>
                
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                  <span style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.3)' }}>100m</span>
                  <span style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.3)' }}>5km</span>
                </div>
              </div>
            )}
          </div>

          {/* 2FA Mobile Rule (WiFi/Mobile verification) */}
          <div style={{
            background: '#1a1a1f',
            borderRadius: 16,
            border: vaultRules.wifiEnabled ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid rgba(255, 255, 255, 0.06)',
            overflow: 'hidden'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: vaultRules.wifiEnabled ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s ease'
                }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={vaultRules.wifiEnabled ? '#3b82f6' : 'rgba(255,255,255,0.4)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="5" y="2" width="14" height="20" rx="2" ry="2"/>
                    <line x1="12" y1="18" x2="12.01" y2="18"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>2FA Mobile</div>
                  <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>Mobile app verification</div>
                </div>
              </div>
              
              {/* Toggle */}
              <button
                onClick={() => setVaultRules(prev => ({ ...prev, wifiEnabled: !prev.wifiEnabled }))}
                style={{
                  width: 48,
                  height: 28,
                  borderRadius: 14,
                  background: vaultRules.wifiEnabled ? '#3b82f6' : 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s ease'
                }}
              >
                <div style={{
                  position: 'absolute',
                  top: 2,
                  left: vaultRules.wifiEnabled ? 22 : 2,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  background: '#fff',
                  transition: 'left 0.2s ease',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                }} />
              </button>
            </div>
          </div>

          {/* Bluetooth Signature Rule */}
          <div style={{
            background: '#1a1a1f',
            borderRadius: 16,
            border: vaultRules.bluetoothEnabled ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid rgba(255, 255, 255, 0.06)',
            overflow: 'hidden'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: vaultRules.bluetoothEnabled ? 'rgba(59, 130, 246, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s ease'
                }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={vaultRules.bluetoothEnabled ? '#3b82f6' : 'rgba(255,255,255,0.4)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>Bluetooth Device</div>
                  <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>Device pairing verification</div>
                </div>
              </div>
              
              {/* Toggle */}
              <button
                onClick={() => setVaultRules(prev => ({ ...prev, bluetoothEnabled: !prev.bluetoothEnabled }))}
                style={{
                  width: 48,
                  height: 28,
                  borderRadius: 14,
                  background: vaultRules.bluetoothEnabled ? '#3b82f6' : 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s ease'
                }}
              >
                <div style={{
                  position: 'absolute',
                  top: 2,
                  left: vaultRules.bluetoothEnabled ? 22 : 2,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  background: '#fff',
                  transition: 'left 0.2s ease',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                }} />
              </button>
            </div>
          </div>

          {/* USB Device Rule */}
          <div style={{
            background: '#1a1a1f',
            borderRadius: 16,
            border: vaultRules.usbEnabled ? '1px solid rgba(168, 85, 247, 0.3)' : '1px solid rgba(255, 255, 255, 0.06)',
            overflow: 'hidden'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 16
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: vaultRules.usbEnabled ? 'rgba(168, 85, 247, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s ease'
                }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={vaultRules.usbEnabled ? '#a855f7' : 'rgba(255,255,255,0.4)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 18v-6"/>
                    <path d="M8 18v-1"/>
                    <path d="M16 18v-1"/>
                    <rect x="6" y="18" width="12" height="4" rx="1"/>
                    <path d="M12 12a2 2 0 100-4 2 2 0 000 4z"/>
                    <path d="M12 2v6"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>USB Device</div>
                  <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)' }}>
                    {vaultRules.usbDevice ? vaultRules.usbDevice.productName : 'Hardware key verification'}
                  </div>
                </div>
              </div>
              
              {/* Toggle */}
              <button
                onClick={handleUsbToggle}
                style={{
                  width: 48,
                  height: 28,
                  borderRadius: 14,
                  background: vaultRules.usbEnabled ? '#a855f7' : 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'background 0.2s ease'
                }}
              >
                <div style={{
                  position: 'absolute',
                  top: 2,
                  left: vaultRules.usbEnabled ? 22 : 2,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  background: '#fff',
                  transition: 'left 0.2s ease',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                }} />
              </button>
            </div>

            {/* Selected Device Info */}
            {vaultRules.usbEnabled && vaultRules.usbDevice && (
              <div style={{
                padding: '0 16px 16px 16px',
                borderTop: '1px solid rgba(255, 255, 255, 0.06)'
              }}>
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 12,
                  padding: '10px 12px',
                  background: 'rgba(168, 85, 247, 0.1)',
                  borderRadius: 8
                }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#a855f7" strokeWidth="2">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                  <span style={{ fontSize: 12, color: '#a855f7', fontWeight: 500 }}>
                    {vaultRules.usbDevice.productName}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.4)', marginTop: 8 }}>
                  ID: {vaultRules.usbDevice.vendorId.toString(16).padStart(4, '0')}:{vaultRules.usbDevice.productId.toString(16).padStart(4, '0')}
                  {vaultRules.usbDevice.serialNumber && ` • SN: ${vaultRules.usbDevice.serialNumber.slice(0, 12)}...`}
                </div>
              </div>
            )}
          </div>

          {/* Info Note */}
          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: 14,
            background: 'rgba(251, 191, 36, 0.08)',
            border: '1px solid rgba(251, 191, 36, 0.2)',
            borderRadius: 12
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}>
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <p style={{ margin: 0, fontSize: 12, color: 'rgba(251, 191, 36, 0.9)', lineHeight: 1.5 }}>
              <strong>Geo-location is permanent</strong> and cannot be disabled. Other security layers can be enabled or disabled anytime in wallet settings.
            </p>
          </div>
        </div>

        {/* Continue Button */}
        <div style={{ padding: '0 20px 20px 20px', marginTop: 'auto' }}>
          <button 
            onClick={() => setView("activation_disclosure")}
            disabled={!vaultRules.geoEnabled}
            style={{
              ...styles.button,
              opacity: vaultRules.geoEnabled ? 1 : 0.5,
              cursor: vaultRules.geoEnabled ? 'pointer' : 'not-allowed'
            }}
          >
            Continue to Activation
          </button>
        </div>

        {/* Custom slider styles */}
        <style>{`
          input[type="range"]::-webkit-slider-thumb {
            appearance: none;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: #fff;
            cursor: pointer;
            box-shadow: 0 2px 6px rgba(0,0,0,0.3);
            border: 2px solid #10b981;
          }
          input[type="range"]::-moz-range-thumb {
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: #fff;
            cursor: pointer;
            box-shadow: 0 2px 6px rgba(0,0,0,0.3);
            border: 2px solid #10b981;
          }
        `}</style>
      </div>
    )
  }

  if (view === "activation_disclosure") {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <button 
            onClick={() => setView("vault_rules")}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', padding: 8 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>
          <h3 style={styles.headerTitle}>Confirm Activation</h3>
          <button 
            onClick={() => setView("main")}
            style={{ background: 'none', border: 'none', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', fontSize: 14 }}
          >
            Cancel
          </button>
        </div>

        <div style={{ padding: 20 }}>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
                <div style={{ width: 72, height: 72, borderRadius: 20, background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(16, 185, 129, 0.05) 100%)', border: '1px solid rgba(16, 185, 129, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto' }}>
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                </div>
                <h2 style={{ fontSize: 20, margin: 0, fontWeight: 600 }}>Secure Your Vault</h2>
            </div>

            {/* Security Rules Summary */}
            <div style={{ 
              background: 'rgba(16, 185, 129, 0.08)', 
              border: '1px solid rgba(16, 185, 129, 0.2)', 
              borderRadius: 12, 
              padding: 14, 
              marginBottom: 16 
            }}>
              <div style={{ fontSize: 12, color: 'rgba(16, 185, 129, 0.8)', marginBottom: 10, fontWeight: 500 }}>YOUR SECURITY RULES</div>
              {/* Geo Signature */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: vaultRules.usbEnabled ? 8 : 0 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="10" r="3"/>
                  <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 6.9 8 11.7z"/>
                </svg>
                <span style={{ fontSize: 14, color: '#fff' }}>Geo Signature</span>
                <span style={{ marginLeft: 'auto', fontSize: 13, color: '#10b981', fontWeight: 600 }}>
                  {vaultRules.geoRange < 1 ? `${(vaultRules.geoRange * 1000).toFixed(0)}m` : `${vaultRules.geoRange.toFixed(1)}km`} range
                </span>
              </div>
              {/* USB Device */}
              {vaultRules.usbEnabled && vaultRules.usbDevice && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a855f7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 18v-6"/>
                    <path d="M8 18v-1"/>
                    <path d="M16 18v-1"/>
                    <rect x="6" y="18" width="12" height="4" rx="1"/>
                    <path d="M12 12a2 2 0 100-4 2 2 0 000 4z"/>
                    <path d="M12 2v6"/>
                  </svg>
                  <span style={{ fontSize: 14, color: '#fff' }}>USB Device</span>
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: '#a855f7', fontWeight: 500, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {vaultRules.usbDevice.productName}
                  </span>
                </div>
              )}
            </div>

            <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: 20, borderRadius: 16, marginBottom: 24, fontSize: 14, lineHeight: '1.6', color: 'rgba(255, 255, 255, 0.8)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <p style={{ marginTop: 0 }}>You are about to upgrade your wallet to a <strong style={{ color: '#fff' }}>Geo-Locked Vault</strong>.</p>
                <ul style={{ paddingLeft: 20, margin: '14px 0', color: 'rgba(255, 255, 255, 0.6)' }}>
                    <li style={{ marginBottom: 10 }}>We will capture your current physical location as your "Home Base".</li>
                    <li style={{ marginBottom: 10 }}>A Multisig Smart Account will be deployed on Solana.</li>
                    <li>Future withdrawals will require you to be within <strong style={{ color: '#10b981' }}>{vaultRules.geoRange < 1 ? `${(vaultRules.geoRange * 1000).toFixed(0)} meters` : `${vaultRules.geoRange.toFixed(1)} km`}</strong> of this location.</li>
                </ul>
                <p style={{ marginBottom: 0, color: 'rgba(255, 255, 255, 0.4)', fontSize: 12, paddingTop: 10, borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>Estimated Network Fee: ~0.02 SOL</p>
            </div>

            <button 
                style={styles.button}
                onClick={executeActivation}
                disabled={isLoading}
            >
                {isLoading ? "Activating..." : "I Understand, Activate Now"}
            </button>
            
             {status && (
                <div style={{ marginTop: 16, fontSize: 13, color: 'rgba(255, 255, 255, 0.6)', textAlign: 'center', padding: '10px 14px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: 12 }}>
                {status}
                </div>
            )}
        </div>
      </div>
    )
  }

  // Activation Loading Screen with Globe
  if (view === "activation_loading") {
    return (
      <div style={{
        ...styles.container,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Globe Container */}
        <div style={{
          position: 'relative',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden'
        }}>
          {/* Radial gradient overlay */}
          <div style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at 50% 80%, rgba(16, 185, 129, 0.15) 0%, transparent 50%)',
            pointerEvents: 'none',
            zIndex: 1
          }} />
          
          {/* Title - positioned at top */}
          <div style={{
            position: 'absolute',
            top: 60,
            left: 0,
            right: 0,
            zIndex: 10,
            textAlign: 'center'
          }}>
            <h1 style={{
              fontSize: 32,
              fontWeight: 700,
              margin: 0,
              background: 'linear-gradient(180deg, #fff 0%, rgba(255,255,255,0.4) 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              letterSpacing: '-0.02em'
            }}>
              ARGUS-1
            </h1>
            <p style={{
              fontSize: 10,
              color: 'rgba(255, 255, 255, 0.4)',
              margin: '4px 0 0 0',
              letterSpacing: '0.15em',
              textTransform: 'uppercase'
            }}>
              Geo-Protection
            </p>
          </div>

          {/* Globe - centered below title */}
          <div style={{
            position: 'absolute',
            top: 130,
            left: 0,
            right: 0,
            bottom: 80,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <div style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              maxHeight: 320
            }}>
              <Globe activated={status.includes("Activated")} />
            </div>
          </div>

          {/* Bottom gradient fade */}
          <div style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: 150,
            background: 'linear-gradient(to top, #1a1a1f 0%, transparent 100%)',
            pointerEvents: 'none',
            zIndex: 2
          }} />
        </div>

        {/* Status Section */}
        <div style={{
          padding: '0 24px 32px 24px',
          position: 'relative',
          zIndex: 10
        }}>
          {/* Status text - centered */}
          <div style={{
            textAlign: 'center',
            marginBottom: 20
          }}>
            {status.includes("Failed") && (
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 24,
                height: 24,
                background: 'rgba(239, 68, 68, 0.2)',
                borderRadius: '50%',
                marginBottom: 8
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="3">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </div>
            )}
            <p style={{
              fontSize: 14,
              fontWeight: 500,
              color: status.includes("Activated") ? '#10b981' : status.includes("Failed") ? '#ef4444' : 'rgba(255, 255, 255, 0.7)',
              margin: 0
            }}>
              {status ? status.replace(' ✓', '') : "Initializing..."}
            </p>
          </div>

          {/* Step progress dots with checkmarks */}
          <div style={{
            display: 'flex',
            justifyContent: 'center',
            gap: 12
          }}>
            {(() => {
              // Calculate current step based on status
              const getStepProgress = () => {
                if (status.includes("Activated")) return 5
                if (status.includes("Finalizing")) return 4
                if (status.includes("Deploying")) return 3
                if (status.includes("Generating zero")) return 2
                if (status.includes("Encrypting")) return 1
                if (status.includes("secured")) return 1
                return 0 // Acquiring GPS
              }
              const currentStep = getStepProgress()
              const isFailed = status.includes("Failed")

              return [0, 1, 2, 3, 4].map((i) => {
                const isCompleted = i < currentStep
                const isActive = i === currentStep && !isFailed
                
                return (
                  <div key={i} style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: isFailed ? 'rgba(239, 68, 68, 0.3)' : isCompleted ? '#10b981' : 'rgba(16, 185, 129, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.3s ease',
                    animation: isActive ? 'dotPulse 1s ease-in-out infinite' : 'none',
                    boxShadow: isCompleted ? '0 0 8px rgba(16, 185, 129, 0.5)' : 'none'
                  }}>
                    {isCompleted && (
                      <svg width="6" height="6" viewBox="0 0 24 24" fill="none" stroke="#1a1a1f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                    )}
                  </div>
                )
              })
            })()}
          </div>
        </div>

        {/* CSS Animation for dots */}
        <style>{`
          @keyframes dotPulse {
            0%, 100% { 
              opacity: 0.5;
              transform: scale(1);
              box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4);
            }
            50% { 
              opacity: 1;
              transform: scale(1.3);
              box-shadow: 0 0 0 4px rgba(16, 185, 129, 0);
            }
          }
        `}</style>
      </div>
    )
  }

  // Main View
  return (
    <div style={styles.container}>
      {/* Vault Background Globe - Shows when geo-vault is active */}
      {activeWallet === "vault" && multisigPda && (
        <div style={{
          position: 'absolute',
          top: -80,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 500,
          height: 500,
          opacity: 0.5,
          pointerEvents: 'none',
          zIndex: 0,
          maskImage: 'linear-gradient(to bottom, black 0%, black 55%, transparent 85%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 55%, transparent 85%)'
        }}>
          <Globe activated={true} showLockIcon={false} />
        </div>
      )}

      {/* Confirm Modal */}
      {confirmModal.show && (
        <>
          <div 
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.8)',
              backdropFilter: 'blur(8px)',
              zIndex: 2000
            }} 
            onClick={() => setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })} 
          />
          <div style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 300,
            background: '#1a1a1f',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 20,
            padding: 24,
            zIndex: 2001
          }}>
            <div style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: confirmModal.danger ? 'rgba(239, 68, 68, 0.1)' : 'rgba(255, 255, 255, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto'
            }}>
              {confirmModal.danger ? (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/>
                  <line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                </svg>
              )}
            </div>
            <h3 style={{ 
              margin: '0 0 8px 0', 
              fontSize: 16, 
              fontWeight: 600, 
              color: '#fff',
              textAlign: 'center'
            }}>
              {confirmModal.title}
            </h3>
            <p style={{ 
              margin: '0 0 16px 0', 
              fontSize: 13, 
              color: 'rgba(255, 255, 255, 0.5)',
              textAlign: 'center',
              lineHeight: 1.5
            }}>
              {confirmModal.message}
            </p>
            {confirmModal.requirePassword && (
              <div style={{ marginBottom: 16 }}>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    setConfirmPasswordError("")
                  }}
                  placeholder="Enter your password"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: confirmPasswordError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 10,
                    fontSize: 14,
                    color: '#fff',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && confirmPassword) {
                      confirmModal.onConfirm(confirmPassword)
                    }
                  }}
                  autoFocus
                />
                {confirmPasswordError && (
                  <div style={{ fontSize: 11, color: '#ef4444', marginTop: 6 }}>
                    {confirmPasswordError}
                  </div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => {
                  setConfirmModal({ show: false, title: '', message: '', onConfirm: () => {} })
                  setConfirmPassword("")
                  setConfirmPasswordError("")
                }}
                style={{
                  flex: 1,
                  padding: '12px 16px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 12,
                  color: 'rgba(255, 255, 255, 0.7)',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => confirmModal.onConfirm(confirmPassword)}
                disabled={confirmModal.requirePassword && !confirmPassword}
                style={{
                  flex: 1,
                  padding: '12px 16px',
                  background: confirmModal.danger ? '#ef4444' : (confirmModal.requirePassword && !confirmPassword) ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  borderRadius: 12,
                  color: (confirmModal.requirePassword && !confirmPassword) ? 'rgba(255, 255, 255, 0.3)' : '#fff',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: (confirmModal.requirePassword && !confirmPassword) ? 'not-allowed' : 'pointer'
                }}
              >
                {confirmModal.confirmText || 'Confirm'}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Sidebar Overlay */}
      {showSidebar && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.6)',
          backdropFilter: 'blur(4px)',
          zIndex: 1000
        }} onClick={() => setShowSidebar(false)} />
      )}

      {/* Sidebar */}
      <div 
        ref={sidebarRef}
        style={{
          position: 'fixed',
          top: 0,
          left: showSidebar ? 0 : -280,
          width: 260,
          height: '100%',
          background: '#1a1a1f',
          borderRight: '1px solid rgba(255, 255, 255, 0.1)',
          zIndex: 1001,
          transition: 'left 0.3s ease',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        {/* Sidebar Header */}
        <div style={{
          padding: '20px 16px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img 
              src={chrome.runtime.getURL('assets/arguslogo.png')} 
              alt="GeoArgus" 
              style={{ width: 28, height: 28, objectFit: 'contain' }}
              onError={(e) => { e.currentTarget.style.display = 'none' }}
            />
            <span style={{ fontSize: 15, fontWeight: 600, color: '#fff' }}>{t('wallets', lang)}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button 
              onClick={() => {
                setShowSidebar(false)
                setView("settings")
              }}
              style={{ 
                background: 'none', 
                border: 'none', 
                color: 'rgba(255, 255, 255, 0.4)', 
                cursor: 'pointer',
                padding: 6,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'
                e.currentTarget.style.color = '#fff'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'none'
                e.currentTarget.style.color = 'rgba(255, 255, 255, 0.4)'
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            <button 
              onClick={() => setShowSidebar(false)}
              style={{ 
                background: 'none', 
                border: 'none', 
                color: 'rgba(255, 255, 255, 0.4)', 
                cursor: 'pointer',
                padding: 6,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'
                e.currentTarget.style.color = '#fff'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'none'
                e.currentTarget.style.color = 'rgba(255, 255, 255, 0.4)'
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          </div>
        </div>

        {/* Wallet List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 8px' }}>
          {walletAccounts.map((account, index) => (
            <div
              key={account.publicKey}
              onClick={() => switchToAccount(index)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px',
                borderRadius: 12,
                cursor: 'pointer',
                background: activeAccountIndex === index ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                marginBottom: 4,
                transition: 'background 0.2s ease'
              }}
              onMouseEnter={(e) => {
                if (activeAccountIndex !== index) {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)'
                }
              }}
              onMouseLeave={(e) => {
                if (activeAccountIndex !== index) {
                  e.currentTarget.style.background = 'transparent'
                }
              }}
            >
              {/* Account Avatar */}
              <div style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                overflow: 'hidden',
                border: activeAccountIndex === index 
                  ? '2px solid #10b981'
                  : '2px solid transparent',
                boxSizing: 'content-box',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative'
              }}>
                <PlanetAvatar seed={account.publicKey} size={40} />
                {account.isWatchOnly && (
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(0, 0, 0, 0.35)',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </div>
                )}
              </div>

              {/* Account Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ 
                  fontSize: 14, 
                  fontWeight: 500, 
                  color: '#fff',
                  marginBottom: 2
                }}>
                  {account.name}
                </div>
                <div style={{ 
                  fontSize: 12, 
                  color: 'rgba(255, 255, 255, 0.4)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  {account.publicKey.slice(0, 4)}...{account.publicKey.slice(-4)}
                </div>
              </div>

              {/* Active Indicator */}
              {activeAccountIndex === index && (
                <div style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  background: '#10b981'
                }} />
              )}
            </div>
          ))}
        </div>

        {/* Add Wallet Button */}
        <div style={{ padding: '12px 8px 0 8px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
          <button
            onClick={() => setShowAddWalletModal(true)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '14px',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px dashed rgba(255, 255, 255, 0.15)',
              borderRadius: 12,
              color: 'rgba(255, 255, 255, 0.6)',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'
              e.currentTarget.style.color = '#fff'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)'
              e.currentTarget.style.color = 'rgba(255, 255, 255, 0.6)'
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {t('addWallet', lang)}
          </button>
        </div>

        {/* Manage Wallets Button */}
        <div style={{ padding: '8px 8px 16px 8px' }}>
          <button
            onClick={() => {
              setShowSidebar(false)
              setView("manage-wallets")
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '12px',
              background: 'none',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 12,
              color: 'rgba(255, 255, 255, 0.5)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)'
              e.currentTarget.style.color = '#fff'
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.2)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'none'
              e.currentTarget.style.color = 'rgba(255, 255, 255, 0.5)'
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)'
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 20h9"/>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
            </svg>
            {t('manageWallets', lang)}
          </button>
        </div>
      </div>

      {/* Add Wallet Modal */}
      {showAddWalletModal && (
        <>
          {/* Modal Backdrop */}
          <div 
            onClick={closeAddWalletModal}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.8)',
              backdropFilter: 'blur(8px)',
              zIndex: 2000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {/* Modal Content */}
            <div 
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 320,
                background: '#1a1a1f',
                borderRadius: 16,
                border: '1px solid rgba(255, 255, 255, 0.1)',
                overflow: 'hidden',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.9)'
              }}
            >
              {/* Modal Header */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '20px 20px 16px 20px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.06)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {addWalletView !== 'menu' && (
                    <button
                      onClick={() => {
                        setAddWalletView('menu')
                        setImportInput('')
                        setNewWalletName('')
                        setStatus('')
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'rgba(255, 255, 255, 0.5)',
                        cursor: 'pointer',
                        padding: 4,
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M15 18l-6-6 6-6" />
                      </svg>
                    </button>
                  )}
                  <span style={{ fontSize: 16, fontWeight: 600, color: '#fff' }}>
                    {addWalletView === 'menu' && t('addWallet', lang)}
                    {addWalletView === 'import-pk' && t('importPrivateKey', lang)}
                    {addWalletView === 'import-seed' && t('importSeedPhrase', lang)}
                    {addWalletView === 'create' && t('createNewWallet', lang)}
                    {addWalletView === 'track' && t('trackWallet', lang)}
                  </span>
                </div>
                <button
                  onClick={closeAddWalletModal}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'rgba(255, 255, 255, 0.5)',
                    cursor: 'pointer',
                    padding: 4
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {/* Modal Body */}
              <div style={{ padding: '16px 20px 20px 20px' }}>
                {/* Menu View */}
                {addWalletView === 'menu' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {/* Import Private Key Option */}
                    <button
                      onClick={() => setAddWalletView('import-pk')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '16px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: 14,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        textAlign: 'left'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)'
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)'
                      }}
                    >
                      <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'rgba(34, 211, 238, 0.1)',
                        border: '1px solid rgba(34, 211, 238, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="2">
                          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                        </svg>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                          Import Private Key
                        </div>
                        <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                          Add an existing wallet
                        </div>
                      </div>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                        <path d="M9 18l6-6-6-6" />
                      </svg>
                    </button>

                    {/* Import Seed Phrase Option */}
                    <button
                      onClick={() => setAddWalletView('import-seed')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '16px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: 14,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        textAlign: 'left'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)'
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)'
                      }}
                    >
                      <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'rgba(168, 85, 247, 0.1)',
                        border: '1px solid rgba(168, 85, 247, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a855f7" strokeWidth="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                          <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                        </svg>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                          Import Seed Phrase
                        </div>
                        <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                          Recover with 12/24 words
                        </div>
                      </div>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                        <path d="M9 18l6-6-6-6" />
                      </svg>
                    </button>

                    {/* Create New Wallet Option */}
                    <button
                      onClick={() => setAddWalletView('create')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '16px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: 14,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        textAlign: 'left'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)'
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)'
                      }}
                    >
                      <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'rgba(16, 185, 129, 0.1)',
                        border: '1px solid rgba(16, 185, 129, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <line x1="12" y1="5" x2="12" y2="19" />
                          <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                          {t('createNewWallet', lang)}
                        </div>
                        <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                          {t('deriveFromSeed', lang)}
                        </div>
                      </div>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                        <path d="M9 18l6-6-6-6" />
                      </svg>
                    </button>

                    {/* Track Wallet Option */}
                    <button
                      onClick={() => setAddWalletView('track')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '16px',
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        borderRadius: 14,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        textAlign: 'left'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)'
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)'
                      }}
                    >
                      <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'rgba(59, 130, 246, 0.1)',
                        border: '1px solid rgba(59, 130, 246, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, color: '#fff', marginBottom: 3 }}>
                          Track Wallet
                        </div>
                        <div style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.4)' }}>
                          Watch any address (view only)
                        </div>
                      </div>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2">
                        <path d="M9 18l6-6-6-6" />
                      </svg>
                    </button>
                  </div>
                )}

                {/* Import Private Key View */}
                {addWalletView === 'import-pk' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Private Key (Base58 or Base64)
                      </label>
                      <input
                        type="password"
                        value={importInput}
                        onChange={(e) => setImportInput(e.target.value)}
                        placeholder="Enter your private key..."
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          fontFamily: 'monospace',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Wallet Name (optional)
                      </label>
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder="My Imported Wallet"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    {status && (
                      <div style={{ fontSize: 12, color: '#ef4444', padding: '8px 12px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 8 }}>
                        {status}
                      </div>
                    )}
                    <button
                      onClick={importWalletFromPrivateKey}
                      disabled={isAddingWallet || !importInput.trim()}
                      style={{
                        width: '100%',
                        padding: '14px',
                        background: importInput.trim() ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(255, 255, 255, 0.1)',
                        border: 'none',
                        borderRadius: 12,
                        fontSize: 14,
                        fontWeight: 600,
                        color: importInput.trim() ? '#000' : 'rgba(255, 255, 255, 0.3)',
                        cursor: isAddingWallet || !importInput.trim() ? 'not-allowed' : 'pointer',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8
                      }}
                    >
                      {isAddingWallet ? (
                        <>
                          <div style={{
                            width: 16,
                            height: 16,
                            border: '2px solid rgba(0, 0, 0, 0.2)',
                            borderTopColor: '#000',
                            borderRadius: '50%',
                            animation: 'spin 1s linear infinite'
                          }} />
                          Importing...
                        </>
                      ) : 'Import Wallet'}
                    </button>
                  </div>
                )}

                {/* Import Seed Phrase View */}
                {addWalletView === 'import-seed' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Seed Phrase (12 or 24 words)
                      </label>
                      <textarea
                        value={importInput}
                        onChange={(e) => setImportInput(e.target.value)}
                        placeholder="Enter your seed phrase separated by spaces..."
                        rows={4}
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          resize: 'none',
                          fontFamily: 'monospace',
                          boxSizing: 'border-box',
                          lineHeight: 1.6
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Wallet Name (optional)
                      </label>
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder="My Imported Wallet"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    {status && (
                      <div style={{ fontSize: 12, color: '#ef4444', padding: '8px 12px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 8 }}>
                        {status}
                      </div>
                    )}
                    <button
                      onClick={importWalletFromSeedPhrase}
                      disabled={isAddingWallet || !importInput.trim()}
                      style={{
                        width: '100%',
                        padding: '14px',
                        background: importInput.trim() ? 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)' : 'rgba(255, 255, 255, 0.1)',
                        border: 'none',
                        borderRadius: 12,
                        fontSize: 14,
                        fontWeight: 600,
                        color: importInput.trim() ? '#fff' : 'rgba(255, 255, 255, 0.3)',
                        cursor: isAddingWallet || !importInput.trim() ? 'not-allowed' : 'pointer',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8
                      }}
                    >
                      {isAddingWallet ? (
                        <>
                          <div style={{
                            width: 16,
                            height: 16,
                            border: '2px solid rgba(255, 255, 255, 0.2)',
                            borderTopColor: '#fff',
                            borderRadius: '50%',
                            animation: 'spin 1s linear infinite'
                          }} />
                          Importing...
                        </>
                      ) : 'Import Wallet'}
                    </button>
                  </div>
                )}

                {/* Create New Wallet View */}
                {addWalletView === 'create' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{
                      padding: '16px',
                      background: 'rgba(16, 185, 129, 0.08)',
                      border: '1px solid rgba(16, 185, 129, 0.2)',
                      borderRadius: 12
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M12 16v-4" />
                          <path d="M12 8h.01" />
                        </svg>
                        <span style={{ fontSize: 13, fontWeight: 500, color: '#10b981' }}>Derived Wallet</span>
                      </div>
                      <p style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', margin: 0, lineHeight: 1.5 }}>
                        This will create a new wallet derived from your existing seed phrase. Your seed phrase stays secure and unchanged.
                      </p>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Wallet Name (optional)
                      </label>
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder={`Account ${walletAccounts.length + 1}`}
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    {status && (
                      <div style={{ fontSize: 12, color: '#ef4444', padding: '8px 12px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 8 }}>
                        {status}
                      </div>
                    )}
                    <button
                      onClick={createNewWalletFromSeed}
                      disabled={isAddingWallet}
                      style={{
                        width: '100%',
                        padding: '14px',
                        background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                        border: 'none',
                        borderRadius: 12,
                        fontSize: 14,
                        fontWeight: 600,
                        color: '#000',
                        cursor: isAddingWallet ? 'not-allowed' : 'pointer',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8
                      }}
                    >
                      {isAddingWallet ? (
                        <>
                          <div style={{
                            width: 16,
                            height: 16,
                            border: '2px solid rgba(0, 0, 0, 0.2)',
                            borderTopColor: '#000',
                            borderRadius: '50%',
                            animation: 'spin 1s linear infinite'
                          }} />
                          Creating...
                        </>
                      ) : 'Create Wallet'}
                    </button>
                  </div>
                )}

                {/* Track Wallet View */}
                {addWalletView === 'track' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{
                      padding: '16px',
                      background: 'rgba(59, 130, 246, 0.08)',
                      border: '1px solid rgba(59, 130, 246, 0.2)',
                      borderRadius: 12
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" />
                          <circle cx="12" cy="12" r="6" />
                          <circle cx="12" cy="12" r="2" />
                        </svg>
                        <span style={{ fontSize: 13, fontWeight: 500, color: '#3b82f6' }}>Watch Only</span>
                      </div>
                      <p style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', margin: 0, lineHeight: 1.5 }}>
                        Track any Solana wallet. You can view balance, tokens, and activity, but cannot make transactions.
                      </p>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Wallet Address
                      </label>
                      <input
                        type="text"
                        value={trackAddressInput}
                        onChange={(e) => setTrackAddressInput(e.target.value)}
                        placeholder="Enter wallet address"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          fontFamily: 'monospace',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 8 }}>
                        Wallet Name (optional)
                      </label>
                      <input
                        type="text"
                        value={newWalletName}
                        onChange={(e) => setNewWalletName(e.target.value)}
                        placeholder="e.g. Whale Wallet"
                        style={{
                          width: '100%',
                          padding: '14px 16px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: 12,
                          fontSize: 14,
                          color: '#fff',
                          outline: 'none',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    <button
                      onClick={async () => {
                        if (!trackAddressInput.trim()) {
                          setStatus("Please enter a wallet address")
                          return
                        }
                        
                        // Validate the address
                        try {
                          new PublicKey(trackAddressInput.trim())
                        } catch {
                          setStatus("Invalid wallet address")
                          return
                        }
                        
                        // Check if already tracking this address
                        if (walletAccounts.some(acc => acc.publicKey === trackAddressInput.trim())) {
                          setStatus("This wallet is already added")
                          return
                        }
                        
                        setIsAddingWallet(true)
                        
                        const newAccount: WalletAccount = {
                          index: -1, // Watch-only wallets don't have an index
                          name: newWalletName.trim() || `Tracked ${walletAccounts.filter(a => a.isWatchOnly).length + 1}`,
                          publicKey: trackAddressInput.trim(),
                          secretKey: '', // No secret key for watch-only
                          isWatchOnly: true
                        }
                        
                        const updatedAccounts = [...walletAccounts, newAccount]
                        setWalletAccounts(updatedAccounts)
                        setStoredAccounts(updatedAccounts)
                        
                        // Switch to the tracked wallet
                        const newIndex = updatedAccounts.length - 1
                        setActiveAccountIndex(newIndex)
                        setStoredActiveIndex(newIndex)
                        
                        setStatus("Wallet added for tracking!")
                        setTrackAddressInput("")
                        setNewWalletName("")
                        setShowAddWalletModal(false)
                        setAddWalletView("menu")
                        setIsAddingWallet(false)
                      }}
                      disabled={isAddingWallet || !trackAddressInput.trim()}
                      style={{
                        width: '100%',
                        padding: '14px',
                        background: !trackAddressInput.trim() ? 'rgba(59, 130, 246, 0.3)' : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                        border: 'none',
                        borderRadius: 12,
                        fontSize: 14,
                        fontWeight: 600,
                        color: '#fff',
                        cursor: isAddingWallet || !trackAddressInput.trim() ? 'not-allowed' : 'pointer',
                        opacity: !trackAddressInput.trim() ? 0.5 : 1,
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8
                      }}
                    >
                      {isAddingWallet ? (
                        <>
                          <div style={{
                            width: 16,
                            height: 16,
                            border: '2px solid rgba(255, 255, 255, 0.2)',
                            borderTopColor: '#fff',
                            borderRadius: '50%',
                            animation: 'spin 1s linear infinite'
                          }} />
                          Adding...
                        </>
                      ) : 'Track Wallet'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerTitle}>
          
          {/* Profile Picture - Clickable */}
          <div 
            onClick={() => setShowSidebar(true)}
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: '2px solid rgba(255, 255, 255, 0.15)',
              overflow: 'hidden',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              boxSizing: 'content-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.4)'
              e.currentTarget.style.transform = 'scale(1.05)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)'
              e.currentTarget.style.transform = 'scale(1)'
            }}
          >
            <PlanetAvatar seed={walletAccounts[activeAccountIndex]?.isWatchOnly ? walletAccounts[activeAccountIndex]?.publicKey : wallet?.publicKey.toBase58() || "default"} size={36} />
            {walletAccounts[activeAccountIndex]?.isWatchOnly && (
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(0, 0, 0, 0.35)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
            )}
          </div>
          
          {/* Address Pill & Tooltip */}
          <div style={{ position: 'relative' }} ref={dropdownRef}>
            <div 
                style={styles.addressPill}
                onClick={() => setShowAddressTooltip(!showAddressTooltip)}
            >
                {walletAccounts[activeAccountIndex]?.isWatchOnly ? (
                  // Blue dot for watch-only
                  <div style={{
                    width: 8, 
                    height: 8, 
                    borderRadius: 4, 
                    background: '#3b82f6'
                  }}></div>
                ) : activeWallet === "vault" ? (
                  // Green lock for vault
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="#10b981" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                    <path d="M7 11V7a5 5 0 0110 0v4"/>
                  </svg>
                ) : (
                  // Yellow/orange dot for master key
                  <div style={{
                    width: 8, 
                    height: 8, 
                    borderRadius: 4, 
                    background: '#f59e0b'
                  }}></div>
                )}
                {shortenAddress(
                  walletAccounts[activeAccountIndex]?.isWatchOnly 
                    ? walletAccounts[activeAccountIndex]?.publicKey 
                    : activeWallet === "vault" 
                      ? vaultPda 
                      : wallet?.publicKey.toBase58() || ""
                )}
                <span style={{ opacity: 0.4, fontSize: 10 }}>{showAddressTooltip ? "▲" : "▼"}</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Geo-Protection Toggle with Hover Tooltip */}
            <div 
                ref={geoToggleRef}
                style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: 8, 
                    opacity: multisigPda ? 1 : (balance > 0.02 ? 1 : 0.5),
                    cursor: multisigPda ? 'default' : (balance > 0.02 ? 'pointer' : 'not-allowed'),
                    filter: multisigPda ? 'none' : (balance > 0.02 ? 'none' : 'grayscale(0.5)'),
                    position: 'relative'
                }}
                onClick={() => {
                    // Direct click to activate if not already activated and has enough balance
                    if (!multisigPda && balance > 0.02) {
                        activateSecurity()
                    }
                }}
                onMouseEnter={() => !multisigPda && setShowGeoTooltip(true)}
                onMouseLeave={() => setShowGeoTooltip(false)}
            >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={multisigPda ? '#10b981' : 'rgba(255,255,255,0.5)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                <div style={{
                    width: 38,
                    height: 22,
                    background: multisigPda ? '#10b981' : 'rgba(255, 255, 255, 0.1)',
                    borderRadius: 11,
                    position: 'relative',
                    transition: 'background 0.3s ease',
                    border: '1px solid rgba(255, 255, 255, 0.1)'
                }}>
                    <div style={{
                        width: 16,
                        height: 16,
                        background: '#fff',
                        borderRadius: 8,
                        position: 'absolute',
                        top: 2,
                        left: multisigPda ? 18 : 2,
                        transition: 'left 0.3s ease',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                    }} />
                </div>
            </div>

            <button 
            onClick={async () => {
              await chrome.runtime.sendMessage({ type: "LOCK_WALLET" })
              window.location.reload()
            }}
            style={{ background: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', color: 'rgba(255, 255, 255, 0.6)', cursor: 'pointer', fontSize: 14, padding: '6px 8px', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title="Lock Wallet"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0110 0v4"></path></svg>
            </button>
        </div>
      </div>

      {/* Wallet Dropdown - Rendered at root level for proper z-index (outside header backdrop-filter) */}
      {showAddressTooltip && (
        <div 
          ref={walletDropdownMenuRef}
          style={{
            position: 'absolute',
            top: 76,
            left: 16,
            width: 260,
            background: '#131318',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: 16,
            padding: 8,
            zIndex: 9999,
            boxShadow: '0 12px 40px rgba(0, 0, 0, 1)'
          }}
        >
          {/* Master Row / Tracked Wallet Row */}
          <div 
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 12px',
              borderRadius: 12,
              cursor: 'pointer',
              background: activeWallet === "master" ? 'rgba(255, 255, 255, 0.08)' : '#131318'
            }}
            onClick={() => {
              setActiveWallet("master")
              setShowAddressTooltip(false)
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'}
            onMouseLeave={(e) => e.currentTarget.style.background = activeWallet === "master" ? 'rgba(255, 255, 255, 0.08)' : '#131318'}
          >
            <div>
              <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                {walletAccounts[activeAccountIndex]?.isWatchOnly ? 'Tracked Wallet' : 'Master Key (Hot)'}
              </div>
              <div style={{ fontSize: 13, color: '#fff', fontFamily: 'monospace' }}>
                {shortenAddress(walletAccounts[activeAccountIndex]?.isWatchOnly 
                  ? walletAccounts[activeAccountIndex]?.publicKey 
                  : wallet?.publicKey.toBase58() || "")}
              </div>
            </div>
            <div 
              style={{ 
                color: 'rgba(255, 255, 255, 0.6)', 
                cursor: 'pointer', 
                padding: 8,
                marginRight: -4,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              onClick={(e) => {
                e.stopPropagation()
                e.preventDefault()
                const addressToCopy = walletAccounts[activeAccountIndex]?.isWatchOnly 
                  ? walletAccounts[activeAccountIndex]?.publicKey 
                  : wallet?.publicKey.toBase58() || ""
                navigator.clipboard.writeText(addressToCopy)
                setCopiedState("master")
                setTimeout(() => setCopiedState(null), 2000)
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
            >
              {copiedState === "master" ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              )}
            </div>
          </div>

          {/* Vault Row */}
          {multisigPda && (
            <div 
              style={{ 
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 12px',
                borderRadius: 12,
                cursor: 'pointer',
                marginTop: 4,
                background: activeWallet === "vault" ? 'rgba(255, 255, 255, 0.08)' : '#131318'
              }}
              onClick={() => {
                setActiveWallet("vault")
                setShowAddressTooltip(false)
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'}
              onMouseLeave={(e) => e.currentTarget.style.background = activeWallet === "vault" ? 'rgba(255, 255, 255, 0.08)' : '#131318'}
            >
              <div>
                <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.5)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.3px' }}>GeoArgus Vault</div>
                <div style={{ fontSize: 13, color: '#fff', fontFamily: 'monospace' }}>{shortenAddress(vaultPda)}</div>
              </div>
              <div 
                style={{ color: '#10b981', cursor: 'pointer', padding: 4 }}
                onClick={(e) => {
                  e.stopPropagation()
                  navigator.clipboard.writeText(vaultPda)
                  setCopiedState("vault")
                  setTimeout(() => setCopiedState(null), 2000)
                }}
              >
                {copiedState === "vault" ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Geo-Protection Hover Tooltip - Rendered at root level for proper z-index */}
      {showGeoTooltip && !multisigPda && (
        <div 
          style={{
            position: 'absolute',
            top: 76,
            left: 16,
            right: 16,
            background: '#1a1a1f',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 16,
            padding: 16,
            zIndex: 9999,
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.9)'
          }}
          onMouseEnter={() => setShowGeoTooltip(true)}
          onMouseLeave={() => setShowGeoTooltip(false)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(16, 185, 129, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
            </div>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>Enable Geo-Protection</span>
          </div>
          <p style={{ fontSize: 12, color: 'rgba(255, 255, 255, 0.5)', margin: '0 0 12px 0', lineHeight: '1.5' }}>
            Lock your funds to your physical location with ZK-verified proofs.
          </p>
          {balance > 0.02 ? (
            <div 
              style={{ fontSize: 11, color: '#10b981', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
              onClick={() => { setShowGeoTooltip(false); activateSecurity(); }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Click to activate
            </div>
          ) : (
            <div style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.4)', background: 'rgba(255, 255, 255, 0.05)', padding: '8px 10px', borderRadius: 8, textAlign: 'center' }}>
              Requires ~0.02 SOL for setup fees
            </div>
          )}
        </div>
      )}

      {/* Balance Section */}
      <div style={{...styles.balanceContainer, position: 'relative'}}>
        {/* Watch Only Badge - Above Total Balance label */}
        {walletAccounts[activeAccountIndex]?.isWatchOnly && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '3px 10px',
            marginBottom: 6,
            background: 'rgba(59, 130, 246, 0.08)',
            border: '1px solid rgba(59, 130, 246, 0.15)',
            borderRadius: 12,
          }}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span style={{ fontSize: 10, color: '#3b82f6', fontWeight: 500 }}>{t('watchOnly', lang)}</span>
          </div>
        )}
        <div style={styles.balanceLabel}>{t('totalBalance', lang)}</div>
        <div style={styles.balanceValue}>
          {formatCurrency(((activeWallet === "vault" ? vaultBalance : balance) * (solPrice || 0)) + tokens.reduce((sum, token) => sum + (token.value || 0), 0))}
        </div>
        <div style={styles.balanceChange}>
          +{formatCurrency((((activeWallet === "vault" ? vaultBalance : balance) * (solPrice || 0)) + tokens.reduce((sum, token) => sum + (token.value || 0), 0)) * 0.01)} +1.00%
        </div>
      </div>

      {/* Security Status Icons - Horizontal row above action buttons */}
      {activeWallet === "vault" && multisigPda && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          marginBottom: 14,
          paddingTop: 2
        }}>
          {/* Geo Icon */}
          <div 
            onClick={() => {
              setEditingWallet(walletAccounts[activeAccountIndex])
              setView("edit-wallet")
            }}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 8,
              background: securitySettings?.geoEnabled ? 'rgba(16, 185, 129, 0.1)' : 'rgba(255, 255, 255, 0.03)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              border: securitySettings?.geoEnabled ? '1px solid rgba(16, 185, 129, 0.15)' : '1px solid rgba(255, 255, 255, 0.05)'
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.geoEnabled ? '#10b981' : 'rgba(255,255,255,0.3)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="10" r="3"/>
              <path d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 6.9 8 11.7z"/>
            </svg>
          </div>
          {/* Bluetooth Icon */}
          <div 
            onClick={() => {
              setEditingWallet(walletAccounts[activeAccountIndex])
              setView("edit-wallet")
            }}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 8,
              background: securitySettings?.bluetoothEnabled ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255, 255, 255, 0.03)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              border: securitySettings?.bluetoothEnabled ? '1px solid rgba(59, 130, 246, 0.15)' : '1px solid rgba(255, 255, 255, 0.05)'
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.bluetoothEnabled ? '#3b82f6' : 'rgba(255,255,255,0.3)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
            </svg>
          </div>
          {/* WiFi/Mobile Icon */}
          <div 
            onClick={() => {
              setEditingWallet(walletAccounts[activeAccountIndex])
              setView("edit-wallet")
            }}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 8,
              background: securitySettings?.wifiEnabled ? 'rgba(245, 158, 11, 0.1)' : 'rgba(255, 255, 255, 0.03)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              border: securitySettings?.wifiEnabled ? '1px solid rgba(245, 158, 11, 0.15)' : '1px solid rgba(255, 255, 255, 0.05)'
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.wifiEnabled ? '#f59e0b' : 'rgba(255,255,255,0.3)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.55a11 11 0 0 1 14.08 0"/>
              <path d="M1.42 9a16 16 0 0 1 21.16 0"/>
              <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/>
              <circle cx="12" cy="20" r="1"/>
            </svg>
          </div>
          {/* USB Icon */}
          <div 
            onClick={() => {
              setEditingWallet(walletAccounts[activeAccountIndex])
              setView("edit-wallet")
            }}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 8,
              background: securitySettings?.usbEnabled ? 'rgba(168, 85, 247, 0.1)' : 'rgba(255, 255, 255, 0.03)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              border: securitySettings?.usbEnabled ? '1px solid rgba(168, 85, 247, 0.15)' : '1px solid rgba(255, 255, 255, 0.05)'
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.usbEnabled ? '#a855f7' : 'rgba(255,255,255,0.3)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 18v-6"/>
              <path d="M8 18v-1"/>
              <path d="M16 18v-1"/>
              <rect x="6" y="18" width="12" height="4" rx="1"/>
              <path d="M12 12a2 2 0 100-4 2 2 0 000 4z"/>
              <path d="M12 2v6"/>
            </svg>
          </div>
          {/* Biometric Icon (Happy Face) */}
          <div 
            onClick={() => {
              setEditingWallet(walletAccounts[activeAccountIndex])
              setView("edit-wallet")
            }}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 8,
              background: securitySettings?.biometricEnabled ? 'rgba(236, 72, 153, 0.1)' : 'rgba(255, 255, 255, 0.03)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              border: securitySettings?.biometricEnabled ? '1px solid rgba(236, 72, 153, 0.15)' : '1px solid rgba(255, 255, 255, 0.05)'
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={securitySettings?.biometricEnabled ? '#ec4899' : 'rgba(255,255,255,0.3)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <path d="M8 14s1.5 2 4 2 4-2 4-2"/>
              <line x1="9" y1="9" x2="9.01" y2="9"/>
              <line x1="15" y1="9" x2="15.01" y2="9"/>
            </svg>
          </div>
          {/* Voice Unlock Icon (Microphone) */}
          <div 
            onClick={() => {
              setEditingWallet(walletAccounts[activeAccountIndex])
              setView("edit-wallet")
            }}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 8,
              background: voiceUnlockEnabled ? 'rgba(34, 197, 94, 0.1)' : 'rgba(255, 255, 255, 0.03)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              border: voiceUnlockEnabled ? '1px solid rgba(34, 197, 94, 0.15)' : '1px solid rgba(255, 255, 255, 0.05)'
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={voiceUnlockEnabled ? '#22c55e' : 'rgba(255,255,255,0.3)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
              <line x1="12" y1="19" x2="12" y2="23"/>
              <line x1="8" y1="23" x2="16" y2="23"/>
            </svg>
          </div>
        </div>
      )}

      {/* Action Buttons - Hidden for watch-only wallets */}
      {!walletAccounts[activeAccountIndex]?.isWatchOnly && (
        <div style={styles.actionButtons}>
          <button style={styles.actionButton} onClick={() => setView("receive")}>
            <div style={styles.actionIcon}>↓</div>
            <span style={styles.actionLabel}>{t('receive', lang)}</span>
          </button>
          <button style={styles.actionButton} onClick={() => setView("send")}>
            <div style={styles.actionIcon}>↑</div>
            <span style={styles.actionLabel}>{t('send', lang)}</span>
          </button>
          <button style={styles.actionButton} onClick={async () => {
            // Set default tokens: SOL -> ARGUS
            const solToken = {
              mint: "So11111111111111111111111111111111111111112",
              symbol: "SOL",
              name: "Solana",
              amount: activeWallet === "master" ? balance : vaultBalance,
              decimals: 9,
              price: solPrice,
              value: (activeWallet === "master" ? balance : vaultBalance) * solPrice,
              logoURI: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png"
            }
            setSwapFromToken(solToken)
            setSwapToToken(ARGUS_TOKEN)
            setSwapFromTokenDetail(null)
            setSwapToTokenDetail(null)
            setView("swap")
            // Fetch ARGUS detail data in background
            try {
              const argusDetail = await fetchTokenDetailData(ARGUS_TOKEN.mint)
              if (argusDetail) setSwapToTokenDetail(argusDetail)
            } catch (e) { console.log('Failed to fetch ARGUS detail') }
          }}>
            <div style={styles.actionIcon}>⇄</div>
            <span style={styles.actionLabel}>{t('swap', lang)}</span>
          </button>
          <button style={styles.actionButton} onClick={() => {
            // Navigate to buy view with Phantom-like selection UI
            setBuySelectedToken(buyableTokens[0]) // Default to SOL
            setBuyAmount("50")
            setBuyPaymentMethod("card")
            setView("buy")
          }}>
            <div style={styles.actionIcon}>$</div>
            <span style={styles.actionLabel}>{t('buy', lang)}</span>
          </button>
        </div>
      )}

      {/* Tabs */}
      <div style={styles.tabs}>
        <div style={activeTab === 'tokens' ? styles.tab : styles.inactiveTab} onClick={() => setActiveTab('tokens')}>{t('tokens', lang)}</div>
        <div style={activeTab === 'activity' ? styles.tab : styles.inactiveTab} onClick={() => setActiveTab('activity')}>{t('activity', lang)}</div>
      </div>

      {/* Content */}
      {activeTab === 'tokens' ? (
        <div style={styles.tokenList}>
            <div style={styles.tokenItem}>
            <div style={styles.tokenIcon}>
                {/* Solana Icon - Official Logo */}
                <img 
                  src="https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png" 
                  alt="SOL" 
                  style={{width: '100%', height: '100%', borderRadius: 12}} 
                  onError={(e) => {
                    // Fallback to gradient if image fails
                    e.currentTarget.style.display = 'none';
                    e.currentTarget.parentElement!.innerHTML = '<div style="width:100%;height:100%;border-radius:12px;background:linear-gradient(135deg, #9945FF 0%, #14F195 100%);display:flex;align-items:center;justify-content:center;font-weight:600;color:#fff">◎</div>';
                  }}
                />
            </div>
            <div style={styles.tokenInfo}>
                <div style={styles.tokenName}>Solana</div>
                <div style={styles.tokenAmount}>{((activeWallet === "vault" ? vaultBalance : balance) === 0 ? '0.00' : (activeWallet === "vault" ? vaultBalance : balance).toFixed(4))} SOL</div>
            </div>
            <div style={styles.tokenValue}>
                <div style={styles.tokenValueText}>{formatCurrency((activeWallet === "vault" ? vaultBalance : balance) * (solPrice || 0))}</div>
                <div style={styles.tokenChange}>+0.00%</div>
            </div>
            </div>

            {/* ARGUS Token - Always visible */}
            <div style={styles.tokenItem}>
              <div style={styles.tokenIcon}>
                <img 
                  src={chrome.runtime.getURL("assets/arguslogo.png")}
                  alt="ARGS" 
                  style={{width: '100%', height: '100%', borderRadius: 12}} 
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    e.currentTarget.parentElement!.innerHTML = '<div style="width:100%;height:100%;border-radius:12px;background:linear-gradient(135deg, #10b981 0%, #059669 100%);display:flex;align-items:center;justify-content:center;font-weight:600;color:#fff;font-size:12px">ARGS</div>';
                  }}
                />
              </div>
              <div style={styles.tokenInfo}>
                <div style={styles.tokenName}>ARGUS</div>
                <div style={styles.tokenAmount}>0.00 ARGS</div>
              </div>
              <div style={styles.tokenValue}>
                <div style={styles.tokenValueText}>{formatCurrency(0)}</div>
                <div style={styles.tokenChange}>+0.00%</div>
              </div>
            </div>
            
            {/* SPL Tokens */}
            {tokens.map((token) => (
                <div key={token.mint} style={{
                    ...styles.tokenItem,
                    position: 'relative' as const,
                    overflow: 'hidden',
                    cursor: 'pointer'
                }}
                onClick={() => {
                    setSelectedToken(token);
                    setView("token-detail");
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'}
                >
                    {/* Banner Background */}
                    {token.bannerURI && (
                        <div style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            backgroundImage: `url(${token.bannerURI})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                            opacity: 0.15,
                            zIndex: 0
                        }} />
                    )}
                    <div style={{...styles.tokenIcon, position: 'relative', zIndex: 1, flexShrink: 0}}>
                        {token.logoURI && !failedLogos.has(token.mint) ? (
                            <img 
                              src={token.logoURI} 
                              alt={token.symbol} 
                              width={42}
                              height={42}
                              style={{borderRadius: 12}} 
                              onLoad={() => {
                                // Cache successful logo for future loads
                                cacheSuccessfulLogo(token.mint, token.logoURI!, token.symbol, token.name);
                              }}
                              onError={() => {
                                // Mark this logo as failed and cache it
                                setFailedLogos(prev => new Set(prev).add(token.mint));
                                cacheFailedLogo(token.mint, token.symbol, token.name);
                              }}
                            />
                        ) : (
                          <div style={{
                            width: 42, 
                            height: 42, 
                            borderRadius: 12, 
                            background: 'rgba(255, 255, 255, 0.1)', 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center', 
                            fontSize: 14, 
                            fontWeight: 600,
                            color: 'rgba(255, 255, 255, 0.6)'
                          }}>
                            {token.symbol?.[0] || '?'}
                          </div>
                        )}
                    </div>
                    <div style={{...styles.tokenInfo, position: 'relative', zIndex: 1}}>
                        <div style={styles.tokenName}>{token.name}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={styles.tokenAmount}>{token.amount.toFixed(4)} {token.symbol}</span>
                        </div>
                    </div>
                    <div style={{...styles.tokenValue, position: 'relative', zIndex: 1}}>
                        <div style={styles.tokenValueText}>{formatCurrency(token.value)}</div>
                        <div style={styles.tokenChange}>{token.change24h ? `${token.change24h >= 0 ? '+' : ''}${token.change24h.toFixed(2)}%` : '0.00%'}</div>
                    </div>
                </div>
            ))}
        </div>
      ) : (
        <div style={{ padding: 20 }}>
          {loadingTxs ? (
            <div style={{ textAlign: 'center', color: 'rgba(255, 255, 255, 0.4)', marginTop: 40 }}>
              <div style={{ fontSize: 14, marginBottom: 16 }}>{t('loadingTransactions', lang)}</div>
            </div>
          ) : transactions.length > 0 ? (
            <div>
              {transactions.map((tx, i) => (
                <div
                  key={tx.signature}
                  style={{
                    padding: '14px 16px',
                    marginBottom: '8px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.05)',
                    borderRadius: '16px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                  onClick={() => window.open(`https://solscan.io/tx/${tx.signature}`, '_blank')}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)'}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '4px' }}>
                        {tx.type === 'receive' ? 'Received' : tx.type === 'send' ? 'Sent' : 'Transaction'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.4)' }}>
                        {new Date(tx.timestamp).toLocaleDateString()} {new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{
                        fontSize: '14px',
                        fontWeight: '600',
                        color: tx.type === 'receive' ? '#10b981' : tx.type === 'send' ? '#ef4444' : '#fff',
                        marginBottom: '4px'
                      }}>
                        {tx.type === 'receive' ? '+' : tx.type === 'send' ? '-' : ''}{tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })} SOL
                      </div>
                      <div style={{ fontSize: '11px', color: tx.status === 'success' ? '#10b981' : '#ef4444' }}>
                        {tx.status === 'success' ? 'Success' : 'Failed'}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', color: 'rgba(255, 255, 255, 0.4)', marginTop: 40 }}>
              <div style={{ fontSize: 14 }}>No recent transactions</div>
            </div>
          )}
        </div>
      )}

      <div style={{
          textAlign: "center",
          fontSize: "10px",
          color: "rgba(255, 255, 255, 0.15)",
          padding: "12px 0 8px 0"
        }}>
          V1.2.3
        </div>
    </div>
  )
}

export default IndexPopup
