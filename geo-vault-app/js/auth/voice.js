/**
 * GeoVault Mobile - Voice Authentication
 * Voice biometrics enrollment and verification using MediaRecorder API
 * Works on iOS Safari 14.5+ and modern mobile browsers
 */

const VoiceAuth = {
    // Configuration matching the extension
    SAMPLE_DURATION: 3000,    // 3 seconds per sample
    REQUIRED_SAMPLES: 3,      // 3 samples for enrollment
    SAMPLE_RATE: 16000,       // 16kHz sample rate
    
    mediaRecorder: null,
    audioChunks: [],
    isRecording: false,
    
    /**
     * Check if voice recording is supported on this browser
     */
    isSupported() {
        return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    },
    
    /**
     * Check microphone permission status
     */
    async checkPermission() {
        try {
            const result = await navigator.permissions.query({ name: 'microphone' });
            return result.state; // 'granted', 'denied', or 'prompt'
        } catch (e) {
            // Safari doesn't support permissions API for microphone
            return 'prompt';
        }
    },
    
    /**
     * Request microphone permission
     */
    async requestPermission() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });
            // Stop all tracks immediately - we just wanted permission
            stream.getTracks().forEach(track => track.stop());
            return true;
        } catch (error) {
            console.error('[Voice] Permission denied:', error);
            return false;
        }
    },
    
    /**
     * Start recording a voice sample
     * @returns {Promise<Blob>} Audio blob when recording completes
     */
    async startRecording() {
        if (this.isRecording) {
            throw new Error('Already recording');
        }
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                    sampleRate: this.SAMPLE_RATE
                }
            });
            
            this.audioChunks = [];
            this.isRecording = true;
            
            // Use best available format
            const mimeType = this.getSupportedMimeType();
            this.mediaRecorder = new MediaRecorder(stream, { mimeType });
            
            return new Promise((resolve, reject) => {
                this.mediaRecorder.ondataavailable = (event) => {
                    if (event.data.size > 0) {
                        this.audioChunks.push(event.data);
                    }
                };
                
                this.mediaRecorder.onstop = () => {
                    const audioBlob = new Blob(this.audioChunks, { type: mimeType });
                    stream.getTracks().forEach(track => track.stop());
                    this.isRecording = false;
                    resolve(audioBlob);
                };
                
                this.mediaRecorder.onerror = (error) => {
                    stream.getTracks().forEach(track => track.stop());
                    this.isRecording = false;
                    reject(error);
                };
                
                this.mediaRecorder.start();
                
                // Auto-stop after SAMPLE_DURATION
                setTimeout(() => {
                    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
                        this.mediaRecorder.stop();
                    }
                }, this.SAMPLE_DURATION);
            });
            
        } catch (error) {
            this.isRecording = false;
            throw error;
        }
    },
    
    /**
     * Stop recording early
     */
    stopRecording() {
        if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
            this.mediaRecorder.stop();
        }
    },
    
    /**
     * Get supported MIME type for recording
     */
    getSupportedMimeType() {
        const types = [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/mp4',
            'audio/ogg;codecs=opus',
            'audio/wav'
        ];
        
        for (const type of types) {
            if (MediaRecorder.isTypeSupported(type)) {
                return type;
            }
        }
        
        return 'audio/webm'; // Fallback
    },
    
    /**
     * Convert audio blob to base64
     */
    async blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                // Remove data URL prefix to get just the base64
                const base64 = reader.result.split(',')[1];
                resolve(base64);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    },
    
    /**
     * Start voice enrollment process
     * @param {string} publicKey - Wallet public key
     * @returns {Promise<{sessionId: string}>}
     */
    async startEnrollment(publicKey) {
        const response = await fetch(`${API_URL}/voice/start-enrollment`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletPublicKey: publicKey })
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Failed to start enrollment');
        }
        
        return data;
    },
    
    /**
     * Submit a voice sample for enrollment
     * @param {string} publicKey - Wallet public key
     * @param {Blob} audioBlob - Recorded audio
     * @param {number} sampleIndex - Sample number (0, 1, or 2)
     */
    async submitEnrollmentSample(publicKey, audioBlob, sampleIndex) {
        const audioBase64 = await this.blobToBase64(audioBlob);
        
        const response = await fetch(`${API_URL}/voice/enroll-sample`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                walletPublicKey: publicKey,
                audioData: audioBase64,
                sampleIndex: sampleIndex
            })
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Failed to submit sample');
        }
        
        return data;
    },
    
    /**
     * Complete enrollment after all samples submitted
     * @param {string} publicKey - Wallet public key
     */
    async completeEnrollment(publicKey) {
        const response = await fetch(`${API_URL}/voice/complete-enrollment`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletPublicKey: publicKey })
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Failed to complete enrollment');
        }
        
        return data;
    },
    
    /**
     * Verify voice for transaction approval
     * @param {string} publicKey - Wallet public key
     * @param {Blob} audioBlob - Recorded audio
     * @returns {Promise<{verified: boolean, confidence: number}>}
     */
    async verify(publicKey, audioBlob) {
        const audioBase64 = await this.blobToBase64(audioBlob);
        
        const response = await fetch(`${API_URL}/voice/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                walletPublicKey: publicKey,
                audioData: audioBase64
            })
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Verification failed');
        }
        
        return data;
    },
    
    /**
     * Check if voice is enrolled for a wallet
     * @param {string} publicKey - Wallet public key
     */
    async isEnrolled(publicKey) {
        try {
            const response = await fetch(`${API_URL}/voice/status/${publicKey}`);
            const data = await response.json();
            return data.enrolled === true;
        } catch (e) {
            return false;
        }
    },
    
    /**
     * Disable voice authentication
     * @param {string} publicKey - Wallet public key
     */
    async disable(publicKey) {
        const response = await fetch(`${API_URL}/voice/disable`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletPublicKey: publicKey })
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Failed to disable voice auth');
        }
        
        return data;
    }
};

// API URL (same as main API)
const API_URL = 'https://argus-api-gpcu.onrender.com';

// Alias for consistent naming
VoiceAuth.checkMicPermission = VoiceAuth.requestPermission;

// Export for use
if (typeof window !== 'undefined') {
    window.VoiceAuth = VoiceAuth;
}
