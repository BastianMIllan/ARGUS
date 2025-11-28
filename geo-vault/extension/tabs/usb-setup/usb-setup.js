// USB Setup Page Script
// This runs in a tab where WebUSB picker actually works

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

// Get the publicKey from URL params
const urlParams = new URLSearchParams(window.location.search);
const publicKey = urlParams.get('publicKey');

if (!publicKey) {
  status.textContent = 'Error: No wallet specified';
  status.className = 'status error';
  selectBtn.disabled = true;
  loadingState.style.display = 'none';
}

// Auto-open the USB picker immediately when page loads
window.addEventListener('load', () => {
  // Small delay to ensure page is fully rendered
  setTimeout(() => {
    selectBtn.click();
  }, 300);
});

selectBtn.addEventListener('click', async () => {
  try {
    status.className = 'status';
    status.textContent = '';
    loadingState.style.display = 'block';
    
    console.log('[USB Setup] Trying to open device picker...');
    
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
    
    loadingState.style.display = 'none';
    
    if (!device) {
      throw new Error('No device selected. The device picker may have been blocked. Try: 1) Ensure USB devices are connected, 2) Check chrome://settings/content/usbDevices');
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
    selectBtn.style.display = 'block';
    selectBtn.textContent = 'Change Device';
    passwordInput.focus();
    
  } catch (e) {
    console.error('[USB Setup] Error:', e);
    loadingState.style.display = 'none';
    selectBtn.style.display = 'block';
    status.textContent = e.message || 'Failed to select device';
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
    
    // Save USB device to API
    const API_BASE = 'https://argus-api-52627276007.us-central1.run.app';
    const updateResponse = await fetch(`${API_BASE}/security/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        publicKey: publicKey,
        layer: 'usb',
        enabled: true,
        deviceData: selectedDevice
      })
    });
    
    if (!updateResponse.ok) {
      throw new Error('Failed to save USB device');
    }
    
    // Notify the extension
    await chrome.runtime.sendMessage({
      type: 'USB_DEVICE_CONFIGURED',
      publicKey: publicKey,
      device: selectedDevice
    });
    
    status.textContent = 'USB Key enabled! Closing...';
    status.className = 'status success';
    
    // Close tab immediately
    setTimeout(() => {
      window.close();
    }, 800);
    
  } catch (e) {
    console.error('[USB Setup] Save error:', e);
    status.textContent = `Error: ${e.message}`;
    status.className = 'status error';
  }
});

cancelBtn.addEventListener('click', () => {
  window.close();
});
