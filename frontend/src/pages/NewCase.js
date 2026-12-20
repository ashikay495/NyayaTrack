import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../utils/api';
import CaseForm from '../components/CaseForm';
import './NewCase.css';

export default function NewCase() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (form) => {
    setLoading(true);
    try {
      const res = await api.post('/cases', form);
      toast.success('Case added successfully!');
      navigate(`/cases/${res.data.case._id}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create case');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="new-case">
      <div className="page-header">
        <h1 className="page-title">New Case</h1>
        <button className="btn btn-secondary" onClick={() => navigate('/cases')}>← Back</button>
      </div>
      <CaseForm onSubmit={handleSubmit} onCancel={() => navigate('/cases')} loading={loading} />
    </div>
  );
}
