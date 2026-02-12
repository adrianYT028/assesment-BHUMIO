# Eventually Consistent Form

A production-ready payment form that handles the messy reality of distributed systems - network failures, slow responses, and the need for immediate user feedback.

## What This Solves

In real applications, APIs fail. Networks are unreliable. Users get impatient. This form handles all of that gracefully:

- **Immediate feedback** - Users see their submission right away, even while we're still talking to the server
- **Smart retries** - Temporary failures don't bother the user; we handle them automatically
- **No duplicates** - Even with retries, each submission only appears once in the list

## State Management

### State Transitions

The form moves through these states:

1. **idle** → User can fill out and submit the form
2. **pending** → Form is locked, submission is in progress (might be retrying behind the scenes)
3. **success** → Submission confirmed, form clears and resets to idle
4. **error** → All retries failed, user sees error message, eventually returns to idle

Each submission in the list also has its own state that updates independently. This means if someone submits multiple forms (after the first completes), each gets tracked separately.

### Why This Works

- The UI updates optimistically - we add the submission to the list immediately
- While visible to the user, we're making the actual API call in the background
- The submission's status badge updates as we learn more (pending → success/error)
- Users never see the same submission twice because we track by unique ID

## Retry Logic

When the API returns a 503 (temporary failure), we don't give up immediately:

```
Attempt 1: Immediate
Attempt 2: Wait 1 second
Attempt 3: Wait 2 seconds
Maximum: 3 total attempts
```

This exponential backoff prevents us from hammering a struggling server. After 3 failures, we admit defeat and show an error.

### Why Not More Retries?

Three attempts hits the sweet spot:
- Enough to handle brief network hiccups
- Not so many that users wait forever
- Prevents retry storms that make outages worse

## Duplicate Prevention

Three layers of protection:

1. **UI-level blocking** - Submit button is disabled while pending
2. **Submission ID tracking** - Each submission gets a unique ID generated from timestamp + randomness
3. **Active submission check** - We track which submission is currently in-flight

The ID format (`sub-{timestamp}-{random}`) gives us uniqueness even if two submissions happen in the same millisecond.

## Running Locally

```bash
npm install
npm start
```

The app will open at `http://localhost:3000`

## Tech Stack

- React 18 with TypeScript
- Pure CSS (no dependencies)
- Fully typed with comprehensive interfaces

## Testing the Different Scenarios

The mock API randomly picks one of three behaviors:

- **Quick success** (800ms) - Happy path
- **Temporary failure** (600ms) - Triggers retry logic
- **Delayed success** (5-10 seconds) - Tests user patience and UI state

Just keep submitting forms and you'll see all three scenarios naturally.

## Production Considerations

For a real deployment, you'd want to:

- Replace the mock API with actual fetch calls
- Add analytics to track failure rates
- Implement proper error logging (Sentry, etc.)
- Consider adding request deduplication at the network level
- Store submission IDs in localStorage to survive page refreshes
- Add server-side idempotency keys to prevent duplicate charges

## What I Learned

The hardest part wasn't the retry logic - it was managing user expectations. People need to see something happen immediately when they click submit, even if the backend takes 10 seconds to respond. The optimistic update pattern solves this beautifully.

Also, exponential backoff is your friend. Linear retries just make outages worse.
