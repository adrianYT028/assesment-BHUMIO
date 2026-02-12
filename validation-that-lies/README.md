# Validation That Lies

A form that handles the harsh reality of client-server validation mismatches. Rules change dynamically, the server has secret requirements, and user input must never be lost.

## The Problem

In a perfect world:
1. Client validates
2. Server agrees
3. Everyone's happy

In the real world:
1. Client validates with rules fetched 5 minutes ago
2. Rules changed 2 minutes ago (A/B test, compliance update, whatever)
3. Server rejects with "invalid format"
4. User already typed 500 characters
5. Form clears
6. User rage-quits

This happens in production. A lot. This solution prevents it.

## Architecture

### Two-Phase Validation

**Phase 1: Client-Side (Immediate)**
- Runs on every keystroke
- Uses current client rules (which can change)
- Displays errors instantly
- Blocks submission if errors exist

**Phase 2: Server-Side (On submit)**
- Has its own rules (might not match client)
- Final authority on what's accepted
- Returns additional errors client didn't catch

### Key Design Decisions

#### 1. Separate Error States

```typescript
const [clientErrors, setClientErrors] = useState<ValidationError[]>([]);
const [serverErrors, setServerErrors] = useState<ValidationError[]>([]);
```

**Why separate?** Users need to understand which errors they can fix immediately vs which are server-imposed. Mixing them creates confusion.

#### 2. Never Lose User Input

```typescript
// On server error:
setServerErrors(result.errors);
// formData remains unchanged - user's work is preserved
```

Standard web dev mistake: clearing the form on error. Users will hate you. Keep their input and let them fix the specific issue.

#### 3. Clear Server Errors on Edit

```typescript
const handleChange = (field: keyof FormData, value: string) => {
  // Clear server errors for this field
  setServerErrors(prev => prev.filter(err => err.field !== field));
  
  // Re-run client validation
  validateClientSide(newData);
};
```

When the user starts fixing a field that had a server error, clear that error. They're addressing it. But keep client validation running.

#### 4. Visual Distinction

Client errors: Red background, "CLIENT" badge
Server errors: Orange background, "SERVER" badge

Users immediately see the source. This reduces support tickets.

## Validation Flow

### Step 1: User Types

```
User types in email field
↓
handleChange fires
↓
Update formData state
↓
validateClientSide runs with current rules
↓
setClientErrors updates
↓
UI shows/hides errors instantly
```

### Step 2: Rules Change (Dynamic)

```
"Change Rules" button clicked (or API push in production)
↓
New rules fetched
↓
Re-run validation on existing formData
↓
Errors appear/disappear based on new rules
↓
User sees what changed
```

This simulates real scenarios:
- Feature flags toggling
- A/B test assignments
- Compliance rules updating
- Time-based restrictions (business hours, etc.)

### Step 3: Submit

```
Form submitted
↓
Check client errors
↓
If errors exist → block submission
↓
If clean → send to server
↓
Server validates with ITS rules
↓
Server returns errors (if any)
↓
Display server errors WITHOUT clearing form
↓
User fixes issues, resubmits
```

## Edge Cases Handled

### Case 1: Rule Changes Mid-Fill

User is filling out form. Rules change (simulated by "Change Rules" button).

**Behavior:**
- Existing input is re-validated immediately
- New errors appear if input no longer meets rules
- User sees what broke and why
- Their input is NOT cleared

**Why this matters:** In production, rules can change via:
- Admin toggling feature flags
- Time-based rules (after 5pm, different validators)
- Regional rules (user's location detected late)

### Case 2: Client Passes, Server Fails

Email `test@spam.com` passes client validation (it's a valid email format). Server rejects it (spam domain).

**Behavior:**
- Form submits (client validation passed)
- Server returns error with `source: 'server'`
- Orange error badge appears
- Form input remains intact
- User changes email, error clears

**Real example:** Profanity filters. Client can't know every bad word (especially locale-specific). Server catches them.

### Case 3: Multiple Errors Per Field

Email is empty (client error) AND on a blacklist (server error, somehow).

**Behavior:**
```tsx
{getFieldErrors('email').map((err, idx) => (
  <div key={idx} className={`error-message ${err.source}`}>
    <span className="error-badge">{err.source}</span>
    {err.message}
  </div>
))}
```

Stack them visually. Show all issues. Let user fix in any order.

### Case 4: Transient Server Errors

Server returns "Rate limit exceeded" (not really a validation error).

**Behavior:**
- Shown as server error
- User waits or retries
- Input is preserved
- Eventually goes through

## Production Considerations

### 1. Fetch Rules from API

```typescript
useEffect(() => {
  fetch('/api/validation-rules')
    .then(res => res.json())
    .then(rules => setValidationRules(rules));
}, []);

// Maybe poll or use WebSocket for updates
```

### 2. Debounce Async Validation

For things like "username available?" checks:

```typescript
const debouncedUsernameCheck = useMemo(
  () => debounce(async (username: string) => {
    const available = await checkUsernameAPI(username);
    if (!available) {
      setServerErrors(prev => [...prev, {
        field: 'username',
        message: 'Username taken',
        source: 'server'
      }]);
    }
  }, 500),
  []
);
```

Don't hit the API on every keystroke. Wait for a pause.

### 3. Field-Level Validation State

For large forms, track which fields have been touched:

```typescript
const [touched, setTouched] = useState<Set<string>>(new Set());

// Only show errors for touched fields
const shouldShowError = (field: string) => 
  touched.has(field) && hasFieldError(field);
```

Don't show errors before the user even tries.

### 4. Accessibility

```tsx
<input
  aria-invalid={hasFieldError('email')}
  aria-describedby={hasFieldError('email') ? 'email-error' : undefined}
/>
<div id="email-error" role="alert">
  {/* Error messages */}
</div>
```

Screen readers need to know about errors.

### 5. Analytics

Track validation failures:

```typescript
if (serverErrors.length > 0) {
  analytics.track('Form Server Validation Failed', {
    form: 'payment',
    errors: serverErrors.map(e => e.field),
  });
}
```

If 50% of submissions get server errors, your client validation is wrong.

## Testing Strategy

### Unit Tests

```javascript
describe('validateClientSide', () => {
  it('requires email when rule is enabled', () => {
    const rules = { emailRequired: true, ... };
    const errors = validateClientSide({ email: '' }, rules);
    expect(errors).toContainEqual({
      field: 'email',
      message: 'Email is required',
      source: 'client'
    });
  });

  it('allows empty email when rule is disabled', () => {
    const rules = { emailRequired: false, ... };
    const errors = validateClientSide({ email: '' }, rules);
    expect(errors.filter(e => e.field === 'email')).toHaveLength(0);
  });
});
```

### Integration Tests

```javascript
test('server errors display without clearing input', async () => {
  render(<App />);
  
  const email = screen.getByLabelText(/email/i);
  const submit = screen.getByText(/submit/i);
  
  fireEvent.change(email, { target: { value: 'test@spam.com' } });
  fireEvent.click(submit);
  
  await waitFor(() => {
    expect(screen.getByText(/not allowed/i)).toBeInTheDocument();
  });
  
  // Input still has value
  expect(email).toHaveValue('test@spam.com');
});
```

### E2E Tests

```javascript
test('dynamic rule changes affect validation', async () => {
  const page = await browser.newPage();
  await page.goto('/');
  
  await page.type('#email', 'test@example.com');
  // No errors initially
  expect(await page.$('.error-message')).toBeNull();
  
  // Change rules to require '+'
  await page.click('button:has-text("Change Rules")');
  
  // Now there might be an error
  // (depends on random rule generation, but that's the point)
});
```

## What I Learned

The hardest part wasn't the validation logic - it was the UX of error display. Questions that took time:

1. **Should client errors block submission?** Yes, otherwise why have them?
2. **Should we clear server errors when user types?** Only for that field.
3. **What if validation rules make input invalid retroactively?** Show errors immediately but keep input.
4. **How obvious should the client vs server distinction be?** Very. Color code it.

Also, testing dynamic validation is tricky. Property-based tests help:

```javascript
property("For any rules and any input, client validation never crashes")
property("If client validation passes, form can be submitted")
property("Server validation result never clears user input")
```

## Real-World Scenarios This Handles

1. **Credit card forms** - Luhn check client-side, fraud check server-side
2. **Username registration** - Format check client-side, uniqueness server-side
3. **Promo codes** - Format client-side, validity/expiration server-side
4. **International forms** - Basic rules client-side, locale-specific rules server-side
5. **Content moderation** - Length limits client-side, profanity/toxicity server-side

In all cases: preserve user input, show clear errors, allow fixing and resubmission.

## Running the Demo

```bash
npm install
npm start
```

**Try this:**
1. Fill out the form normally - see client validation
2. Click "Change Rules" - watch errors appear/disappear
3. Submit `test@spam.com` - server rejects it (client didn't catch)
4. Use username `hello world!` - server rejects spaces
5. Try amount `666` - server has secret rules

Notice how your input is never lost, and you always know what to fix.
