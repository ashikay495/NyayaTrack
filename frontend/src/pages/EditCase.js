import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../utils/api';
import CaseForm, { caseToForm, ALL_CASE_STATUSES } from '../components/CaseForm';
import './NewCase.css';

export default function EditCase() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [initial, setInitial] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get(`/cases/${id}`)
      .then(res => setInitial(caseToForm(res.data.case)))
      .catch(() => toast.error('Failed to load case'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSubmit = async (form) => {
    setSaving(true);
    try {
      await api.put(`/cases/${id}`, form);
      toast.success('Case updated successfully!');
      navigate(`/cases/${id}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update case');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="spinner" />;
  if (!initial) return <div className="empty-state"><h3>Case not found</h3></div>;

  return (
    <div className="new-case">
      <div className="page-header">
        <h1 className="page-title">Edit Case</h1>
        <button className="btn btn-secondary" onClick={() => navigate(`/cases/${id}`)}>← Back</button>
      </div>
      <CaseForm
        initialValues={initial}
        onSubmit={handleSubmit}
        onCancel={() => navigate(`/cases/${id}`)}
        loading={saving}
        submitLabel="✓ Save Changes"
        statusOptions={ALL_CASE_STATUSES}
      />
    </div>
  );
}
