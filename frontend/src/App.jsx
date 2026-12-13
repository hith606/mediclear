import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

// Layout & Protected Rules
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';

// Route-level code splitting for faster navigation & smaller initial bundle
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const BatchRegistration = lazy(() => import('./pages/BatchRegistration'));
const BatchDetails = lazy(() => import('./pages/BatchDetails'));
const SupplyChainTracking = lazy(() => import('./pages/SupplyChainTracking'));
const ImageAuthentication = lazy(() => import('./pages/ImageAuthentication'));
const ConsumerPortal = lazy(() => import('./pages/ConsumerPortal'));
const RegulatoryDashboard = lazy(() => import('./pages/RegulatoryDashboard'));
const AICounterfeitDetection = lazy(() => import('./pages/AICounterfeitDetection'));

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[50vh]">
    <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
  </div>
);

function App() {
  return (
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
        {/* Public Unauthenticated Identity Paths */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        
        {/* Public Unauthenticated Consumer Scan Lookup */}
        <Route path="/verify" element={<ConsumerPortal />} />

        {/* Protected Dashboard Channels */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Layout>
                <Dashboard />
              </Layout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/batches"
          element={
            <ProtectedRoute allowedRoles={['Manufacturer']}>
              <Layout>
                <BatchRegistration />
              </Layout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/batches/:batchNum"
          element={
            <ProtectedRoute allowedRoles={['Manufacturer']}>
              <Layout>
                <BatchDetails />
              </Layout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/logistics"
          element={
            <ProtectedRoute allowedRoles={['Manufacturer', 'Distributor', 'Pharmacy']}>
              <Layout>
                <SupplyChainTracking />
              </Layout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/image-verification"
          element={
            <ProtectedRoute allowedRoles={['Pharmacy', 'Regulatory Authority']}>
              <Layout>
                <ImageAuthentication />
              </Layout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/regulatory"
          element={
            <ProtectedRoute allowedRoles={['Regulatory Authority']}>
              <Layout>
                <RegulatoryDashboard />
              </Layout>
            </ProtectedRoute>
          }
        />

        <Route
          path="/ai-anomalies"
          element={
            <ProtectedRoute allowedRoles={['Regulatory Authority']}>
              <Layout>
                <AICounterfeitDetection />
              </Layout>
            </ProtectedRoute>
          }
        />

        {/* Catch-all redirects */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      </Suspense>
    </Router>
  );
}

export default App;
