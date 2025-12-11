/**
 * GeoVault - Modal System
 */

const Modals = {
    /**
     * Show modal
     */
    show(content) {
        const overlay = document.getElementById('modal-overlay');
        const container = document.getElementById('modal-container');
        
        container.innerHTML = content;
        overlay.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
        
        // Focus first input if exists
        const firstInput = container.querySelector('input');
        if (firstInput) {
            setTimeout(() => firstInput.focus(), 100);
        }
    },

    /**
     * Hide modal
     */
    hide() {
        const overlay = document.getElementById('modal-overlay');
        overlay.classList.add('hidden');
        document.body.style.overflow = '';
    },

    /**
     * Show receive modal
     */
    showReceive(address) {
        const content = `
            <div class="modal-header">
                <h3>Receive</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="qr-container">
                    <div class="qr-code">
                        <canvas id="qr-canvas"></canvas>
                    </div>
                    <p class="text-muted" style="text-align: center; margin-bottom: 16px;">
                        Scan to receive SOL or tokens
                    </p>
                    <div class="qr-address">
                        <span style="word-break: break-all;">${address}</span>
                        <button class="btn-icon" onclick="Modals.copyAddress('${address}')" title="Copy">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        </button>
                    </div>
                </div>
            </div>
        `;
        
        this.show(content);
        
        // Generate QR code
        setTimeout(() => {
            const canvas = document.getElementById('qr-canvas');
            if (canvas) {
                Components.generateQRCode(address, canvas);
            }
        }, 100);
    },

    /**
     * Show send modal
     */
    showSend(balance, onSend) {
        const content = `
            <div class="modal-header">
                <h3>Send SOL</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="input-group">
                    <label>Recipient Address</label>
                    <input type="text" id="send-address" class="input" placeholder="Enter Solana address">
                </div>
                <div class="input-group">
                    <label>Amount (SOL)</label>
                    <div style="position: relative;">
                        <input type="number" id="send-amount" class="input" placeholder="0.00" step="0.001" min="0" max="${balance}">
                        <button class="btn btn-ghost btn-sm" onclick="document.getElementById('send-amount').value = ${Math.max(0, balance - 0.001).toFixed(4)}" style="position: absolute; right: 8px; top: 50%; transform: translateY(-50%);">
                            MAX
                        </button>
                    </div>
                    <span class="text-muted" style="font-size: 12px;">Available: ${Tokens.formatAmount(balance)} SOL</span>
                </div>
                <div id="send-error" class="error-message hidden"></div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn btn-primary" id="send-confirm-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
                    Send
                </button>
            </div>
        `;
        
        this.show(content);
        
        // Attach send handler
        document.getElementById('send-confirm-btn').addEventListener('click', async () => {
            const address = document.getElementById('send-address').value.trim();
            const amount = parseFloat(document.getElementById('send-amount').value);
            const errorEl = document.getElementById('send-error');
            
            // Validate
            if (!address) {
                errorEl.textContent = 'Please enter a recipient address';
                errorEl.classList.remove('hidden');
                return;
            }
            
            if (!SolanaWallet.isValidAddress(address)) {
                errorEl.textContent = 'Invalid Solana address';
                errorEl.classList.remove('hidden');
                return;
            }
            
            if (!amount || amount <= 0) {
                errorEl.textContent = 'Please enter a valid amount';
                errorEl.classList.remove('hidden');
                return;
            }
            
            if (amount > balance) {
                errorEl.textContent = 'Insufficient balance';
                errorEl.classList.remove('hidden');
                return;
            }
            
            errorEl.classList.add('hidden');
            
            // Call send handler
            if (onSend) {
                await onSend(address, amount);
            }
        });
    },

    /**
     * Show confirmation modal
     */
    showConfirm(title, message, onConfirm, confirmText = 'Confirm', isDanger = false) {
        const btnClass = isDanger ? 'btn-danger' : 'btn-primary';
        
        const content = `
            <div class="modal-header">
                <h3>${title}</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <p>${message}</p>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn ${btnClass}" id="confirm-btn">${confirmText}</button>
            </div>
        `;
        
        this.show(content);
        
        document.getElementById('confirm-btn').addEventListener('click', () => {
            this.hide();
            if (onConfirm) onConfirm();
        });
    },

    /**
     * Show password prompt
     */
    showPasswordPrompt(title, message, onSubmit) {
        const content = `
            <div class="modal-header">
                <h3>${title}</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <p class="text-muted" style="margin-bottom: 16px;">${message}</p>
                <div class="input-group">
                    <input type="password" id="prompt-password" class="input" placeholder="Enter password" autocomplete="current-password">
                </div>
                <div id="prompt-error" class="error-message hidden"></div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn btn-primary" id="prompt-submit">Submit</button>
            </div>
        `;
        
        this.show(content);
        
        const submitHandler = async () => {
            const password = document.getElementById('prompt-password').value;
            const errorEl = document.getElementById('prompt-error');
            
            if (!password) {
                errorEl.textContent = 'Please enter your password';
                errorEl.classList.remove('hidden');
                return;
            }
            
            try {
                await onSubmit(password);
            } catch (error) {
                errorEl.textContent = error.message;
                errorEl.classList.remove('hidden');
            }
        };
        
        document.getElementById('prompt-submit').addEventListener('click', submitHandler);
        document.getElementById('prompt-password').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') submitHandler();
        });
    },

    /**
     * Show add wallet modal
     */
    showAddWallet(onAdd) {
        const content = `
            <div class="modal-header">
                <h3>Add Wallet</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="input-group">
                    <label>Wallet Name</label>
                    <input type="text" id="wallet-name" class="input" placeholder="e.g., Trading Wallet">
                </div>
                <div id="add-wallet-error" class="error-message hidden"></div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn btn-primary" id="add-wallet-submit">Create</button>
            </div>
        `;
        
        this.show(content);
        
        document.getElementById('add-wallet-submit').addEventListener('click', async () => {
            const name = document.getElementById('wallet-name').value.trim();
            const errorEl = document.getElementById('add-wallet-error');
            
            if (!name) {
                errorEl.textContent = 'Please enter a wallet name';
                errorEl.classList.remove('hidden');
                return;
            }
            
            try {
                await onAdd(name);
                this.hide();
            } catch (error) {
                errorEl.textContent = error.message;
                errorEl.classList.remove('hidden');
            }
        });
    },

    /**
     * Show wallet selector dropdown
     */
    showWalletSelector(wallets, activeIndex, onSelect) {
        const walletItems = wallets.map((w, i) => `
            <div class="wallet-selector-item ${i === activeIndex ? 'active' : ''}" data-index="${i}">
                <div class="wallet-avatar" style="background: ${Components.generateGradient(i)}; width: 32px; height: 32px; border-radius: 8px;"></div>
                <div>
                    <div style="font-weight: 500;">${w.name}</div>
                    <div style="font-size: 12px; color: var(--text-muted);">${SolanaWallet.shortenAddress(w.publicKey)}</div>
                </div>
                ${i === activeIndex ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>' : ''}
            </div>
        `).join('');
        
        const content = `
            <div class="modal-header">
                <h3>Select Wallet</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body" style="padding: 8px;">
                <div class="wallet-selector-list" style="display: flex; flex-direction: column; gap: 4px;">
                    ${walletItems}
                </div>
            </div>
        `;
        
        this.show(content);
        
        // Add click handlers
        document.querySelectorAll('.wallet-selector-item').forEach(item => {
            item.addEventListener('click', () => {
                const index = parseInt(item.dataset.index);
                this.hide();
                if (onSelect) onSelect(index);
            });
        });
        
        // Add styles for wallet selector items
        const style = document.createElement('style');
        style.textContent = `
            .wallet-selector-item {
                display: flex;
                align-items: center;
                gap: 12px;
                padding: 12px;
                border-radius: 12px;
                cursor: pointer;
                transition: background 0.2s;
            }
            .wallet-selector-item:hover {
                background: var(--glass-hover);
            }
            .wallet-selector-item.active {
                background: var(--accent-primary-light);
            }
        `;
        document.head.appendChild(style);
    },

    /**
     * Copy address to clipboard
     */
    async copyAddress(address) {
        try {
            await navigator.clipboard.writeText(address);
            Toast.success('Address copied!');
        } catch {
            Toast.error('Failed to copy');
        }
    },

    /**
     * Show recovery phrase modal
     */
    showRecoveryPhrase(mnemonic) {
        const words = mnemonic.split(' ');
        const wordElements = words.map((word, i) => Components.seedWord(word, i)).join('');
        
        const content = `
            <div class="modal-header">
                <h3>Recovery Phrase</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="warning-box" style="margin-bottom: 16px;">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                    <span>Never share these words with anyone!</span>
                </div>
                <div class="seed-phrase-box">
                    ${wordElements}
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary btn-block" onclick="Modals.hide()">Close</button>
            </div>
        `;
        
        this.show(content);
    },

    /**
     * Show voice enrollment modal
     */
    showVoiceEnrollment(publicKey, onComplete) {
        let currentSample = 0;
        const totalSamples = 3;
        let samplesCollected = [false, false, false];
        
        const content = `
            <div class="modal-header">
                <h3>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                        <line x1="12" y1="19" x2="12" y2="23"/>
                    </svg>
                    Voice Enrollment
                </h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <p class="text-muted" style="text-align: center; margin-bottom: 24px;">
                    Record 3 voice samples to enable voice authentication. Speak naturally for 3 seconds each time.
                </p>
                
                <div class="voice-samples-progress" style="display: flex; justify-content: center; gap: 16px; margin-bottom: 24px;">
                    <div class="voice-sample" id="voice-sample-0" style="display: flex; flex-direction: column; align-items: center; gap: 4px;">
                        <div class="voice-sample-dot" style="width: 12px; height: 12px; border-radius: 50%; background: var(--bg-tertiary); border: 2px solid var(--border-primary);"></div>
                        <span style="font-size: 11px; color: var(--text-muted);">Sample 1</span>
                    </div>
                    <div class="voice-sample" id="voice-sample-1" style="display: flex; flex-direction: column; align-items: center; gap: 4px;">
                        <div class="voice-sample-dot" style="width: 12px; height: 12px; border-radius: 50%; background: var(--bg-tertiary); border: 2px solid var(--border-primary);"></div>
                        <span style="font-size: 11px; color: var(--text-muted);">Sample 2</span>
                    </div>
                    <div class="voice-sample" id="voice-sample-2" style="display: flex; flex-direction: column; align-items: center; gap: 4px;">
                        <div class="voice-sample-dot" style="width: 12px; height: 12px; border-radius: 50%; background: var(--bg-tertiary); border: 2px solid var(--border-primary);"></div>
                        <span style="font-size: 11px; color: var(--text-muted);">Sample 3</span>
                    </div>
                </div>
                
                <div class="voice-waveform" style="display: flex; justify-content: center; align-items: center; gap: 4px; height: 60px; margin-bottom: 24px;">
                    ${Array(12).fill(0).map((_, i) => 
                        `<div class="wave-bar" style="width: 4px; height: 20px; background: var(--accent-primary); opacity: 0.3; border-radius: 2px; transition: height 0.1s ease;"></div>`
                    ).join('')}
                </div>
                
                <p id="voice-status" style="text-align: center; font-size: 14px; color: var(--text-secondary); margin-bottom: 16px;">
                    Tap to record sample 1 of 3
                </p>
                
                <div id="voice-error" class="error-message hidden" style="text-align: center;"></div>
            </div>
            <div class="modal-footer" style="flex-direction: column; gap: 8px;">
                <button class="btn btn-primary btn-block" id="voice-record-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    </svg>
                    Start Recording
                </button>
                <button class="btn btn-secondary btn-block" onclick="Modals.hide()">Cancel</button>
            </div>
        `;
        
        this.show(content);
        
        const recordBtn = document.getElementById('voice-record-btn');
        const statusEl = document.getElementById('voice-status');
        const errorEl = document.getElementById('voice-error');
        const waveBars = document.querySelectorAll('.wave-bar');
        
        let isRecording = false;
        let animationFrame = null;
        
        const animateWaveform = (active) => {
            if (active) {
                waveBars.forEach((bar, i) => {
                    const animate = () => {
                        if (!isRecording) return;
                        const height = 10 + Math.random() * 40;
                        bar.style.height = height + 'px';
                        bar.style.opacity = '1';
                        setTimeout(animate, 100 + Math.random() * 100);
                    };
                    setTimeout(animate, i * 50);
                });
            } else {
                waveBars.forEach(bar => {
                    bar.style.height = '20px';
                    bar.style.opacity = '0.3';
                });
            }
        };
        
        const updateSampleDot = (index, completed) => {
            const dot = document.querySelector(`#voice-sample-${index} .voice-sample-dot`);
            if (dot) {
                if (completed) {
                    dot.style.background = 'var(--accent-primary)';
                    dot.style.borderColor = 'var(--accent-primary)';
                } else {
                    dot.style.background = 'var(--bg-tertiary)';
                    dot.style.borderColor = 'var(--border-primary)';
                }
            }
        };
        
        const recordSample = async () => {
            if (isRecording) return;
            
            try {
                // Check permission first
                const hasPermission = await VoiceAuth.requestPermission();
                if (!hasPermission) {
                    errorEl.textContent = 'Microphone permission denied. Please allow access.';
                    errorEl.classList.remove('hidden');
                    return;
                }
                
                errorEl.classList.add('hidden');
                isRecording = true;
                recordBtn.disabled = true;
                recordBtn.innerHTML = '<span class="spinner"></span> Recording...';
                statusEl.textContent = `Recording sample ${currentSample + 1}... Speak now!`;
                statusEl.style.color = 'var(--accent-primary)';
                
                animateWaveform(true);
                
                // Start enrollment on first sample
                if (currentSample === 0) {
                    await VoiceAuth.startEnrollment(publicKey);
                }
                
                // Record
                const audioBlob = await VoiceAuth.startRecording();
                
                isRecording = false;
                animateWaveform(false);
                
                statusEl.textContent = 'Processing...';
                
                // Submit sample
                await VoiceAuth.submitEnrollmentSample(publicKey, audioBlob, currentSample);
                
                samplesCollected[currentSample] = true;
                updateSampleDot(currentSample, true);
                currentSample++;
                
                if (currentSample < totalSamples) {
                    statusEl.textContent = `Tap to record sample ${currentSample + 1} of ${totalSamples}`;
                    statusEl.style.color = 'var(--text-secondary)';
                    recordBtn.disabled = false;
                    recordBtn.innerHTML = `
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                        </svg>
                        Record Sample ${currentSample + 1}
                    `;
                } else {
                    // All samples collected, complete enrollment
                    statusEl.textContent = 'Completing enrollment...';
                    recordBtn.innerHTML = '<span class="spinner"></span> Completing...';
                    
                    await VoiceAuth.completeEnrollment(publicKey);
                    
                    statusEl.textContent = 'Voice enrollment complete!';
                    statusEl.style.color = 'var(--success)';
                    
                    recordBtn.innerHTML = `
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M20 6L9 17l-5-5"/>
                        </svg>
                        Done
                    `;
                    recordBtn.disabled = false;
                    recordBtn.onclick = () => {
                        this.hide();
                        if (onComplete) onComplete(true);
                    };
                }
                
            } catch (error) {
                isRecording = false;
                animateWaveform(false);
                console.error('[Voice] Enrollment error:', error);
                errorEl.textContent = error.message || 'Recording failed. Please try again.';
                errorEl.classList.remove('hidden');
                statusEl.textContent = `Tap to record sample ${currentSample + 1} of ${totalSamples}`;
                statusEl.style.color = 'var(--text-secondary)';
                recordBtn.disabled = false;
                recordBtn.innerHTML = `
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    </svg>
                    Retry
                `;
            }
        };
        
        recordBtn.addEventListener('click', recordSample);
    },

    /**
     * Show voice verification modal for transactions
     */
    showVoiceVerification(publicKey, onVerified) {
        const content = `
            <div class="modal-header">
                <h3>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                    </svg>
                    Voice Verification
                </h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body" style="text-align: center;">
                <div class="voice-verify-icon" style="width: 80px; height: 80px; border-radius: 50%; background: var(--accent-primary-light); display: flex; align-items: center; justify-content: center; margin: 0 auto 24px;">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                        <line x1="12" y1="19" x2="12" y2="23"/>
                    </svg>
                </div>
                
                <p id="verify-status" style="font-size: 16px; margin-bottom: 24px;">
                    Speak to verify your identity
                </p>
                
                <div class="voice-waveform" style="display: flex; justify-content: center; align-items: center; gap: 4px; height: 40px; margin-bottom: 24px;">
                    ${Array(12).fill(0).map((_, i) => 
                        `<div class="verify-wave-bar" style="width: 4px; height: 16px; background: var(--accent-primary); opacity: 0.3; border-radius: 2px;"></div>`
                    ).join('')}
                </div>
                
                <div id="verify-error" class="error-message hidden"></div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn btn-primary" id="verify-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    </svg>
                    Record
                </button>
            </div>
        `;
        
        this.show(content);
        
        const verifyBtn = document.getElementById('verify-btn');
        const statusEl = document.getElementById('verify-status');
        const errorEl = document.getElementById('verify-error');
        const waveBars = document.querySelectorAll('.verify-wave-bar');
        
        let isRecording = false;
        
        const animateWaveform = (active) => {
            waveBars.forEach((bar, i) => {
                if (active) {
                    const animate = () => {
                        if (!isRecording) return;
                        bar.style.height = (8 + Math.random() * 24) + 'px';
                        bar.style.opacity = '1';
                        setTimeout(animate, 100 + Math.random() * 100);
                    };
                    setTimeout(animate, i * 50);
                } else {
                    bar.style.height = '16px';
                    bar.style.opacity = '0.3';
                }
            });
        };
        
        verifyBtn.addEventListener('click', async () => {
            if (isRecording) return;
            
            try {
                errorEl.classList.add('hidden');
                isRecording = true;
                verifyBtn.disabled = true;
                verifyBtn.innerHTML = '<span class="spinner"></span> Recording...';
                statusEl.textContent = 'Speak now...';
                
                animateWaveform(true);
                
                const audioBlob = await VoiceAuth.startRecording();
                
                isRecording = false;
                animateWaveform(false);
                
                statusEl.textContent = 'Verifying...';
                verifyBtn.innerHTML = '<span class="spinner"></span> Verifying...';
                
                const result = await VoiceAuth.verify(publicKey, audioBlob);
                
                if (result.verified) {
                    statusEl.textContent = 'Voice verified!';
                    statusEl.style.color = 'var(--success)';
                    verifyBtn.innerHTML = `
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M20 6L9 17l-5-5"/>
                        </svg>
                        Verified
                    `;
                    
                    setTimeout(() => {
                        this.hide();
                        if (onVerified) onVerified(true);
                    }, 1000);
                } else {
                    throw new Error('Voice not recognized. Please try again.');
                }
                
            } catch (error) {
                isRecording = false;
                animateWaveform(false);
                errorEl.textContent = error.message || 'Verification failed';
                errorEl.classList.remove('hidden');
                statusEl.textContent = 'Speak to verify your identity';
                verifyBtn.disabled = false;
                verifyBtn.innerHTML = `
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    </svg>
                    Try Again
                `;
            }
        });
    },

    /**
     * Show transaction verification modal (multi-layer security)
     */
    showTxVerification(publicKey, txData, securityLayers, onComplete) {
        const enabledLayers = [];
        if (securityLayers.geo) enabledLayers.push({ key: 'geo', name: 'Location', icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>' });
        if (securityLayers.voice) enabledLayers.push({ key: 'voice', name: 'Voice', icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>' });
        if (securityLayers.biometric) enabledLayers.push({ key: 'biometric', name: 'Biometric', icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 11c0 3.517-1.009 6.799-2.753 9.571"/><path d="M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2"/></svg>' });
        
        const layerItems = enabledLayers.map(layer => `
            <div class="verify-layer-item" data-layer="${layer.key}" style="display: flex; align-items: center; gap: 12px; padding: 12px; background: var(--bg-tertiary); border-radius: 12px; margin-bottom: 8px;">
                <div class="layer-icon" style="width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; background: var(--bg-elevated); border-radius: 8px;">
                    ${layer.icon}
                </div>
                <div class="layer-info" style="flex: 1;">
                    <div style="font-weight: 500;">${layer.name}</div>
                    <div class="layer-status" style="font-size: 12px; color: var(--text-muted);">Pending</div>
                </div>
                <div class="layer-check" style="display: none;">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--success)" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>
                </div>
            </div>
        `).join('');
        
        const content = `
            <div class="modal-header">
                <h3>Verify Transaction</h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="tx-summary" style="background: var(--bg-tertiary); border-radius: 12px; padding: 16px; margin-bottom: 20px;">
                    <div style="text-align: center;">
                        <div style="font-size: 24px; font-weight: 700;">${txData.amount} ${txData.token}</div>
                        <div style="font-size: 13px; color: var(--text-muted); margin-top: 4px;">
                            To: ${txData.recipient ? (txData.recipient.slice(0, 8) + '...' + txData.recipient.slice(-4)) : 'Unknown'}
                        </div>
                    </div>
                </div>
                
                <div class="security-layers-list">
                    ${layerItems}
                </div>
                
                <div id="tx-verify-error" class="error-message hidden"></div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn btn-primary" id="start-verify-btn">Start Verification</button>
            </div>
        `;
        
        this.show(content);
        
        // Verification logic
        document.getElementById('start-verify-btn').addEventListener('click', async () => {
            const completedLayers = {};
            const errorEl = document.getElementById('tx-verify-error');
            
            for (const layer of enabledLayers) {
                const layerEl = document.querySelector(`.verify-layer-item[data-layer="${layer.key}"]`);
                const statusEl = layerEl.querySelector('.layer-status');
                const checkEl = layerEl.querySelector('.layer-check');
                
                statusEl.textContent = 'Verifying...';
                statusEl.style.color = 'var(--accent-primary)';
                
                try {
                    if (layer.key === 'geo') {
                        // Verify location
                        const result = await Vault.verifyLocation(publicKey);
                        if (!result.verified) {
                            throw new Error(`Outside safe zone (${result.distance.toFixed(2)}km away)`);
                        }
                        completedLayers.geo = true;
                    } else if (layer.key === 'voice') {
                        // Voice verification via modal
                        await new Promise((resolve, reject) => {
                            this.showVoiceVerification(publicKey, (verified) => {
                                if (verified) resolve();
                                else reject(new Error('Voice verification failed'));
                            });
                        });
                        completedLayers.voice = true;
                        // Re-show the main verification modal
                        this.show(content);
                    } else if (layer.key === 'biometric') {
                        // Biometric verification
                        const verified = await BiometricAuth.verify();
                        if (!verified) throw new Error('Biometric verification failed');
                        completedLayers.biometric = true;
                    }
                    
                    statusEl.textContent = 'Verified';
                    statusEl.style.color = 'var(--success)';
                    checkEl.style.display = 'block';
                    
                } catch (error) {
                    statusEl.textContent = 'Failed';
                    statusEl.style.color = 'var(--error)';
                    errorEl.textContent = error.message;
                    errorEl.classList.remove('hidden');
                    return;
                }
            }
            
            // All layers verified
            if (onComplete) onComplete(completedLayers);
        });
    },

    /**
     * Show security verification modal for transactions
     * @param {Array} layers - Array of {type, name, icon} objects
     * @param {string} action - 'send' | 'swap' | 'export'
     * @param {Function} verifyCallback - Async function to verify each layer type
     * @param {Function} onComplete - Called with success/failure result
     */
    showSecurityVerification(layers, action, verifyCallback, onComplete) {
        let currentLayerIndex = 0;
        let allPassed = true;
        
        const layerItems = layers.map((layer, idx) => `
            <div class="verify-layer-item" data-layer="${layer.type}" data-index="${idx}" style="display: flex; align-items: center; gap: 12px; padding: 16px; background: var(--bg-tertiary); border-radius: 12px; margin-bottom: 8px; transition: all 0.3s ease;">
                <div class="layer-icon" style="width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; background: var(--bg-elevated); border-radius: 10px; font-size: 20px;">
                    ${layer.icon}
                </div>
                <div class="layer-info" style="flex: 1;">
                    <div style="font-weight: 600; font-size: 15px;">${layer.name}</div>
                    <div class="layer-status" style="font-size: 13px; color: var(--text-muted);">Waiting...</div>
                </div>
                <div class="layer-check" style="display: none; width: 24px; height: 24px; background: var(--success); border-radius: 50%; display: none; align-items: center; justify-content: center;">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>
                </div>
                <div class="layer-fail" style="display: none; width: 24px; height: 24px; background: var(--error); border-radius: 50%; display: none; align-items: center; justify-content: center;">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </div>
            </div>
        `).join('');
        
        const actionText = action === 'send' ? 'Send Transaction' : action === 'swap' ? 'Execute Swap' : 'Continue';
        
        const content = `
            <div class="modal-header">
                <h3 style="display: flex; align-items: center; gap: 10px;">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" stroke-width="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                    </svg>
                    Security Verification
                </h3>
                <button class="modal-close" onclick="Modals.hide()">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
            </div>
            <div class="modal-body">
                <p style="color: var(--text-muted); margin-bottom: 16px; text-align: center;">
                    Verify your identity to ${action === 'send' ? 'send funds' : action === 'swap' ? 'execute swap' : 'continue'}
                </p>
                
                <div class="security-layers-list" id="security-layers-list">
                    ${layerItems}
                </div>
                
                <div id="security-verify-error" class="error-message hidden" style="margin-top: 12px; text-align: center;"></div>
                <div id="security-verify-success" class="success-message hidden" style="margin-top: 12px; text-align: center; color: var(--success);">
                    ✓ All security layers verified
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" onclick="Modals.hide()">Cancel</button>
                <button class="btn btn-primary" id="start-security-verify-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                    </svg>
                    Start Verification
                </button>
            </div>
        `;
        
        this.show(content);
        
        // Handle verification
        document.getElementById('start-security-verify-btn').addEventListener('click', async function runVerification() {
            const btn = document.getElementById('start-security-verify-btn');
            const errorEl = document.getElementById('security-verify-error');
            const successEl = document.getElementById('security-verify-success');
            
            btn.disabled = true;
            btn.innerHTML = `
                <span class="spinner" style="width: 16px; height: 16px; border: 2px solid currentColor; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite;"></span>
                Verifying...
            `;
            
            // Verify each layer sequentially
            for (let i = 0; i < layers.length; i++) {
                const layer = layers[i];
                const layerEl = document.querySelector(`.verify-layer-item[data-index="${i}"]`);
                const statusEl = layerEl.querySelector('.layer-status');
                const checkEl = layerEl.querySelector('.layer-check');
                const failEl = layerEl.querySelector('.layer-fail');
                
                // Highlight current layer
                layerEl.style.borderLeft = '3px solid var(--accent-primary)';
                statusEl.textContent = 'Verifying...';
                statusEl.style.color = 'var(--accent-primary)';
                
                try {
                    const result = await verifyCallback(layer.type);
                    
                    if (result) {
                        statusEl.textContent = 'Verified';
                        statusEl.style.color = 'var(--success)';
                        checkEl.style.display = 'flex';
                        layerEl.style.borderLeft = '3px solid var(--success)';
                    } else {
                        throw new Error(`${layer.name} verification failed`);
                    }
                    
                } catch (error) {
                    allPassed = false;
                    statusEl.textContent = 'Failed';
                    statusEl.style.color = 'var(--error)';
                    failEl.style.display = 'flex';
                    layerEl.style.borderLeft = '3px solid var(--error)';
                    
                    errorEl.textContent = error.message || `${layer.name} verification failed`;
                    errorEl.classList.remove('hidden');
                    
                    btn.disabled = false;
                    btn.innerHTML = `
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M1 4v6h6"/><path d="M23 20v-6h-6"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/>
                        </svg>
                        Retry
                    `;
                    
                    if (onComplete) onComplete(false);
                    return;
                }
            }
            
            // All passed
            successEl.classList.remove('hidden');
            btn.innerHTML = `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M20 6L9 17l-5-5"/>
                </svg>
                ${actionText}
            `;
            btn.disabled = false;
            btn.className = 'btn btn-success';
            
            // Auto-proceed after short delay
            setTimeout(() => {
                Modals.hide();
                if (onComplete) onComplete(true);
            }, 1000);
        });
    }
};

// Close modal on overlay click
document.addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') {
        Modals.hide();
    }
});

// Close modal on Escape key
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        Modals.hide();
    }
});

// Make available globally
window.Modals = Modals;
