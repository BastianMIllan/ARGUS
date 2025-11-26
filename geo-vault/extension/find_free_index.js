const { Connection, PublicKey } = require("@solana/web3.js");
const multisig = require("@sqds/multisig");

const connection = new Connection("https://api.mainnet-beta.solana.com/");

// Replace with your multisig address
const multisigPda = "YOUR_MULTISIG_ADDRESS";
const SQUADS_V4 = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");

async function findFreeIndex() {
    const multisigKey = new PublicKey(multisigPda);
    
    console.log("Checking which transaction indices are in use...\n");
    
    for (let i = 1; i <= 10; i++) {
        const txIndex = BigInt(i);
        
        // Check if transaction PDA exists
        const [transactionPda] = multisig.getTransactionPda({
            multisigPda: multisigKey,
            index: txIndex,
            programId: SQUADS_V4
        });
        
        const txInfo = await connection.getAccountInfo(transactionPda);
        
        // Check if proposal PDA exists
        const [proposalPda] = multisig.getProposalPda({
            multisigPda: multisigKey,
            transactionIndex: txIndex,
            programId: SQUADS_V4
        });
        
        const proposalInfo = await connection.getAccountInfo(proposalPda);
        
        const txExists = txInfo !== null;
        const proposalExists = proposalInfo !== null;
        
        console.log(`Index ${i}:`);
        console.log(`  Transaction PDA: ${txExists ? "✓ EXISTS" : "✗ Free"}`);
        console.log(`  Proposal PDA: ${proposalExists ? "✓ EXISTS" : "✗ Free"}`);
        
        if (!txExists && !proposalExists) {
            console.log(`  >>> Index ${i} is COMPLETELY FREE <<<\n`);
            break;
        }
        console.log("");
    }
}

findFreeIndex();
