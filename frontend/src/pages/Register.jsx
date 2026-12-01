import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { Shield, ShieldCheck, User, Mail, Building, Phone, Lock, Eye, EyeOff, MailCheck } from 'lucide-react';

const Register = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'Consumer',
    full_name: '',
    organization: '',
    phone_number: '',
  });

  const [showPassword, setShowPassword] = useState(false);
  const [verifyStep, setVerifyStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [registeredUser, setRegisteredUser] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const res = await api.auth.register(formData);
      const created = res.data;
      setRegisteredUser(created);

      if (created.email_verified === false) {
        setVerifyStep(true);
        if (created.otp_sent) {
          setInfo(`A 6-digit verification code was sent to ${formData.email}. Enter it below to activate your email.`);
        } else if (created.otp_delivery_error) {
          setError(
            `Account created, but email OTP failed to send: ${created.otp_delivery_error}. Configure SMTP in backend/.env and click Resend Code.`
          );
        }
      } else {
        navigate('/login', { state: { registered: true, role: formData.role } });
      }
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (Array.isArray(detail)) {
        setError(detail.map((d) => d.msg || JSON.stringify(d)).join(' | '));
      } else {
        setError(detail || err.message || 'Registration failed. Please check inputs.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await api.auth.verifyEmail({
        username_or_email: registeredUser?.email || formData.email,
        otp_code: otpCode.trim(),
      });
      navigate('/login', { state: { registered: true, emailVerified: true, role: formData.role } });
    } catch (err) {
      setError(err.response?.data?.detail || 'Invalid or expired verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await api.auth.resendOtp({
        username_or_email: registeredUser?.email || formData.email,
        purpose: 'register',
      });
      setInfo(res.data.message);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fc] flex flex-col font-sans text-gray-800 select-none">
      {/* Header Bar */}
      <header className="h-16 border-b border-slate-200/80 px-12 flex items-center justify-between bg-white z-20 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
        <div className="flex items-center gap-2">
          <Shield className="text-blue-600 fill-blue-600/10" size={22} />
          <span className="font-extrabold text-base text-blue-600 tracking-wide font-sans">MediClear Supply Chain</span>
        </div>
        <div>
          <Link
            to="/login"
            className="bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold px-5 py-2.5 rounded-lg transition-all shadow-sm shadow-blue-500/10"
          >
            Login
          </Link>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 flex items-center justify-center p-8 md:p-12">
        <div className="w-full max-w-lg p-8 rounded-2xl border border-slate-200/80 bg-white shadow-sm relative z-10">
          <div className="flex flex-col items-center mb-8">
            <div className="p-3 bg-blue-600 rounded-2xl text-white mb-3 shadow-md shadow-blue-500/20">
              {verifyStep ? <MailCheck size={28} /> : <ShieldCheck size={28} />}
            </div>
            <h1 className="text-2xl font-bold text-slate-800 font-sans">
              {verifyStep ? 'Verify Your Email' : 'Create Account'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {verifyStep
                ? `Enter the 6-digit verification code sent to ${formData.email}`
                : 'Join the MediClear Supply Chain Network'}
            </p>
          </div>

          {info && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl text-xs font-medium">
              {info}
            </div>
          )}

          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium">
              {error}
            </div>
          )}

          {!verifyStep ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">Username</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-400">
                      <User size={16} />
                    </span>
                    <input
                      type="text"
                      name="username"
                      required
                      value={formData.username}
                      onChange={handleChange}
                      placeholder="e.g. rahul_mfg"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">Email Address</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-400">
                      <Mail size={16} />
                    </span>
                    <input
                      type="email"
                      name="email"
                      required
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="you@gmail.com"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">Full Name</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-400">
                      <User size={16} />
                    </span>
                    <input
                      type="text"
                      name="full_name"
                      required
                      value={formData.full_name}
                      onChange={handleChange}
                      placeholder="Full Name"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">Network Role</label>
                  <select
                    name="role"
                    value={formData.role}
                    onChange={handleChange}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="Consumer">Consumer (General Public)</option>
                    <option value="Manufacturer">Manufacturer</option>
                    <option value="Distributor">Distributor</option>
                    <option value="Pharmacy">Pharmacy</option>
                    <option value="Regulatory Authority">Regulatory Authority</option>
                  </select>
                </div>
              </div>

              {formData.role !== 'Consumer' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                      Organization / Firm
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-3 text-slate-400">
                        <Building size={16} />
                      </span>
                      <input
                        type="text"
                        name="organization"
                        required
                        value={formData.organization}
                        onChange={handleChange}
                        placeholder="e.g. Apex Pharma Inc"
                        className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">Phone Number</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-3 text-slate-400">
                        <Phone size={16} />
                      </span>
                      <input
                        type="text"
                        name="phone_number"
                        value={formData.phone_number}
                        onChange={handleChange}
                        placeholder="e.g. +919876543210"
                        className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">Secret Password</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-3 text-slate-400">
                    <Lock size={16} />
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    required
                    minLength={6}
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {formData.role !== 'Consumer' && formData.role !== 'Regulatory Authority' && (
                <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-lg leading-relaxed shadow-sm">
                  Note: As a B2B partner ({formData.role}), your profile also requires approval by the Regulatory Authority before logistics nodes are accessible.
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 uppercase tracking-wider disabled:opacity-50 shadow-md shadow-blue-500/10 mt-2 cursor-pointer"
              >
                {loading ? 'Creating Profile & Sending OTP...' : 'Complete Registration'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyEmail} className="space-y-5">
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                  6-Digit Email Verification Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full py-3 px-4 text-center text-2xl font-mono font-bold tracking-[0.5em] bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all uppercase tracking-wider disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Verifying...' : 'Verify Email & Continue'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleResend}
                className="w-full py-2 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Resend Verification Code
              </button>
            </form>
          )}

          <div className="mt-6 text-center">
            <p className="text-xs text-slate-500">
              Already registered?{' '}
              <Link to="/login" className="text-blue-600 hover:text-blue-800 font-bold hover:underline">
                Sign In
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
