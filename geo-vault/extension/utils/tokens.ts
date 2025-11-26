import { Connection, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

export interface TokenData {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  decimals: number;
  price: number;
  value: number;
  logoURI?: string;
  change24h?: number;
}

// Jupiter Token List API for metadata
const JUPITER_TOKEN_LIST_URL = "https://token.jup.ag/strict"; // Strict list to avoid spam
// CoinGecko API
const COINGECKO_PRICE_API = "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";
const COINGECKO_TOKEN_PRICE_API = "https://api.coingecko.com/api/v3/simple/token_price/solana?vs_currencies=usd&contract_addresses=";

interface JupiterToken {
  address: string;
  chainId: number;
  decimals: number;
  name: string;
  symbol: string;
  logoURI: string;
  tags: string[];
}

export const getSolanaPrice = async (): Promise<number> => {
    try {
        const response = await fetch(COINGECKO_PRICE_API);
        if (response.status === 429) {
            console.warn("CoinGecko Rate Limit (429). Using fallback price.");
            return 240.00; // Fallback price
        }
        const data = await response.json();
        return data.solana?.usd || 0;
    } catch (e) {
        console.error("Failed to fetch SOL price", e);
        return 0;
    }
};

export const fetchUserTokens = async (connection: Connection, walletPublicKey: PublicKey): Promise<TokenData[]> => {
  try {
    // 1. Fetch all token accounts
    const tokenAccounts = await connection.getParsedTokenAccountsByOwner(walletPublicKey, {
      programId: TOKEN_PROGRAM_ID,
    });

    // 2. Filter for non-zero balance
    const activeTokens = tokenAccounts.value.filter((account) => {
      const amount = account.account.data.parsed.info.tokenAmount.uiAmount;
      return amount > 0;
    });

    if (activeTokens.length === 0) return [];

    // 3. Get Mints
    const mints = activeTokens.map((t) => t.account.data.parsed.info.mint);
    
    // 4. Fetch Prices (CoinGecko)
    const mintsString = mints.join(",");
    const priceResponse = await fetch(`${COINGECKO_TOKEN_PRICE_API}${mintsString}`);
    const priceData = await priceResponse.json();

    // 5. Fetch Metadata (Jupiter Strict List)
    const metadataResponse = await fetch(JUPITER_TOKEN_LIST_URL);
    const metadataList: JupiterToken[] = await metadataResponse.json();
    const metadataMap = new Map(metadataList.map((t) => [t.address, t]));

    // 6. Combine Data
    const tokens: TokenData[] = activeTokens.map((t) => {
      const mint = t.account.data.parsed.info.mint;
      const amount = t.account.data.parsed.info.tokenAmount.uiAmount;
      const decimals = t.account.data.parsed.info.tokenAmount.decimals;
      
      const meta = metadataMap.get(mint);
      const priceInfo = priceData[mint];
      const price = priceInfo ? priceInfo.usd : 0;

      return {
        mint,
        symbol: meta?.symbol || "UNKNOWN",
        name: meta?.name || "Unknown Token",
        amount,
        decimals,
        price,
        value: amount * price,
        logoURI: meta?.logoURI,
        change24h: 0 
      };
    });

    // Sort by value
    return tokens.sort((a, b) => b.value - a.value);

  } catch (e) {
    console.error("Error fetching tokens:", e);
    return [];
  }
};
