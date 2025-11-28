let userData = {
    username: '',
    password: '',
    seedPhrase: '',
    publicKey: '',
    secretKey: ''
};

let seedWords = [];
let verifyWords = [];

// Show specific step
function showStep(stepId) {
    document.querySelectorAll('.step').forEach(step => step.classList.add('hidden'));
    document.getElementById(stepId).classList.remove('hidden');
}

// Navigation
function nextStep(step) {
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
        generateWallet();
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
    const response = await chrome.runtime.sendMessage({
        type: 'GENERATE_WALLET',
        password: userData.password
    });
    
    if (response.success) {
        userData.seedPhrase = response.seedPhrase;
        userData.publicKey = response.publicKey;
        userData.secretKey = response.secretKey;
        seedWords = response.seedPhrase.split(' ');
        displaySeedPhrase();
    }
}

function displaySeedPhrase() {
    const container = document.getElementById('seed-phrase');
    container.innerHTML = '';
    
    seedWords.forEach((word, index) => {
        const div = document.createElement('div');
        div.className = 'seed-word';
        div.innerHTML = `<span class="number">${index + 1}.</span>${word}`;
        container.appendChild(div);
    });
}

// Password Strength
document.addEventListener('DOMContentLoaded', () => {
    // Main navigation buttons
    document.getElementById('btn-create-wallet').addEventListener('click', () => showStep('step-username'));
    document.getElementById('btn-import-wallet').addEventListener('click', () => showStep('step-import'));
    
    // Back buttons
    document.getElementById('back-to-welcome').addEventListener('click', () => showStep('step-welcome'));
    document.getElementById('back-to-username').addEventListener('click', () => showStep('step-username'));
    document.getElementById('back-to-password').addEventListener('click', () => showStep('step-password'));
    document.getElementById('back-to-seed').addEventListener('click', () => showStep('step-seed'));
    document.getElementById('back-to-welcome-import').addEventListener('click', () => showStep('step-welcome'));
    
    // Continue buttons
    document.getElementById('username-continue').addEventListener('click', () => nextStep('password'));
    document.getElementById('password-continue').addEventListener('click', () => nextStep('seed'));
    document.getElementById('seed-continue').addEventListener('click', () => completeSeed());
    document.getElementById('verify-continue').addEventListener('click', () => completeOnboarding());
    document.getElementById('btn-import-submit').addEventListener('click', () => importWalletFromSeed());
    document.getElementById('btn-open-extension').addEventListener('click', () => openExtension());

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
});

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
    const password = document.getElementById('import-password').value;
    const confirmPassword = document.getElementById('import-password-confirm').value;
    
    if (!input) {
        alert('Please enter a recovery phrase or private key');
        return;
    }
    
    if (password.length < 8) {
        alert('Password must be at least 8 characters');
        return;
    }
    
    if (password !== confirmPassword) {
        alert('Passwords do not match');
        return;
    }
    
    // Detect if input is seed phrase (12 words) or private key (base58 string)
    const words = input.split(/\s+/);
    const isSeedPhrase = words.length === 12;
    
    // Send to background script for import
    const response = await chrome.runtime.sendMessage({
        type: 'IMPORT_WALLET',
        seedPhrase: isSeedPhrase ? input : null,
        privateKey: isSeedPhrase ? null : input,
        password: password
    });
    
    if (response.success) {
        userData.publicKey = response.publicKey;
        document.getElementById('wallet-address').textContent = response.publicKey;
        showStep('step-complete');
    } else {
        alert(response.error || 'Failed to import wallet. Please check your input.');
    }
}

function importWallet() {
    // For now, just alert - we can implement later
    alert('Import wallet feature coming soon!');
}
