/**
 * ARGUS Vanity Wallet Generator
 * Generates Solana wallets with addresses ending in "ARGS" (case-insensitive)
 * 
 * Run with: node generate-vanity-wallets.js
 * 
 * WARNING: This script generates real private keys!
 * - Store the output file securely
 * - Never commit the output to git
 * - Delete after importing to your secure storage
 */

const { Keypair } = require("@solana/web3.js");
const bs58 = require("bs58");
const fs = require("fs");
const path = require("path");

// Configuration
const TARGET_SUFFIX = "ARGS"; // Case-insensitive: matches Args, ARGS, args, ArGs, etc.
const TARGET_COUNT = 500;
const OUTPUT_FILE = path.join(__dirname, "vanity-wallets.json");
const PROGRESS_INTERVAL = 50000; // Log progress every N attempts

// Stats
let totalAttempts = 0;
let walletsFound = 0;
let startTime = Date.now();

const wallets = [];

console.log("═══════════════════════════════════════════════════════════");
console.log("   ARGUS Vanity Wallet Generator - ARGS Edition 🚀");
console.log("═══════════════════════════════════════════════════════════");
console.log(`Target suffix: ${TARGET_SUFFIX} (case-insensitive)`);
console.log(`Matches: ARGS, Args, args, ArGs, aRgS, etc.`);
console.log(`Target count: ${TARGET_COUNT}`);
console.log(`Expected: ~11.3M attempts avg per wallet at 58^4`);
console.log(`Output file: ${OUTPUT_FILE}`);
console.log("═══════════════════════════════════════════════════════════");
console.log("\nStarting generation...\n");

function formatTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  }
  return `${seconds}s`;
}

function generateVanityWallet() {
  const suffixUpper = TARGET_SUFFIX.toUpperCase();
  
  while (walletsFound < TARGET_COUNT) {
    totalAttempts++;
    
    const keypair = Keypair.generate();
    const publicKey = keypair.publicKey.toBase58();
    
    // Case-insensitive match
    if (publicKey.toUpperCase().endsWith(suffixUpper)) {
      walletsFound++;
      
      const wallet = {
        id: walletsFound,
        publicKey: publicKey,
        secretKey: bs58.encode(keypair.secretKey),
        generatedAt: new Date().toISOString(),
        attemptsToFind: totalAttempts
      };
      
      wallets.push(wallet);
      
      const elapsed = Date.now() - startTime;
      const rate = (totalAttempts / (elapsed / 1000)).toFixed(0);
      const avgAttempts = Math.floor(totalAttempts / walletsFound);
      
      console.log(`✓ Found #${walletsFound}/${TARGET_COUNT}: ${publicKey}`);
      console.log(`  Attempts: ${totalAttempts.toLocaleString()} | Rate: ${rate}/s | Avg: ${avgAttempts.toLocaleString()}/wallet`);
      
      // Save progress periodically (every 10 wallets)
      if (walletsFound % 10 === 0) {
        saveWallets();
        console.log(`  💾 Progress saved.\n`);
      } else {
        console.log("");
      }
      
      // Reset attempt counter for next wallet
      totalAttempts = 0;
    }
    
    // Progress update
    if (totalAttempts > 0 && totalAttempts % PROGRESS_INTERVAL === 0) {
      const elapsed = Date.now() - startTime;
      const rate = (totalAttempts / (elapsed / 1000)).toFixed(0);
      process.stdout.write(`\r  Searching... ${totalAttempts.toLocaleString()} attempts | ${rate}/s`);
    }
  }
}

function saveWallets() {
  const output = {
    metadata: {
      suffix: TARGET_SUFFIX,
      totalGenerated: wallets.length,
      generatedAt: new Date().toISOString(),
      warning: "KEEP THIS FILE SECURE! Contains private keys."
    },
    wallets: wallets
  };
  
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2));
}

// Handle graceful shutdown
process.on("SIGINT", () => {
  console.log("\n\n⚠️  Interrupted! Saving progress...");
  saveWallets();
  console.log(`Saved ${wallets.length} wallets to ${OUTPUT_FILE}`);
  process.exit(0);
});

// Run
try {
  generateVanityWallet();
  
  // Final save
  saveWallets();
  
  const totalTime = Date.now() - startTime;
  
  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("   Generation Complete!");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`Total wallets: ${wallets.length}`);
  console.log(`Total time: ${formatTime(totalTime)}`);
  console.log(`Output: ${OUTPUT_FILE}`);
  console.log("\n⚠️  IMPORTANT: Store this file securely and delete after use!");
  console.log("═══════════════════════════════════════════════════════════\n");
  
} catch (error) {
  console.error("\n❌ Error:", error.message);
  if (wallets.length > 0) {
    saveWallets();
    console.log(`Saved ${wallets.length} wallets before error.`);
  }
  process.exit(1);
}
