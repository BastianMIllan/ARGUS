// Bluetooth Setup Page Script
// This runs in a tab where Web Bluetooth picker actually works

const selectBtn = document.getElementById('selectBtn');
const confirmBtn = document.getElementById('confirmBtn');
const cancelBtn = document.getElementById('cancelBtn');
const deviceCard = document.getElementById('deviceCard');
const deviceName = document.getElementById('deviceName');
const deviceDetails = document.getElementById('deviceDetails');
const passwordSection = document.getElementById('passwordSection');
const passwordInput = document.getElementById('passwordInput');
const status = document.getElementById('status');
const loadingState = document.getElementById('loadingState');

let selectedDevice = null;

// Get the publicKey and mode from URL params
const urlParams = new URLSearchParams(window.location.search);
const publicKey = urlParams.get('publicKey');
const mode = urlParams.get('mode') || 'setup'; // 'setup' or 'verify'
const expectedDevice = urlParams.get('device'); // For verify mode

if (!publicKey) {
  status.textContent = 'Error: No wallet specified';
  status.className = 'status error';
  selectBtn.disabled = true;
  loadingState.style.display = 'none';
}

// Update UI for verify mode
if (mode === 'verify') {
  document.querySelector('.header h1').innerHTML = `
    <span class="icon-circle">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2">
        <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
      </svg>
    </span>
    Verify Bluetooth Device
  `;
  document.querySelector('.header p').textContent = 'Select your registered Bluetooth device to verify this transaction.';
  document.querySelector('.info-box').innerHTML = `
    <strong>Expected device:</strong> ${expectedDevice || 'Unknown'}<br>
    Select the same device from the picker to verify.
  `;
  passwordSection.style.display = 'none';
}

// DON'T auto-click - user must click for Bluetooth permission to work
// Remove the loading state and show button immediately
if (loadingState) {
  loadingState.style.display = 'none';
}
if (selectBtn) {
  selectBtn.style.display = 'block';
}

selectBtn.addEventListener('click', async () => {
  try {
    status.className = 'status';
    status.textContent = '';
    
    console.log('[Bluetooth Setup] Trying to open device picker...');
    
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
    deviceDetails.textContent = `Device ID: ${selectedDevice.id.substring(0, 20)}...`;
    deviceCard.classList.add('show');
    
    // Handle verify mode
    if (mode === 'verify') {
      // Check if it matches expected device
      if (expectedDevice && selectedDevice.name === expectedDevice) {
        status.textContent = 'Device verified! Closing...';
        status.className = 'status success';
        
        // Notify the extension of successful verification
        await chrome.runtime.sendMessage({
          type: 'BLUETOOTH_VERIFIED',
          publicKey: publicKey,
          device: selectedDevice,
          success: true
        });
        
        setTimeout(() => {
          window.close();
        }, 800);
      } else {
        status.textContent = `Wrong device! Expected "${expectedDevice}" but got "${selectedDevice.name}"`;
        status.className = 'status error';
        selectBtn.style.display = 'block';
        selectBtn.textContent = 'Try Again';
        
        // Notify failure
        await chrome.runtime.sendMessage({
          type: 'BLUETOOTH_VERIFIED',
          publicKey: publicKey,
          device: selectedDevice,
          success: false,
          error: 'Device mismatch'
        });
      }
      return;
    }
    
    // Setup mode - show password section
    passwordSection.classList.add('show');
    selectBtn.style.display = 'block';
    selectBtn.textContent = 'Change Device';
    passwordInput.focus();
    
  } catch (e) {
    console.error('[Bluetooth Setup] Error:', e);
    selectBtn.style.display = 'block';
    
    if (e.name === 'NotFoundError') {
      status.textContent = 'Cancelled. Click the button to try again.';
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
    // Verify password via background script
    const response = await chrome.runtime.sendMessage({
      type: 'VERIFY_PASSWORD',
      password: password
    });
    
    if (!response.success) {
      status.textContent = 'Incorrect password';
      status.className = 'status error';
      return;
    }
    
    // Save Bluetooth device to API
    const API_BASE = 'https://argus-api-52627276007.us-central1.run.app';
    const updateResponse = await fetch(`${API_BASE}/security/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        publicKey: publicKey,
        layer: 'bluetooth',
        enabled: true,
        deviceData: selectedDevice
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
    
    status.textContent = 'Bluetooth security enabled! Closing...';
    status.className = 'status success';
    
    // Close tab immediately
    setTimeout(() => {
      window.close();
    }, 800);
    
  } catch (e) {
    console.error('[Bluetooth Setup] Save error:', e);
    status.textContent = `Error: ${e.message}`;
    status.className = 'status error';
  }
});

cancelBtn.addEventListener('click', async () => {
  // Notify cancellation for verify mode
  if (mode === 'verify') {
    await chrome.runtime.sendMessage({
      type: 'BLUETOOTH_VERIFIED',
      publicKey: publicKey,
      success: false,
      error: 'User cancelled'
    });
  }
  window.close();
});
