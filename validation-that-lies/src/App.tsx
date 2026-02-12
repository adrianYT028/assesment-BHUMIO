import React, { useState, useEffect } from 'react';
import './App.css';

interface FormData {
  email: string;
  amount: string;
  username: string;
}

interface ValidationError {
  field: string;
  message: string;
  source: 'client' | 'server';
}

// Client-side validation rules that can change
interface ValidationRules {
  emailRequired: boolean;
  emailMustContainPlus: boolean;
  amountMin: number;
  amountMax: number;
  usernameMinLength: number;
}

function App() {
  const [formData, setFormData] = useState<FormData>({
    email: '',
    amount: '',
    username: '',
  });

  // These rules change randomly to simulate dynamic requirements
  const [validationRules, setValidationRules] = useState<ValidationRules>({
    emailRequired: true,
    emailMustContainPlus: false,
    amountMin: 1,
    amountMax: 1000,
    usernameMinLength: 3,
  });

  const [clientErrors, setClientErrors] = useState<ValidationError[]>([]);
  const [serverErrors, setServerErrors] = useState<ValidationError[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [ruleChangeCount, setRuleChangeCount] = useState(0);

  // Simulate rules changing - like fetching from an API endpoint
  const changeRulesRandomly = () => {
    const newRules: ValidationRules = {
      emailRequired: Math.random() > 0.3,
      emailMustContainPlus: Math.random() > 0.6,
      amountMin: Math.random() > 0.5 ? 1 : 10,
      amountMax: Math.random() > 0.5 ? 1000 : 500,
      usernameMinLength: Math.random() > 0.5 ? 3 : 5,
    };
    
    setValidationRules(newRules);
    setRuleChangeCount(prev => prev + 1);
    
    // Re-validate with new rules
    validateClientSide(formData, newRules);
  };

  // Run validation rules against form data
  const validateClientSide = (data: FormData, rules: ValidationRules = validationRules): ValidationError[] => {
    const errors: ValidationError[] = [];

    // Email validation - changes based on rules
    if (rules.emailRequired && !data.email) {
      errors.push({
        field: 'email',
        message: 'Email is required',
        source: 'client',
      });
    } else if (data.email && !data.email.includes('@')) {
      errors.push({
        field: 'email',
        message: 'Email must contain @',
        source: 'client',
      });
    } else if (data.email && rules.emailMustContainPlus && !data.email.includes('+')) {
      errors.push({
        field: 'email',
        message: 'Email must contain + for subaddressing',
        source: 'client',
      });
    }

    // Amount validation
    if (!data.amount) {
      errors.push({
        field: 'amount',
        message: 'Amount is required',
        source: 'client',
      });
    } else {
      const numAmount = parseFloat(data.amount);
      if (isNaN(numAmount)) {
        errors.push({
          field: 'amount',
          message: 'Amount must be a number',
          source: 'client',
        });
      } else if (numAmount < rules.amountMin) {
        errors.push({
          field: 'amount',
          message: `Amount must be at least ${rules.amountMin}`,
          source: 'client',
        });
      } else if (numAmount > rules.amountMax) {
        errors.push({
          field: 'amount',
          message: `Amount must not exceed ${rules.amountMax}`,
          source: 'client',
        });
      }
    }

    // Username validation
    if (!data.username) {
      errors.push({
        field: 'username',
        message: 'Username is required',
        source: 'client',
      });
    } else if (data.username.length < rules.usernameMinLength) {
      errors.push({
        field: 'username',
        message: `Username must be at least ${rules.usernameMinLength} characters`,
        source: 'client',
      });
    }

    setClientErrors(errors);
    return errors;
  };

  // The server has its own rules (which don't match client rules)
  const mockServerValidation = async (data: FormData): Promise<{ success: boolean; errors: ValidationError[] }> => {
    await new Promise(resolve => setTimeout(resolve, 800));

    const serverErrors: ValidationError[] = [];

    // Server has different rules - surprise!
    
    // Server checks for known spam domains
    if (data.email.endsWith('@spam.com')) {
      serverErrors.push({
        field: 'email',
        message: 'This email domain is not allowed',
        source: 'server',
      });
    }

    // Server enforces stricter username rules
    if (data.username && /[^a-zA-Z0-9_]/.test(data.username)) {
      serverErrors.push({
        field: 'username',
        message: 'Username can only contain letters, numbers, and underscores',
        source: 'server',
      });
    }

    // Server has business logic the client doesn't know about
    const amount = parseFloat(data.amount);
    if (!isNaN(amount) && amount === 666) {
      serverErrors.push({
        field: 'amount',
        message: 'This amount is reserved for internal testing',
        source: 'server',
      });
    }

    // Sometimes the server is just picky
    if (Math.random() > 0.7) {
      serverErrors.push({
        field: 'email',
        message: 'Rate limit exceeded. Try again later.',
        source: 'server',
      });
    }

    return {
      success: serverErrors.length === 0,
      errors: serverErrors,
    };
  };

  const handleChange = (field: keyof FormData, value: string) => {
    const newData = { ...formData, [field]: value };
    setFormData(newData);
    
    // Clear server errors for this field when user edits
    // But keep them visible until user actually changes the value
    setServerErrors(prev => prev.filter(err => err.field !== field));
    
    // Revalidate client-side immediately
    validateClientSide(newData);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // First, check client-side validation
    const clientValidationErrors = validateClientSide(formData);
    
    if (clientValidationErrors.length > 0) {
      console.log('Client validation failed, not submitting');
      return;
    }

    setIsSubmitting(true);
    setServerErrors([]); // Clear previous server errors
    setSubmitSuccess(false);

    // Even though client validation passed, server might reject it
    const result = await mockServerValidation(formData);

    setIsSubmitting(false);

    if (result.success) {
      setSubmitSuccess(true);
      setServerErrors([]);
      // Don't clear the form - user might want to see what they submitted
      
      setTimeout(() => setSubmitSuccess(false), 3000);
    } else {
      // Server rejected it - show those errors separately
      setServerErrors(result.errors);
      console.log('Server validation failed:', result.errors);
    }
  };

  // Get all errors for a specific field
  const getFieldErrors = (field: string): ValidationError[] => {
    return [...clientErrors, ...serverErrors].filter(err => err.field === field);
  };

  const hasFieldError = (field: string): boolean => {
    return getFieldErrors(field).length > 0;
  };

  return (
    <div className="App">
      <div className="container">
        <h1>Validation That Lies</h1>
        <p className="subtitle">
          Client rules change, server has its own rules. Let's handle both gracefully.
        </p>

        <div className="rules-panel">
          <h3>Current Client Rules (changes randomly):</h3>
          <div className="rules-list">
            <span className={validationRules.emailRequired ? 'rule active' : 'rule'}>
              Email required: {validationRules.emailRequired ? '✓' : '✗'}
            </span>
            <span className={validationRules.emailMustContainPlus ? 'rule active' : 'rule'}>
              Email needs '+': {validationRules.emailMustContainPlus ? '✓' : '✗'}
            </span>
            <span className="rule active">
              Amount range: ${validationRules.amountMin} - ${validationRules.amountMax}
            </span>
            <span className="rule active">
              Username min length: {validationRules.usernameMinLength}
            </span>
          </div>
          <button onClick={changeRulesRandomly} className="btn btn-small">
            Change Rules (simulates API update)
          </button>
          <span className="rule-change-count">
            Rules changed {ruleChangeCount} times
          </span>
        </div>

        <form onSubmit={handleSubmit} className="form">
          <div className="form-group">
            <label htmlFor="email">
              Email Address
              {validationRules.emailRequired && <span className="required">*</span>}
            </label>
            <input
              id="email"
              type="text"
              value={formData.email}
              onChange={(e) => handleChange('email', e.target.value)}
              className={hasFieldError('email') ? 'error' : ''}
              placeholder="example@domain.com"
            />
            {getFieldErrors('email').map((err, idx) => (
              <div key={idx} className={`error-message ${err.source}`}>
                <span className="error-badge">{err.source}</span>
                {err.message}
              </div>
            ))}
          </div>

          <div className="form-group">
            <label htmlFor="amount">
              Amount ($)
              <span className="required">*</span>
            </label>
            <input
              id="amount"
              type="text"
              value={formData.amount}
              onChange={(e) => handleChange('amount', e.target.value)}
              className={hasFieldError('amount') ? 'error' : ''}
              placeholder="0.00"
            />
            {getFieldErrors('amount').map((err, idx) => (
              <div key={idx} className={`error-message ${err.source}`}>
                <span className="error-badge">{err.source}</span>
                {err.message}
              </div>
            ))}
          </div>

          <div className="form-group">
            <label htmlFor="username">
              Username
              <span className="required">*</span>
            </label>
            <input
              id="username"
              type="text"
              value={formData.username}
              onChange={(e) => handleChange('username', e.target.value)}
              className={hasFieldError('username') ? 'error' : ''}
              placeholder="johndoe"
            />
            {getFieldErrors('username').map((err, idx) => (
              <div key={idx} className={`error-message ${err.source}`}>
                <span className="error-badge">{err.source}</span>
                {err.message}
              </div>
            ))}
          </div>

          <button
            type="submit"
            className={`btn btn-primary ${isSubmitting ? 'loading' : ''}`}
            disabled={isSubmitting || clientErrors.length > 0}
          >
            {isSubmitting ? 'Validating...' : 'Submit Form'}
          </button>

          {submitSuccess && (
            <div className="success-message">
              ✓ Form submitted successfully!
            </div>
          )}

          {serverErrors.length > 0 && !isSubmitting && (
            <div className="server-error-summary">
              Server rejected your submission - please fix the errors above
            </div>
          )}
        </form>

        <div className="info-panel">
          <h3>Try these to see different validation behaviors:</h3>
          <ul>
            <li><strong>Email ending in @spam.com</strong> - Client accepts, server rejects</li>
            <li><strong>Username with spaces or symbols</strong> - Client allows, server doesn't</li>
            <li><strong>Amount of $666</strong> - Server has secret business rules</li>
            <li><strong>Click "Change Rules"</strong> - Watch validation rules update live</li>
            <li><strong>Fix errors and resubmit</strong> - Notice input isn't lost</li>
          </ul>

          <div className="validation-flow">
            <h4>How validation flows:</h4>
            <div className="flow-steps">
              <div className="flow-step">
                <div className="step-number">1</div>
                <div className="step-content">
                  <strong>User types</strong>
                  <p>Client validation runs instantly</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-number">2</div>
                <div className="step-content">
                  <strong>Client validates</strong>
                  <p>Submit button disabled if errors</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-number">3</div>
                <div className="step-content">
                  <strong>Submit to server</strong>
                  <p>Server has its own rules</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-number">4</div>
                <div className="step-content">
                  <strong>Show results</strong>
                  <p>Keep input, display server errors</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
