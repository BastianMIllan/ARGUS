// GeoArgus Approval Popup Script

let requestId = null;
let requestData = null;

// Get request ID from URL
const urlParams = new URLSearchParams(window.location.search);
requestId = urlParams.get('requestId');

// DOM Elements
const loadingEl = document.getElementById('loading');
const contentEl = document.getElementById('content');
const siteIconEl = document.getElementById('site-icon');
const siteTitleEl = document.getElementById('site-title');
const siteOriginEl = document.getElementById('site-origin');
const requestTypeIconEl = document.getElementById('request-type-icon');
const requestTypeTextEl = document.getElementById('request-type-text');
const requestMessageEl = document.getElementById('request-message');
const transactionPreviewEl = document.getElementById('transaction-preview');
const messagePreviewEl = document.getElementById('message-preview');
const messageContentEl = document.getElementById('message-content');
const txInfoEl = document.getElementById('tx-info');
const geoStatusEl = document.getElementById('geo-status');
const geoTextEl = document.getElementById('geo-text');
const warningBoxEl = document.getElementById('warning-box');
const warningTextEl = document.getElementById('warning-text');
const rejectBtn = document.getElementById('reject-btn');
const approveBtn = document.getElementById('approve-btn');

// Request type configurations
const requestTypes = {
    'connect': {
        icon: '🔗',
        text: 'Connection Request',
        message: 'This site wants to connect to your wallet and view your public address.',
        showGeo: false,
        showWarning: false
    },
    'sign_transaction': {
        icon: '✍️',
        text: 'Sign Transaction',
        message: 'This site is requesting to sign a transaction with your wallet.',
        showGeo: true,
        showWarning: true,
        warningText: 'Review the transaction details carefully before approving'
    },
    'sign_message': {
        icon: '💬',
        text: 'Sign Message',
        message: 'This site wants you to sign a message to verify ownership of your wallet.',
        showGeo: false,
        showWarning: false
    },
    'sign_and_send': {
        icon: '🚀',
        text: 'Sign & Send Transaction',
        message: 'This site wants to sign and immediately submit a transaction.',
        showGeo: true,
        showWarning: true,
        warningText: 'This will immediately submit the transaction to the network'
    }
};

// Initialize
async function init() {
    if (!requestId) {
        showError('Invalid request');
        return;
    }

    try {
        // Fetch request data from background
        const response = await chrome.runtime.sendMessage({
            type: 'GET_PENDING_REQUEST',
            requestId
        });

        if (response.error) {
            showError(response.error);
            return;
        }

        requestData = response;
        displayRequest(response);
    } catch (error) {
        showError('Failed to load request');
        console.error(error);
    }
}

function displayRequest(data) {
    // Hide loading, show content
    loadingEl.style.display = 'none';
    contentEl.style.display = 'flex';

    // Site info
    if (data.icon) {
        siteIconEl.src = data.icon;
    }
    siteTitleEl.textContent = data.title || 'Unknown Site';
    siteOriginEl.textContent = data.origin || 'Unknown Origin';

    // Request type
    const typeConfig = requestTypes[data.type] || requestTypes['connect'];
    requestTypeIconEl.textContent = typeConfig.icon;
    requestTypeTextEl.textContent = typeConfig.text;
    requestMessageEl.textContent = typeConfig.message;

    // Transaction preview
    if (data.type === 'sign_transaction' || data.type === 'sign_and_send') {
        transactionPreviewEl.style.display = 'block';
        
        if (data.data?.transaction) {
            // Try to decode and show transaction info
            try {
                const txBytes = atob(data.data.transaction);
                txInfoEl.innerHTML = `
                    <div style="margin-bottom: 8px;">
                        <span style="color: rgba(255,255,255,0.5);">Size:</span> ${txBytes.length} bytes
                    </div>
                    <div style="word-break: break-all; font-size: 11px; color: rgba(255,255,255,0.4);">
                        ${data.data.transaction.substring(0, 100)}...
                    </div>
                `;
            } catch {
                txInfoEl.textContent = 'Unable to decode transaction';
            }
        }

        if (data.data?.transactions) {
            txInfoEl.innerHTML = `<span style="color: rgba(255,255,255,0.5);">Transactions:</span> ${data.data.transactions.length}`;
        }
    }

    // Message preview
    if (data.type === 'sign_message' && data.data?.message) {
        messagePreviewEl.style.display = 'block';
        try {
            const decoded = atob(data.data.message);
            messageContentEl.textContent = decoded;
        } catch {
            messageContentEl.textContent = data.data.message;
        }
    }

    // Geo status for transaction signing
    if (typeConfig.showGeo) {
        geoStatusEl.style.display = 'flex';
        checkGeoStatus();
    }

    // Warning
    if (typeConfig.showWarning) {
        warningBoxEl.style.display = 'flex';
        warningTextEl.textContent = typeConfig.warningText;
    }
}

async function checkGeoStatus() {
    try {
        // Get geolocation
        const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy: true,
                timeout: 10000
            });
        });

        // Check if geo-protection is enabled and user is in zone
        const geoEnabled = await chrome.storage.local.get('geoProtectionEnabled');
        
        if (geoEnabled.geoProtectionEnabled) {
            const savedZone = await chrome.storage.local.get('savedGeoZone');
            if (savedZone.savedGeoZone) {
                const { lat, lng, radius } = savedZone.savedGeoZone;
                const distance = calculateDistance(
                    position.coords.latitude,
                    position.coords.longitude,
                    lat,
                    lng
                );

                if (distance <= radius) {
                    geoTextEl.textContent = 'You are in your safe zone';
                    geoStatusEl.classList.remove('warning');
                } else {
                    geoTextEl.textContent = 'Warning: Outside safe zone - Transaction limits may apply';
                    geoStatusEl.classList.add('warning');
                }
            } else {
                geoTextEl.textContent = 'Location verified';
            }
        } else {
            geoTextEl.textContent = 'Geo-protection not enabled';
        }
    } catch (error) {
        geoTextEl.textContent = 'Could not verify location';
        geoStatusEl.classList.add('warning');
    }
}

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

function showError(message) {
    loadingEl.innerHTML = `
        <div class="error-state">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM13 17H11V15H13V17ZM13 13H11V7H13V13Z" fill="currentColor"/>
            </svg>
            <p>${message}</p>
        </div>
    `;
}

// Button handlers
rejectBtn.addEventListener('click', async () => {
    rejectBtn.disabled = true;
    approveBtn.disabled = true;
    
    await chrome.runtime.sendMessage({
        type: 'APPROVAL_RESPONSE',
        requestId,
        approved: false
    });
    
    window.close();
});

approveBtn.addEventListener('click', async () => {
    rejectBtn.disabled = true;
    approveBtn.disabled = true;
    approveBtn.textContent = 'Approving...';
    
    await chrome.runtime.sendMessage({
        type: 'APPROVAL_RESPONSE',
        requestId,
        approved: true,
        data: requestData?.data
    });
    
    window.close();
});

// Close window if request times out or is handled elsewhere
chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'REQUEST_HANDLED' && message.requestId === requestId) {
        window.close();
    }
});

// Initialize on load
init();
