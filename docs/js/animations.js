/**
 * ARGUS Documentation - Advanced Animations
 */

document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  initVerificationDemo();
  initLayerAnimations();
});

/**
 * Create floating particles in hero section
 */
function initParticles() {
  const heroSection = document.querySelector('.hero');
  if (!heroSection) return;
  
  const particleContainer = document.createElement('div');
  particleContainer.className = 'particles';
  heroSection.appendChild(particleContainer);
  
  // Create particles
  for (let i = 0; i < 20; i++) {
    createParticle(particleContainer);
  }
}

function createParticle(container) {
  const particle = document.createElement('div');
  particle.className = 'particle';
  
  // Random position
  particle.style.left = Math.random() * 100 + '%';
  particle.style.bottom = '0';
  
  // Random animation delay and duration
  particle.style.animationDelay = Math.random() * 5 + 's';
  particle.style.animationDuration = 3 + Math.random() * 4 + 's';
  
  // Random size
  const size = 2 + Math.random() * 4;
  particle.style.width = size + 'px';
  particle.style.height = size + 'px';
  
  container.appendChild(particle);
}

/**
 * Security verification demo animation
 */
function initVerificationDemo() {
  const demoContainer = document.getElementById('verificationDemo');
  if (!demoContainer) return;
  
  const layers = ['voice', 'geo', 'usb', 'bluetooth', 'biometric'];
  let currentLayer = 0;
  
  function animateVerification() {
    const layerElements = demoContainer.querySelectorAll('.verify-layer');
    
    layerElements.forEach((el, index) => {
      el.classList.remove('verifying', 'verified');
      
      if (index < currentLayer) {
        el.classList.add('verified');
      } else if (index === currentLayer) {
        el.classList.add('verifying');
      }
    });
    
    currentLayer++;
    
    if (currentLayer > layers.length) {
      // Reset after showing all verified
      setTimeout(() => {
        currentLayer = 0;
        animateVerification();
      }, 2000);
    } else {
      setTimeout(animateVerification, 1500);
    }
  }
  
  animateVerification();
}

/**
 * Layer hover animations
 */
function initLayerAnimations() {
  const layers = document.querySelectorAll('.layer-item');
  
  layers.forEach(layer => {
    layer.addEventListener('mouseenter', () => {
      const visual = layer.querySelector('.layer-visual');
      if (visual) {
        visual.classList.add('active');
      }
    });
    
    layer.addEventListener('mouseleave', () => {
      const visual = layer.querySelector('.layer-visual');
      if (visual) {
        visual.classList.remove('active');
      }
    });
  });
}

/**
 * Create animated waveform for voice section
 */
function createWaveform(container, bars = 40) {
  const waveform = document.createElement('div');
  waveform.className = 'waveform';
  waveform.style.cssText = `
    display: flex;
    align-items: center;
    gap: 2px;
    height: 60px;
    padding: 0 20px;
  `;
  
  for (let i = 0; i < bars; i++) {
    const bar = document.createElement('div');
    bar.className = 'waveform-bar';
    bar.style.cssText = `
      width: 3px;
      background: linear-gradient(to top, #8b5cf6, #a78bfa);
      border-radius: 2px;
      animation: waveform-bar 0.5s ease-in-out infinite;
      animation-delay: ${i * 0.02}s;
    `;
    waveform.appendChild(bar);
  }
  
  container.appendChild(waveform);
  
  // Add animation keyframes if not already added
  if (!document.getElementById('waveform-styles')) {
    const style = document.createElement('style');
    style.id = 'waveform-styles';
    style.textContent = `
      @keyframes waveform-bar {
        0%, 100% { height: 10%; }
        50% { height: ${20 + Math.random() * 80}%; }
      }
    `;
    document.head.appendChild(style);
  }
}

/**
 * Create animated map for geo section
 */
function createGeoMap(container) {
  const map = document.createElement('div');
  map.className = 'geo-map-container';
  map.innerHTML = `
    <div class="geo-map-grid"></div>
    <div class="geo-marker">
      <div class="geo-marker-pin"></div>
      <div class="geo-marker-pulse"></div>
      <div class="geo-marker-pulse delay-1"></div>
      <div class="geo-marker-pulse delay-2"></div>
    </div>
    <div class="geo-fence"></div>
  `;
  
  container.appendChild(map);
}

/**
 * Create connection animation for USB/Bluetooth
 */
function createConnectionAnimation(container, type = 'usb') {
  const connection = document.createElement('div');
  connection.className = `connection-animation ${type}`;
  connection.innerHTML = `
    <div class="connection-device device-1">
      <div class="device-icon"></div>
      <div class="device-status"></div>
    </div>
    <div class="connection-line">
      <div class="connection-pulse"></div>
    </div>
    <div class="connection-device device-2">
      <div class="device-icon"></div>
      <div class="device-status"></div>
    </div>
  `;
  
  container.appendChild(connection);
}

/**
 * Create fingerprint scan animation
 */
function createFingerprintScan(container) {
  const fingerprint = document.createElement('div');
  fingerprint.className = 'fingerprint-scan';
  fingerprint.innerHTML = `
    <svg viewBox="0 0 100 120" class="fingerprint-svg">
      <defs>
        <linearGradient id="fpGradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ec4899" stop-opacity="0"/>
          <stop offset="50%" stop-color="#ec4899"/>
          <stop offset="100%" stop-color="#ec4899" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <!-- Fingerprint lines -->
      <path class="fp-line" d="M50 20 Q30 40 30 60 Q30 80 50 100"/>
      <path class="fp-line" d="M50 25 Q35 45 35 60 Q35 75 50 95"/>
      <path class="fp-line" d="M50 30 Q40 50 40 60 Q40 70 50 90"/>
      <path class="fp-line" d="M50 20 Q70 40 70 60 Q70 80 50 100"/>
      <path class="fp-line" d="M50 25 Q65 45 65 60 Q65 75 50 95"/>
      <path class="fp-line" d="M50 30 Q60 50 60 60 Q60 70 50 90"/>
      <!-- Scan line -->
      <rect class="scan-line" x="20" y="0" width="60" height="2" fill="url(#fpGradient)"/>
    </svg>
  `;
  
  container.appendChild(fingerprint);
}

/**
 * Transaction flow interactive demo
 */
function createTransactionFlowDemo(container) {
  const flow = document.createElement('div');
  flow.className = 'tx-flow-demo';
  flow.innerHTML = `
    <div class="tx-flow-header">
      <span class="tx-flow-title">Live Transaction Demo</span>
      <button class="tx-flow-restart">Restart</button>
    </div>
    <div class="tx-flow-steps">
      <div class="tx-step" data-step="1">
        <div class="tx-step-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
        </div>
        <div class="tx-step-label">Initiate</div>
        <div class="tx-step-progress"></div>
      </div>
      <div class="tx-step" data-step="2">
        <div class="tx-step-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
        </div>
        <div class="tx-step-label">Create Proposal</div>
        <div class="tx-step-progress"></div>
      </div>
      <div class="tx-step" data-step="3">
        <div class="tx-step-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
        </div>
        <div class="tx-step-label">Verify Security</div>
        <div class="tx-step-progress"></div>
      </div>
      <div class="tx-step" data-step="4">
        <div class="tx-step-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
            <polyline points="22 4 12 14.01 9 11.01"/>
          </svg>
        </div>
        <div class="tx-step-label">Approve</div>
        <div class="tx-step-progress"></div>
      </div>
      <div class="tx-step" data-step="5">
        <div class="tx-step-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <polyline points="12 6 12 12 16 14"/>
          </svg>
        </div>
        <div class="tx-step-label">Execute</div>
        <div class="tx-step-progress"></div>
      </div>
    </div>
    <div class="tx-flow-details">
      <div class="tx-detail-card">
        <div class="tx-detail-label">Status</div>
        <div class="tx-detail-value">Waiting...</div>
      </div>
      <div class="tx-detail-card">
        <div class="tx-detail-label">Current Step</div>
        <div class="tx-detail-value">-</div>
      </div>
      <div class="tx-detail-card">
        <div class="tx-detail-label">Time</div>
        <div class="tx-detail-value">0.0s</div>
      </div>
    </div>
  `;
  
  container.appendChild(flow);
  
  // Initialize demo
  const restartBtn = flow.querySelector('.tx-flow-restart');
  restartBtn.addEventListener('click', () => startTxFlowDemo(flow));
  
  // Auto-start
  setTimeout(() => startTxFlowDemo(flow), 1000);
}

function startTxFlowDemo(container) {
  const steps = container.querySelectorAll('.tx-step');
  const statusValue = container.querySelector('.tx-detail-value');
  let currentStep = 0;
  let startTime = Date.now();
  
  // Reset all steps
  steps.forEach(step => {
    step.classList.remove('active', 'completed');
    step.querySelector('.tx-step-progress').style.width = '0%';
  });
  
  function nextStep() {
    if (currentStep > 0) {
      steps[currentStep - 1].classList.remove('active');
      steps[currentStep - 1].classList.add('completed');
    }
    
    if (currentStep < steps.length) {
      steps[currentStep].classList.add('active');
      animateProgress(steps[currentStep].querySelector('.tx-step-progress'));
      currentStep++;
      
      // Update status
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      container.querySelectorAll('.tx-detail-value')[0].textContent = 'Processing...';
      container.querySelectorAll('.tx-detail-value')[1].textContent = `Step ${currentStep} of 5`;
      container.querySelectorAll('.tx-detail-value')[2].textContent = `${elapsed}s`;
      
      setTimeout(nextStep, 1500);
    } else {
      // Complete
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      container.querySelectorAll('.tx-detail-value')[0].textContent = 'Complete ✓';
      container.querySelectorAll('.tx-detail-value')[0].style.color = '#10b981';
      container.querySelectorAll('.tx-detail-value')[2].textContent = `${elapsed}s`;
    }
  }
  
  nextStep();
}

function animateProgress(progressEl) {
  progressEl.style.transition = 'width 1.2s ease-out';
  progressEl.style.width = '100%';
}

// Export for external use
window.ARGUSAnimations = {
  createWaveform,
  createGeoMap,
  createConnectionAnimation,
  createFingerprintScan,
  createTransactionFlowDemo
};
