let userData = {
    username: '',
    password: '',
    seedPhrase: '',
    publicKey: '',
    secretKey: ''
};

let seedWords = [];
let verifyWords = [];
let walletExistsOnServer = false;
let derivedPublicKey = null;

// API URL
const API_URL = "https://argus-api-gpcu.onrender.com";

// Check if wallet exists on server
async function checkWalletExists(publicKey) {
    try {
        const res = await fetch(`${API_URL}/auth/check/${publicKey}`);
        if (!res.ok) {
            return { hasPassword: false, exists: false };
        }
        return await res.json();
    } catch (e) {
        console.error("Error checking wallet:", e);
        return { hasPassword: false, exists: false };
    }
}

// Show specific step
function showStep(stepId) {
    document.querySelectorAll('.step').forEach(step => step.classList.add('hidden'));
    document.getElementById(stepId).classList.remove('hidden');
}

// Navigation
async function nextStep(step) {
    const current = document.querySelector('.step:not(.hidden)');
    
    // Validation
    if (step === 'password') {
        const username = document.getElementById('username').value.trim();
        if (!username || username.length < 3) {
            alert('Username must be at least 3 characters');
            return;
        }
        userData.username = username;
    }
    
    if (step === 'seed') {
        const password = document.getElementById('password').value;
        const confirm = document.getElementById('password-confirm').value;
        
        if (password.length < 8) {
            alert('Password must be at least 8 characters');
            return;
        }
        
        if (password !== confirm) {
            alert('Passwords do not match');
            return;
        }
        
        userData.password = password;
        
        // Show the seed step first (with loading spinner)
        current.classList.add('hidden');
        document.getElementById(`step-${step}`).classList.remove('hidden');
        
        // Now generate the wallet and wait for it to complete
        await generateWallet();
        return; // Already navigated to seed step
    }
    
    current.classList.add('hidden');
    document.getElementById(`step-${step}`).classList.remove('hidden');
}

function prevStep(step) {
    const current = document.querySelector('.step:not(.hidden)');
    current.classList.add('hidden');
    document.getElementById(`step-${step}`).classList.remove('hidden');
}

// Wallet Generation
async function generateWallet() {
    // Generate using Solana web3.js (we'll load this via extension storage)
    // For now, request wallet creation from extension
    try {
        console.log('[ARGUS] Generating wallet with password...');
        const response = await chrome.runtime.sendMessage({
            type: 'GENERATE_WALLET',
            password: userData.password
        });
        
        console.log('[ARGUS] Generate wallet response:', response);
        
        if (response && response.success) {
            userData.seedPhrase = response.seedPhrase;
            userData.publicKey = response.publicKey;
            userData.secretKey = response.secretKey;
            seedWords = response.seedPhrase.split(' ');
            console.log('[ARGUS] Seed words generated:', seedWords.length, 'words');
            displaySeedPhrase();
        } else {
            console.error('[ARGUS] Failed to generate wallet:', response?.error || 'Unknown error');
            alert('Failed to generate wallet. Please try again.');
        }
    } catch (error) {
        console.error('[ARGUS] Error generating wallet:', error);
        alert('Error generating wallet: ' + error.message);
    }
}

function displaySeedPhrase() {
    const container = document.getElementById('seed-phrase');
    if (!container) {
        console.error('[ARGUS] Seed phrase container not found!');
        return;
    }
    
    // Clear the container (removes loading spinner)
    container.innerHTML = '';
    
    // The container already has grid styling from CSS (.seed-phrase-container)
    // Just add the seed words directly
    seedWords.forEach((word, index) => {
        const div = document.createElement('div');
        div.className = 'seed-word';
        div.innerHTML = `<span class="number">${index + 1}.</span>${word}`;
        container.appendChild(div);
    });
    
    console.log('[ARGUS] Seed phrase displayed with', seedWords.length, 'words');
}

// Password Strength
document.addEventListener('DOMContentLoaded', () => {
    // Main navigation buttons
    document.getElementById('btn-create-wallet').addEventListener('click', () => showStep('step-username'));
    document.getElementById('btn-import-wallet').addEventListener('click', () => {
        // Reset state when going to import
        walletExistsOnServer = false;
        derivedPublicKey = null;
        document.getElementById('import-new-password-section').classList.remove('hidden');
        document.getElementById('import-existing-password-section').classList.add('hidden');
        document.getElementById('import-checking').classList.add('hidden');
        showStep('step-import');
    });
    
    // Back buttons
    document.getElementById('back-to-welcome').addEventListener('click', () => showStep('step-welcome'));
    document.getElementById('back-to-username').addEventListener('click', () => showStep('step-username'));
    document.getElementById('back-to-password').addEventListener('click', () => showStep('step-password'));
    document.getElementById('back-to-seed').addEventListener('click', () => showStep('step-seed'));
    document.getElementById('back-to-welcome-import').addEventListener('click', () => {
        // Reset state
        walletExistsOnServer = false;
        derivedPublicKey = null;
        showStep('step-welcome');
    });
    
    // Continue buttons
    document.getElementById('username-continue').addEventListener('click', () => nextStep('password'));
    document.getElementById('password-continue').addEventListener('click', () => nextStep('seed'));
    document.getElementById('seed-continue').addEventListener('click', () => completeSeed());
    document.getElementById('verify-continue').addEventListener('click', () => completeOnboarding());
    document.getElementById('btn-import-submit').addEventListener('click', () => importWalletFromSeed());
    document.getElementById('btn-open-extension').addEventListener('click', () => openExtension());

    // Import seed input - check wallet existence on blur
    const importSeedInput = document.getElementById('import-seed');
    if (importSeedInput) {
        let checkTimeout = null;
        
        async function checkWalletFromInput(input) {
            console.log('[ARGUS] checkWalletFromInput called with length:', input.length);
            
            // Check if input looks valid (12 words or base58 key)
            const words = input.split(/\s+/);
            const isSeedPhrase = words.length === 12;
            const isPrivateKey = !isSeedPhrase && input.length >= 32;
            
            console.log('[ARGUS] Is seed phrase:', isSeedPhrase, 'Is private key:', isPrivateKey);
            
            if (!isSeedPhrase && !isPrivateKey) {
                console.log('[ARGUS] Input not valid seed phrase or private key');
                return;
            }
            
            // Show loading
            document.getElementById('import-checking').classList.remove('hidden');
            document.getElementById('import-new-password-section').classList.add('hidden');
            document.getElementById('import-existing-password-section').classList.add('hidden');
            
            try {
                console.log('[ARGUS] Sending DERIVE_PUBLIC_KEY message...');
                // Derive public key from input
                const response = await new Promise((resolve) => {
                    chrome.runtime.sendMessage({
                        type: 'DERIVE_PUBLIC_KEY',
                        seedPhrase: isSeedPhrase ? input : null,
                        privateKey: isSeedPhrase ? null : input
                    }, (result) => {
                        console.log('[ARGUS] Got response from sendMessage:', result);
                        resolve(result);
                    });
                });
                
                console.log('[ARGUS] DERIVE_PUBLIC_KEY response:', response);
                
                if (response && response.success && response.publicKey) {
                    derivedPublicKey = response.publicKey;
                    console.log('[ARGUS] Derived public key:', derivedPublicKey);
                    
                    // Check if wallet exists on server
                    console.log('[ARGUS] Checking wallet on server...');
                    const serverCheck = await checkWalletExists(derivedPublicKey);
                    console.log('[ARGUS] Server check result:', serverCheck);
                    
                    document.getElementById('import-checking').classList.add('hidden');
                    
                    if (serverCheck && serverCheck.hasPassword) {
                        // Wallet exists - show existing password field
                        console.log('[ARGUS] Wallet exists on server, showing existing password field');
                        walletExistsOnServer = true;
                        document.getElementById('import-existing-password-section').classList.remove('hidden');
                        document.getElementById('import-new-password-section').classList.add('hidden');
                    } else {
                        // New wallet - show create password fields
                        console.log('[ARGUS] New wallet, showing create password fields');
                        walletExistsOnServer = false;
                        document.getElementById('import-new-password-section').classList.remove('hidden');
                        document.getElementById('import-existing-password-section').classList.add('hidden');
                    }
                } else {
                    // Couldn't derive key - show new password by default
                    console.log('[ARGUS] Could not derive key, response:', response);
                    document.getElementById('import-checking').classList.add('hidden');
                    document.getElementById('import-new-password-section').classList.remove('hidden');
                }
            } catch (e) {
                console.error("[ARGUS] Error checking wallet:", e);
                document.getElementById('import-checking').classList.add('hidden');
                document.getElementById('import-new-password-section').classList.remove('hidden');
            }
        }
        
        importSeedInput.addEventListener('input', () => {
            // Clear any pending check
            if (checkTimeout) clearTimeout(checkTimeout);
            
            const input = importSeedInput.value.trim();
            console.log('[ARGUS] Input changed, length:', input.length);
            
            if (!input) {
                // Reset to default state
                walletExistsOnServer = false;
                derivedPublicKey = null;
                document.getElementById('import-new-password-section').classList.remove('hidden');
                document.getElementById('import-existing-password-section').classList.add('hidden');
                document.getElementById('import-checking').classList.add('hidden');
                return;
            }
            
            // Debounce the check
            checkTimeout = setTimeout(() => {
                checkWalletFromInput(input);
            }, 500);
        });
    }

    const passwordInput = document.getElementById('password');
    if (passwordInput) {
        passwordInput.addEventListener('input', (e) => {
            const password = e.target.value;
            const strength = calculatePasswordStrength(password);
            updateStrengthBar(strength);
        });
    }
    
    // Username validation
    const usernameInput = document.getElementById('username');
    if (usernameInput) {
        usernameInput.addEventListener('input', (e) => {
            const btn = document.getElementById('username-continue');
            btn.disabled = e.target.value.trim().length < 3;
        });
    }
    
    // Seed checkbox
    const seedCheckbox = document.getElementById('saved-seed');
    if (seedCheckbox) {
        seedCheckbox.addEventListener('change', (e) => {
            document.getElementById('seed-continue').disabled = !e.target.checked;
        });
    }
    
    // Password visibility toggles
    setupPasswordToggle('toggle-import-password', 'import-password');
    setupPasswordToggle('toggle-import-password-confirm', 'import-password-confirm');
    setupPasswordToggle('toggle-import-existing-password', 'import-existing-password');
});

// Helper function to set up password visibility toggle
function setupPasswordToggle(toggleId, inputId) {
    const toggleBtn = document.getElementById(toggleId);
    const input = document.getElementById(inputId);
    
    if (toggleBtn && input) {
        toggleBtn.addEventListener('click', () => {
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            
            // Toggle eye icons
            const eyeOpen = toggleBtn.querySelector('.eye-open');
            const eyeClosed = toggleBtn.querySelector('.eye-closed');
            
            if (eyeOpen && eyeClosed) {
                eyeOpen.classList.toggle('hidden', !isPassword);
                eyeClosed.classList.toggle('hidden', isPassword);
            }
        });
    }
}

function calculatePasswordStrength(password) {
    let strength = 0;
    if (password.length >= 8) strength += 25;
    if (password.length >= 12) strength += 25;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength += 25;
    if (/\d/.test(password)) strength += 15;
    if (/[^a-zA-Z0-9]/.test(password)) strength += 10;
    return Math.min(strength, 100);
}

function updateStrengthBar(strength) {
    const bar = document.getElementById('strength-bar');
    bar.style.width = strength + '%';
    
    if (strength < 40) {
        bar.style.background = '#f44336';
    } else if (strength < 70) {
        bar.style.background = '#ff9800';
    } else {
        bar.style.background = '#4caf50';
    }
}

// Seed Verification - Simple first/last word approach
let selectedFirstWord = null;
let selectedLastWord = null;

// Common BIP39 words for decoys
const decoyWords = [
    'abandon', 'ability', 'abstract', 'academy', 'access', 'account', 'acoustic', 'acquire',
    'actual', 'adjust', 'admit', 'adult', 'agent', 'agree', 'ahead', 'album', 'alert',
    'alien', 'alpha', 'already', 'ancient', 'anger', 'animal', 'ankle', 'annual', 'antique',
    'anxiety', 'apart', 'april', 'arena', 'argue', 'armor', 'army', 'arrow', 'aspect',
    'assault', 'asset', 'assume', 'athlete', 'atom', 'attack', 'auction', 'august', 'aunt',
    'author', 'auto', 'autumn', 'average', 'avocado', 'avoid', 'awake', 'aware', 'awkward',
    'balance', 'bamboo', 'banana', 'banner', 'barrel', 'basket', 'battle', 'beach', 'beauty',
    'believe', 'bench', 'benefit', 'bicycle', 'bitter', 'blanket', 'bless', 'blind', 'blossom',
    'blue', 'board', 'bonus', 'border', 'bounce', 'bracket', 'brave', 'breeze', 'brick'
];

function getRandomDecoys(correctWord, count = 5) {
    const available = decoyWords.filter(w => w !== correctWord && !seedWords.includes(w));
    const shuffled = available.sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
}

function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function completeSeed() {
    selectedFirstWord = null;
    selectedLastWord = null;
    
    const firstWord = seedWords[0];
    const lastWord = seedWords[11];
    
    // Create options for first word (1 correct + 5 decoys)
    const firstOptions = shuffleArray([firstWord, ...getRandomDecoys(firstWord, 5)]);
    const firstContainer = document.getElementById('first-word-options');
    firstContainer.innerHTML = '';
    
    firstOptions.forEach(word => {
        const chip = document.createElement('div');
        chip.className = 'verify-chip';
        chip.textContent = word;
        chip.onclick = () => selectFirstWord(word, chip);
        firstContainer.appendChild(chip);
    });
    
    // Create options for last word (1 correct + 5 decoys)
    const lastOptions = shuffleArray([lastWord, ...getRandomDecoys(lastWord, 5)]);
    const lastContainer = document.getElementById('last-word-options');
    lastContainer.innerHTML = '';
    
    lastOptions.forEach(word => {
        const chip = document.createElement('div');
        chip.className = 'verify-chip';
        chip.textContent = word;
        chip.onclick = () => selectLastWord(word, chip);
        lastContainer.appendChild(chip);
    });
    
    // Reset UI
    document.getElementById('verify-last').style.opacity = '0.4';
    document.getElementById('verify-last').style.pointerEvents = 'none';
    document.getElementById('verify-status').innerHTML = '';
    document.getElementById('verify-continue').disabled = true;
    
    nextStep('verify');
}

function selectFirstWord(word, element) {
    // Remove previous selection
    document.querySelectorAll('#first-word-options .verify-chip').forEach(c => {
        c.classList.remove('selected', 'correct', 'incorrect');
    });
    
    selectedFirstWord = word;
    const isCorrect = word === seedWords[0];
    
    element.classList.add('selected');
    element.classList.add(isCorrect ? 'correct' : 'incorrect');
    
    if (isCorrect) {
        // Enable second question with animation
        setTimeout(() => {
            document.getElementById('verify-last').style.opacity = '1';
            document.getElementById('verify-last').style.pointerEvents = 'auto';
            document.getElementById('verify-last').style.transition = 'all 0.3s ease';
        }, 300);
        updateVerifyStatus();
    } else {
        // Show error and reset after delay
        document.getElementById('verify-status').innerHTML = `
            <div class="status-error">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                <span>Incorrect! Please check your recovery phrase and try again.</span>
            </div>
        `;
        setTimeout(() => {
            completeSeed(); // Reset
        }, 2000);
    }
}

function selectLastWord(word, element) {
    // Remove previous selection
    document.querySelectorAll('#last-word-options .verify-chip').forEach(c => {
        c.classList.remove('selected', 'correct', 'incorrect');
    });
    
    selectedLastWord = word;
    const isCorrect = word === seedWords[11];
    
    element.classList.add('selected');
    element.classList.add(isCorrect ? 'correct' : 'incorrect');
    
    if (isCorrect) {
        updateVerifyStatus();
        checkVerification();
    } else {
        // Show error and reset after delay
        document.getElementById('verify-status').innerHTML = `
            <div class="status-error">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                <span>Incorrect! Please check your recovery phrase and try again.</span>
            </div>
        `;
        setTimeout(() => {
            completeSeed(); // Reset
        }, 2000);
    }
}

function updateVerifyStatus() {
    const status = document.getElementById('verify-status');
    
    if (selectedFirstWord === seedWords[0] && selectedLastWord === seedWords[11]) {
        status.innerHTML = `
            <div class="status-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                <span>Perfect! Your recovery phrase is verified.</span>
            </div>
        `;
    } else if (selectedFirstWord === seedWords[0]) {
        status.innerHTML = `
            <div class="status-progress">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
                <span>First word correct! Now select the last word.</span>
            </div>
        `;
    }
}

function checkVerification() {
    const firstCorrect = selectedFirstWord === seedWords[0];
    const lastCorrect = selectedLastWord === seedWords[11];
    
    if (firstCorrect && lastCorrect) {
        document.getElementById('verify-continue').disabled = false;
    }
}

async function completeOnboarding() {
    // Save to extension storage
    const result = await chrome.runtime.sendMessage({
        type: 'COMPLETE_ONBOARDING',
        username: userData.username,
        password: userData.password,
        publicKey: userData.publicKey,
        secretKey: userData.secretKey,
        seedPhrase: userData.seedPhrase
    });
    
    if (result.success) {
        document.getElementById('wallet-address').textContent = userData.publicKey;
        nextStep('complete');
    }
}

function openExtension() {
    chrome.runtime.sendMessage({ type: 'OPEN_POPUP' });
    window.close();
}

async function importWalletFromSeed() {
    const input = document.getElementById('import-seed').value.trim();
    
    if (!input) {
        alert('Please enter a recovery phrase or private key');
        return;
    }
    
    // Detect if input is seed phrase (12 words) or private key (base58 string)
    const words = input.split(/\s+/);
    const isSeedPhrase = words.length === 12;
    
    let password;
    
    if (walletExistsOnServer) {
        // Existing wallet - use the existing password field
        password = document.getElementById('import-existing-password').value;
        
        if (!password) {
            alert('Please enter your password');
            return;
        }
        
        // Send to background script for import with existing password
        const response = await chrome.runtime.sendMessage({
            type: 'IMPORT_WALLET_EXISTING',
            seedPhrase: isSeedPhrase ? input : null,
            privateKey: isSeedPhrase ? null : input,
            password: password
        });
        
        if (response.success) {
            userData.publicKey = response.publicKey;
            document.getElementById('wallet-address').textContent = response.publicKey;
            document.getElementById('complete-title').textContent = 'Wallet Imported!';
            showStep('step-complete');
        } else {
            // Show shake animation on password field
            const passwordInput = document.getElementById('import-existing-password');
            passwordInput.style.animation = 'shake 0.5s ease-in-out';
            passwordInput.value = '';
            setTimeout(() => {
                passwordInput.style.animation = '';
            }, 500);
            
            if (response.error && response.error.includes('password')) {
                alert('Incorrect password. Please try again.');
            } else {
                alert(response.error || 'Failed to import wallet. Please check your input.');
            }
        }
    } else {
        // New wallet - use create password fields
        password = document.getElementById('import-password').value;
        const confirmPassword = document.getElementById('import-password-confirm').value;
        
        if (password.length < 8) {
            alert('Password must be at least 8 characters');
            return;
        }
        
        if (password !== confirmPassword) {
            alert('Passwords do not match');
            return;
        }
        
        // Send to background script for import with new password
        const response = await chrome.runtime.sendMessage({
            type: 'IMPORT_WALLET',
            seedPhrase: isSeedPhrase ? input : null,
            privateKey: isSeedPhrase ? null : input,
            password: password
        });
        
        if (response.success) {
            userData.publicKey = response.publicKey;
            document.getElementById('wallet-address').textContent = response.publicKey;
            document.getElementById('complete-title').textContent = 'Wallet Imported!';
            showStep('step-complete');
        } else {
            alert(response.error || 'Failed to import wallet. Please check your input.');
        }
    }
}

function importWallet() {
    // For now, just alert - we can implement later
    alert('Import wallet feature coming soon!');
}
