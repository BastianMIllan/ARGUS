import * as multisig from "@sqds/multisig";
import { Connection, Keypair, PublicKey, SystemProgram, TransactionMessage } from "@solana/web3.js";

const { multisigCreateV2, vaultTransactionCreate, proposalCreate, proposalApprove, vaultTransactionExecute } = multisig.rpc;
export const { getTransactionPda } = multisig;

export const createSquad = async (
  connection: Connection,
  creator: Keypair,
  member2: PublicKey,
  threshold: number = 2
) => {
  const createKey = Keypair.generate();
  
  const [multisigPda] = multisig.getMultisigPda({
      createKey: createKey.publicKey,
  });

  const [vaultPda] = multisig.getVaultPda({
      multisigPda,
      index: 0
  });

  const members = [
    {
        key: creator.publicKey,
        permissions: multisig.types.Permissions.all()
    },
    {
        key: member2,
        permissions: multisig.types.Permissions.fromPermissions([multisig.types.Permission.Vote])
    }
  ];

  const signature = await multisigCreateV2({
    connection,
    treasury: vaultPda,
    createKey,
    creator,
    multisigPda,
    configAuthority: null,
    threshold,
    members,
    timeLock: 0,
    rentCollector: null,
    sendOptions: { skipPreflight: true }
  });

  return { signature, multisigPda, vaultPda };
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

    // 2. Create Vault Transaction
    await vaultTransactionCreate({
        connection,
        feePayer: creator,
        multisigPda,
        transactionIndex,
        creator: creator.publicKey,
        vaultIndex: 0,
        ephemeralSigners: 0,
        transactionMessage,
        signers: [creator]
    });

    // 3. Create Proposal
    await proposalCreate({
        connection,
        feePayer: creator,
        creator,
        multisigPda,
        transactionIndex
    });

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
        memo: "Approve"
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
        signers: [member]
    });
};
