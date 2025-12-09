// USB Setup Page Script
// Beautiful tab for setting up USB key security

const selectBtn = document.getElementById('selectBtn');
const confirmBtn = document.getElementById('confirmBtn');
const cancelBtn = document.getElementById('cancelBtn');
const deviceCard = document.getElementById('deviceCard');
const deviceName = document.getElementById('deviceName');
const deviceDetails = document.getElementById('deviceDetails');
const passwordSection = document.getElementById('passwordSection');
const passwordInput = document.getElementById('passwordInput');
const status = document.getElementById('status');
const loading = document.getElementById('loading');
const iconContainer = document.getElementById('iconContainer');
const titleText = document.getElementById('titleText');
const descriptionText = document.getElementById('descriptionText');
const infoBox = document.getElementById('infoBox');

let selectedDevice = null;

// Get the publicKey from URL params
const urlParams = new URLSearchParams(window.location.search);
const publicKey = urlParams.get('publicKey');

if (!publicKey) {
  status.textContent = 'Error: No wallet specified';
  status.className = 'status error';
  selectBtn.disabled = true;
}

selectBtn.addEventListener('click', async () => {
  try {
    status.textContent = '';
    status.className = 'status';
    
    console.log('[USB Setup] Opening device picker...');
    
    let device = null;
    let deviceType = 'usb';
    
    // First try WebUSB
    if (navigator.usb) {
      try {
        console.log('[USB Setup] Attempting WebUSB...');
        device = await navigator.usb.requestDevice({ filters: [] });
        deviceType = 'usb';
      } catch (usbError) {
        console.log('[USB Setup] WebUSB failed:', usbError.message);
      }
    }
    
    // If WebUSB failed, try WebHID as fallback
    if (!device && navigator.hid) {
      try {
        console.log('[USB Setup] Attempting WebHID as fallback...');
        const hidDevices = await navigator.hid.requestDevice({ filters: [] });
        if (hidDevices && hidDevices.length > 0) {
          device = hidDevices[0];
          deviceType = 'hid';
        }
      } catch (hidError) {
        console.log('[USB Setup] WebHID failed:', hidError.message);
      }
    }
    
    if (!device) {
      throw new Error('No device selected');
    }
    
    console.log('[USB Setup] Device selected via', deviceType, ':', device);
    
    if (deviceType === 'usb') {
      selectedDevice = {
        vendorId: device.vendorId,
        productId: device.productId,
        serialNumber: device.serialNumber || '',
        productName: device.productName || `USB Device (${device.vendorId.toString(16)}:${device.productId.toString(16)})`
      };
    } else {
      // HID device
      selectedDevice = {
        vendorId: device.vendorId,
        productId: device.productId,
        serialNumber: '',
        productName: device.productName || `HID Device (${device.vendorId.toString(16)}:${device.productId.toString(16)})`
      };
    }
    
    // Show device info
    deviceName.textContent = selectedDevice.productName;
    deviceDetails.textContent = `Vendor: 0x${selectedDevice.vendorId.toString(16).toUpperCase()} | Product: 0x${selectedDevice.productId.toString(16).toUpperCase()}`;
    deviceCard.classList.add('show');
    
    // Show password section
    passwordSection.classList.add('show');
    confirmBtn.style.display = 'flex';
    selectBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
      </svg>
      Change Device
    `;
    
    // Hide info box, focus password
    infoBox.style.display = 'none';
    passwordInput.focus();
    
  } catch (e) {
    console.error('[USB Setup] Error:', e);
    
    if (e.name === 'NotFoundError' || e.message === 'No device selected') {
      status.textContent = 'Cancelled. Click to try again.';
    } else {
      status.textContent = e.message || 'Failed to select device';
    }
    status.className = 'status error';
  }
});

confirmBtn.addEventListener('click', async () => {
  const password = passwordInput.value;
  
  if (!password) {
    status.textContent = 'Please enter your password';
    status.className = 'status error';
    return;
  }
  
  if (!selectedDevice) {
    status.textContent = 'Please select a USB device first';
    status.className = 'status error';
    return;
  }
  
  try {
    // Disable buttons and show loading
    selectBtn.disabled = true;
    confirmBtn.disabled = true;
    cancelBtn.disabled = true;
    loading.classList.add('show');
    status.textContent = '';
    
    // Verify password via background script (against server for this specific wallet)
    const response = await chrome.runtime.sendMessage({
      type: 'VERIFY_SERVER_PASSWORD',
      password: password,
      publicKey: publicKey
    });
    
    if (!response.success) {
      loading.classList.remove('show');
      selectBtn.disabled = false;
      confirmBtn.disabled = false;
      cancelBtn.disabled = false;
      status.textContent = 'Incorrect password';
      status.className = 'status error';
      return;
    }
    
    // Save USB device to API
    const API_BASE = 'https://argus-api-gpcu.onrender.com';
    const updateResponse = await fetch(`${API_BASE}/security/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        walletPublicKey: publicKey,
        layer: 'usb',
        enabled: true,
        deviceData: selectedDevice
      })
    });
    
    if (!updateResponse.ok) {
      throw new Error('Failed to save USB device');
    }
    
    // Device is now saved to API - no need to notify extension
    // Store the vault to open when user clicks extension icon
    await chrome.storage.local.set({
      openVaultAfterSetup: {
        publicKey: publicKey,
        timestamp: Date.now()
      }
    });
    
    // Show success state
    loading.classList.remove('show');
    iconContainer.classList.add('success');
    titleText.textContent = 'USB Key Enabled!';
    descriptionText.textContent = `${selectedDevice.productName} is now a security layer. Click below to close this tab, then click the extension icon to open your wallet.`;
    
    // Hide form elements
    passwordSection.style.display = 'none';
    selectBtn.style.display = 'none';
    confirmBtn.style.display = 'none';
    
    // Change cancel button to "Continue"
    cancelBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px;">
        <polyline points="9 18 15 12 9 6"/>
      </svg>
      Continue
    `;
    cancelBtn.disabled = false;
    cancelBtn.className = 'btn btn-success';
    cancelBtn.style.display = 'flex';
    cancelBtn.style.alignItems = 'center';
    cancelBtn.style.justifyContent = 'center';
    
    status.textContent = '✓ Security layer activated';
    status.className = 'status success';
    
    // Store publicKey for the open wallet button
    cancelBtn.dataset.vaultPublicKey = publicKey;
    
  } catch (e) {
    console.error('[USB Setup] Save error:', e);
    loading.classList.remove('show');
    selectBtn.disabled = false;
    confirmBtn.disabled = false;
    cancelBtn.disabled = false;
    status.textContent = `Error: ${e.message}`;
    status.className = 'status error';
  }
});

cancelBtn.addEventListener('click', async () => {
  const vaultKey = cancelBtn.dataset.vaultPublicKey;
  
  console.log('[USB Setup] Open Wallet clicked, vaultKey:', vaultKey);
  
  if (vaultKey) {
    // Save the vault to open
    console.log('[USB Setup] Saving to storage...');
    await chrome.storage.local.set({
      openVaultAfterSetup: {
        publicKey: vaultKey,
        timestamp: Date.now()
      }
    });
    console.log('[USB Setup] Storage saved!');
    
    // Tell background to open the popup - this WILL work because it's in response to user click
    console.log('[USB Setup] Sending OPEN_POPUP to background...');
    chrome.runtime.sendMessage({ type: 'OPEN_POPUP' });
  } else {
    console.log('[USB Setup] No vaultKey found!');
    window.close();
  }
});

// Enter key to submit password
passwordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    confirmBtn.click();
  }
});

// Escape to cancel
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    cancelBtn.click();
  }
});
