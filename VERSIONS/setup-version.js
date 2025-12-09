/**
 * GEO-VAULT Version Setup Script
 * 
 * Run this script to apply feature flags for a specific version.
 * 
 * Usage: node setup-version.js [version]
 * Example: node setup-version.js v1
 * 
 * This will:
 * 1. Copy the feature-flags.ts file to the extension
 * 2. Copy the ComingSoon component to the extension
 * 3. Show you what manual changes need to be made
 */

const fs = require('fs');
const path = require('path');

const VERSION_MAP = {
  'v1': 'v1-geo',
  'v2': 'v2-biometric',
  'v3': 'v3-voice',
  'v4': 'v4-voice-unlock',
  'v5': 'v5-usb',
  'v6': 'v6-2fa-mobile',
  'v7': 'v7-bluetooth',
  'v8': 'v8-degen',
  'v9': 'v9-full'
};

const version = process.argv[2];

if (!version || !VERSION_MAP[version]) {
  console.log('❌ Invalid version. Usage: node setup-version.js [v1|v2|v3|v4|v5|v6|v7|v8|v9]');
  console.log('\nAvailable versions:');
  console.log('  v1 - Geo Layer only');
  console.log('  v2 - Geo + Biometric');
  console.log('  v3 - Geo + Biometric + Voice Authentication');
  console.log('  v4 - Geo + Biometric + Voice Auth + Voice Unlock');
  console.log('  v5 - + USB Security Key');
  console.log('  v6 - + 2FA Mobile');
  console.log('  v7 - + Bluetooth (All 7 Security Layers)');
  console.log('  v8 - All layers + Degen Mode');
  console.log('  v9 - Full release with Sniper');
  process.exit(1);
}

const versionFolder = VERSION_MAP[version];
const versionsDir = __dirname;
const extensionDir = path.join(__dirname, '..', 'geo-vault', 'extension');

console.log(`\n🚀 Setting up GEO-VAULT ${version.toUpperCase()}\n`);

// Copy feature-flags.ts
const featureFlagsSource = path.join(versionsDir, versionFolder, 'feature-flags.ts');
const featureFlagsDest = path.join(extensionDir, 'utils', 'feature-flags.ts');

try {
  fs.copyFileSync(featureFlagsSource, featureFlagsDest);
  console.log('✅ Copied feature-flags.ts to extension/utils/');
} catch (e) {
  console.log('❌ Failed to copy feature-flags.ts:', e.message);
}

// Copy ComingSoon.tsx
const comingSoonSource = path.join(versionsDir, 'shared', 'ComingSoon.tsx');
const comingSoonDest = path.join(extensionDir, 'components', 'ComingSoon.tsx');

try {
  fs.copyFileSync(comingSoonSource, comingSoonDest);
  console.log('✅ Copied ComingSoon.tsx to extension/components/');
} catch (e) {
  console.log('❌ Failed to copy ComingSoon.tsx:', e.message);
}

console.log('\n📝 Manual changes required:\n');
console.log('1. Add to popup.tsx imports:');
console.log('   import { FEATURES } from "./utils/feature-flags"');
console.log('   import { ComingSoonWrapper, SecurityLayerRow } from "./components/ComingSoon"\n');

console.log('2. Add to background.ts imports:');
console.log('   import { FEATURES } from "./utils/feature-flags"\n');

console.log('3. See INTEGRATION_GUIDE.md for detailed code changes\n');

console.log('4. After making changes, run:');
console.log('   cd geo-vault/extension && pnpm build\n');

console.log(`✨ Version ${version.toUpperCase()} setup complete!\n`);
