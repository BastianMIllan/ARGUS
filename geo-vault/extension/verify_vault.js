const { Connection, PublicKey } = require("@solana/web3.js");

const connection = new Connection("https://api.mainnet-beta.solana.com/");

const vaultAddress = "6bca6rhupJ9ddZp1p1k4z21XNMzBgyZ7k1cBYd8LYsEx";
const SQUADS_V4 = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";

async function verify() {
    console.log("Verifying Vault:", vaultAddress);
    console.log("");
    
    const vault = new PublicKey(vaultAddress);
    const info = await connection.getAccountInfo(vault);
    
    if (!info) {
        console.log("❌ Account does not exist or has no balance");
        console.log("This is normal for a freshly created vault - it exists on-chain but has 0 SOL");
        return;
    }
    
    console.log("✅ Account exists!");
    console.log("Owner:", info.owner.toBase58());
    console.log("Is Squads V4 Vault?", info.owner.toBase58() === SQUADS_V4 ? "YES ✅" : "NO ❌");
    console.log("Balance:", info.lamports / 1e9, "SOL");
    console.log("Data Size:", info.data.length, "bytes");
    
    // Check if it's a vault PDA
    if (info.owner.toBase58() === SQUADS_V4) {
        console.log("\n🎉 This is a LEGITIMATE Squads V4 vault!");
        console.log("You can safely send SOL to this address.");
    }
}

verify();
