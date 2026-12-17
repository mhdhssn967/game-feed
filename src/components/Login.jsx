import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, Sparkles, Star, Gamepad2, Coins, ArrowUpRight } from 'lucide-react';
import { authClient } from '../lib/authClient';
import './Login.css';

const HERO_TAGLINES = [
  { text: 'PLAY GAMES', accent: 'cyan' },
  { text: 'CREATE GAMES', accent: 'purple' },
  { text: 'GET REAL REWARDS', accent: 'gold' },
  { text: 'EARN GF COINS', accent: 'gold' },
];

const PARTICLES = [
  { left: '8%',  top: '18%', size: 4, color: '#facc15', delay: '0s',   duration: '6.5s' },
  { left: '18%', top: '72%', size: 3, color: '#38bdf8', delay: '1.2s', duration: '7.5s' },
  { left: '27%', top: '36%', size: 5, color: '#a78bfa', delay: '0.6s', duration: '8s' },
  { left: '38%', top: '85%', size: 3, color: '#facc15', delay: '2.1s', duration: '6.8s' },
  { left: '52%', top: '14%', size: 4, color: '#38bdf8', delay: '0.9s', duration: '7.2s' },
  { left: '64%', top: '78%', size: 5, color: '#c084fc', delay: '1.7s', duration: '8.5s' },
  { left: '76%', top: '26%', size: 4, color: '#facc15', delay: '0.3s', duration: '6.2s' },
  { left: '86%', top: '62%', size: 4, color: '#38bdf8', delay: '2.4s', duration: '7.8s' },
  { left: '92%', top: '38%', size: 3, color: '#a78bfa', delay: '1.5s', duration: '6.9s' },
  { left: '12%', top: '48%', size: 3, color: '#fde047', delay: '2.8s', duration: '9s' },
];

function Login({ onLogin, onClose, mandatory }) {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [taglineIndex, setTaglineIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setTaglineIndex((prev) => (prev + 1) % HERO_TAGLINES.length);
    }, 2400);
    return () => clearInterval(interval);
  }, []);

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
    if (suffix.length > 6) return;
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
      {/* Ambient glows & floating particles */}
      <div className="login-bg-effects" aria-hidden="true">
        <div className="login-orb login-orb-purple" />
        <div className="login-orb login-orb-blue" />

        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="login-particle"
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: p.color,
              boxShadow: `0 0 ${p.size * 3}px ${p.color}`,
              animationDelay: p.delay,
              animationDuration: p.duration,
            }}
          />
        ))}

        <div className="login-float-item float-1">
          <Star size={18} fill="#facc15" color="#facc15" />
        </div>
        <div className="login-float-item float-2">
          <Coins size={20} color="#fbbf24" />
        </div>
        <div className="login-float-item float-3">
          <Gamepad2 size={22} color="#a78bfa" />
        </div>
        <div className="login-float-item float-4">
          <Sparkles size={18} color="#38bdf8" />
        </div>
      </div>

      {!mandatory && (
        <button className="login-close-btn" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      )}

      {/* Full-bleed top hero */}
      <div className="login-hero">
        <img src="/login.webp" alt="GameFaktory" className="login-hero-img" />
        <div className="login-hero-fade" />
      </div>

      {/* Sleek frameless content */}
      <div className="login-content">
        <div className="login-electric-banner" aria-live="polite">
          <div key={taglineIndex} className={`login-electric-text accent-${HERO_TAGLINES[taglineIndex].accent}`}>
            <span className="login-electric-label">{HERO_TAGLINES[taglineIndex].text}</span>
          </div>
          <div className="login-electric-underline" />
        </div>

        <div className="login-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={isLoginMode}
            className={`login-tab ${isLoginMode ? 'active' : ''}`}
            onClick={() => {
              setIsLoginMode(true);
              setErrorMsg('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isLoginMode}
            className={`login-tab ${!isLoginMode ? 'active' : ''}`}
            onClick={() => {
              setIsLoginMode(false);
              setErrorMsg('');
            }}
          >
            Create Account
          </button>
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
              <div className="login-input-group">
                <input
                  type="text"
                  placeholder="Referral Code (Optional)"
                  value={referralCode}
                  onFocus={handleReferralFocus}
                  onBlur={handleReferralBlur}
                  onChange={handleReferralChange}
                />
              </div>
              <p className="login-referral-hint">
                Entering a referral code gives you +25 extra coins!
              </p>
            </>
          )}

          <div className="login-input-group">
            <input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="login-input-group login-password-group">
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="login-eye-btn"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <button type="submit" className="login-submit-btn" disabled={submitting}>
            {submitting
              ? 'Please wait...'
              : isLoginMode
                ? 'Continue'
                : 'Create Account & Claim 50 Coins'}
          </button>
        </form>

        <a
          href="https://info.gamefaktory.com"
          target="_blank"
          rel="noopener noreferrer"
          className="login-info-link"
        >
          <span className="login-info-left">
            <span className="login-info-icon">
              <img src="/pwa-192x192.png" alt="GameFaktory" className="login-info-logo" />
            </span>
            <span className="login-info-text">
              <span className="login-info-title">Explore GameFaktory</span>
              <span className="login-info-url">info.gamefaktory.com</span>
            </span>
          </span>
          <ArrowUpRight size={16} className="login-info-arrow" />
        </a>
      </div>
    </div>
  );
}

export default Login;
