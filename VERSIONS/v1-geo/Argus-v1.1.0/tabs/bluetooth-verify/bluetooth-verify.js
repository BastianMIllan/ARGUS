// Bluetooth Verification Page Script
// Opens in a browser tab during transaction verification
// Stores result for popup to retrieve when reopened

const selectBtn = document.getElementById('selectBtn');
const cancelBtn = document.getElementById('cancelBtn');
const loading = document.getElementById('loading');
const status = document.getElementById('status');

// Flag to track if verification succeeded (prevents cancel handler from overwriting)
let verificationSucceeded = false;

// Get params from URL (device info kept private for security)
const urlParams = new URLSearchParams(window.location.search);
const requestId = urlParams.get('requestId');
// NOTE: We only match by NAME now - device IDs can change between connections
const expectedName = urlParams.get('name') || '';

// Helper to store result
async function storeVerificationResult(success, errorMsg = null) {
  try {
    await chrome.storage.local.set({
      bluetooth_verify_result: {
        requestId: requestId,
        success: success,
        error: errorMsg,
        timestamp: Date.now()
      }
    });
    console.log('[Bluetooth Verify] Stored result:', { requestId, success });
  } catch (e) {
    console.error('Failed to store verification result:', e);
  }
}

// Open popup and close this tab - must be called from user gesture!
function openPopupAndClose() {
  console.log('[Bluetooth Verify] Opening popup and closing tab...');
  // Send message to background to open popup - fire and forget, don't await!
  chrome.runtime.sendMessage({ type: 'OPEN_POPUP_AND_CLOSE_TAB' });
  // Close immediately - background will handle popup
  setTimeout(() => window.close(), 100);
}

selectBtn.addEventListener('click', async () => {
  try {
    status.textContent = '';
    status.className = 'status';
    loading.classList.add('show');
    selectBtn.disabled = true;
    cancelBtn.disabled = true;
    
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: []
    });
    
    loading.classList.remove('show');
    
    if (!device) {
      selectBtn.disabled = false;
      cancelBtn.disabled = false;
      status.textContent = 'No device selected';
      status.className = 'status error';
      return;
    }
    
    // SECURITY: Must have a registered device to verify against!
    // If no expectedName was provided, verification FAILS
    if (!expectedName) {
      // No registered device - should not happen, but fail securely
      selectBtn.disabled = false;
      cancelBtn.disabled = false;
      status.textContent = 'No Bluetooth device registered. Please configure in Security Settings first.';
      status.className = 'status error';
      await storeVerificationResult(false, 'No registered device');
      return;
    }
    
    // Check if selected device NAME matches the registered one
    // NOTE: We match by NAME only since Bluetooth device IDs can change between connections
    const selectedName = device.name || '';
    const matches = selectedName.toLowerCase() === expectedName.toLowerCase();
    
    console.log('[Bluetooth Verify] Device check:', {
      selectedName: device.name,
      expectedName,
      matches
    });
    
    if (matches) {
      status.textContent = 'Device verified ✓';
      status.className = 'status success';
      
      // Mark as verified FIRST - this prevents cancel handler from overwriting
      verificationSucceeded = true;
      
      // Store the result
      await storeVerificationResult(true);
      
      // Change button to open wallet - clicking this IS a user gesture
      selectBtn.style.display = 'none';
      cancelBtn.textContent = 'Continue to Wallet →';
      cancelBtn.disabled = false;
      cancelBtn.className = 'btn btn-primary';
      
      const container = document.querySelector('.container');
      if (container) {
        const msg = document.createElement('div');
        msg.style.cssText = 'text-align: center; margin-top: 20px; padding: 16px; background: rgba(74, 222, 128, 0.1); border: 1px solid rgba(74, 222, 128, 0.3); border-radius: 12px;';
        msg.innerHTML = `
          <p style="color: #4ade80; font-size: 15px; font-weight: 600; margin-bottom: 8px;">✓ Bluetooth Device Verified!</p>
          <p style="color: rgba(255,255,255,0.7); font-size: 13px; line-height: 1.5;">Click the button below to continue your transaction.</p>
        `;
        container.appendChild(msg);
      }
      
    } else {
      selectBtn.disabled = false;
      cancelBtn.disabled = false;
      status.textContent = 'Device not recognized. Please select your registered device.';
      status.className = 'status error';
    }
    
  } catch (e) {
    loading.classList.remove('show');
    selectBtn.disabled = false;
    cancelBtn.disabled = false;
    
    if (e.message.includes('cancelled') || e.message.includes('canceled')) {
      status.textContent = 'Selection cancelled';
    } else {
      status.textContent = e.message;
    }
    status.className = 'status error';
  }
});

cancelBtn.addEventListener('click', () => {
  if (verificationSucceeded) {
    // Verification passed - open wallet popup
    openPopupAndClose();
  } else {
    // Verification cancelled
    storeVerificationResult(false, 'Cancelled');
    window.close();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    cancelBtn.click();
  }
});
