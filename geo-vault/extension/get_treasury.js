
const { Connection, PublicKey } = require("@solana/web3.js");

const connection = new Connection("https://api.mainnet-beta.solana.com/");
const BSTq = new PublicKey("BSTq9w3kZwNwpBXJEvTZz2G9ZTNyKBvoSeXMvwb4cNZr");

async function getTreasury() {
    const info = await connection.getAccountInfo(BSTq);
    if (!info) {
        console.log("Config account not found");
        return;
    }

    const data = info.data;
    // Layout: Discriminator (8) + Authority (32) + Fee (8) + Treasury (32)
    // 8 + 32 + 8 = 48
    const treasury = new PublicKey(data.slice(48, 48 + 32));
    console.log("Treasury:", treasury.toBase58());
    
    const fee = data.readBigUInt64LE(40);
    console.log("Creation Fee:", fee.toString());
}

getTreasury();
