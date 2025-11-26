const { Connection, PublicKey } = require("@solana/web3.js");

const connection = new Connection("https://api.mainnet-beta.solana.com/");
const SQUADS_V4 = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");

async function findConfig() {
    console.log("Searching for valid Program Config account on Mainnet...\n");
    
    // Try common seed patterns
    const seedPatterns = [
        ["program_config"],
        ["multisig", "program_config"],
        ["config"],
        ["squads_config"],
        ["global_config"],
        ["v2_config"],
        ["v4_config"]
    ];

    for (const seeds of seedPatterns) {
        const [pda, bump] = PublicKey.findProgramAddressSync(
            seeds.map(s => Buffer.from(s)),
            SQUADS_V4
        );
        
        const info = await connection.getAccountInfo(pda);
        const status = info ? `✓ EXISTS (Owner: ${info.owner.toBase58()}, Size: ${info.data.length})` : "✗ Does not exist";
        console.log(`Seeds: [${seeds.join(", ")}]`);
        console.log(`  PDA: ${pda.toBase58()}`);
        console.log(`  Status: ${status}\n`);
        
        if (info && info.owner.equals(SQUADS_V4)) {
            console.log(`>>> FOUND VALID CONFIG: ${pda.toBase58()} <<<\n`);
            
            // Try to extract treasury address (assuming layout: discriminator(8) + authority(32) + fee(8) + treasury(32))
            if (info.data.length >= 80) {
                const treasury = new PublicKey(info.data.slice(48, 80));
                const fee = info.data.readBigUInt64LE(40);
                console.log(`  Treasury: ${treasury.toBase58()}`);
                console.log(`  Creation Fee: ${fee.toString()}`);
            }
        }
    }
    
    // Also check the known addresses
    console.log("\n=== Checking Known Addresses ===");
    const knownAddresses = [
        { name: "BSTq (SDK Derived)", addr: "BSTq9w3kZwNwpBXJEvTZz2G9ZTNyKBvoSeXMvwb4cNZr" },
        { name: "5DH (Treasury from BSTq)", addr: "5DH2e3cJmFpyi6mk65EGFediunm4ui6BiKNUNrhWtD1b" }
    ];
    
    for (const { name, addr } of knownAddresses) {
        const pubkey = new PublicKey(addr);
        const info = await connection.getAccountInfo(pubkey);
        console.log(`${name}: ${info ? `Owner: ${info.owner.toBase58()}` : "Does not exist"}`);
    }
}

findConfig();
