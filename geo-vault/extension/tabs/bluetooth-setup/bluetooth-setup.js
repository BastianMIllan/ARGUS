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
    
    // Notify the extension
    await chrome.runtime.sendMessage({
      type: 'BLUETOOTH_DEVICE_CONFIGURED',
      publicKey: publicKey,
      device: selectedDevice
    });
    
    // Show success state
    loading.classList.remove('show');
    iconContainer.classList.add('success');
    titleText.textContent = 'Bluetooth Enabled!';
    descriptionText.textContent = `${selectedDevice.name} has been registered for transaction security.`;
    
    // Hide form elements
    passwordSection.style.display = 'none';
    selectBtn.style.display = 'none';
    confirmBtn.style.display = 'none';
    
    // Change cancel button to close
    cancelBtn.textContent = 'Close';
    cancelBtn.disabled = false;
    cancelBtn.className = 'btn btn-success';
    
    status.textContent = '✓ Security layer activated';
    status.className = 'status success';
    
    // Auto close after 2 seconds
    setTimeout(() => {
      window.close();
    }, 2000);
    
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

cancelBtn.addEventListener('click', () => {
  window.close();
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
