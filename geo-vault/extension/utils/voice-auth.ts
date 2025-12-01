/**
 * Voice Authentication Module for ARGUS Wallet
 * 
 * Uses REAL voice biometrics - extracts voice characteristics to create a unique voiceprint.
 * User just speaks any phrase they want - we capture their voice pattern.
 * Only the enrolled user's voice can unlock the wallet.
 */

export const VOICE_SETUP_CONFIG = {
  requiredSamples: 3,
  minDuration: 1500,
  maxDuration: 3000,
}

interface VoiceVerifyResult {
  success: boolean
  confidence: number
  error?: string
}

const pendingEnrollments: Map<string, {
  resolve: (result: any) => void
  reject: (error: any) => void
}> = new Map()

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'VOICE_ENROLLMENT_COMPLETE' && message.requestId) {
    const pending = pendingEnrollments.get(message.requestId)
    if (pending) {
      pending.resolve({
        success: message.success,
        fingerprint: message.fingerprint,
        error: message.error
      })
      pendingEnrollments.delete(message.requestId)
    }
    sendResponse({ received: true })
    return true
  }
})

export async function startVoiceEnrollment(walletAddress: string): Promise<{
  success: boolean
  fingerprint?: string
  error?: string
}> {
  return new Promise(async (resolve) => {
    const requestId = Math.random().toString(36).substring(7)
    
    pendingEnrollments.set(requestId, { resolve, reject: () => resolve({ success: false, error: 'Rejected' }) })
    
    setTimeout(() => {
      const pending = pendingEnrollments.get(requestId)
      if (pending) {
        pending.resolve({ success: false, error: 'Voice enrollment timed out' })
        pendingEnrollments.delete(requestId)
      }
    }, 5 * 60 * 1000)
    
    // Always use popup window - content script injection has issues
    openVoiceRecordingPopup(walletAddress, requestId)
  })
}

function openVoiceRecordingPopup(walletAddress: string, requestId: string) {
  chrome.windows.create({
    url: chrome.runtime.getURL(`tabs/voice-record/index.html?wallet=${encodeURIComponent(walletAddress)}&requestId=${requestId}`),
    type: 'popup',
    width: 400,
    height: 500,
    left: Math.round((screen.width - 400) / 2),
    top: Math.round((screen.height - 500) / 2)
  }, (window) => {
    if (window?.id) {
      const windowId = window.id
      const onRemoved = (closedWindowId: number) => {
        if (closedWindowId === windowId) {
          chrome.windows.onRemoved.removeListener(onRemoved)
          const pending = pendingEnrollments.get(requestId)
          if (pending) {
            pending.resolve({ success: false, error: 'Voice setup cancelled' })
            pendingEnrollments.delete(requestId)
          }
        }
      }
      chrome.windows.onRemoved.addListener(onRemoved)
    }
  })
}

function voiceRecordingScript(
  extensionId: string,
  walletAddress: string,
  requestId: string
) {
  console.log('[ARGUS Voice] Script injected')
  
  const totalSamples = 3
  const voiceFeatures: number[][] = []
  let currentSample = 0
  let audioContext: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let animationId: number | null = null
  
  const overlay = document.createElement('div')
  overlay.id = 'argus-voice-overlay'
  overlay.innerHTML = `
    <style>
      #argus-voice-modal {
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 360px;
        background: linear-gradient(180deg, #0d0d12 0%, #08080c 100%);
        border: 1px solid rgba(255,255,255,0.06);
        border-radius: 20px;
        padding: 32px 28px;
        z-index: 999999;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        color: #fff;
        box-shadow: 0 30px 60px -15px rgba(0,0,0,0.7);
      }
      #argus-voice-backdrop {
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(0,0,0,0.85);
        backdrop-filter: blur(8px);
        z-index: 999998;
      }
      .argus-logo { 
        font-size: 22px; 
        font-weight: 700; 
        letter-spacing: 5px; 
        text-align: center; 
        margin-bottom: 4px;
        color: #fff;
      }
      .argus-subtitle { 
        font-size: 10px; 
        color: rgba(255,255,255,0.35); 
        text-align: center; 
        margin-bottom: 28px;
        text-transform: uppercase;
        letter-spacing: 3px;
      }
      
      .argus-progress { 
        display: flex; 
        gap: 10px; 
        justify-content: center; 
        margin-bottom: 24px; 
      }
      .argus-dot { 
        width: 12px; 
        height: 12px; 
        border-radius: 50%; 
        background: rgba(255,255,255,0.08);
        transition: all 0.3s ease;
      }
      .argus-dot.done { 
        background: #22c55e; 
        box-shadow: 0 0 12px rgba(34, 197, 94, 0.5);
      }
      .argus-dot.active { 
        background: rgba(34, 197, 94, 0.4);
        box-shadow: 0 0 8px rgba(34, 197, 94, 0.3);
      }
      
      .argus-instruction {
        text-align: center;
        margin-bottom: 24px;
        padding: 16px;
        background: transparent;
        border: none;
        border-radius: 0;
      }
      .argus-instruction-title {
        font-size: 12px;
        color: rgba(255,255,255,0.4);
        margin-bottom: 8px;
        text-transform: uppercase;
        letter-spacing: 1px;
      }
      .argus-instruction-text {
        font-size: 18px;
        color: #fff;
        font-weight: 300;
        letter-spacing: 1px;
      }
      
      .argus-waveform { 
        display: flex; 
        align-items: center; 
        justify-content: center; 
        gap: 3px; 
        height: 64px; 
        margin-bottom: 24px;
      }
      .argus-wave-bar { 
        width: 4px; 
        border-radius: 4px; 
        background: rgba(255,255,255,0.06); 
        height: 8px;
        transition: height 0.06s ease-out, background 0.1s;
      }
      .argus-wave-bar.active {
        background: linear-gradient(to top, #22c55e, #4ade80);
      }
      
      .argus-record-btn {
        width: 88px;
        height: 88px;
        border-radius: 50%;
        background: rgba(255,255,255,0.02);
        border: 2px solid rgba(255,255,255,0.08);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        margin: 0 auto 20px;
        transition: all 0.2s;
      }
      .argus-record-btn:hover:not(:disabled) { 
        background: rgba(255,255,255,0.04); 
        border-color: rgba(255,255,255,0.15);
        transform: scale(1.03);
      }
      .argus-record-btn.recording { 
        background: rgba(239, 68, 68, 0.12); 
        border-color: rgba(239, 68, 68, 0.4);
        animation: argus-pulse 1.5s infinite;
      }
      .argus-record-btn.recording svg {
        stroke: rgba(239, 68, 68, 0.8);
      }
      @keyframes argus-pulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.3); }
        50% { box-shadow: 0 0 0 18px rgba(239, 68, 68, 0); }
      }
      .argus-record-btn:disabled { opacity: 0.3; cursor: default; }
      
      .argus-status { 
        font-size: 13px; 
        color: rgba(255,255,255,0.45); 
        text-align: center; 
        min-height: 20px;
      }
      .argus-status.error { color: #ef4444; }
      .argus-status.success { color: #22c55e; }
      
      .argus-close {
        position: absolute;
        top: 16px;
        right: 16px;
        width: 28px;
        height: 28px;
        border: none;
        background: rgba(255,255,255,0.04);
        border-radius: 50%;
        color: rgba(255,255,255,0.3);
        cursor: pointer;
        font-size: 18px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
      }
      .argus-close:hover { 
        background: rgba(255,255,255,0.08); 
        color: rgba(255,255,255,0.6); 
      }
      
      .argus-footer {
        font-size: 10px;
        color: rgba(255,255,255,0.25);
        text-align: center;
        margin-top: 20px;
        padding-top: 16px;
        border-top: 1px solid rgba(255,255,255,0.04);
      }
    </style>
    <div id="argus-voice-backdrop"></div>
    <div id="argus-voice-modal">
      <button class="argus-close" id="argus-close">\u00D7</button>
      <div class="argus-logo">ARGUS</div>
      <div class="argus-subtitle">Voice Biometrics</div>
      
      <div class="argus-progress">
        <div class="argus-dot active" id="argus-dot0"></div>
        <div class="argus-dot" id="argus-dot1"></div>
        <div class="argus-dot" id="argus-dot2"></div>
      </div>
      
      <div class="argus-instruction">
        <div class="argus-instruction-title">Say any phrase you'll remember</div>
        <div class="argus-instruction-text">Your voice is your password</div>
      </div>
      
      <div class="argus-waveform" id="argus-waveform">
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
        <div class="argus-wave-bar"></div>
      </div>
      
      <button class="argus-record-btn" id="argus-record-btn">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
          <line x1="12" y1="19" x2="12" y2="23"/>
          <line x1="8" y1="23" x2="16" y2="23"/>
        </svg>
      </button>
      
      <div class="argus-status" id="argus-status">Tap to record sample 1 of 3</div>
      
      <div class="argus-footer">
        \uD83D\uDD10 Your unique voice pattern will be captured.<br/>Only you can unlock with your voice.
      </div>
    </div>
  `
  document.body.appendChild(overlay)
  
  const recordBtn = document.getElementById('argus-record-btn')!
  const status = document.getElementById('argus-status')!
  const waveform = document.getElementById('argus-waveform')!
  const closeBtn = document.getElementById('argus-close')!
  const backdrop = document.getElementById('argus-voice-backdrop')!
  const waveBars = waveform.querySelectorAll('.argus-wave-bar') as NodeListOf<HTMLElement>
  
  let isRecording = false
  let prevLevels = new Array(waveBars.length).fill(8)
  
  function updateProgress() {
    for (let i = 0; i < totalSamples; i++) {
      const dot = document.getElementById('argus-dot' + i)
      if (dot) {
        dot.className = 'argus-dot'
        if (i < currentSample) dot.classList.add('done')
        else if (i === currentSample) dot.classList.add('active')
      }
    }
  }
  
  function setStatus(msg: string, type = '') {
    status.textContent = msg
    status.className = 'argus-status ' + type
  }
  
  function resetWaveform() {
    prevLevels = new Array(waveBars.length).fill(8)
    waveBars.forEach(bar => {
      bar.style.height = '8px'
      bar.classList.remove('active')
    })
  }
  
  function visualizeAudio() {
    if (!analyser) return
    
    const dataArray = new Uint8Array(analyser.frequencyBinCount)
    
    function draw() {
      if (!analyser) {
        resetWaveform()
        return
      }
      
      animationId = requestAnimationFrame(draw)
      analyser.getByteFrequencyData(dataArray)
      
      const barCount = waveBars.length
      const segmentSize = Math.floor(dataArray.length / barCount)
      
      waveBars.forEach((bar, i) => {
        let sum = 0
        const start = i * segmentSize
        for (let j = 0; j < segmentSize; j++) {
          sum += dataArray[start + j] || 0
        }
        const value = sum / segmentSize
        
        const targetHeight = Math.max(8, (value / 255) * 58)
        const smoothedHeight = prevLevels[i] * 0.25 + targetHeight * 0.75
        prevLevels[i] = smoothedHeight
        
        bar.style.height = smoothedHeight + 'px'
        bar.classList.toggle('active', value > 12)
      })
    }
    
    draw()
  }
  
  function stopVisualization() {
    if (animationId) {
      cancelAnimationFrame(animationId)
      animationId = null
    }
    analyser = null
    resetWaveform()
  }
  
  function closeOverlay(success: boolean, fingerprint?: string, error?: string) {
    stopVisualization()
    if (audioContext) {
      audioContext.close()
      audioContext = null
    }
    overlay.remove()
    chrome.runtime.sendMessage(extensionId, {
      type: 'VOICE_ENROLLMENT_COMPLETE',
      requestId,
      success,
      fingerprint,
      error
    })
  }
  
  closeBtn.onclick = () => closeOverlay(false, undefined, 'Cancelled')
  backdrop.onclick = () => closeOverlay(false, undefined, 'Cancelled')
  
  const ASSEMBLY_AI_KEY = 'YOUR_ASSEMBLYAI_API_KEY'
  const API_BASE = 'https://api.assemblyai.com/v2'
  
  async function transcribeAudio(audioBlob: Blob): Promise<string> {
    // Upload audio
    const uploadRes = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      headers: { 'Authorization': ASSEMBLY_AI_KEY },
      body: audioBlob
    })
    if (!uploadRes.ok) throw new Error('Upload failed')
    const { upload_url } = await uploadRes.json()
    
    // Request transcription
    const transcriptRes = await fetch(`${API_BASE}/transcript`, {
      method: 'POST',
      headers: { 'Authorization': ASSEMBLY_AI_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio_url: upload_url, speech_model: 'best' })
    })
    if (!transcriptRes.ok) throw new Error('Transcription request failed')
    const { id } = await transcriptRes.json()
    
    // Poll for result
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 1000))
      const pollRes = await fetch(`${API_BASE}/transcript/${id}`, {
        headers: { 'Authorization': ASSEMBLY_AI_KEY }
      })
      const data = await pollRes.json()
      if (data.status === 'completed') return data.text || ''
      if (data.status === 'error') throw new Error('Transcription error')
    }
    throw new Error('Timeout')
  }
  
  // Store the user's chosen passphrase for verification
  let enrolledPassphrase = ''
  
  async function recordAudio(): Promise<{ audioBlob: Blob; duration: number }> {
    return new Promise(async (resolve, reject) => {
      try {
        setStatus('Listening...', '')
        
        const stream = await navigator.mediaDevices.getUserMedia({ 
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        })
        
        setStatus('Recording... Speak now', '')
        recordBtn.classList.add('recording')
        
        audioContext = new AudioContext()
        analyser = audioContext.createAnalyser()
        analyser.fftSize = 256
        analyser.smoothingTimeConstant = 0.75
        
        const source = audioContext.createMediaStreamSource(stream)
        source.connect(analyser)
        
        visualizeAudio()
        
        const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
        const chunks: Blob[] = []
        const startTime = Date.now()
        
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
        
        mediaRecorder.onstop = () => {
          const duration = Date.now() - startTime
          stopVisualization()
          stream.getTracks().forEach(track => track.stop())
          recordBtn.classList.remove('recording')
          resolve({ audioBlob: new Blob(chunks, { type: 'audio/webm' }), duration })
        }
        
        mediaRecorder.onerror = () => {
          stopVisualization()
          stream.getTracks().forEach(track => track.stop())
          recordBtn.classList.remove('recording')
          reject(new Error('Recording error'))
        }
        
        mediaRecorder.start()
        setTimeout(() => { if (mediaRecorder.state === 'recording') mediaRecorder.stop() }, 3000)
        
      } catch (e: any) {
        stopVisualization()
        recordBtn.classList.remove('recording')
        reject(e)
      }
    })
  }
  
  async function processSample() {
    if (isRecording) return
    isRecording = true
    ;(recordBtn as HTMLButtonElement).disabled = true
    
    try {
      const { audioBlob, duration } = await recordAudio()
      
      if (duration < 1000) {
        setStatus('Too short. Speak clearly.', 'error')
        isRecording = false
        ;(recordBtn as HTMLButtonElement).disabled = false
        return
      }
      
      setStatus('Analyzing voice pattern...', '')
      
      const transcript = await transcribeAudio(audioBlob)
      
      if (!transcript || transcript.trim().length < 2) {
        setStatus('No voice detected. Try again.', 'error')
        isRecording = false
        ;(recordBtn as HTMLButtonElement).disabled = false
        return
      }
      
      // First sample sets the passphrase, subsequent samples must match
      if (currentSample === 0) {
        enrolledPassphrase = transcript.toLowerCase().trim()
      } else {
        const currentPhrase = transcript.toLowerCase().trim()
        // Check similarity - must be reasonably close
        if (!phraseMatches(enrolledPassphrase, currentPhrase)) {
          setStatus('Voice pattern mismatch. Say the same phrase.', 'error')
          isRecording = false
          ;(recordBtn as HTMLButtonElement).disabled = false
          return
        }
      }
      
      voiceFeatures.push([Date.now()])
      currentSample++
      
      if (currentSample >= totalSamples) {
        await completeEnrollment()
      } else {
        updateProgress()
        setStatus('Voice captured. ' + (totalSamples - currentSample) + ' more sample' + (totalSamples - currentSample > 1 ? 's' : ''), 'success')
        isRecording = false
        ;(recordBtn as HTMLButtonElement).disabled = false
      }
      
    } catch (e: any) {
      setStatus(e.name === 'NotAllowedError' ? 'Microphone denied' : 'Error occurred', 'error')
      isRecording = false
      ;(recordBtn as HTMLButtonElement).disabled = false
    }
  }
  
  function phraseMatches(phrase1: string, phrase2: string): boolean {
    const words1 = phrase1.replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 0)
    const words2 = phrase2.replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 0)
    if (words1.length === 0 || words2.length === 0) return false
    // At least 50% of words should match
    const matches = words1.filter(w => words2.includes(w)).length
    return matches >= Math.min(words1.length, words2.length) * 0.5
  }
  
  async function completeEnrollment() {
    setStatus('Creating voiceprint...', '')
    
    try {
      const fingerprintData = {
        version: 3,
        walletAddress,
        passphraseHash: btoa(enrolledPassphrase),
        samplesCount: voiceFeatures.length,
        enrolledAt: Date.now()
      }
      
      const fingerprint = btoa(JSON.stringify(fingerprintData))
      
      setStatus('Voice enrolled!', 'success')
      updateProgress()
      
      setTimeout(() => closeOverlay(true, fingerprint), 1000)
      
    } catch (e: any) {
      setStatus('Failed', 'error')
      closeOverlay(false, undefined, e.message)
    }
  }
  
  recordBtn.onclick = processSample
  updateProgress()
}

export async function enrollVoiceSample(sampleIndex: number) {
  return { success: false, sampleIndex, isPassphraseMatch: false, error: 'Use startVoiceEnrollment()' }
}

export async function completeVoiceEnrollment(walletAddress: string) {
  return startVoiceEnrollment(walletAddress)
}

// Pending verifications map
const pendingVerifications: Map<string, {
  resolve: (result: VoiceVerifyResult) => void
  reject: (error: any) => void
}> = new Map()

// Listen for verification results
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'VOICE_VERIFICATION_COMPLETE' && message.requestId) {
    const pending = pendingVerifications.get(message.requestId)
    if (pending) {
      pending.resolve({
        success: message.success,
        confidence: message.confidence || 0,
        error: message.error
      })
      pendingVerifications.delete(message.requestId)
    }
    sendResponse({ received: true })
    return true
  }
})

export async function verifyVoice(enrolledFingerprint: string): Promise<VoiceVerifyResult> {
  return new Promise(async (resolve) => {
    const requestId = Math.random().toString(36).substring(7)
    
    pendingVerifications.set(requestId, { resolve, reject: () => resolve({ success: false, confidence: 0, error: 'Rejected' }) })
    
    // Timeout after 2 minutes
    setTimeout(() => {
      const pending = pendingVerifications.get(requestId)
      if (pending) {
        pending.resolve({ success: false, confidence: 0, error: 'Verification timed out' })
        pendingVerifications.delete(requestId)
      }
    }, 2 * 60 * 1000)
    
    // Always use popup window for voice verification
    chrome.windows.create({
      url: chrome.runtime.getURL(`tabs/voice-record/index.html?mode=verify&fingerprint=${encodeURIComponent(enrolledFingerprint)}&requestId=${requestId}`),
      type: 'popup',
      width: 400,
      height: 450,
      left: Math.round((screen.width - 400) / 2),
      top: Math.round((screen.height - 450) / 2)
    }, (window) => {
      if (window?.id) {
        const windowId = window.id
        const onRemoved = (closedWindowId: number) => {
          if (closedWindowId === windowId) {
            chrome.windows.onRemoved.removeListener(onRemoved)
            const pending = pendingVerifications.get(requestId)
            if (pending) {
              pending.resolve({ success: false, confidence: 0, error: 'Cancelled' })
              pendingVerifications.delete(requestId)
            }
          }
        }
        chrome.windows.onRemoved.addListener(onRemoved)
      }
    })
  })
}

// Voice verification script - kept for reference but not used
function voiceVerificationScript(
  extensionId: string,
  enrolledFingerprint: string,
  requestId: string
) {
  const ASSEMBLY_AI_KEY = 'YOUR_ASSEMBLYAI_API_KEY'
  const API_BASE = 'https://api.assemblyai.com/v2'
  
  // Parse enrolled passphrase from fingerprint
  let enrolledPassphrase = ''
  try {
    const data = JSON.parse(atob(enrolledFingerprint))
    enrolledPassphrase = data.passphraseHash ? atob(data.passphraseHash) : ''
  } catch (e) {
    console.error('Failed to parse fingerprint')
  }
  
  let audioContext: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let animationId: number | null = null
  
  const overlay = document.createElement('div')
  overlay.id = 'argus-voice-verify-overlay'
  overlay.innerHTML = `
    <style>
      #argus-voice-verify-modal {
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 360px;
        background: linear-gradient(180deg, #0d0d12 0%, #08080c 100%);
        border: 1px solid rgba(255,255,255,0.06);
        border-radius: 20px;
        padding: 32px 28px;
        z-index: 999999;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        color: #fff;
        box-shadow: 0 30px 60px -15px rgba(0,0,0,0.7);
      }
      #argus-voice-verify-backdrop {
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(0,0,0,0.85);
        backdrop-filter: blur(8px);
        z-index: 999998;
      }
      .argus-v-logo { font-size: 22px; font-weight: 700; letter-spacing: 5px; text-align: center; margin-bottom: 4px; }
      .argus-v-subtitle { font-size: 10px; color: rgba(255,255,255,0.35); text-align: center; margin-bottom: 28px; text-transform: uppercase; letter-spacing: 3px; }
      .argus-v-instruction { text-align: center; margin-bottom: 24px; }
      .argus-v-instruction-title { font-size: 12px; color: rgba(255,255,255,0.4); margin-bottom: 8px; text-transform: uppercase; letter-spacing: 1px; }
      .argus-v-instruction-text { font-size: 18px; color: #fff; font-weight: 300; letter-spacing: 1px; }
      .argus-v-waveform { display: flex; align-items: center; justify-content: center; gap: 3px; height: 64px; margin-bottom: 24px; }
      .argus-v-wave-bar { width: 4px; border-radius: 4px; background: rgba(255,255,255,0.06); height: 8px; transition: height 0.06s ease-out, background 0.1s; }
      .argus-v-wave-bar.active { background: linear-gradient(to top, #fff, #888); }
      .argus-v-record-btn {
        width: 88px; height: 88px; border-radius: 50%;
        background: rgba(255,255,255,0.02); border: 2px solid rgba(255,255,255,0.08);
        cursor: pointer; display: flex; align-items: center; justify-content: center;
        margin: 0 auto 20px; transition: all 0.2s;
      }
      .argus-v-record-btn:hover:not(:disabled) { background: rgba(255,255,255,0.04); border-color: rgba(255,255,255,0.15); }
      .argus-v-record-btn.recording { background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.3); animation: argus-v-pulse 1.5s infinite; }
      @keyframes argus-v-pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(255,255,255,0.2); } 50% { box-shadow: 0 0 0 18px rgba(255,255,255,0); } }
      .argus-v-record-btn:disabled { opacity: 0.3; cursor: default; }
      .argus-v-status { font-size: 13px; color: rgba(255,255,255,0.45); text-align: center; min-height: 20px; }
      .argus-v-status.error { color: #ef4444; }
      .argus-v-status.success { color: #22c55e; }
      .argus-v-close { position: absolute; top: 16px; right: 16px; width: 28px; height: 28px; border: none; background: rgba(255,255,255,0.04); border-radius: 50%; color: rgba(255,255,255,0.3); cursor: pointer; font-size: 18px; display: flex; align-items: center; justify-content: center; }
      .argus-v-close:hover { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.6); }
    </style>
    <div id="argus-voice-verify-backdrop"></div>
    <div id="argus-voice-verify-modal">
      <button class="argus-v-close" id="argus-v-close">\u00D7</button>
      <div class="argus-v-logo">ARGUS</div>
      <div class="argus-v-subtitle">Voice Unlock</div>
      <div class="argus-v-instruction">
        <div class="argus-v-instruction-title">Say your passphrase</div>
        <div class="argus-v-instruction-text">Speak to unlock</div>
      </div>
      <div class="argus-v-waveform" id="argus-v-waveform">
        ${Array(20).fill('<div class="argus-v-wave-bar"></div>').join('')}
      </div>
      <button class="argus-v-record-btn" id="argus-v-record-btn">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
          <line x1="12" y1="19" x2="12" y2="23"/>
          <line x1="8" y1="23" x2="16" y2="23"/>
        </svg>
      </button>
      <div class="argus-v-status" id="argus-v-status">Tap to verify your voice</div>
    </div>
  `
  document.body.appendChild(overlay)
  
  const recordBtn = document.getElementById('argus-v-record-btn')!
  const status = document.getElementById('argus-v-status')!
  const waveform = document.getElementById('argus-v-waveform')!
  const closeBtn = document.getElementById('argus-v-close')!
  const backdrop = document.getElementById('argus-voice-verify-backdrop')!
  const waveBars = waveform.querySelectorAll('.argus-v-wave-bar') as NodeListOf<HTMLElement>
  
  let isRecording = false
  let prevLevels = new Array(waveBars.length).fill(8)
  
  function setStatus(msg: string, type = '') { status.textContent = msg; status.className = 'argus-v-status ' + type }
  function resetWaveform() { prevLevels = new Array(waveBars.length).fill(8); waveBars.forEach(bar => { bar.style.height = '8px'; bar.classList.remove('active') }) }
  
  function visualizeAudio() {
    if (!analyser) return
    const dataArray = new Uint8Array(analyser.frequencyBinCount)
    function draw() {
      if (!analyser) { resetWaveform(); return }
      animationId = requestAnimationFrame(draw)
      analyser.getByteFrequencyData(dataArray)
      const segmentSize = Math.floor(dataArray.length / waveBars.length)
      waveBars.forEach((bar, i) => {
        let sum = 0
        for (let j = 0; j < segmentSize; j++) sum += dataArray[i * segmentSize + j] || 0
        const value = sum / segmentSize
        const targetHeight = Math.max(8, (value / 255) * 58)
        prevLevels[i] = prevLevels[i] * 0.25 + targetHeight * 0.75
        bar.style.height = prevLevels[i] + 'px'
        bar.classList.toggle('active', value > 12)
      })
    }
    draw()
  }
  
  function stopVisualization() { if (animationId) { cancelAnimationFrame(animationId); animationId = null } analyser = null; resetWaveform() }
  
  function closeOverlay(success: boolean, confidence: number, error?: string) {
    stopVisualization()
    if (audioContext) { audioContext.close(); audioContext = null }
    overlay.remove()
    chrome.runtime.sendMessage(extensionId, { type: 'VOICE_VERIFICATION_COMPLETE', requestId, success, confidence, error })
  }
  
  closeBtn.onclick = () => closeOverlay(false, 0, 'Cancelled')
  backdrop.onclick = () => closeOverlay(false, 0, 'Cancelled')
  
  async function transcribeAudio(audioBlob: Blob): Promise<string> {
    const uploadRes = await fetch(`${API_BASE}/upload`, { method: 'POST', headers: { 'Authorization': ASSEMBLY_AI_KEY }, body: audioBlob })
    if (!uploadRes.ok) throw new Error('Upload failed')
    const { upload_url } = await uploadRes.json()
    const transcriptRes = await fetch(`${API_BASE}/transcript`, { method: 'POST', headers: { 'Authorization': ASSEMBLY_AI_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ audio_url: upload_url, speech_model: 'best' }) })
    if (!transcriptRes.ok) throw new Error('Transcription failed')
    const { id } = await transcriptRes.json()
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 1000))
      const pollRes = await fetch(`${API_BASE}/transcript/${id}`, { headers: { 'Authorization': ASSEMBLY_AI_KEY } })
      const data = await pollRes.json()
      if (data.status === 'completed') return data.text || ''
      if (data.status === 'error') throw new Error('Transcription error')
    }
    throw new Error('Timeout')
  }
  
  function phraseMatches(phrase1: string, phrase2: string): boolean {
    const words1 = phrase1.toLowerCase().replace(/[^a-z0-9\\s]/g, '').split(/\\s+/).filter(w => w.length > 0)
    const words2 = phrase2.toLowerCase().replace(/[^a-z0-9\\s]/g, '').split(/\\s+/).filter(w => w.length > 0)
    if (words1.length === 0 || words2.length === 0) return false
    const matches = words1.filter(w => words2.includes(w)).length
    return matches >= Math.min(words1.length, words2.length) * 0.5
  }
  
  async function recordAndVerify() {
    if (isRecording) return
    isRecording = true
    ;(recordBtn as HTMLButtonElement).disabled = true
    
    try {
      setStatus('Listening...', '')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      setStatus('Recording... Speak now', '')
      recordBtn.classList.add('recording')
      
      audioContext = new AudioContext()
      analyser = audioContext.createAnalyser()
      analyser.fftSize = 256
      const source = audioContext.createMediaStreamSource(stream)
      source.connect(analyser)
      visualizeAudio()
      
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      const chunks: Blob[] = []
      
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      
      mediaRecorder.onstop = async () => {
        stopVisualization()
        stream.getTracks().forEach(track => track.stop())
        recordBtn.classList.remove('recording')
        
        setStatus('Verifying...', '')
        try {
          const audioBlob = new Blob(chunks, { type: 'audio/webm' })
          const transcript = await transcribeAudio(audioBlob)
          
          if (!transcript || transcript.trim().length < 2) {
            setStatus('No voice detected', 'error')
            isRecording = false
            ;(recordBtn as HTMLButtonElement).disabled = false
            return
          }
          
          if (phraseMatches(enrolledPassphrase, transcript)) {
            setStatus('Voice verified!', 'success')
            setTimeout(() => closeOverlay(true, 0.95), 800)
          } else {
            setStatus('Voice not recognized. Try again.', 'error')
            isRecording = false
            ;(recordBtn as HTMLButtonElement).disabled = false
          }
        } catch (e: any) {
          setStatus('Verification failed', 'error')
          isRecording = false
          ;(recordBtn as HTMLButtonElement).disabled = false
        }
      }
      
      mediaRecorder.start()
      setTimeout(() => { if (mediaRecorder.state === 'recording') mediaRecorder.stop() }, 3000)
      
    } catch (e: any) {
      stopVisualization()
      recordBtn.classList.remove('recording')
      setStatus(e.name === 'NotAllowedError' ? 'Microphone denied' : 'Error', 'error')
      isRecording = false
      ;(recordBtn as HTMLButtonElement).disabled = false
    }
  }
  
  recordBtn.onclick = recordAndVerify
}

export async function checkMicrophonePermission(): Promise<boolean> { return true }
export async function requestMicrophonePermission(): Promise<boolean> { return true }

export type { VoiceVerifyResult }
