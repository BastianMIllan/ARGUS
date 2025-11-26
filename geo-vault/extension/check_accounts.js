
const { Connection, PublicKey } = require("@solana/web3.js");

const connection = new Connection("https://api.mainnet-beta.solana.com/");

const SQUADS_V4 = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const BSTq = new PublicKey("BSTq9w3kZwNwpBXJEvTZz2G9ZTNyKBvoSeXMvwb4cNZr");
const FIVE_DH = new PublicKey("5DH2e3cJmFpyi6mk65EGFediunm4ui6BiKNUNrhWtD1b");

async function check() {
    console.log("Checking accounts on Mainnet...");

    const bstInfo = await connection.getAccountInfo(BSTq);
    console.log("BSTq (SDK Derived):", bstInfo ? `Exists, Owner: ${bstInfo.owner.toBase58()}` : "Does not exist");

    const fiveInfo = await connection.getAccountInfo(FIVE_DH);
    console.log("5DH (Error Log):", fiveInfo ? `Exists, Owner: ${fiveInfo.owner.toBase58()}` : "Does not exist");

    // Try to derive programConfig with different seeds
    const seeds = [
        ["program_config"],
        ["multisig", "program_config"],
        ["squads", "program_config"],
        ["config"]
    ];

    for (const s of seeds) {
        const [pda] = PublicKey.findProgramAddressSync(
            s.map(str => Buffer.from(str)),
            SQUADS_V4
        );
        const info = await connection.getAccountInfo(pda);
        console.log(`Seeds [${s.join(", ")}] -> ${pda.toBase58()}: ${info ? `Exists, Owner: ${info.owner.toBase58()}` : "Does not exist"}`);
    }
}

check();
