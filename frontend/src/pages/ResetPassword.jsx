import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../services/api';
import { ShieldCheck, User, Mail, Lock } from 'lucide-react';

const ResetPassword = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    new_password: '',
  });
  
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await api.auth.resetPassword(formData);
      setSuccess('Password updated successfully! Redirecting to login...');
      setTimeout(() => {
        navigate('/login');
      }, 2500);
    } catch (err) {
      setError(err.response?.data?.detail || 'Reset failed. Verify username and email match.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fc] flex flex-col font-sans text-slate-800 select-none">
      {/* Header Bar */}
      <header className="h-16 border-b border-slate-200/80 px-6 md:px-12 flex items-center justify-between bg-white z-20 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-blue-600" size={22} />
          <span className="font-extrabold text-base text-blue-600 tracking-wide font-sans">MediClear Enterprise</span>
        </div>
        <Link
          to="/login"
          className="bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold px-5 py-2.5 rounded-lg transition-all shadow-sm shadow-blue-500/10"
        >
          Sign In
        </Link>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md p-8 rounded-2xl bg-white border border-slate-200/80 shadow-sm relative z-10">
          <div className="flex flex-col items-center mb-8">
            <div className="p-3 bg-blue-600 rounded-2xl text-white mb-3 shadow-md shadow-blue-500/20">
              <ShieldCheck size={28} />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 font-sans">Reset Password</h1>
            <p className="text-sm text-slate-500 mt-1">Configure fresh credentials for your node</p>
          </div>

          {success && (
            <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold">
              {success}
            </div>
          )}

          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Username</label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-400"><User size={16} /></span>
                <input
                  type="text"
                  name="username"
                  required
                  value={formData.username}
                  onChange={handleChange}
                  placeholder="e.g. manufacturer_node"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Registered Email</label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-400"><Mail size={16} /></span>
                <input
                  type="email"
                  name="email"
                  required
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="e.g. mfg@pharma-corp.com"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">New Password</label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-400"><Lock size={16} /></span>
                <input
                  type="password"
                  name="new_password"
                  required
                  value={formData.new_password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold rounded-xl transition-all uppercase tracking-wider shadow-sm shadow-blue-500/10 disabled:opacity-50"
            >
              {loading ? 'Processing Reset...' : 'Update Password'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <Link to="/login" className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline">Return to Sign In</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
