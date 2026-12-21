import React, { useRef, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../utils/api';

// Lawyer/admin control on the case page: create the single-use invite link for the client, or remove
// the client's access. The link is only ever shown right after it is created (the server keeps a hash).
export default function ClientAccess({ caseId, linked, onCaseChange }) {
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const url = invite ? `${window.location.origin}${invite.path}` : '';

  const createInvite = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/cases/${caseId}/invite`);
      setInvite(res.data.invite);
      toast.success('Invite link created');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create invite');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Invite link copied');
    } catch {
      inputRef.current?.select();
      toast.info('Press Ctrl/Cmd + C to copy the selected link');
    }
  };

  const removeAccess = async () => {
    if (!window.confirm("Remove this client's access to the case?")) return;
    setBusy(true);
    try {
      const res = await api.delete(`/cases/${caseId}/client-link`);
      setInvite(null);
      onCaseChange(res.data.case);
      toast.success('Client access removed');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove access');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card client-access">
      <h3 className="section-title-sm">🔐 Client Access</h3>
      <p className="muted-text">
        {linked
          ? 'A client account is linked to this case. They can view it read-only, including only the notes you mark as shared.'
          : 'No client account is linked yet. Create an invite link and send it to your client privately. It works once and expires in 7 days.'}
      </p>
      <div className="client-access-actions">
        <button className="btn btn-primary btn-sm" onClick={createInvite} disabled={busy}>
          {invite ? 'Create a new link' : linked ? 'Invite a different client' : 'Create invite link'}
        </button>
        {linked && <button className="btn btn-danger btn-sm" onClick={removeAccess} disabled={busy}>Remove client access</button>}
      </div>
      {invite && (
        <div className="invite-box">
          <label htmlFor="invite-url">Invite link (shown only now; creating a new link cancels this one)</label>
          <div className="invite-row">
            <input id="invite-url" ref={inputRef} className="form-control" readOnly value={url} onFocus={(e) => e.target.select()} />
            <button className="btn btn-secondary btn-sm" onClick={copy}>Copy</button>
          </div>
          <small className="field-hint">Expires {new Date(invite.expiresAt).toLocaleString('en-IN')}</small>
        </div>
      )}
    </div>
  );
}
