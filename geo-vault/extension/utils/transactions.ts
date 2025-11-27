import { Connection, PublicKey } from "@solana/web3.js";

export interface Transaction {
  signature: string;
  timestamp: number;
  type: "send" | "receive" | "unknown";
  amount: number;
  status: "success" | "failed";
  from?: string;
  to?: string;
}

export const fetchTransactionHistory = async (
  connection: Connection,
  address: PublicKey,
  limit: number = 20
): Promise<Transaction[]> => {
  try {
    const signatures = await connection.getSignaturesForAddress(address, {
      limit
    });

    const transactions: Transaction[] = [];

    for (const sig of signatures) {
      try {
        const tx = await connection.getParsedTransaction(sig.signature, {
          maxSupportedTransactionVersion: 0
        });

        if (!tx || !tx.meta) continue;

        const isSuccess = tx.meta.err === null;
        const timestamp = tx.blockTime || 0;

        // Parse instructions to determine type and amount
        let type: "send" | "receive" | "unknown" = "unknown";
        let amount = 0;
        let from: string | undefined;
        let to: string | undefined;

        // Check pre/post balances to determine if send or receive
        const accountIndex = tx.transaction.message.accountKeys.findIndex(
          key => key.pubkey.toBase58() === address.toBase58()
        );

        if (accountIndex !== -1 && tx.meta.preBalances && tx.meta.postBalances) {
          const preBalance = tx.meta.preBalances[accountIndex];
          const postBalance = tx.meta.postBalances[accountIndex];
          const change = postBalance - preBalance;

          if (change > 0) {
            type = "receive";
            amount = change / 1e9; // Convert lamports to SOL
          } else if (change < 0) {
            type = "send";
            amount = Math.abs(change) / 1e9;
          }

          // Try to find the other party
          if (tx.transaction.message.instructions.length > 0) {
            const firstInstruction = tx.transaction.message.instructions[0];
            if ('parsed' in firstInstruction && firstInstruction.parsed?.type === 'transfer') {
              from = firstInstruction.parsed.info?.source;
              to = firstInstruction.parsed.info?.destination;
            }
          }
        }

        transactions.push({
          signature: sig.signature,
          timestamp: timestamp * 1000,
          type,
          amount,
          status: isSuccess ? "success" : "failed",
          from,
          to
        });
      } catch (e) {
        console.error("Error parsing transaction:", e);
      }
    }

    return transactions;
  } catch (error) {
    console.error("Error fetching transaction history:", error);
    return [];
  }
};
