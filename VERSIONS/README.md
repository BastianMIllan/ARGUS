# GEO-VAULT Version Release Plan

This folder contains the feature flag configurations for each version release.

## ✅ What's Already Applied

The following changes have been made to the main codebase:

1. **`geo-vault/extension/utils/feature-flags.ts`** - Feature flags file (currently set to v9/full)
2. **`geo-vault/extension/components/ComingSoon.tsx`** - Coming Soon tooltip component
3. **`geo-vault/extension/popup.tsx`** - Imports added + ComingSoonLayerRow component + Degen Mode button wrapped
4. **`geo-vault/extension/background.ts`** - Import added + Sniper context menu wrapped with feature flag

## How to Switch Versions

### Quick Switch (Just Feature Flags)
1. Copy the `feature-flags.ts` from the version folder you want:
   ```bash
   copy VERSIONS\v1-geo\feature-flags.ts geo-vault\extension\utils\feature-flags.ts
   ```
2. Rebuild: `cd geo-vault/extension && pnpm build`

### What Each Version Controls

| Version | Security Layers Enabled | Trading Features |
|---------|------------------------|------------------|
| v1 | Geo | None |
| v2 | Geo, Biometric | None |
| v3 | Geo, Biometric, Voice | None |
| v4 | Geo, Biometric, Voice, Voice Unlock | None |
| v5 | Geo, Biometric, Voice, Voice Unlock, USB | None |
| v6 | Geo, Biometric, Voice, Voice Unlock, USB, 2FA Mobile | None |
| v7 | All 7 Layers (+ Bluetooth) | None |
| v8 | All 7 Layers | Degen Mode |
| v9 | All 7 Layers | Degen Mode + Sniper |

## Current Behavior

### Features That ARE Controlled by Feature Flags:
- ✅ **Quick Trade button** - Shows "Coming Soon" when DEGEN_MODE is false
- ✅ **Sniper context menu** - Only created when SNIPER_CONTEXT_MENU is true

### Features That Need Manual Wrapping (TODO):
The security layer toggles in the Edit Wallet screen still need to be wrapped with:
- 2FA Mobile layer → `FEATURES.MOBILE_2FA_LAYER`
- Bluetooth layer → `FEATURES.BLUETOOTH_LAYER`
- USB Key layer → `FEATURES.USB_LAYER`
- Biometric layer → `FEATURES.BIOMETRIC_LAYER`
- Voice layer → `FEATURES.VOICE_LAYER`
- Voice Unlock layer → `FEATURES.VOICE_UNLOCK_LAYER`

See `POPUP_CHANGES.ts` for the exact code to wrap each section.

## Version Overview

| Version | Features Enabled | New Feature |
|---------|------------------|-------------|
| **v1** | Base Wallet + Geo | 🌍 Geo-Fence Layer |
| **v2** | v1 + Biometric | 👆 Biometric (FaceID/TouchID) |
| **v3** | v2 + Voice | 🎤 Voice Authentication (transactions) |
| **v4** | v3 + Voice Unlock | 🔊 Voice Unlock (unlock wallet) |
| **v5** | v4 + USB | 🔑 USB Security Key |
| **v6** | v5 + 2FA Mobile | 📱 2FA Mobile (WiFi BSSID) |
| **v7** | v6 + Bluetooth | 📶 Bluetooth Device Pairing |
| **v8** | v7 + Degen Mode | 🎰 Degen Mode / Quick Trade |
| **v9** | v8 + Sniper | 🎯 Right-Click Sniper |

## Base Features (ALL Versions)

- Wallet creation/import
- Send/Receive transactions
- View balances & tokens
- Transaction history
- Token swap
- Multisig vault creation (Squads)
- QR code for deposits
- ZK proofs (Reclaim)
