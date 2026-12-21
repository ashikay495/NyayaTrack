import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';

// Opened from the invite link a lawyer sends to their client: /accept-invite/<token>.
// Accepting links the case to THIS logged-in client account (the e-mail address is never used).
export default function AcceptInvite() {
  const { token } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    setBusy(true);
    try {
      const res = await api.post('/invites/accept', { token });
      toast.success('You now have access to this case');
      navigate(`/cases/${res.data.case._id}`, { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not accept this invite');
    } finally {
      setBusy(false);
    }
  };

  if (user?.role !== 'client') {
    return (
      <div className="empty-state">
        <h3>Client invites can only be accepted by a client account</h3>
        <p>You are signed in as a {user?.role}. Ask your client to open this link while signed in to their own client account.</p>
      </div>
    );
  }

  return (
    <div className="empty-state">
      <div className="icon">🤝</div>
      <h3>You have been invited to view a case</h3>
      <p>Accepting links the case to your account ({user.email}). You will have read-only access.</p>
      <br />
      <button className="btn btn-primary" onClick={accept} disabled={busy}>
        {busy ? 'Accepting…' : 'Accept invitation'}
      </button>
    </div>
  );
}
