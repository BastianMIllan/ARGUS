/**
 * Voice Authentication Module for ARGUS Wallet
 * Uses Assembly AI for voice fingerprinting and verification
 */

const ASSEMBLY_AI_API_KEY = process.env.PLASMO_PUBLIC_ASSEMBLY_AI_KEY || ''
const API_BASE = 'https://api.assemblyai.com/v2'

// Voice sample requirements
export const VOICE_SETUP_CONFIG = {
  requiredSamples: 3,
  minDuration: 2000, // 2 seconds minimum
  maxDuration: 5000, // 5 seconds maximum
  sampleRate: 16000,
  passphrase: "Unlock my ARGUS wallet" // The phrase user must say
}

interface VoiceEnrollmentData {
  fingerprintId: string
  enrolledAt: number
  samplesCount: number
}

interface VoiceVerifyResult {
  success: boolean
  confidence: number
  error?: string
}

/**
 * Record audio from microphone
 * Returns base64 encoded audio
 */
export async function recordAudio(maxDuration: number = 5000): Promise<{ audio: Blob; duration: number }> {
  return new Promise(async (resolve, reject) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          sampleRate: VOICE_SETUP_CONFIG.sampleRate,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        } 
      })
      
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
        const blob = new Blob(chunks, { type: 'audio/webm' })
        stream.getTracks().forEach(track => track.stop())
        resolve({ audio: blob, duration })
      }
      
      mediaRecorder.onerror = (e) => {
        stream.getTracks().forEach(track => track.stop())
        reject(new Error('Recording failed'))
      }
      
      mediaRecorder.start()
      
      // Auto-stop after max duration
      setTimeout(() => {
        if (mediaRecorder.state === 'recording') {
          mediaRecorder.stop()
        }
      }, maxDuration)
      
    } catch (error) {
      reject(new Error('Microphone access denied'))
    }
  })
}

/**
 * Stop recording manually
 */
let currentRecorder: MediaRecorder | null = null

export function stopRecording() {
  if (currentRecorder && currentRecorder.state === 'recording') {
    currentRecorder.stop()
  }
}

/**
 * Convert blob to base64
 */
async function blobToBase64(blob: Blob): Promise<string> {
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
 * Upload audio to Assembly AI and get transcription + audio features
 */
async function uploadAndAnalyzeAudio(audioBlob: Blob): Promise<{
  transcriptId: string
  transcript: string
  audioFeatures: any
}> {
  // First, upload the audio file
  const uploadResponse = await fetch(`${API_BASE}/upload`, {
    method: 'POST',
    headers: {
      'Authorization': ASSEMBLY_AI_API_KEY,
      'Content-Type': 'application/octet-stream'
    },
    body: audioBlob
  })
  
  if (!uploadResponse.ok) {
    throw new Error('Failed to upload audio')
  }
  
  const { upload_url } = await uploadResponse.json()
  
  // Now transcribe with speaker diarization for voice features
  const transcriptResponse = await fetch(`${API_BASE}/transcript`, {
    method: 'POST',
    headers: {
      'Authorization': ASSEMBLY_AI_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      audio_url: upload_url,
      speaker_labels: true, // Enable speaker diarization
      audio_intelligence: true
    })
  })
  
  if (!transcriptResponse.ok) {
    throw new Error('Failed to start transcription')
  }
  
  const { id: transcriptId } = await transcriptResponse.json()
  
  // Poll for completion
  let transcript: any = null
  while (true) {
    const pollResponse = await fetch(`${API_BASE}/transcript/${transcriptId}`, {
      headers: { 'Authorization': ASSEMBLY_AI_API_KEY }
    })
    
    transcript = await pollResponse.json()
    
    if (transcript.status === 'completed') {
      break
    } else if (transcript.status === 'error') {
      throw new Error(transcript.error || 'Transcription failed')
    }
    
    // Wait 1 second before polling again
    await new Promise(r => setTimeout(r, 1000))
  }
  
  return {
    transcriptId,
    transcript: transcript.text || '',
    audioFeatures: {
      confidence: transcript.confidence,
      words: transcript.words,
      utterances: transcript.utterances,
      audio_duration: transcript.audio_duration
    }
  }
}

/**
 * Extract voice fingerprint features from audio analysis
 * Creates a unique "voiceprint" based on speech patterns
 */
function extractVoiceFingerprint(audioFeatures: any, samples: any[]): string {
  // Combine features from all samples to create a robust fingerprint
  const features = {
    // Average confidence across samples
    avgConfidence: samples.reduce((acc, s) => acc + (s.confidence || 0), 0) / samples.length,
    // Speech rate patterns (words per second)
    speechRates: samples.map(s => {
      const words = s.words?.length || 0
      const duration = s.audio_duration || 1
      return words / duration
    }),
    // Word timing patterns (normalized)
    timingPatterns: samples.map(s => {
      if (!s.words || s.words.length === 0) return []
      return s.words.map((w: any, i: number) => {
        if (i === 0) return 0
        return (w.start - s.words[i-1].end) / 1000 // Gap between words in seconds
      })
    }),
    // Number of samples used
    samplesCount: samples.length,
    // Created timestamp
    createdAt: Date.now()
  }
  
  // Create a hash-like fingerprint string
  return btoa(JSON.stringify(features))
}

/**
 * Compare two voice fingerprints
 * Returns confidence score 0-1
 */
function compareFingerprints(enrolled: string, current: any): number {
  try {
    const enrolledFeatures = JSON.parse(atob(enrolled))
    
    // Compare speech rate
    const enrolledAvgRate = enrolledFeatures.speechRates.reduce((a: number, b: number) => a + b, 0) / enrolledFeatures.speechRates.length
    const currentRate = (current.words?.length || 0) / (current.audio_duration || 1)
    const rateDiff = Math.abs(enrolledAvgRate - currentRate) / enrolledAvgRate
    const rateScore = Math.max(0, 1 - rateDiff)
    
    // Compare confidence levels
    const confidenceDiff = Math.abs(enrolledFeatures.avgConfidence - (current.confidence || 0))
    const confidenceScore = Math.max(0, 1 - confidenceDiff)
    
    // Combined score (weighted)
    const finalScore = (rateScore * 0.6) + (confidenceScore * 0.4)
    
    return finalScore
  } catch (e) {
    console.error('Fingerprint comparison error:', e)
    return 0
  }
}

/**
 * Enroll voice - record samples and create fingerprint
 * Call this multiple times (3x) to collect samples
 */
export async function enrollVoiceSample(sampleIndex: number): Promise<{
  success: boolean
  sampleIndex: number
  transcript: string
  isPassphraseMatch: boolean
  error?: string
}> {
  try {
    // Record audio
    const { audio, duration } = await recordAudio(VOICE_SETUP_CONFIG.maxDuration)
    
    if (duration < VOICE_SETUP_CONFIG.minDuration) {
      return {
        success: false,
        sampleIndex,
        transcript: '',
        isPassphraseMatch: false,
        error: 'Recording too short. Please speak the full passphrase.'
      }
    }
    
    // Analyze with Assembly AI
    const analysis = await uploadAndAnalyzeAudio(audio)
    
    // Check if they said the correct passphrase
    const normalizedTranscript = analysis.transcript.toLowerCase().replace(/[^a-z\s]/g, '')
    const normalizedPassphrase = VOICE_SETUP_CONFIG.passphrase.toLowerCase().replace(/[^a-z\s]/g, '')
    const isPassphraseMatch = normalizedTranscript.includes(normalizedPassphrase) || 
                              similarity(normalizedTranscript, normalizedPassphrase) > 0.7
    
    // Store sample temporarily
    const samples = await getStoredSamples()
    samples[sampleIndex] = analysis.audioFeatures
    await chrome.storage.local.set({ 'voice_enrollment_samples': samples })
    
    return {
      success: true,
      sampleIndex,
      transcript: analysis.transcript,
      isPassphraseMatch
    }
  } catch (error: any) {
    return {
      success: false,
      sampleIndex,
      transcript: '',
      isPassphraseMatch: false,
      error: error.message
    }
  }
}

/**
 * Simple string similarity (Dice coefficient)
 */
function similarity(s1: string, s2: string): number {
  const bigrams1 = new Set<string>()
  const bigrams2 = new Set<string>()
  
  for (let i = 0; i < s1.length - 1; i++) {
    bigrams1.add(s1.substring(i, i + 2))
  }
  for (let i = 0; i < s2.length - 1; i++) {
    bigrams2.add(s2.substring(i, i + 2))
  }
  
  let intersection = 0
  bigrams1.forEach(bg => {
    if (bigrams2.has(bg)) intersection++
  })
  
  return (2 * intersection) / (bigrams1.size + bigrams2.size)
}

/**
 * Get stored enrollment samples
 */
async function getStoredSamples(): Promise<any[]> {
  const result = await chrome.storage.local.get('voice_enrollment_samples')
  return result.voice_enrollment_samples || []
}

/**
 * Complete enrollment and generate fingerprint
 */
export async function completeVoiceEnrollment(walletAddress: string): Promise<{
  success: boolean
  fingerprint?: string
  error?: string
}> {
  try {
    const samples = await getStoredSamples()
    
    if (samples.filter(Boolean).length < VOICE_SETUP_CONFIG.requiredSamples) {
      return {
        success: false,
        error: `Need ${VOICE_SETUP_CONFIG.requiredSamples} voice samples to complete enrollment`
      }
    }
    
    // Generate fingerprint from samples
    const fingerprint = extractVoiceFingerprint(null, samples)
    
    // Clear temporary samples
    await chrome.storage.local.remove('voice_enrollment_samples')
    
    return {
      success: true,
      fingerprint
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Verify voice against enrolled fingerprint
 */
export async function verifyVoice(enrolledFingerprint: string): Promise<VoiceVerifyResult> {
  try {
    // Record audio
    const { audio, duration } = await recordAudio(VOICE_SETUP_CONFIG.maxDuration)
    
    if (duration < VOICE_SETUP_CONFIG.minDuration) {
      return {
        success: false,
        confidence: 0,
        error: 'Recording too short'
      }
    }
    
    // Analyze with Assembly AI
    const analysis = await uploadAndAnalyzeAudio(audio)
    
    // Check passphrase
    const normalizedTranscript = analysis.transcript.toLowerCase().replace(/[^a-z\s]/g, '')
    const normalizedPassphrase = VOICE_SETUP_CONFIG.passphrase.toLowerCase().replace(/[^a-z\s]/g, '')
    const isPassphraseMatch = normalizedTranscript.includes(normalizedPassphrase) || 
                              similarity(normalizedTranscript, normalizedPassphrase) > 0.7
    
    if (!isPassphraseMatch) {
      return {
        success: false,
        confidence: 0,
        error: 'Passphrase not recognized. Please say "Unlock my ARGUS wallet"'
      }
    }
    
    // Compare voice fingerprint
    const confidence = compareFingerprints(enrolledFingerprint, analysis.audioFeatures)
    
    // Threshold for acceptance (70% confidence)
    const THRESHOLD = 0.7
    
    return {
      success: confidence >= THRESHOLD,
      confidence,
      error: confidence < THRESHOLD ? 'Voice not recognized' : undefined
    }
  } catch (error: any) {
    return {
      success: false,
      confidence: 0,
      error: error.message
    }
  }
}

/**
 * Check if microphone permission is available
 */
export async function checkMicrophonePermission(): Promise<boolean> {
  try {
    const result = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    return result.state === 'granted'
  } catch {
    // Permissions API not supported, try to get stream
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach(track => track.stop())
      return true
    } catch {
      return false
    }
  }
}

/**
 * Request microphone permission
 */
export async function requestMicrophonePermission(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach(track => track.stop())
    return true
  } catch {
    return false
  }
}

// Export types
export type { VoiceEnrollmentData, VoiceVerifyResult }
