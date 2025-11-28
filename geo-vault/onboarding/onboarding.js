let userData = {
    username: '',
    password: '',
    mnemonic: '',
    publicKey: ''
};

// Navigate between steps
function goToStep(stepName) {
    document.querySelectorAll('.step').forEach(step => step.classList.remove('active'));
    document.getElementById(`step-${stepName}`).classList.add('active');
}

// Username input handling
const usernameInput = document.getElementById('username');
const btnContinueUsername = document.getElementById('btn-continue-username');

if (usernameInput) {
    usernameInput.addEventListener('input', (e) => {
        const value = e.target.value.trim();
        // Only allow alphanumeric and underscore
        e.target.value = value.replace(/[^a-zA-Z0-9_]/g, '');
        
        if (e.target.value.length >= 3) {
            btnContinueUsername.disabled = false;
            userData.username = e.target.value;
        } else {
            btnContinueUsername.disabled = true;
        }
    });
}

// Password input handling
const passwordInput = document.getElementById('password');
const passwordConfirm = document.getElementById('password-confirm');
const btnContinuePassword = document.getElementById('btn-continue-password');
const strengthIndicator = document.getElementById('strength-indicator');
const strengthText = document.getElementById('strength-text');

function checkPasswordStrength(password) {
    let strength = 0;
    
    if (password.length >= 8) strength += 25;
    if (password.length >= 12) strength += 25;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength += 25;
    if (/[0-9]/.test(password)) strength += 12.5;
    if (/[^a-zA-Z0-9]/.test(password)) strength += 12.5;
    
    return strength;
}

function updatePasswordStrength() {
    const password = passwordInput.value;
    const strength = checkPasswordStrength(password);
    
    strengthIndicator.style.width = strength + '%';
    
    if (strength < 50) {
        strengthIndicator.style.background = '#ef4444';
        strengthText.textContent = 'Weak password';
        strengthText.style.color = '#ef4444';
    } else if (strength < 75) {
        strengthIndicator.style.background = '#f59e0b';
        strengthText.textContent = 'Medium password';
        strengthText.style.color = '#f59e0b';
    } else {
        strengthIndicator.style.background = '#10b981';
        strengthText.textContent = 'Strong password';
        strengthText.style.color = '#10b981';
    }
}

function checkPasswordMatch() {
    const password = passwordInput.value;
    const confirm = passwordConfirm.value;
    
    if (password.length >= 8 && password === confirm) {
        btnContinuePassword.disabled = false;
        userData.password = password;
        return true;
    } else {
        btnContinuePassword.disabled = true;
        return false;
    }
}

if (passwordInput) {
    passwordInput.addEventListener('input', () => {
        updatePasswordStrength();
        checkPasswordMatch();
    });
}

if (passwordConfirm) {
    passwordConfirm.addEventListener('input', checkPasswordMatch);
}

// Generate recovery phrase when entering recovery step
const originalGoToStep = goToStep;
goToStep = function(stepName) {
    originalGoToStep(stepName);
    
    if (stepName === 'recovery') {
        generateRecoveryPhrase();
    }
};

async function generateRecoveryPhrase() {
    // Generate 12-word mnemonic using BIP39
    // Import bip39 library dynamically
    const bip39 = await import('https://cdn.jsdelivr.net/npm/bip39@3.1.0/+esm');
    
    const mnemonic = bip39.generateMnemonic();
    const words = mnemonic.split(' ');
    
    userData.mnemonic = mnemonic;
    
    const phraseContainer = document.getElementById('recovery-phrase');
    phraseContainer.innerHTML = '';
    
    words.forEach((word, index) => {
        const wordDiv = document.createElement('div');
        wordDiv.className = 'recovery-word';
        wordDiv.innerHTML = `<span>${index + 1}.</span>${word}`;
        phraseContainer.appendChild(wordDiv);
    });
}

// Recovery phrase checkbox
const savedRecoveryCheckbox = document.getElementById('saved-recovery');
const btnComplete = document.getElementById('btn-complete');

if (savedRecoveryCheckbox) {
    savedRecoveryCheckbox.addEventListener('change', (e) => {
        btnComplete.disabled = !e.target.checked;
    });
}

// Complete onboarding
async function completeOnboarding() {
    try {
        // Send data to extension background script
        const message = {
            type: 'COMPLETE_ONBOARDING',
            data: {
                username: userData.username,
                password: userData.password,
                mnemonic: userData.mnemonic
            }
        };
        
        chrome.runtime.sendMessage(message, (response) => {
            if (response.success) {
                userData.publicKey = response.publicKey;
                
                // Show success step
                document.getElementById('final-username').textContent = userData.username + '.argus';
                document.getElementById('final-address').textContent = response.publicKey;
                
                goToStep('success');
            } else {
                alert('Error creating wallet: ' + response.error);
            }
        });
        
    } catch (error) {
        console.error('Onboarding error:', error);
        alert('Failed to create wallet. Please try again.');
    }
}

// Import existing wallet
function importWallet() {
    // TODO: Implement import flow
    alert('Import wallet flow coming soon!');
}

// Close onboarding and open extension
function closeOnboarding() {
    chrome.runtime.sendMessage({ type: 'ONBOARDING_COMPLETE' }, () => {
        window.close();
    });
}
