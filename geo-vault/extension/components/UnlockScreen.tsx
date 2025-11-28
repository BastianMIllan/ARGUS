import React, { useState } from 'react';
import '../style.css';

export default function UnlockScreen({ onUnlock }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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
        // Reload to reinitialize the wallet state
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

  return (
    <div className="unlock-container">
      <div className="unlock-header">
        <div className="logo-icon" style={{ background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15) 0%, rgba(16, 185, 129, 0.05) 100%)', padding: 20, borderRadius: 24 }}>
          <img 
            src={chrome.runtime.getURL("assets/arguslogo.png")} 
            alt="ARGUS-1" 
            style={{ width: 72, height: 72, borderRadius: 16 }}
          />
        </div>
        <h1>ARGUS-1</h1>
        <p>Enter your password to unlock</p>
      </div>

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
      </form>

      <div className="unlock-footer">
        <a href="#" onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('tabs/onboarding/index.html') })}>
          Forgot password? Reset wallet
        </a>
      </div>
    </div>
  );
}
