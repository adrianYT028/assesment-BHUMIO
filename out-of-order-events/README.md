# Out-of-Order Event Processor

Real-time systems don't deliver events in order. Networks reorder packets. Microservices process at different speeds. This processor handles that reality without losing data or showing impossible states.

## The Problem

Imagine you're building a real-time dashboard. Events stream in from multiple servers:

- Item created at timestamp 1000
- Item deleted at timestamp 3000
- Item updated at timestamp 2000 ← arrives AFTER the delete

What do you show? If you process naively, the item reappears after being deleted. That's a bug users will notice.

## How This Works

### Core Strategy: Per-Item State Tracking

Instead of just maintaining a list, we track metadata for each item:

```typescript
{
  id: string,
  lastUpdated: timestamp,    // When we last modified this
  isDeleted: boolean,         // True once, always
  createdAt: timestamp        // For sorting
}
```

This lets us make smart decisions when events arrive out of order.

### Decision Logic

**For Create Events:**
- If the item is already deleted → ignore (don't resurrect)
- If we've seen newer events → ignore (ancient history)
- Otherwise → create it

**For Update Events:**
- If the item doesn't exist → create a placeholder (create event might come later)
- If the item is deleted → ignore (no zombie updates)
- If we've seen newer updates → ignore (stale data)
- Otherwise → update the lastUpdated timestamp

**For Delete Events:**
- If the item doesn't exist → create a tombstone (mark as deleted preemptively)
- If already deleted → ignore (duplicate)
- Otherwise → mark as deleted

The key insight: **deletes are final**. Once deleted, the item stays deleted regardless of what events arrive later.

### Duplicate Detection

We track every event we've processed using a composite key:

```
`${event.id}-${event.timestamp}-${event.type}`
```

If we've seen this exact event before, skip it. This handles:
- Network retries
- Kafka consumer rebalancing
- Message queue replays

## Edge Cases Handled

### 1. Delete Before Create

The delete event arrives first. We create a "tombstone" entry marked as deleted. When the create event eventually arrives, we check if the item is deleted and ignore it.

**Why this works:** The timestamp on the delete is later than the create, so we know the delete is the authoritative state.

### 2. Update After Delete (by timestamp)

An update event might arrive after delete, but its timestamp is earlier. We check `existing.isDeleted` and ignore the update.

**Real scenario:** Service A sends an update, network is slow. Service B sends a delete, arrives first. When the update finally arrives, we correctly ignore it.

### 3. Multiple Updates Out of Order

Updates arrive: timestamp 3000, then 1000, then 2000. We only apply updates with timestamps > lastUpdated. The item ends up in the correct final state (timestamp 3000).

### 4. Duplicates

Same event arrives twice (common with at-least-once delivery). Our processedEvents set catches this before any processing happens.

### 5. Orphaned Updates

We get an update for an item we've never seen. We create a placeholder item with that timestamp as the createdAt. If a create event arrives later with an earlier timestamp, we update the createdAt.

**Why:** In distributed systems, you can't guarantee message ordering across different producers.

## What We DON'T Do (And Why)

### We Don't Sort Everything

Requirement: "You may not sort the entire event list every time"

We process events in arrival order and use timestamps to determine authority. Sorting would be O(n log n) on every event. Our approach is O(1) per event with O(1) duplicate checking (hash set lookup).

### We Don't Buffer Events

Some solutions buffer events and flush them in order. That adds latency and complexity. We handle disorder inline.

### We Don't Use Vector Clocks

Vector clocks handle causality perfectly but require all services to coordinate. We use simple timestamps because:
- Simpler to implement
- Good enough for this problem
- Real systems usually have monotonic timestamps per service

## Running The Demo

```bash
npm install
npm start
```

Click "Start Simulation" to watch events arrive out of order. The UI shows:

- **Active Items** - The current correct view of the world
- **Event Log** - Every event as it arrives, color-coded by whether we processed or ignored it

Pay attention to ignored events - those are the interesting ones where our logic protects data integrity.

## Stats Explained

- **Active Items** - Items currently visible (not deleted)
- **Deleted Items** - Items we've removed and won't resurrect
- **Events Processed** - Events that changed our state
- **Events Received** - Total events, including duplicates/ignored

If processed < received, that's good! It means we caught duplicates and out-of-order issues.

## Production Considerations

For a real system:

1. **Persistence** - Store the items Map and processedEvents Set in Redis or similar
2. **TTL** - Old events in processedEvents can be expired after some time window
3. **Monitoring** - Track the ratio of processed/received events (sudden drop = problem)
4. **Backpressure** - If events arrive faster than we process, add a queue
5. **Testing** - Property-based tests that generate random event sequences

## The Tricky Part

The hardest decision was handling events for items we don't know about. Do you:

1. Queue them and wait for a create?
2. Drop them as invalid?  
3. Create a placeholder?

I chose #3 because in distributed systems, you can't assume event ordering across producers. An update might legitimately arrive before its create event if they came from different services.

The createdAt field becomes a "best guess" that gets corrected if we later see an earlier create event.

## Testing Strategy

I'd test this with property-based testing (Hypothesis, fast-check):

```javascript
property: "For any random sequence of create/update/delete events,
           deleted items never reappear in the active list"
```

Generate thousands of random event orderings and verify the invariant holds.
