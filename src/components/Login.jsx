import React, { useState } from 'react';
import { authClient } from '../lib/authClient';
import './Login.css';

function Login({ onLogin, onClose, mandatory }) {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleReferralFocus = () => {
    if (!referralCode) setReferralCode('GF-');
  };

  const handleReferralBlur = () => {
    if (referralCode === 'GF-') setReferralCode('');
  };

  const handleReferralChange = (e) => {
    let val = e.target.value.toUpperCase();
    if (val === '') {
      setReferralCode('');
      return;
    }
    if (!val.startsWith('GF-')) {
       val = 'GF-' + val.replace(/^GF-?/, '');
    }
    const suffix = val.slice(3).replace(/[^A-Z0-9]/g, '');
    if (suffix.length > 6) return; // GF- + 6 chars
    setReferralCode('GF-' + suffix);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      if (isLoginMode) {
        const { error } = await authClient.signIn.email({
          email,
          password,
        });
        if (error) {
          setErrorMsg(error.message || 'Invalid email or password.');
          return;
        }
      } else {
        const { error } = await authClient.signUp.email({
          email,
          password,
          name,
          ...(referralCode ? { pendingReferralCode: referralCode } : {}),
        });
        if (error) {
          setErrorMsg(error.message || 'Failed to create account.');
          return;
        }
      }

      onLogin();
    } catch (err) {
      console.error('Login error:', err);
      setErrorMsg(err?.message || 'Failed to authenticate.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-overlay">
      <div className="login-card">
        {!mandatory && (
          <button className="login-close-btn" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        )}
        <div className="login-header">
          <img src="/gflogo.png" alt="GameFaktory" className="login-logo" style={{ filter: 'invert(1)' }} />
          <h2>{isLoginMode ? 'Welcome to GameFaktory' : 'Create Account'}</h2>
          <p>{isLoginMode ? 'Sign in to manage your profile and games.' : 'Join the GameFaktory community and get 50 Coins free!'}</p>
        </div>
        
        <form className="login-form" onSubmit={handleSubmit}>
          {errorMsg && <div className="login-error">{errorMsg}</div>}
          {!isLoginMode && (
            <>
              <div className="login-input-group">
                <input 
                  type="text" 
                  placeholder="Display Name" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  required 
                />
              </div>
              <div className="login-input-group" style={{ marginBottom: '6px' }}>
                <input 
                  type="text" 
                  placeholder="Referral Code (Optional)" 
                  value={referralCode} 
                  onFocus={handleReferralFocus}
                  onBlur={handleReferralBlur}
                  onChange={handleReferralChange} 
                />
              </div>
              <p style={{ margin: '0 0 12px 6px', fontSize: '12px', color: '#facc15', textAlign: 'left', fontFamily: 'Inter, sans-serif' }}>
                Entering a referral code gives you +25 extra coins!
              </p>
            </>
          )}
          <div className="login-input-group">
            <input 
              type="email" 
              placeholder="Email" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              required 
            />
          </div>
          <div className="login-input-group">
            <input 
              type="password" 
              placeholder="Password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              required 
            />
          </div>
          <button type="submit" className="login-submit-btn" disabled={submitting}>
            {submitting
              ? 'Please wait...'
              : isLoginMode
                ? 'Sign In'
                : 'Sign Up & Get 50 Coins'}
          </button>
        </form>

        <div className="login-footer">
          <p>
            {isLoginMode ? "Don't have an account? " : "Already have an account? "}
            <span className="login-toggle" onClick={() => {
              setIsLoginMode(!isLoginMode);
              setErrorMsg('');
            }}>
              {isLoginMode ? 'Sign up' : 'Sign in'}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

export default Login;
