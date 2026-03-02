import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useAppContext } from './context/AppContext';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';

import './App.css';

import CreateOrg from './components/CreateOrg';

// Protected Route Component
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const AuthRoute = ({ children }: { children: React.ReactNode }) => {
  const { session } = useAuth();
  if (session) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

// Gatekeeper for orgs
const OrgGate = ({ children }: { children: React.ReactNode }) => {
  const { isLoadingData, memberships } = useAppContext();

  if (isLoadingData) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-full border-4 border-slate-700 border-t-indigo-500 animate-spin"></div>
          <div className="text-slate-400 font-medium animate-pulse">Loading workspace...</div>
        </div>
      </div>
    );
  }

  // If no orgs, show org creation/invitation view
  if (memberships.length === 0) {
    return <CreateOrg />;
  }

  return <>{children}</>;
};


function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthRoute><Auth /></AuthRoute>} />

      {/* Protected Routes */}
      <Route path="/dashboard" element={
        <ProtectedRoute>
          <OrgGate>
            <Dashboard />
          </OrgGate>
        </ProtectedRoute>
      } />

      {/* Catch-all redirect */}
      <Route path="*" element={<Navigate to={useAuth().session ? "/dashboard" : "/login"} replace />} />
    </Routes>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <BrowserRouter>
          <div className="bg-mesh-container">
            <div className="bg-mesh-blob-1"></div>
            <div className="bg-mesh-blob-2"></div>
            <div className="bg-mesh-blob-3"></div>
          </div>
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
