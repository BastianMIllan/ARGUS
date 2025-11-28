/**
 * ARGUS Vanity Wallet Generator - MULTI-THREADED VERSION
 * Uses all CPU cores for maximum speed
 * 
 * Run with: node generate-vanity-fast.js
 */

const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");
const os = require("os");
const fs = require("fs");
const path = require("path");

// Configuration
const TARGET_SUFFIX = "ARGUS";
const TARGET_COUNT = 500;
const OUTPUT_FILE = path.join(__dirname, "vanity-wallets.json");
const NUM_WORKERS = os.cpus().length; // Use all CPU cores

if (isMainThread) {
  // ============ MAIN THREAD ============
  
  const wallets = [];
  let totalAttempts = 0;
  let workersRunning = NUM_WORKERS;
  const startTime = Date.now();
  
  console.log("═══════════════════════════════════════════════════════════");
  console.log("   ARGUS Vanity Wallet Generator (Multi-Threaded)");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`Target suffix: ${TARGET_SUFFIX}`);
  console.log(`Target count: ${TARGET_COUNT}`);
  console.log(`CPU cores: ${NUM_WORKERS}`);
  console.log(`Output file: ${OUTPUT_FILE}`);
  console.log("═══════════════════════════════════════════════════════════\n");
  
  function formatTime(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  }
  
  function formatNumber(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(2) + "M";
    if (n >= 1000) return (n / 1000).toFixed(1) + "K";
    return n.toString();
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
  
  function stopAllWorkers() {
    workers.forEach(w => w.terminate());
  }
  
  // Progress display
  let lastProgressTime = Date.now();
  let lastAttempts = 0;
  
  const progressInterval = setInterval(() => {
    const now = Date.now();
    const elapsed = now - startTime;
    const recentElapsed = now - lastProgressTime;
    const recentAttempts = totalAttempts - lastAttempts;
    const currentRate = Math.floor(recentAttempts / (recentElapsed / 1000));
    
    process.stdout.write(
      `\r⚡ ${wallets.length}/${TARGET_COUNT} wallets | ` +
      `${formatNumber(totalAttempts)} attempts | ` +
      `${formatNumber(currentRate)}/s | ` +
      `${formatTime(elapsed)}   `
    );
    
    lastProgressTime = now;
    lastAttempts = totalAttempts;
  }, 500);
  
  // Spawn workers
  const workers = [];
  
  for (let i = 0; i < NUM_WORKERS; i++) {
    const worker = new Worker(__filename, {
      workerData: { suffix: TARGET_SUFFIX, workerId: i }
    });
    
    worker.on("message", (msg) => {
      if (msg.type === "found") {
        if (wallets.length < TARGET_COUNT) {
          wallets.push({
            id: wallets.length + 1,
            publicKey: msg.publicKey,
            secretKey: msg.secretKey,
            generatedAt: new Date().toISOString()
          });
          
          console.log(`\n✓ #${wallets.length}/${TARGET_COUNT}: ${msg.publicKey}`);
          
          // Save every 10 wallets
          if (wallets.length % 10 === 0) {
            saveWallets();
            console.log("  💾 Progress saved");
          }
          
          if (wallets.length >= TARGET_COUNT) {
            clearInterval(progressInterval);
            stopAllWorkers();
            saveWallets();
            
            const totalTime = Date.now() - startTime;
            console.log("\n═══════════════════════════════════════════════════════════");
            console.log("   ✅ Generation Complete!");
            console.log("═══════════════════════════════════════════════════════════");
            console.log(`Total wallets: ${wallets.length}`);
            console.log(`Total time: ${formatTime(totalTime)}`);
            console.log(`Total attempts: ${formatNumber(totalAttempts)}`);
            console.log(`Average rate: ${formatNumber(Math.floor(totalAttempts / (totalTime / 1000)))}/s`);
            console.log(`Output: ${OUTPUT_FILE}`);
            console.log("\n⚠️  IMPORTANT: Store this file securely!");
            console.log("═══════════════════════════════════════════════════════════\n");
            process.exit(0);
          }
        }
      } else if (msg.type === "progress") {
        totalAttempts += msg.attempts;
      }
    });
    
    worker.on("error", (err) => {
      console.error(`Worker ${i} error:`, err);
    });
    
    worker.on("exit", () => {
      workersRunning--;
      if (workersRunning === 0 && wallets.length < TARGET_COUNT) {
        console.log("\nAll workers stopped unexpectedly");
        saveWallets();
        process.exit(1);
      }
    });
    
    workers.push(worker);
  }
  
  // Handle Ctrl+C
  process.on("SIGINT", () => {
    console.log("\n\n⚠️  Interrupted! Saving progress...");
    clearInterval(progressInterval);
    stopAllWorkers();
    saveWallets();
    console.log(`Saved ${wallets.length} wallets to ${OUTPUT_FILE}`);
    process.exit(0);
  });
  
} else {
  // ============ WORKER THREAD ============
  
  const { Keypair } = require("@solana/web3.js");
  const bs58 = require("bs58");
  const { suffix } = workerData;
  
  let localAttempts = 0;
  const REPORT_INTERVAL = 10000;
  
  while (true) {
    const keypair = Keypair.generate();
    const publicKey = keypair.publicKey.toBase58();
    localAttempts++;
    
    if (publicKey.endsWith(suffix)) {
      parentPort.postMessage({
        type: "found",
        publicKey: publicKey,
        secretKey: bs58.encode(keypair.secretKey)
      });
    }
    
    // Report progress periodically
    if (localAttempts % REPORT_INTERVAL === 0) {
      parentPort.postMessage({
        type: "progress",
        attempts: REPORT_INTERVAL
      });
      localAttempts = 0;
    }
  }
}
