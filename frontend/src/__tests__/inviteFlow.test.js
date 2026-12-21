import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// api.js imports axios (an ES module Jest cannot load), so the whole module is replaced.
jest.mock('../utils/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() } }));
jest.mock('react-toastify', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

let mockAuth;
jest.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));

const api = require('../utils/api').default;
const { toast } = require('react-toastify');
const AcceptInvite = require('../pages/AcceptInvite').default;
const ClientAccess = require('../components/ClientAccess').default;
const Register = require('../pages/Register').default;
const CaseDetail = require('../pages/CaseDetail').default;

const TOKEN = 'A'.repeat(43);

beforeEach(() => { jest.clearAllMocks(); });

describe('AcceptInvite', () => {
  const renderPage = () => render(
    <MemoryRouter initialEntries={[`/accept-invite/${TOKEN}`]}>
      <Routes>
        <Route path="/accept-invite/:token" element={<AcceptInvite />} />
        <Route path="/cases/:id" element={<div>case page</div>} />
      </Routes>
    </MemoryRouter>
  );

  test('a client accepts: posts the token, then lands on the case', async () => {
    mockAuth = { user: { role: 'client', email: 'c@example.com' } };
    api.post.mockResolvedValue({ data: { case: { _id: 'abc123' } } });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/i }));
    await waitFor(() => expect(screen.getByText('case page')).toBeInTheDocument());
    expect(api.post).toHaveBeenCalledWith('/invites/accept', { token: TOKEN });
  });

  test('a lawyer sees an explanation and no accept button (the invite is not burned)', () => {
    mockAuth = { user: { role: 'lawyer', email: 'l@example.com' } };
    renderPage();
    expect(screen.queryByRole('button', { name: /accept invitation/i })) .toBeNull();
    expect(screen.getByText(/only be accepted by a client account/i)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test('a rejected invite shows the server message', async () => {
    mockAuth = { user: { role: 'client', email: 'c@example.com' } };
    api.post.mockRejectedValue({ response: { data: { message: 'This invite link is invalid, has expired or was already used' } } });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This invite link is invalid, has expired or was already used'));
  });
});

describe('ClientAccess (lawyer control)', () => {
  test('creates an invite and shows the full link once', async () => {
    api.post.mockResolvedValue({ data: { invite: { token: TOKEN, path: `/accept-invite/${TOKEN}`, expiresAt: new Date(Date.now() + 864e5).toISOString() } } });
    render(<ClientAccess caseId="c1" linked={false} onCaseChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /create invite link/i }));
    const input = await screen.findByLabelText(/invite link/i);
    expect(input.value).toBe(`${window.location.origin}/accept-invite/${TOKEN}`);
    expect(api.post).toHaveBeenCalledWith('/cases/c1/invite');
  });

  test('"Remove client access" is only offered when linked, asks first, and reports the updated case', async () => {
    const onCaseChange = jest.fn();
    api.delete.mockResolvedValue({ data: { case: { _id: 'c1' } } });
    window.confirm = jest.fn(() => true);
    const { rerender } = render(<ClientAccess caseId="c1" linked={false} onCaseChange={onCaseChange} />);
    expect(screen.queryByRole('button', { name: /remove client access/i })).toBeNull();
    rerender(<ClientAccess caseId="c1" linked onCaseChange={onCaseChange} />);
    fireEvent.click(screen.getByRole('button', { name: /remove client access/i }));
    await waitFor(() => expect(onCaseChange).toHaveBeenCalledWith({ _id: 'c1' }));
    expect(api.delete).toHaveBeenCalledWith('/cases/c1/client-link');
  });
});

describe('Register password rule', () => {
  const renderRegister = () => render(<MemoryRouter><Register /></MemoryRouter>);
  const fill = () => {
    fireEvent.change(screen.getByPlaceholderText('Adv. Ramesh Kumar'), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByPlaceholderText('lawyer@example.com'), { target: { value: 'a@b.co' } });
  };

  test('asks for 8 characters and refuses a 7-character password without calling the API', () => {
    mockAuth = { register: jest.fn() };
    renderRegister();
    const pw = screen.getByLabelText(/password/i);
    expect(pw).toHaveAttribute('minlength', '8');
    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument();
    fill();
    fireEvent.change(pw, { target: { value: '1234567' } });
    fireEvent.submit(pw.closest('form'));
    expect(toast.error).toHaveBeenCalledWith('Password must be at least 8 characters');
    expect(mockAuth.register).not.toHaveBeenCalled();
  });

  test('an 8-character password is submitted', async () => {
    mockAuth = { register: jest.fn().mockResolvedValue({}) };
    renderRegister();
    fill();
    const pw = screen.getByLabelText(/password/i);
    fireEvent.change(pw, { target: { value: '12345678' } });
    fireEvent.submit(pw.closest('form'));
    await waitFor(() => expect(mockAuth.register).toHaveBeenCalledTimes(1));
  });
});

describe('CaseDetail notes', () => {
  const caseData = (notes) => ({
    _id: 'c1', title: 'T', status: 'Active', priority: 'Medium', caseType: 'Civil', caseNumber: 'N1',
    filingDate: '2024-01-01', court: { name: 'C' }, petitioner: { name: 'P' }, respondent: { name: 'R' }, notes
  });
  const open = async (role, notes) => {
    mockAuth = { user: { role } };
    api.get.mockResolvedValue({ data: { case: caseData(notes), hearings: [] } });
    render(<MemoryRouter initialEntries={['/cases/c1']}><Routes><Route path="/cases/:id" element={<CaseDetail />} /></Routes></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /notes/i }));
  };
  const notes = [{ content: 'secret plan', visibleToClient: false, addedAt: '2025-01-01' }, { content: 'shared news', visibleToClient: true, addedAt: '2025-01-02' }];

  test('lawyer: can tick "Visible to client", and the checkbox value is sent with the note', async () => {
    await open('lawyer', notes);
    expect(screen.getByText('🔒 Private')).toBeInTheDocument();
    expect(screen.getByText('👁 Shared with client')).toBeInTheDocument();
    api.post.mockResolvedValue({ data: { case: caseData(notes) } });
    fireEvent.change(screen.getByLabelText('Add Note'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByLabelText(/visible to client/i));
    fireEvent.click(screen.getByRole('button', { name: /\+ add note/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/cases/c1/notes', { content: 'hello', visibleToClient: true }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Note added')); // let the state updates finish inside act()
  });

  test('client: no add-note form, no visibility checkbox, no client-access card', async () => {
    await open('client', [notes[1]]);
    expect(screen.getByText('shared news')).toBeInTheDocument();
    expect(screen.queryByLabelText(/visible to client/i)).toBeNull();
    expect(screen.queryByLabelText('Add Note')).toBeNull();
    expect(screen.queryByText(/Client Access/)).toBeNull();
  });
});
