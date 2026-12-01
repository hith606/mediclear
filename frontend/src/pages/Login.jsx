import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { api } from '../services/api';
import {
  ShieldCheck,
  User,
  Lock,
  Eye,
  EyeOff,
  Microscope,
  Shield,
  Key,
  ArrowRight,
  HelpCircle,
  MailCheck,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [formData, setFormData] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  // OTP Step state
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpMeta, setOtpMeta] = useState({
    username: '',
    email_masked: '',
    purpose: 'login',
    expires_in_minutes: 10,
  });
  const [resendCooldown, setResendCooldown] = useState(0);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (location.state?.registered) {
      const role = location.state.role;
      if (location.state.emailVerified) {
        setSuccess('Email verified and registration complete! Please sign in.');
      } else if (role === 'Consumer' || role === 'Regulatory Authority') {
        setSuccess('Registration successful! Please log in.');
      } else {
        setSuccess(
          `Registration submitted! Your profile as a ${role} is pending approval from the Regulatory Authority.`
        );
      }
    }
  }, [location]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const completeSession = async (token) => {
    localStorage.setItem('token', token);
    const profileResponse = await api.auth.getMe();
    localStorage.setItem('user', JSON.stringify(profileResponse.data));
    navigate('/dashboard');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const response = await api.auth.login(formData);
      const data = response.data;

      if (data.requires_otp) {
        setOtpStep(true);
        setOtpMeta({
          username: data.username || formData.username,
          email_masked: data.email_masked || 'your registered email',
          purpose: data.otp_purpose || 'login',
          expires_in_minutes: data.expires_in_minutes || 10,
        });
        setSuccess(data.message || `6-digit authentication code sent to ${data.email_masked}.`);
        setResendCooldown(25);
      } else if (data.access_token) {
        await completeSession(data.access_token);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Incorrect username or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const response = await api.auth.verifyLoginOtp({
        username_or_email: otpMeta.username || formData.username,
        otp_code: otpCode.trim(),
      });
      await completeSession(response.data.access_token);
    } catch (err) {
      setError(err.response?.data?.detail || 'Invalid or expired authentication code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const res = await api.auth.resendOtp({
        username_or_email: otpMeta.username || formData.username,
        purpose: otpMeta.purpose,
      });
      setSuccess(res.data.message);
      setResendCooldown(25);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not resend authentication code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans text-gray-800 relative select-none">
      {/* Header Bar */}
      <header className="h-16 border-b border-gray-200 px-6 flex items-center justify-between bg-white z-20">
        <div className="flex items-center gap-2">
          <Shield className="text-blue-600 fill-blue-600/10" size={22} />
          <span className="font-bold text-lg text-blue-900 tracking-tight">MediClear Enterprise</span>
        </div>
        <div className="flex items-center gap-4 text-gray-500">
          <Link to="/verify" className="text-xs font-semibold text-blue-600 hover:underline">
            Public Consumer Portal
          </Link>
          <button type="button" className="hover:text-blue-600 transition-colors">
            <HelpCircle size={18} />
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* Left Panel */}
        <div className="w-full md:w-1/2 bg-[#f0f3ff] p-8 md:p-16 flex flex-col justify-between items-center text-center">
          <div className="hidden md:block" />

          <div className="max-w-md space-y-6 my-auto flex flex-col items-center">
            <div className="p-5 bg-blue-100 rounded-2xl text-blue-600 flex items-center justify-center w-20 h-20 shadow-sm border border-blue-200/50">
              <Microscope size={40} />
            </div>

            <h1 className="text-3xl md:text-4xl font-extrabold text-blue-950 tracking-tight leading-tight whitespace-pre-line">
              {'MediClear:\nReal-Time Portal'}
            </h1>

            <p className="text-sm md:text-base text-gray-600 leading-relaxed font-normal">
              Pharmaceutical supply chain integrity platform with email OTP two-factor authentication, live WebSocket telemetry, and real-data AI counterfeit detection.
            </p>
          </div>

          <div className="flex items-center justify-center gap-6 mt-8">
            <div className="flex flex-col items-center gap-1.5">
              <div className="p-2 bg-white rounded-lg border border-gray-200 text-green-500 shadow-sm">
                <ShieldCheck size={18} />
              </div>
              <span className="text-[9px] font-bold text-gray-500 tracking-wider uppercase">EMAIL 2FA</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <div className="p-2 bg-white rounded-lg border border-gray-200 text-blue-500 shadow-sm">
                <Shield size={18} />
              </div>
              <span className="text-[9px] font-bold text-gray-500 tracking-wider uppercase">REAL-TIME WS</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <div className="p-2 bg-white rounded-lg border border-gray-200 text-blue-600 shadow-sm">
                <Lock size={18} />
              </div>
              <span className="text-[9px] font-bold text-gray-500 tracking-wider uppercase">E2E ENCRYPTED</span>
            </div>
          </div>
        </div>

        {/* Right Panel */}
        <div className="w-full md:w-1/2 bg-white flex items-center justify-center p-8 md:p-16">
          <div className="w-full max-w-md border border-gray-200 rounded-2xl p-8 bg-white shadow-sm hover:shadow-md transition-all duration-200">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-gray-900 tracking-tight">
                {otpStep ? 'Email Verification Code' : 'Secure Access'}
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                {otpStep
                  ? `Enter the 6-digit authentication code sent to ${otpMeta.email_masked}.`
                  : 'Authenticate with your credentials to receive a verification code.'}
              </p>
            </div>

            {success && (
              <div className="mb-6 p-4 bg-green-50 border border-green-200 text-green-700 rounded-xl text-xs font-medium leading-relaxed">
                {success}
              </div>
            )}

            {error && (
              <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium leading-relaxed">
                {error}
              </div>
            )}

            {!otpStep ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide">
                    Username or Email
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-3.5 text-gray-400">
                      <User size={16} />
                    </span>
                    <input
                      type="text"
                      name="username"
                      required
                      value={formData.username}
                      onChange={handleChange}
                      placeholder="Enter username or email"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide">
                      Authentication Key
                    </label>
                    <Link to="/reset-password" className="text-xs font-semibold text-blue-600 hover:text-blue-800">
                      Forgot Key?
                    </Link>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-3.5 text-gray-400">
                      <Key size={16} />
                    </span>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      required
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Sending Authentication Code...' : 'Sign In & Send Auth Code'}
                  <ArrowRight size={14} />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-5">
                <div className="p-3.5 bg-blue-50 border border-blue-100 rounded-xl flex items-center gap-3 text-xs text-blue-800">
                  <MailCheck size={20} className="text-blue-600 flex-shrink-0" />
                  <span>
                    Code expires in <strong>{otpMeta.expires_in_minutes} minutes</strong>. Check your inbox (and spam folder).
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-600 uppercase tracking-wide">
                    6-Digit Authentication Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    pattern="\d{6}"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full py-3 px-4 text-center text-2xl font-mono font-bold tracking-[0.5em] bg-white border border-gray-300 rounded-lg text-gray-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'Verifying Code...' : 'Verify & Enter Portal'}
                  <ArrowRight size={14} />
                </button>

                <div className="flex items-center justify-between text-xs pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep(false);
                      setOtpCode('');
                      setError('');
                      setSuccess('');
                    }}
                    className="text-gray-500 hover:text-gray-800 flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft size={13} />
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={handleResendOtp}
                    className="text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 pt-4 border-t border-gray-100 text-center">
              <p className="text-xs text-gray-500 font-medium">
                First time in the supply chain network?{' '}
                <Link to="/register" className="text-blue-600 hover:text-blue-800 font-bold hover:underline">
                  Create an Account
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Bar */}
      <footer className="h-14 border-t border-gray-200 px-6 flex flex-col md:flex-row items-center justify-between bg-white text-gray-500 text-[10px] md:text-xs z-20 py-4 gap-2">
        <div>© 2026 MediClear Systems. All rights reserved. Clinical Data Integrity Verified.</div>
        <div className="flex items-center gap-4">
          <Link to="/verify" className="hover:text-blue-600 transition-colors">
            Consumer Verification
          </Link>
        </div>
      </footer>
    </div>
  );
};

export default Login;
