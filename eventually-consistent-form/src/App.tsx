import React, { useState } from 'react';
import './App.css';

// We're tracking submission states here because users need immediate feedback
// The "pending" state is critical - nobody wants to click submit and wonder if it worked
type SubmissionStatus = 'idle' | 'pending' | 'success' | 'error';

interface FormData {
  email: string;
  amount: string;
}

interface Submission {
  id: string;
  email: string;
  amount: number;
  status: SubmissionStatus;
  timestamp: number;
}

function App() {
  const [formData, setFormData] = useState<FormData>({ email: '', amount: '' });
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [currentStatus, setCurrentStatus] = useState<SubmissionStatus>('idle');
  
  // Keep track of what we've already sent to avoid hammering the server
  const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(null);

  // Mock API that simulates real-world chaos - sometimes it works, sometimes it doesn't
  const mockApiCall = async (data: FormData): Promise<{ success: boolean }> => {
    const scenarios = ['success', 'temp-fail', 'delayed'];
    const scenario = scenarios[Math.floor(Math.random() * scenarios.length)];

    switch (scenario) {
      case 'success':
        // Quick success - the happy path
        await new Promise(resolve => setTimeout(resolve, 800));
        return { success: true };
      
      case 'temp-fail':
        // Server hiccup - this happens more than we'd like in production
        await new Promise(resolve => setTimeout(resolve, 600));
        throw new Error('Service temporarily unavailable');
      
      case 'delayed':
        // Slow response - maybe the database is under load
        await new Promise(resolve => setTimeout(resolve, 5000 + Math.random() * 5000));
        return { success: true };
      
      default:
        return { success: true };
    }
  };

  // Retry logic with exponential backoff - we don't want to DOS our own API
  const submitWithRetry = async (
    data: FormData,
    submissionId: string,
    maxRetries = 3,
    attempt = 1
  ): Promise<boolean> => {
    try {
      await mockApiCall(data);
      return true;
    } catch (error) {
      // If we've tried enough times, just give up gracefully
      if (attempt >= maxRetries) {
        console.error(`Failed after ${maxRetries} attempts:`, error);
        return false;
      }

      // Wait a bit longer each time - servers need breathing room
      const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
      console.log(`Attempt ${attempt} failed, retrying in ${backoffMs}ms...`);
      
      await new Promise(resolve => setTimeout(resolve, backoffMs));
      return submitWithRetry(data, submissionId, maxRetries, attempt + 1);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Don't let users spam the submit button - we've all done it
    if (currentStatus === 'pending') {
      console.log('Already processing a submission, please wait...');
      return;
    }

    // Basic validation - garbage in, garbage out
    if (!formData.email || !formData.amount) {
      alert('Please fill in all fields');
      return;
    }

    const amountNum = parseFloat(formData.amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      alert('Amount must be a positive number');
      return;
    }

    // Generate a unique ID - timestamp + random should be good enough for this demo
    const submissionId = `sub-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    setActiveSubmissionId(submissionId);
    setCurrentStatus('pending');

    // Optimistically add it to the list so users see something happening
    const newSubmission: Submission = {
      id: submissionId,
      email: formData.email,
      amount: amountNum,
      status: 'pending',
      timestamp: Date.now(),
    };

    setSubmissions(prev => [newSubmission, ...prev]);

    // Now try to actually send it
    const success = await submitWithRetry(formData, submissionId);

    // Update the UI based on what happened
    if (success) {
      setCurrentStatus('success');
      setSubmissions(prev =>
        prev.map(sub =>
          sub.id === submissionId ? { ...sub, status: 'success' } : sub
        )
      );
      
      // Clear the form so users can submit another one
      setFormData({ email: '', amount: '' });
      
      // Reset after a moment so the form is ready again
      setTimeout(() => {
        setCurrentStatus('idle');
        setActiveSubmissionId(null);
      }, 2000);
    } else {
      setCurrentStatus('error');
      setSubmissions(prev =>
        prev.map(sub =>
          sub.id === submissionId ? { ...sub, status: 'error' } : sub
        )
      );
      
      setTimeout(() => {
        setCurrentStatus('idle');
        setActiveSubmissionId(null);
      }, 3000);
    }
  };

  return (
    <div className="App">
      <div className="container">
        <h1>Payment Submission</h1>
        
        <form onSubmit={handleSubmit} className="form">
          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="your.email@example.com"
              disabled={currentStatus === 'pending'}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="amount">Amount ($)</label>
            <input
              id="amount"
              type="number"
              step="0.01"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              placeholder="0.00"
              disabled={currentStatus === 'pending'}
              required
            />
          </div>

          <button 
            type="submit" 
            className={`submit-btn ${currentStatus}`}
            disabled={currentStatus === 'pending'}
          >
            {currentStatus === 'pending' ? 'Processing...' : 'Submit Payment'}
          </button>

          {currentStatus === 'success' && (
            <div className="status-message success">
              ✓ Payment submitted successfully!
            </div>
          )}

          {currentStatus === 'error' && (
            <div className="status-message error">
              ✗ Failed to submit payment. Please try again.
            </div>
          )}
        </form>

        <div className="submissions-list">
          <h2>Recent Submissions</h2>
          {submissions.length === 0 ? (
            <p className="empty-state">No submissions yet</p>
          ) : (
            <div className="submissions">
              {submissions.map(sub => (
                <div key={sub.id} className={`submission-card ${sub.status}`}>
                  <div className="submission-header">
                    <span className="submission-email">{sub.email}</span>
                    <span className={`status-badge ${sub.status}`}>
                      {sub.status}
                    </span>
                  </div>
                  <div className="submission-details">
                    <span className="amount">${sub.amount.toFixed(2)}</span>
                    <span className="timestamp">
                      {new Date(sub.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
