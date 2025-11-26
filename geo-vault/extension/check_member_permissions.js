const { Connection, PublicKey } = require("@solana/web3.js");
const multisig = require("@sqds/multisig");

const MULTISIG_PDA = "GCxJs2pWx3DRXhfi5yR64Raj1Ka1TbzmDgVCUYNjZigf";
const SERVER_MEMBER = "EHTZrYfv4dM1Zs87XfwEgNeSAvmU81VLEg2HtUK719LM";

const connection = new Connection("https://api.mainnet-beta.solana.com/");

async function checkPermissions() {
    const multisigPda = new PublicKey(MULTISIG_PDA);
    const serverMember = new PublicKey(SERVER_MEMBER);
    
    const multisigAccount = await multisig.accounts.Multisig.fromAccountAddress(
        connection,
        multisigPda
    );
    
    console.log("Multisig Members:");
    multisigAccount.members.forEach((member, i) => {
        console.log(`\nMember ${i + 1}: ${member.key.toBase58()}`);
        console.log(`  Permissions:`, member.permissions);
        
        if (member.key.toBase58() === SERVER_MEMBER) {
            console.log("\n⭐ THIS IS THE SERVER MEMBER");
            console.log("  Can Vote:", member.permissions.mask & (1 << 0) ? "YES" : "NO");
            console.log("  Can Initiate:", member.permissions.mask & (1 << 1) ? "YES" : "NO");
            console.log("  Can Execute:", member.permissions.mask & (1 << 2) ? "YES" : "NO");
            console.log("  Permissions Mask:", member.permissions.mask);
        }
    });
}

checkPermissions().catch(console.error);
