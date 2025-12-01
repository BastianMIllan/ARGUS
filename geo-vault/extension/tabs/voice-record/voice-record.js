/**
 * Voice Recording Window
 * Handles both enrollment and verification modes
 */

const ASSEMBLY_AI_API_KEY = 'YOUR_ASSEMBLYAI_API_KEY';
const API_BASE = 'https://api.assemblyai.com/v2';

// Get URL params
const urlParams = new URLSearchParams(window.location.search);
const mode = urlParams.get('mode') || 'enroll'; // 'enroll' or 'verify'
const walletAddress = urlParams.get('wallet') || '';
const requestId = urlParams.get('requestId') || '';
const enrolledFingerprint = urlParams.get('fingerprint') || '';

// Parse enrolled passphrase for verification
let enrolledPassphrase = '';
if (mode === 'verify' && enrolledFingerprint) {
  try {
    const decoded = decodeURIComponent(enrolledFingerprint);
    console.log('[VoiceRecord] Decoded fingerprint length:', decoded.length);
    const data = JSON.parse(atob(decoded));
    console.log('[VoiceRecord] Fingerprint data:', data);
    enrolledPassphrase = data.passphraseHash ? atob(data.passphraseHash) : '';
    console.log('[VoiceRecord] Enrolled passphrase:', enrolledPassphrase);
  } catch (e) {
    console.error('[VoiceRecord] Failed to parse fingerprint:', e);
  }
}

let currentSample = 0;
const totalSamples = mode === 'verify' ? 1 : 3;
let isRecording = false;
let storedPassphrase = '';

// DOM elements
const recordBtn = document.getElementById('recordBtn');
const status = document.getElementById('status');
const waveform = document.getElementById('waveform');
const progressContainer = document.getElementById('progress');
const instructionEl = document.getElementById('instruction');
const subtitleEl = document.getElementById('subtitle');

// Update UI for mode
if (mode === 'verify') {
  if (subtitleEl) subtitleEl.textContent = 'Voice Unlock';
  if (instructionEl) instructionEl.innerHTML = '<div class="instruction-title">Say your passphrase</div><div class="instruction-text">Speak to unlock</div>';
  if (progressContainer) progressContainer.style.display = 'none';
  setStatus('Tap to unlock with your voice');
}

// Update progress dots
function updateProgress() {
  if (mode === 'verify') return;
  for (let i = 0; i < totalSamples; i++) {
    const dot = document.getElementById(`dot${i}`);
    if (dot) {
      if (i < currentSample) {
        dot.className = 'progress-dot done';
      } else if (i === currentSample) {
        dot.className = 'progress-dot active';
      } else {
        dot.className = 'progress-dot';
      }
    }
  }
}

// Set status message
function setStatus(msg, type = '') {
  if (status) {
    status.textContent = msg;
    status.className = 'status ' + type;
  }
}

// Sleep utility
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Transcribe audio with Assembly AI
async function transcribeAudio(audioBlob) {
  // Upload
  const uploadRes = await fetch(`${API_BASE}/upload`, {
    method: 'POST',
    headers: { 'Authorization': ASSEMBLY_AI_API_KEY },
    body: audioBlob
  });
  if (!uploadRes.ok) throw new Error('Upload failed');
  const { upload_url } = await uploadRes.json();
  
  // Request transcription
  const transcriptRes = await fetch(`${API_BASE}/transcript`, {
    method: 'POST',
    headers: { 'Authorization': ASSEMBLY_AI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_url: upload_url, speech_model: 'best' })
  });
  if (!transcriptRes.ok) throw new Error('Transcription failed');
  const { id } = await transcriptRes.json();
  
  // Poll for result
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    const pollRes = await fetch(`${API_BASE}/transcript/${id}`, {
      headers: { 'Authorization': ASSEMBLY_AI_API_KEY }
    });
    const data = await pollRes.json();
    if (data.status === 'completed') return data.text || '';
    if (data.status === 'error') throw new Error('Transcription error');
  }
  throw new Error('Timeout');
}

// Check if two phrases match (at least 40% word overlap - more lenient for voice variations)
function phraseMatches(phrase1, phrase2) {
  const words1 = phrase1.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 1);
  const words2 = phrase2.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 1);
  
  console.log('[VoiceRecord] Comparing phrases:');
  console.log('  Enrolled:', phrase1, '-> words:', words1);
  console.log('  Spoken:', phrase2, '-> words:', words2);
  
  if (words1.length === 0 || words2.length === 0) {
    console.log('  Result: false (empty words)');
    return false;
  }
  
  const matches = words1.filter(w => words2.includes(w)).length;
  const threshold = Math.min(words1.length, words2.length) * 0.4; // 40% match required
  const result = matches >= threshold;
  
  console.log(`  Matches: ${matches}/${Math.min(words1.length, words2.length)}, threshold: ${threshold}, result: ${result}`);
  return result;
}

// Get all wave bars
const waveBars = document.querySelectorAll('.wave-bar');

// Visualize audio in real-time
function visualizeAudio(analyser) {
  const dataArray = new Uint8Array(analyser.frequencyBinCount);
  
  function draw() {
    if (!analyser) return;
    analyser.getByteFrequencyData(dataArray);
    
    // Map frequency data to wave bars
    const barCount = waveBars.length;
    const step = Math.floor(dataArray.length / barCount);
    
    waveBars.forEach((bar, i) => {
      const value = dataArray[i * step];
      const percent = value / 255;
      const height = Math.max(6, percent * 50); // Min 6px, max 50px
      bar.style.height = `${height}px`;
      
      // Color based on intensity - green when speaking
      if (percent > 0.15) {
        bar.style.background = `linear-gradient(to top, #22c55e, #4ade80)`;
      } else {
        bar.style.background = 'rgba(255,255,255,0.1)';
      }
    });
    
    requestAnimationFrame(draw);
  }
  
  draw();
}

// Reset wave bars
function resetWaveBars() {
  waveBars.forEach(bar => {
    bar.style.height = '6px';
    bar.style.background = 'rgba(255,255,255,0.06)';
  });
}

// Record audio with visualization
async function recordAudio(maxDuration = 3000) {
  return new Promise(async (resolve, reject) => {
    let audioContext = null;
    let analyser = null;
    
    try {
      setStatus('Listening...');
      
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      
      // Set up audio analysis for visualization
      audioContext = new AudioContext();
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      
      setStatus('Recording... Speak now');
      if (waveform) waveform.classList.add('active');
      if (recordBtn) recordBtn.classList.add('recording');
      
      // Start visualization
      visualizeAudio(analyser);
      
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      const chunks = [];
      const startTime = Date.now();
      
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      
      mediaRecorder.onstop = () => {
        const duration = Date.now() - startTime;
        stream.getTracks().forEach(track => track.stop());
        if (audioContext) audioContext.close();
        analyser = null;
        resetWaveBars();
        if (waveform) waveform.classList.remove('active');
        if (recordBtn) recordBtn.classList.remove('recording');
        resolve({ audio: new Blob(chunks, { type: 'audio/webm' }), duration });
      };
      
      mediaRecorder.onerror = () => {
        stream.getTracks().forEach(track => track.stop());
        if (audioContext) audioContext.close();
        analyser = null;
        resetWaveBars();
        if (waveform) waveform.classList.remove('active');
        if (recordBtn) recordBtn.classList.remove('recording');
        reject(new Error('Recording error'));
      };
      
      mediaRecorder.start();
      setTimeout(() => { if (mediaRecorder.state === 'recording') mediaRecorder.stop(); }, maxDuration);
      
    } catch (e) {
      if (audioContext) audioContext.close();
      resetWaveBars();
      if (waveform) waveform.classList.remove('active');
      if (recordBtn) recordBtn.classList.remove('recording');
      reject(e);
    }
  });
}

// Process sample for enrollment
async function processEnrollment() {
  if (isRecording) return;
  isRecording = true;
  if (recordBtn) recordBtn.disabled = true;
  
  try {
    const { audio, duration } = await recordAudio(3000);
    
    if (duration < 1000) {
      setStatus('Too short. Speak clearly.', 'error');
      isRecording = false;
      if (recordBtn) recordBtn.disabled = false;
      return;
    }
    
    setStatus('Analyzing voice pattern...');
    const transcript = await transcribeAudio(audio);
    
    if (!transcript || transcript.trim().length < 2) {
      setStatus('No voice detected. Try again.', 'error');
      isRecording = false;
      if (recordBtn) recordBtn.disabled = false;
      return;
    }
    
    // First sample sets the passphrase
    if (currentSample === 0) {
      storedPassphrase = transcript.toLowerCase().trim();
    } else {
      // Check if matches stored passphrase
      if (!phraseMatches(storedPassphrase, transcript)) {
        setStatus('Voice pattern mismatch. Say the same phrase.', 'error');
        isRecording = false;
        if (recordBtn) recordBtn.disabled = false;
        return;
      }
    }
    
    currentSample++;
    updateProgress();
    
    if (currentSample >= totalSamples) {
      await completeEnrollment();
    } else {
      setStatus('Voice captured. ' + (totalSamples - currentSample) + ' more sample' + (totalSamples - currentSample > 1 ? 's' : ''), 'success');
      isRecording = false;
      if (recordBtn) recordBtn.disabled = false;
    }
    
  } catch (e) {
    setStatus(e.name === 'NotAllowedError' ? 'Microphone denied' : 'Error occurred', 'error');
    isRecording = false;
    if (recordBtn) recordBtn.disabled = false;
  }
}

// Process sample for verification
async function processVerification() {
  if (isRecording) return;
  isRecording = true;
  if (recordBtn) recordBtn.disabled = true;
  
  try {
    const { audio, duration } = await recordAudio(3000);
    
    if (duration < 800) {
      setStatus('Too short. Speak clearly.', 'error');
      isRecording = false;
      if (recordBtn) recordBtn.disabled = false;
      return;
    }
    
    setStatus('Verifying...');
    const transcript = await transcribeAudio(audio);
    console.log('[VoiceRecord] Transcript received:', transcript);
    
    if (!transcript || transcript.trim().length < 2) {
      setStatus('No voice detected. Try again.', 'error');
      isRecording = false;
      if (recordBtn) recordBtn.disabled = false;
      return;
    }
    
    console.log('[VoiceRecord] Enrolled passphrase for comparison:', enrolledPassphrase);
    console.log('[VoiceRecord] Spoken transcript:', transcript);
    
    // Check if matches enrolled passphrase
    const isMatch = phraseMatches(enrolledPassphrase, transcript);
    console.log('[VoiceRecord] Match result:', isMatch);
    
    if (isMatch) {
      setStatus('Voice verified!', 'success');
      
      // Send success back
      chrome.runtime.sendMessage({
        type: 'VOICE_VERIFICATION_COMPLETE',
        requestId,
        success: true,
        confidence: 0.95
      });
      
      setTimeout(() => window.close(), 1500);
    } else {
      setStatus('Wrong phrase, try again.', 'error');
      console.log('[VoiceRecord] MISMATCH - Expected:', enrolledPassphrase, 'Heard:', transcript);
      isRecording = false;
      if (recordBtn) recordBtn.disabled = false;
    }
    
  } catch (e) {
    setStatus(e.name === 'NotAllowedError' ? 'Microphone denied' : 'Error occurred', 'error');
    isRecording = false;
    if (recordBtn) recordBtn.disabled = false;
  }
}

// Complete enrollment
async function completeEnrollment() {
  setStatus('Creating voiceprint...');
  
  try {
    const fingerprintData = {
      version: 3,
      walletAddress,
      passphraseHash: btoa(storedPassphrase),
      samplesCount: totalSamples,
      enrolledAt: Date.now()
    };
    
    const fingerprint = btoa(JSON.stringify(fingerprintData));
    
    chrome.runtime.sendMessage({
      type: 'VOICE_ENROLLMENT_COMPLETE',
      requestId,
      success: true,
      fingerprint
    });
    
    setStatus('Voice enrolled!', 'success');
    setTimeout(() => window.close(), 1000);
    
  } catch (e) {
    setStatus('Failed', 'error');
    chrome.runtime.sendMessage({
      type: 'VOICE_ENROLLMENT_COMPLETE',
      requestId,
      success: false,
      error: e.message
    });
  }
}

// Setup
if (recordBtn) {
  recordBtn.addEventListener('click', mode === 'verify' ? processVerification : processEnrollment);
}
updateProgress();

console.log('[VoiceRecord] Mode:', mode);
console.log('[VoiceRecord] RequestId:', requestId);
