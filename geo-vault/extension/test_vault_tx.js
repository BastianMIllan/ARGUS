// Quick test to see vaultTransactionCreate signature
const multisig = require("@sqds/multisig");

console.log("vaultTransactionCreate signature:");
console.log(multisig.rpc.vaultTransactionCreate.toString());
