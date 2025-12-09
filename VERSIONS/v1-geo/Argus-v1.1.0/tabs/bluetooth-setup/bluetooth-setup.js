// Bluetooth Setup Page Script
// Beautiful tab for setting up Bluetooth security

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
    
    console.log('[Bluetooth Setup] Opening device picker...');
    
    // Check if Web Bluetooth is available
    if (!navigator.bluetooth) {
      throw new Error('Web Bluetooth is not supported. Please use Chrome.');
    }
    
    // Request any Bluetooth device
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true
    });
    
    if (!device) {
      throw new Error('No device selected');
    }
    
    console.log('[Bluetooth Setup] Device selected:', device);
    
    selectedDevice = {
      id: device.id,
      name: device.name || 'Unknown Device'
    };
    
    // Show device info
    deviceName.textContent = selectedDevice.name;
    deviceDetails.textContent = `ID: ${selectedDevice.id.substring(0, 24)}...`;
    deviceCard.classList.add('show');
    
    // Show password section
    passwordSection.classList.add('show');
    confirmBtn.style.display = 'flex';
    selectBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
      </svg>
      Change Device
    `;
    
    // Hide info box, focus password
    infoBox.style.display = 'none';
    passwordInput.focus();
    
  } catch (e) {
    console.error('[Bluetooth Setup] Error:', e);
    
    if (e.name === 'NotFoundError') {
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
    status.textContent = 'Please select a Bluetooth device first';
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
    
    // Save Bluetooth device to API
    const API_BASE = 'https://argus-api-gpcu.onrender.com';
    const updateResponse = await fetch(`${API_BASE}/security/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        walletPublicKey: publicKey,
        layer: 'bluetooth',
        enabled: true,
        deviceData: {
          id: selectedDevice.id,
          name: selectedDevice.name || 'Bluetooth Device'
        }
      })
    });
    
    if (!updateResponse.ok) {
      throw new Error('Failed to save Bluetooth device');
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
    titleText.textContent = 'Bluetooth Enabled!';
    descriptionText.textContent = `${selectedDevice.name} is now a security layer. Click below to close this tab, then click the extension icon to open your wallet.`;
    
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
    console.error('[Bluetooth Setup] Save error:', e);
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
  
  console.log('[Bluetooth Setup] Open Wallet clicked, vaultKey:', vaultKey);
  
  if (vaultKey) {
    // Save the vault to open
    console.log('[Bluetooth Setup] Saving to storage...');
    await chrome.storage.local.set({
      openVaultAfterSetup: {
        publicKey: vaultKey,
        timestamp: Date.now()
      }
    });
    console.log('[Bluetooth Setup] Storage saved!');
    
    // Tell background to open the popup - this WILL work because it's in response to user click
    console.log('[Bluetooth Setup] Sending OPEN_POPUP to background...');
    chrome.runtime.sendMessage({ type: 'OPEN_POPUP' });
  } else {
    console.log('[Bluetooth Setup] No vaultKey found!');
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
