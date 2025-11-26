const { PublicKey } = require("@solana/web3.js");

const V4_PROGRAM_ID = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const V3_PROGRAM_ID = new PublicKey("SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu");

const SEED_PREFIX = Buffer.from("multisig");
const SEED_PROGRAM_CONFIG = Buffer.from("program_config");

const [v4Pda] = PublicKey.findProgramAddressSync(
    [SEED_PREFIX, SEED_PROGRAM_CONFIG],
    V4_PROGRAM_ID
);

const [v3Pda] = PublicKey.findProgramAddressSync(
    [SEED_PREFIX, SEED_PROGRAM_CONFIG],
    V3_PROGRAM_ID
);

console.log("V4 Derived PDA:", v4Pda.toBase58());
console.log("V3 Derived PDA:", v3Pda.toBase58());
console.log("Expected PDA (from error): 5DH2e3cJmFpyi6mk65EGFediunm4ui6BiKNUNrhWtD1b");
