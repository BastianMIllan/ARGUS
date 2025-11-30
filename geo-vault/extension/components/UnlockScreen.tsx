import React, { useState, useEffect } from 'react';
import Globe from './Globe';
import '../style.css';
import { checkVoiceEnabled, getVoiceFingerprint } from '../utils/api';
import { verifyVoice, checkMicrophonePermission, requestMicrophonePermission, VOICE_SETUP_CONFIG } from '../utils/voice-auth';

export default function UnlockScreen({ onUnlock }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [voiceUnlockMode, setVoiceUnlockMode] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [walletAddress, setWalletAddress] = useState('');

  // Check if voice unlock is enabled for this wallet
  useEffect(() => {
    const checkVoice = async () => {
      try {
        // Get wallet address from storage
        const stored = await chrome.storage.local.get(['wallets']);
        if (stored.wallets && stored.wallets.length > 0) {
          const addr = stored.wallets[0].publicKey;
          setWalletAddress(addr);
          
          const result = await checkVoiceEnabled(addr);
          setVoiceEnabled(result.enabled);
        }
      } catch (e) {
        console.log('Voice check failed:', e);
      }
    };
    checkVoice();
  }, []);

  const handleUnlock = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'UNLOCK_WALLET',
        password
      });

      if (response.success) {
        window.location.reload();
      } else {
        setError('Invalid password');
      }
    } catch (err) {
      setError('Failed to unlock wallet');
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceUnlock = async () => {
    setError('');
    setVoiceStatus('');
    
    // Check microphone permission
    const hasMic = await checkMicrophonePermission();
    if (!hasMic) {
      const granted = await requestMicrophonePermission();
      if (!granted) {
        setError('Microphone access required for voice unlock');
        return;
      }
    }
    
    setIsRecording(true);
    setVoiceStatus(`Say "${VOICE_SETUP_CONFIG.passphrase}"`);
    
    try {
      // Get stored fingerprint from server
      const fpResult = await getVoiceFingerprint(walletAddress);
      if (!fpResult.fingerprint) {
        setError('Voice data not found. Please use password.');
        setIsRecording(false);
        return;
      }
      
      // Verify voice
      const result = await verifyVoice(fpResult.fingerprint);
      
      if (result.success) {
        setVoiceStatus('Voice verified! Unlocking...');
        // Send unlock message with voice auth flag
        const response = await chrome.runtime.sendMessage({
          type: 'UNLOCK_WALLET_VOICE',
          walletAddress
        });
        
        if (response.success) {
          window.location.reload();
        } else {
          setError('Unlock failed');
        }
      } else {
        setError(result.error || 'Voice not recognized');
      }
    } catch (err: any) {
      setError(err.message || 'Voice verification failed');
    } finally {
      setIsRecording(false);
      setVoiceStatus('');
    }
  };

  return (
    <div className="unlock-container">
      {/* Top Header */}
      <div className="unlock-top-header">
        <span>ARGUS PROTOCOL</span>
      </div>

      {/* Globe Background */}
      <div className="unlock-globe-bg">
        <Globe className="unlock-globe" />
      </div>

      <div className="unlock-header">
        {/* Orbiting Logo */}
        <div className="unlock-logo">
          <img 
            src={chrome.runtime.getURL("assets/arguslogo.png")} 
            alt="ARGUS" 
            className="unlock-logo-img"
          />
          <div className="unlock-orbit-ring unlock-orbit-ring-inner"></div>
          <div className="unlock-orbit-ring unlock-orbit-ring-outer"></div>
          <div className="unlock-orbit unlock-orbit-inner">
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </div>
          <div className="unlock-orbit unlock-orbit-outer">
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            <svg className="unlock-orbit-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </div>
        </div>
        <p className="unlock-subtitle">
          {voiceUnlockMode ? 'Speak to unlock your wallet' : 'Enter your password to unlock'}
        </p>
      </div>

      {!voiceUnlockMode ? (
        <form onSubmit={handleUnlock} className="unlock-form">
          <div className="input-group">
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              disabled={loading}
            />
          </div>

          {error && <div className="error-message">{error}</div>}

          <button
            type="submit"
            className="btn-primary"
            disabled={loading || !password}
          >
            {loading ? 'Unlocking...' : 'Unlock'}
          </button>
          
          {voiceEnabled && (
            <button
              type="button"
              className="btn-secondary voice-unlock-btn"
              onClick={() => setVoiceUnlockMode(true)}
              style={{
                marginTop: 12,
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                padding: '12px 20px',
                borderRadius: 12,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                width: '100%',
                fontSize: 14
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                <line x1="12" y1="19" x2="12" y2="23"/>
                <line x1="8" y1="23" x2="16" y2="23"/>
              </svg>
              Unlock with Voice
            </button>
          )}
        </form>
      ) : (
        <div className="unlock-form" style={{ textAlign: 'center' }}>
          {/* Waveform Visualizer - shows when recording */}
          {isRecording && (
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              gap: 4,
              height: 80,
              marginBottom: 24,
              padding: '0 20px'
            }}>
              {[0.4, 0.6, 0.8, 0.5, 0.9, 0.7, 0.5, 0.8, 0.6, 0.7, 0.5, 0.6, 0.8, 0.4, 0.7].map((h, i) => (
                <div
                  key={i}
                  style={{
                    width: 4,
                    borderRadius: 2,
                    background: 'linear-gradient(to top, #22c55e, #4ade80)',
                    height: '60%',
                    minHeight: 12,
                    animation: `waveform ${0.3 + (i % 5) * 0.08}s ease-in-out infinite alternate`,
                    animationDelay: `${i * 0.04}s`
                  }}
                />
              ))}
            </div>
          )}

          {/* Voice unlock UI - mic button when not recording */}
          {!isRecording && (
            <div style={{
              width: 120,
              height: 120,
              margin: '0 auto 24px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.05)',
              border: '2px solid rgba(255,255,255,0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.3s ease'
            }}
            onClick={handleVoiceUnlock}
            >
              <svg 
                width="48" 
                height="48" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="rgba(255,255,255,0.5)" 
                strokeWidth="2"
              >
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                <line x1="12" y1="19" x2="12" y2="23"/>
                <line x1="8" y1="23" x2="16" y2="23"/>
              </svg>
            </div>
          )}
          
          {voiceStatus && (
            <p style={{ 
              color: '#22c55e', 
              fontSize: 14, 
              marginBottom: 16,
              animation: 'fadeIn 0.3s ease'
            }}>
              {voiceStatus}
            </p>
          )}
          
          {!isRecording && !voiceStatus && (
            <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, marginBottom: 16 }}>
              Tap the microphone and say<br/>
              <strong style={{ color: '#fff' }}>"{VOICE_SETUP_CONFIG.passphrase}"</strong>
            </p>
          )}

          {error && <div className="error-message">{error}</div>}
          
          <button
            type="button"
            onClick={() => { setVoiceUnlockMode(false); setError(''); }}
            style={{
              marginTop: 16,
              background: 'transparent',
              border: 'none',
              color: 'rgba(255,255,255,0.5)',
              cursor: 'pointer',
              fontSize: 14
            }}
          >
            Use password instead
          </button>
        </div>
      )}

      <div className="unlock-footer">
        <a href="#" onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('tabs/onboarding/index.html') })}>
          Forgot password? Reset wallet
        </a>
      </div>
      
      <style>{`
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.05); opacity: 0.8; }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes waveform {
          0% { transform: scaleY(0.3); opacity: 0.5; }
          100% { transform: scaleY(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
