const { Connection, PublicKey } = require("@solana/web3.js");
const multisig = require("@sqds/multisig");

const connection = new Connection("https://api.mainnet-beta.solana.com/");

// Replace with your actual multisig PDA
const multisigPda = "YOUR_MULTISIG_ADDRESS_HERE";

async function checkMultisig() {
    const key = new PublicKey(multisigPda);
    const info = await connection.getAccountInfo(key);
    
    if (!info) {
        console.log("❌ Multisig account not found");
        return;
    }
    
    console.log("✅ Multisig account found");
    console.log("Owner:", info.owner.toBase58());
    console.log("Data length:", info.data.length);
    
    try {
        const [account] = multisig.accounts.Multisig.fromAccountInfo(info);
        console.log("\n📊 Multisig Details:");
        console.log("Transaction Index:", account.transactionIndex.toString());
        console.log("Stale Transaction Index:", account.staleTransactionIndex.toString());
        console.log("Threshold:", account.threshold);
        console.log("Members:", account.members.length);
        console.log("\nMembers:");
        account.members.forEach((m, i) => {
            console.log(`  ${i+1}. ${m.key.toBase58()}`);
        });
    } catch (e) {
        console.error("Failed to deserialize:", e.message);
    }
}

checkMultisig();
