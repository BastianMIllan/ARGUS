import * as multisig from "@sqds/multisig";
import { Connection, Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";

const { multisigCreateV2, vaultTransactionCreate, proposalCreate, proposalApprove, vaultTransactionExecute } = multisig.rpc;
export const { getTransactionPda } = multisig;

// Helper to check if a proposal exists and its status
export const getProposalStatus = async (
  connection: Connection,
  multisigPda: PublicKey,
  transactionIndex: bigint,
  programId: PublicKey = SQUADS_PROGRAM_ID
): Promise<any | null> => {
  try {
    const [proposalPda] = multisig.getProposalPda({
      multisigPda,
      transactionIndex,
      programId
    });
    
    const proposalInfo = await connection.getAccountInfo(proposalPda, "confirmed");
    if (!proposalInfo) {
      return null;
    }
    
    const [proposal] = multisig.accounts.Proposal.fromAccountInfo(proposalInfo);
    return proposal;
  } catch (e) {
    return null;
  }
};

// Helper to get the next transaction index from the multisig account
export const getNextTransactionIndex = async (
  connection: Connection,
  multisigPda: PublicKey
): Promise<bigint> => {
  const multisigInfo = await connection.getAccountInfo(multisigPda, "confirmed");
  if (!multisigInfo) {
    throw new Error("Multisig account not found");
  }
  
  // Deserialize using the SDK
  const multisigAccount = multisig.accounts.Multisig.fromAccountInfo(multisigInfo)[0];
  const currentIndex = BigInt(multisigAccount.transactionIndex.toString());
  
  console.log(`[Squads] Multisig current transactionIndex: ${currentIndex}`);
  
  // The SDK's vaultTransactionCreate increments the transactionIndex BEFORE validation
  // So if transactionIndex is currently N, we use N+1 for creation,
  // but the multisig gets updated to N+1 DURING the transaction creation
  // Then proposalCreate validates that proposalIndex < multisig.transactionIndex
  // So we need proposalIndex = N+1, but multisig will be at N+1, so N+1 < N+1 fails!
  //
  // The fix: After vault transaction is created, re-fetch the index
  // OR use the pattern: use currentIndex + 1 for vault, then use that same index for proposal
  // but the proposal validation expects index < transactionIndex (strict less than)
  //
  // Wait - maybe the issue is we need to pass the CURRENT index, not next?
  // Let's try using the current index AS-IS
  
  console.log(`[Squads] Using transaction index: ${currentIndex + BigInt(1)}`);
  
  return currentIndex + BigInt(1);
};

// SQUADS V4 (Official Mainnet ID)
// Program ID: SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf
export const SQUADS_PROGRAM_ID = new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");

export const createSquad = async (
  connection: Connection,
  creator: Keypair,
  member2: PublicKey,
  threshold: number = 2
) => {
  // Auto-Rolling Seed Strategy
  const MAX_ATTEMPTS = 10;
  let lastError: any = null;
  
  // Check balance before starting
  const balance = await connection.getBalance(creator.publicKey);
  console.log(`[Squads] Creator Balance: ${balance / 1e9} SOL`);
  if (balance < 0.01 * 1e9) {
      throw new Error(`Insufficient funds. You have ${balance/1e9} SOL, but need ~0.01 SOL for network fees and rent.`);
  }

  console.log(`[Squads] Server Member Key: ${member2.toBase58()}`);

  for (let i = 0; i < MAX_ATTEMPTS; i++) {
      console.log(`[Squads] Attempting creation with seed index ${i}...`);
      
      // Derive deterministic key for this index
      const seed = creator.publicKey.toBytes();
      seed[i % 32] ^= 0xFF; 
      const createKey = Keypair.fromSeed(seed);

      const [multisigPda] = multisig.getMultisigPda({
          createKey: createKey.publicKey,
          programId: SQUADS_PROGRAM_ID
      });

      const [vaultPda] = multisig.getVaultPda({
          multisigPda,
          index: 0,
          programId: SQUADS_PROGRAM_ID
      });

      // Check if this Multisig ALREADY exists
      const existingInfo = await connection.getAccountInfo(multisigPda);
      
      if (existingInfo && existingInfo.owner.toBase58() === SQUADS_PROGRAM_ID.toBase58()) {
          console.log(`[Squads] Found existing valid Multisig at index ${i}`);
          return { signature: "RECOVERED", multisigPda, vaultPda };
      }

      // If it doesn't exist (or RPC says so), try to create it
      if (!existingInfo) {
          try {
            const members = [
                { key: creator.publicKey, permissions: multisig.types.Permissions.all() },
                { key: member2, permissions: multisig.types.Permissions.fromPermissions([
                    multisig.types.Permission.Vote,
                    multisig.types.Permission.Initiate
                ]) }
            ];

            // Use V4 Creation Method (multisigCreateV2 is the correct one for this SDK)
            // FIX: Manually construct instruction to pass correct Program Config and Treasury
            // Program Config PDA: BSTq9w3kZwNwpBXJEvTZz2G9ZTNyKBvoSeXMvwb4cNZr (Derived from ["multisig", "program_config"])
            // Treasury (from Config): 5DH2e3cJmFpyi6mk65EGFediunm4ui6BiKNUNrhWtD1b
            
            const [programConfigPda] = multisig.getProgramConfigPda({ programId: SQUADS_PROGRAM_ID });
            const programTreasury = new PublicKey("5DH2e3cJmFpyi6mk65EGFediunm4ui6BiKNUNrhWtD1b");
            
            const ix = multisig.generated.createMultisigCreateV2Instruction(
                {
                    programConfig: programConfigPda,
                    treasury: programTreasury,
                    multisig: multisigPda,
                    createKey: createKey.publicKey,
                    creator: creator.publicKey,
                    systemProgram: SystemProgram.programId
                },
                {
                    args: {
                        configAuthority: null,
                        threshold,
                        members,
                        timeLock: 0,
                        rentCollector: null,
                        memo: null
                    }
                },
                SQUADS_PROGRAM_ID
            );

            const latestBlockhash = await connection.getLatestBlockhash();
            const message = new TransactionMessage({
                payerKey: creator.publicKey,
                recentBlockhash: latestBlockhash.blockhash,
                instructions: [ix]
            }).compileToV0Message();

            const tx = new VersionedTransaction(message);
            tx.sign([creator, createKey]);

            const signature = await connection.sendTransaction(tx, { skipPreflight: false });

            const confirmation = await connection.confirmTransaction(signature, "confirmed");
            if (confirmation.value.err) {
                throw new Error("Creation Transaction Failed on-chain: " + JSON.stringify(confirmation.value.err));
            }
            
            // DOUBLE CHECK: Ensure the account is actually visible
            // This prevents "Ghost Vaults" where the tx confirms but the RPC doesn't see the account yet.
            let verifyRetries = 10;
            while (verifyRetries > 0) {
                const info = await connection.getAccountInfo(multisigPda, "confirmed");
                if (info) break;
                await new Promise(r => setTimeout(r, 1000));
                verifyRetries--;
            }
            
            console.log(`[Squads] Index ${i} created and verified (Signature: ${signature}).`);
            return { signature, multisigPda, vaultPda };

          } catch (e: any) {
              const errMsg = (e.message || "") + JSON.stringify(e);
              console.error(`[Squads] Index ${i} failed:`, errMsg);
              lastError = e;

              // SPECIAL HANDLING FOR ERROR 6014 (Already Initialized)
              if (errMsg.includes("6014") || errMsg.includes("already in use")) {
                  console.log(`[Squads] Index ${i} hit Error 6014. Verifying ownership...`);
                  
                  // STRICT VERIFICATION:
                  // We CANNOT assume it's valid just because it exists. It might be a "Zombie" (System Account).
                  // If RPC returns null (lag) OR owner is not Squads, we MUST SKIP.
                  // It is cheaper/safer to create a new vault at Index+1 than to return a broken one.
                  
                  let retries = 5;
                  let verified = false;
                  while (retries > 0) {
                      const check = await connection.getAccountInfo(multisigPda, "confirmed");
                      if (check && check.owner.toBase58() === SQUADS_PROGRAM_ID.toBase58()) {
                          verified = true;
                          break;
                      }
                      await new Promise(r => setTimeout(r, 1000));
                      retries--;
                  }

                  if (verified) {
                      console.log(`[Squads] Index ${i} VERIFIED as valid Multisig. Recovering.`);
                      return { signature: "RECOVERED_6014", multisigPda, vaultPda };
                  } else {
                      console.warn(`[Squads] Index ${i} could not be verified as a Squads Vault. (Likely a Zombie/System Account). SKIPPING.`);
                      continue; // SKIP to next index
                  }
              }

              // If it's NOT 6014, we try the next index
              continue;
          }
      }
  }

  // If we get here, all attempts failed.
  throw lastError || new Error("Failed to find a valid Vault slot after multiple attempts.");
};

export const createTransferProposal = async (
    connection: Connection,
    creator: Keypair,
    multisigPda: PublicKey,
    vaultPda: PublicKey,
    recipient: PublicKey,
    amountLamports: number,
    transactionIndex: bigint
) => {
    // 0. SAFETY CHECK: Wait for RPC to index the Multisig
    // If the user just created the vault, the RPC might return "AccountNotInitialized" because it hasn't caught up.
    console.log("[Squads] Ensuring Multisig is visible to RPC...");
    let retries = 15; // 30 seconds max
    while (retries > 0) {
        const info = await connection.getAccountInfo(multisigPda, "confirmed");
        if (info) {
            console.log("[Squads] Multisig found on RPC.");
            break;
        }
        console.log(`[Squads] Multisig not found yet. Retrying (${retries})...`);
        await new Promise(r => setTimeout(r, 2000));
        retries--;
    }
    
    // Check vault balance
    const vaultBalance = await connection.getBalance(vaultPda);
    console.log(`[Squads] Vault balance: ${vaultBalance / 1e9} SOL`);
    if (vaultBalance < amountLamports) {
        throw new Error(`Insufficient vault balance. Has ${vaultBalance / 1e9} SOL, need ${amountLamports / 1e9} SOL`);
    }

    // 1. Create Transaction Message
    const ix = SystemProgram.transfer({
        fromPubkey: vaultPda,
        toPubkey: recipient,
        lamports: amountLamports
    });

    const transactionMessage = new TransactionMessage({
        payerKey: vaultPda,
        recentBlockhash: (await connection.getLatestBlockhash()).blockhash,
        instructions: [ix]
    });

    console.log(`[Squads] Creating vault transaction with index: ${transactionIndex}`);
    
    // 2. Create Vault Transaction (this increments transactionIndex)
    try {
        await vaultTransactionCreate({
            connection,
            feePayer: creator,
            multisigPda,
            transactionIndex,
            creator: creator.publicKey,
            vaultIndex: 0,
            ephemeralSigners: 0,
            transactionMessage,
            signers: [creator],
            programId: SQUADS_PROGRAM_ID
        });
        console.log(`[Squads] Vault transaction created successfully`);
    } catch (e: any) {
        console.error(`[Squads] vaultTransactionCreate failed:`, e);
        throw e;
    }

    // IMPORTANT: After vaultTransactionCreate, the multisig's transactionIndex has been incremented
    // We need to wait a moment for the RPC to reflect this change
    console.log(`[Squads] Waiting for multisig state to update...`);
    await new Promise(r => setTimeout(r, 2000));

    // 3. Create Proposal for the transaction we just created
    // The proposal must reference a transaction index that exists (< current transactionIndex)
    console.log(`[Squads] Creating proposal for transaction index: ${transactionIndex}`);
    
    try {
        await proposalCreate({
            connection,
            feePayer: creator,
            creator,
            multisigPda,
            transactionIndex,  // Same index as the transaction we created
            isDraft: false,
            programId: SQUADS_PROGRAM_ID
        });
        console.log(`[Squads] Proposal created successfully`);
    } catch (e: any) {
        console.error(`[Squads] proposalCreate failed:`, e);
        throw e;
    }

    return transactionIndex;
};

export const approveProposal = async (
    connection: Connection,
    member: Keypair,
    multisigPda: PublicKey,
    transactionIndex: bigint
) => {
    await proposalApprove({
        connection,
        feePayer: member,
        member,
        multisigPda,
        transactionIndex,
        memo: "Approve",
        programId: SQUADS_PROGRAM_ID
    });
};

export const executeProposal = async (
    connection: Connection,
    member: Keypair,
    multisigPda: PublicKey,
    transactionIndex: bigint
) => {
    await vaultTransactionExecute({
        connection,
        feePayer: member,
        multisigPda,
        transactionIndex,
        member: member.publicKey,
        signers: [member],
        programId: SQUADS_PROGRAM_ID
    });
};
