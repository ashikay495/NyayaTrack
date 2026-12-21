import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Cases from './pages/Cases';
import CaseDetail from './pages/CaseDetail';
import NewCase from './pages/NewCase';
import EditCase from './pages/EditCase';
import Calendar from './pages/Calendar';
import Profile from './pages/Profile';
import AcceptInvite from './pages/AcceptInvite';

// Logged-out visitors are sent to /login and returned to the page they wanted afterwards
// (this is what makes an emailed /accept-invite/... link work for someone who still has to log in).
const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="spinner" style={{ marginTop: 100 }} />;
  return user ? children : <Navigate to="/login" replace state={{ from: { pathname: location.pathname } }} />;
};

// Only these roles may open create/edit screens (the API enforces it too).
const RoleRoute = ({ roles, children }) => {
  const { user } = useAuth();
  return roles.includes(user?.role) ? children : <Navigate to="/cases" />;
};

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="spinner" style={{ marginTop: 100 }} />;
  return user ? <Navigate to={location.state?.from?.pathname || '/dashboard'} replace /> : children;
};

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
          <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
            <Route index element={<Navigate to="/dashboard" />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="cases" element={<Cases />} />
            <Route path="cases/new" element={<RoleRoute roles={['lawyer', 'admin']}><NewCase /></RoleRoute>} />
            <Route path="cases/:id/edit" element={<RoleRoute roles={['lawyer', 'admin']}><EditCase /></RoleRoute>} />
            <Route path="cases/:id" element={<CaseDetail />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="profile" element={<Profile />} />
            <Route path="accept-invite/:token" element={<AcceptInvite />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <ToastContainer position="top-right" autoClose={3000} />
    </AuthProvider>
  );
}

export default App;
