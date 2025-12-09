# Integration Guide: How to Apply Feature Flags

This guide explains exactly what changes need to be made to the main codebase to support feature flags.

## Files to Modify

### 1. Copy Feature Flags File
Copy the `feature-flags.ts` from the version you want to deploy to:
```
geo-vault/extension/utils/feature-flags.ts
```

### 2. Copy ComingSoon Component
Copy `shared/ComingSoon.tsx` to:
```
geo-vault/extension/components/ComingSoon.tsx
```

### 3. Modify popup.tsx

Add these imports at the top:
```tsx
import { FEATURES } from "./utils/feature-flags"
import { ComingSoonWrapper, SecurityLayerRow } from "./components/ComingSoon"
```

### 4. Modify background.ts

Add this import at the top:
```typescript
import { FEATURES } from "./utils/feature-flags"
```

Then wrap the context menu code:
```typescript
// Only create sniper context menu if enabled
if (FEATURES.SNIPER_CONTEXT_MENU) {
  refreshContextMenu();
}
```

---

## Detailed Changes for popup.tsx

### Security Layers Section (~line 9418)

For each security layer, wrap with feature check. Example for 2FA Mobile:

**BEFORE:**
```tsx
{/* 2FA Mobile (WiFi BSSID) Layer */}
<div style={{ ... }}>
  ...2FA Mobile UI...
</div>
```

**AFTER:**
```tsx
{/* 2FA Mobile (WiFi BSSID) Layer */}
{FEATURES.MOBILE_2FA_LAYER ? (
  <div style={{ ... }}>
    ...2FA Mobile UI...
  </div>
) : (
  <SecurityLayerRow
    enabled={false}
    featureEnabled={false}
    icon={<svg>...</svg>}
    iconColor="#a855f7"
    title="2FA Mobile"
    subtitle="Mobile ID + WiFi BSSID"
    onToggle={() => {}}
    isUpdating={false}
    comingSoonMessage="2FA Mobile coming in v5"
  />
)}
```

### Degen Mode Button (~line 19686)

**BEFORE:**
```tsx
{degenMode && !walletAccounts[activeAccountIndex]?.isWatchOnly && (
  <div onClick={() => setView("degen")}>
    ...Quick Trade button...
  </div>
)}
```

**AFTER:**
```tsx
{FEATURES.DEGEN_MODE && degenMode && !walletAccounts[activeAccountIndex]?.isWatchOnly && (
  <div onClick={() => setView("degen")}>
    ...Quick Trade button...
  </div>
)}

{/* Show Coming Soon placeholder when Degen Mode is disabled */}
{!FEATURES.DEGEN_MODE && (
  <ComingSoonWrapper 
    enabled={false} 
    message="Degen Mode coming in v7"
    style={{ margin: '0 16px 8px' }}
  >
    <div style={{
      padding: '12px 14px',
      background: 'rgba(255, 255, 255, 0.03)',
      border: '1px solid rgba(255, 255, 255, 0.08)',
      borderRadius: 12,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          background: 'rgba(16, 185, 129, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
          </svg>
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>Quick Trade</div>
          <div style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.4)' }}>Coming Soon</div>
        </div>
      </div>
    </div>
  </ComingSoonWrapper>
)}
```

---

## Detailed Changes for background.ts

### Context Menu Section (~line 2139-2143)

**BEFORE:**
```typescript
chrome.runtime.onStartup.addListener(() => {
  refreshContextMenu();
});

// Initial setup
refreshContextMenu();
```

**AFTER:**
```typescript
chrome.runtime.onStartup.addListener(() => {
  if (FEATURES.SNIPER_CONTEXT_MENU) {
    refreshContextMenu();
  }
});

// Initial setup
if (FEATURES.SNIPER_CONTEXT_MENU) {
  refreshContextMenu();
}
```

### Also wrap the onInstalled listener (~line 2135):

**BEFORE:**
```typescript
chrome.runtime.onInstalled.addListener(() => {
  refreshContextMenu();
});
```

**AFTER:**
```typescript
chrome.runtime.onInstalled.addListener(() => {
  if (FEATURES.SNIPER_CONTEXT_MENU) {
    refreshContextMenu();
  }
});
```

---

## Transaction Flow Changes

The security verification flow already checks if layers are enabled via `securitySettings`. The feature flags just control whether the UI to enable/disable those layers is visible.

When a layer is disabled via feature flags:
1. The toggle button shows "Locked" instead of "Enable/Disable"
2. A "Coming Soon" tooltip appears on hover
3. The layer cannot be enabled by the user
4. Transaction verification skips that layer (since it can't be enabled)

---

## Quick Deployment Steps

1. Choose your version (v1-v8)
2. Copy `VERSIONS/vX-xxx/feature-flags.ts` → `geo-vault/extension/utils/`
3. Copy `VERSIONS/shared/ComingSoon.tsx` → `geo-vault/extension/components/`
4. Apply the import changes to popup.tsx and background.ts
5. Apply the conditional rendering changes
6. Run `pnpm build`
7. Deploy!

---

## Testing Checklist

- [ ] Disabled layers show "Locked" button
- [ ] Hovering shows "Coming Soon" tooltip
- [ ] Disabled layers cannot be clicked
- [ ] Enabled layers work normally
- [ ] Transaction flow skips disabled layers
- [ ] Degen Mode button appears/hides correctly
- [ ] Context menu only appears in v8
