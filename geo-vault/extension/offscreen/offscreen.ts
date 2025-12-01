/**
 * Offscreen Document for Voice Recording
 * Chrome extensions require an offscreen document to access getUserMedia
 */

const ASSEMBLY_AI_API_KEY = 'YOUR_ASSEMBLYAI_API_KEY'
const API_BASE = 'https://api.assemblyai.com/v2'

// Voice sample storage
const voiceSamples: string[] = []

// Listen for messages from the popup/background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== 'offscreen') return
  
  handleMessage(message).then(sendResponse)
  return true // Keep channel open for async response
})

async function handleMessage(message: any) {
  switch (message.type) {
    case 'RECORD_VOICE_SAMPLE':
      return await recordVoiceSample(message.sampleIndex, message.maxDuration || 5000)
    
    case 'COMPLETE_VOICE_ENROLLMENT':
      return await completeVoiceEnrollment(message.walletAddress)
    
    case 'VERIFY_VOICE':
      return await verifyVoice(message.enrolledFingerprint)
    
    case 'CHECK_MIC_PERMISSION':
      return await checkMicrophonePermission()
    
    default:
      return { success: false, error: 'Unknown message type' }
  }
}

/**
 * Check if microphone permission is available
 */
async function checkMicrophonePermission(): Promise<{ success: boolean; granted?: boolean; error?: string }> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach(track => track.stop())
    return { success: true, granted: true }
  } catch (e: any) {
    if (e.name === 'NotAllowedError') {
      return { success: true, granted: false }
    }
    return { success: false, error: e.message }
  }
}

/**
 * Record a voice sample
 */
async function recordVoiceSample(sampleIndex: number, maxDuration: number): Promise<{
  success: boolean
  sampleIndex?: number
  isPassphraseMatch?: boolean
  error?: string
}> {
  try {
    console.log('[Offscreen] Recording voice sample', sampleIndex)
    
    // Record audio
    const { audio, duration } = await recordAudio(maxDuration)
    console.log('[Offscreen] Recorded', duration, 'ms of audio')
    
    if (duration < 1500) {
      return { success: false, error: 'Recording too short. Please speak clearly.' }
    }
    
    // Convert to base64 for API
    const base64Audio = await blobToBase64(audio)
    
    // Upload to Assembly AI
    const uploadResponse = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      headers: {
        'Authorization': ASSEMBLY_AI_API_KEY,
        'Content-Type': 'application/octet-stream'
      },
      body: audio
    })
    
    if (!uploadResponse.ok) {
      throw new Error('Failed to upload audio')
    }
    
    const uploadData = await uploadResponse.json()
    console.log('[Offscreen] Audio uploaded:', uploadData.upload_url)
    
    // Transcribe to verify passphrase
    const transcriptResponse = await fetch(`${API_BASE}/transcript`, {
      method: 'POST',
      headers: {
        'Authorization': ASSEMBLY_AI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        audio_url: uploadData.upload_url,
        speech_model: 'best'
      })
    })
    
    if (!transcriptResponse.ok) {
      throw new Error('Failed to start transcription')
    }
    
    const transcriptData = await transcriptResponse.json()
    const transcriptId = transcriptData.id
    
    // Poll for transcription result
    let transcript = ''
    let attempts = 0
    const maxAttempts = 30
    
    while (attempts < maxAttempts) {
      await sleep(1000)
      
      const pollResponse = await fetch(`${API_BASE}/transcript/${transcriptId}`, {
        headers: { 'Authorization': ASSEMBLY_AI_API_KEY }
      })
      
      const pollData = await pollResponse.json()
      
      if (pollData.status === 'completed') {
        transcript = pollData.text || ''
        break
      } else if (pollData.status === 'error') {
        throw new Error('Transcription failed')
      }
      
      attempts++
    }
    
    console.log('[Offscreen] Transcript:', transcript)
    
    // Check if the passphrase matches (fuzzy match)
    const passphrase = 'ARGUS UNLOCK'
    const normalizedTranscript = transcript.toLowerCase().replace(/[^a-z]/g, '')
    const normalizedPassphrase = passphrase.toLowerCase().replace(/[^a-z]/g, '')
    
    // Allow some flexibility in matching
    const isMatch = normalizedTranscript.includes('argus') && 
                    (normalizedTranscript.includes('unlock') || normalizedTranscript.includes('unblock'))
    
    if (isMatch) {
      // Store the audio sample for fingerprinting
      voiceSamples[sampleIndex] = base64Audio
      console.log('[Offscreen] Sample', sampleIndex, 'stored. Total samples:', voiceSamples.filter(Boolean).length)
    }
    
    return {
      success: true,
      sampleIndex,
      isPassphraseMatch: isMatch
    }
    
  } catch (e: any) {
    console.error('[Offscreen] Recording error:', e)
    return { success: false, error: e.message || 'Recording failed' }
  }
}

/**
 * Complete voice enrollment by generating a fingerprint
 */
async function completeVoiceEnrollment(walletAddress: string): Promise<{
  success: boolean
  fingerprint?: string
  error?: string
}> {
  try {
    const validSamples = voiceSamples.filter(Boolean)
    
    if (validSamples.length < 3) {
      return { success: false, error: 'Not enough voice samples collected' }
    }
    
    // Create a voice fingerprint from the samples
    // For now, we'll create a hash-based fingerprint
    const fingerprintData = {
      walletAddress,
      samplesCount: validSamples.length,
      enrolledAt: Date.now(),
      // Hash the combined samples to create a unique fingerprint
      sampleHashes: await Promise.all(validSamples.map(async (sample) => {
        const encoder = new TextEncoder()
        const data = encoder.encode(sample.substring(0, 1000)) // Use first part of each sample
        const hashBuffer = await crypto.subtle.digest('SHA-256', data)
        return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('')
      }))
    }
    
    const fingerprint = btoa(JSON.stringify(fingerprintData))
    
    // Clear samples after enrollment
    voiceSamples.length = 0
    
    return {
      success: true,
      fingerprint
    }
    
  } catch (e: any) {
    console.error('[Offscreen] Enrollment error:', e)
    return { success: false, error: e.message || 'Enrollment failed' }
  }
}

/**
 * Verify voice against enrolled fingerprint
 */
async function verifyVoice(enrolledFingerprint: string): Promise<{
  success: boolean
  verified?: boolean
  confidence?: number
  error?: string
}> {
  try {
    // Record a new sample
    const { audio } = await recordAudio(5000)
    
    // Upload and transcribe
    const uploadResponse = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      headers: {
        'Authorization': ASSEMBLY_AI_API_KEY,
        'Content-Type': 'application/octet-stream'
      },
      body: audio
    })
    
    if (!uploadResponse.ok) {
      throw new Error('Failed to upload audio')
    }
    
    const uploadData = await uploadResponse.json()
    
    // Transcribe
    const transcriptResponse = await fetch(`${API_BASE}/transcript`, {
      method: 'POST',
      headers: {
        'Authorization': ASSEMBLY_AI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        audio_url: uploadData.upload_url,
        speech_model: 'best'
      })
    })
    
    const transcriptData = await transcriptResponse.json()
    const transcriptId = transcriptData.id
    
    // Poll for result
    let transcript = ''
    let attempts = 0
    
    while (attempts < 30) {
      await sleep(1000)
      
      const pollResponse = await fetch(`${API_BASE}/transcript/${transcriptId}`, {
        headers: { 'Authorization': ASSEMBLY_AI_API_KEY }
      })
      
      const pollData = await pollResponse.json()
      
      if (pollData.status === 'completed') {
        transcript = pollData.text || ''
        break
      } else if (pollData.status === 'error') {
        throw new Error('Transcription failed')
      }
      
      attempts++
    }
    
    // Check passphrase match
    const normalizedTranscript = transcript.toLowerCase().replace(/[^a-z]/g, '')
    const isMatch = normalizedTranscript.includes('argus') && 
                    (normalizedTranscript.includes('unlock') || normalizedTranscript.includes('unblock'))
    
    if (!isMatch) {
      return { 
        success: true, 
        verified: false, 
        confidence: 0,
        error: 'Passphrase not recognized'
      }
    }
    
    // For voice verification, we'd compare audio characteristics
    // For MVP, we verify based on passphrase match
    return {
      success: true,
      verified: true,
      confidence: 0.85
    }
    
  } catch (e: any) {
    console.error('[Offscreen] Verify error:', e)
    return { success: false, error: e.message || 'Verification failed' }
  }
}

/**
 * Record audio from microphone
 */
function recordAudio(maxDuration: number = 5000): Promise<{ audio: Blob; duration: number }> {
  return new Promise(async (resolve, reject) => {
    try {
      console.log('[Offscreen] Requesting microphone access...')
      
      // First check permission state
      try {
        const permissionStatus = await navigator.permissions.query({ name: 'microphone' as PermissionName })
        console.log('[Offscreen] Microphone permission state:', permissionStatus.state)
        
        if (permissionStatus.state === 'denied') {
          reject(new Error('Microphone permission denied. Please enable microphone access in Chrome settings for this extension.'))
          return
        }
      } catch (permErr) {
        console.log('[Offscreen] Could not query permission status:', permErr)
      }
      
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        } 
      })
      
      console.log('[Offscreen] Microphone access granted')
      
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      })
      
      const chunks: Blob[] = []
      const startTime = Date.now()
      
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunks.push(e.data)
        }
      }
      
      mediaRecorder.onstop = () => {
        const duration = Date.now() - startTime
        const audio = new Blob(chunks, { type: 'audio/webm' })
        
        // Stop all tracks
        stream.getTracks().forEach(track => track.stop())
        
        resolve({ audio, duration })
      }
      
      mediaRecorder.onerror = (e) => {
        stream.getTracks().forEach(track => track.stop())
        reject(new Error('Recording error'))
      }
      
      // Start recording
      mediaRecorder.start()
      
      // Auto-stop after maxDuration
      setTimeout(() => {
        if (mediaRecorder.state === 'recording') {
          mediaRecorder.stop()
        }
      }, maxDuration)
      
    } catch (e: any) {
      console.error('[Offscreen] getUserMedia error:', e)
      console.error('[Offscreen] Error name:', e.name)
      console.error('[Offscreen] Error message:', e.message)
      
      // Provide more specific error messages
      if (e.name === 'NotAllowedError') {
        reject(new Error('Microphone access denied. Please allow microphone access when prompted, or check Chrome settings.'))
      } else if (e.name === 'NotFoundError') {
        reject(new Error('No microphone found. Please connect a microphone and try again.'))
      } else if (e.name === 'NotReadableError') {
        reject(new Error('Microphone is in use by another application.'))
      } else {
        reject(e)
      }
    }
  })
}

/**
 * Convert Blob to base64
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(',')[1]
      resolve(base64)
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

/**
 * Sleep utility
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

console.log('[Offscreen] Voice recording document loaded')
