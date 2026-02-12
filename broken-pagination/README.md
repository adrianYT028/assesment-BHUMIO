# Broken Pagination Handler

A robust solution for dealing with unreliable paginated APIs. Handles overlapping results, variable page sizes, and uncertain end-of-data conditions.

## The Challenge

You're working with a legacy API that was clearly written during a Friday afternoon deployment. It has quirks:

- **Page size is 10... usually** - Sometimes it returns 6 items, sometimes 9, no rhyme or reason
- **Items overlap between pages** - Page 2 might include the last items from page 1
- **The end is uncertain** - No total count, and empty responses might not mean you're done

This is a real scenario. I've worked with APIs exactly like this from vendors who "strongly discourage" looking at their source code.

## The Solution

### Deduplication via Set

The core mechanism is simple:

```typescript
const seenIds = new Set<string>();

// For each item from API:
if (!seenIds.has(item.id)) {
  newItems.push(item);
  seenIds.add(item.id);
}
```

**Why a Set?** O(1) lookups. With 10,000 items and 50% duplicate rate, this saves us 5,000 * O(n) array scans. Set is perfect here.

### Determining End-of-List

This is the tricky part. Without a total count, how do you know when to stop?

**Strategy: Multiple signals**

1. **Empty response counter** - One empty response might be a fluke. Two consecutive? We're done.
2. **All duplicates** - If the API returns items but they're ALL duplicates, it's looping back
3. **Don't stop on first empty** - The API sometimes lies; try the next page

```typescript
if (response.items.length === 0) {
  emptyResponseCount++;
  if (emptyResponseCount >= 2) {
    setHasMore(false);
  } else {
    // Keep trying
    setCurrentPage(prev => prev + 1);
  }
}
```

This heuristic works because:
- Real pagination eventually gives consistent empty responses
- Random flakes are isolated, not consecutive
- We don't over-fetch (stop after 2 empties, not 10)

### Handling Variable Page Sizes

We don't care about page size. We care about IDs we've seen.

Whether the API returns 10 items or 3, we:
1. Check each ID against our Set
2. Add new ones to the list
3. Request the next page

This makes us resilient to inconsistent behavior.

## Edge Cases

### Case 1: Duplicate at Page Boundary

Page 1: `[item-9, item-10]`
Page 2: `[item-10, item-11, item-12]`

Result: `item-10` is filtered on page 2 because it's already in `seenIds`

### Case 2: Empty Pages in the Middle

Page 3: `[]`
Page 4: `[item-31, item-32, ...]`

We increment the empty counter but keep going. When page 4 returns data, the counter resets.

### Case 3: All Duplicates

Page 5: `[item-1, item-2, item-3]` (all already seen)

We got items, but `newItems.length === 0`. This signals the API is looping back, so we stop.

### Case 4: Near-End Unpredictability

The mock API sometimes returns empty near the end even though more items exist. Our "try twice" strategy catches this:

- First empty: "Maybe more?" → Try next page
- Next call returns data: "Oh good!" → Continue
- Two consecutive empties: "Really done" → Stop

## Stats Explanation

The UI shows these metrics to demonstrate the solution:

- **Items Displayed** - Unique items shown to user
- **API Calls** - Total requests made
- **Items Received** - Total items across all API responses (includes duplicates)
- **Duplicates Filtered** - How many we caught and removed
- **Actual Total** - What the API really contains (for comparison)

If everything works perfectly: `Items Displayed == Actual Total` and `Duplicates Filtered > 0` (proving we caught overlaps)

## Why Not Just Sort?

Some might suggest: "Pull all pages, sort by ID, dedupe"

Problems with that:
1. **Memory** - With 1M items, you're holding everything in RAM
2. **Latency** - User sees nothing until ALL pages load
3. **Unnecessary** - We don't need global order, just no duplicates

Our approach is **streaming** - show results as they arrive, dedupe incrementally.

## Running the Demo

```bash
npm install
npm start
```

Click "Load More" repeatedly. Watch the stats:

- Duplicates Filtered will increase (API sent overlaps)
- Items Displayed stays accurate (no duplicates shown)
- Eventually you'll get "reached the end" after ~47 items

## Production Enhancements

For a real application:

### 1. Cursor-Based Pagination

If you control the API, use cursors instead of page numbers:

```
/items?cursor=abc123&limit=10
```

The cursor is opaque and server-controlled. No overlaps, no gaps.

### 2. Virtual Scrolling

With large lists, render only visible items:

```typescript
import { FixedSizeList } from 'react-window';
```

Shows 50 items but renders only ~15. Massive performance win.

### 3. Intersection Observer for Auto-Load

Instead of "Load More" button:

```typescript
useEffect(() => {
  const observer = new IntersectionObserver(entries => {
    if (entries[0].isIntersecting && hasMore) {
      loadMore();
    }
  });
  observer.observe(bottomRef.current);
}, []);
```

Infinite scroll that triggers when user nears the bottom.

### 4. Error Recovery

Current code logs errors but doesn't retry. Add:

```typescript
const loadWithRetry = async (maxRetries = 3) => {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await api.fetchPage(currentPage);
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      await sleep(1000 * Math.pow(2, i)); // Exponential backoff
    }
  }
};
```

### 5. Prefetching

While user scrolls through page 1, preload page 2:

```typescript
useEffect(() => {
  if (items.length > 5 && hasMore) {
    // Prefetch next page in background
    api.fetchPage(currentPage).then(cacheResponse);
  }
}, [items]);
```

Users never see loading spinners.

## What I Learned

The biggest lesson: **You can't trust pagination APIs**. They'll overlap. They'll lie about being done. They'll return variable sizes.

The solution isn't to fight this - it's to build defenses:
- Dedupe with a Set
- Use multiple signals for end detection
- Be skeptical of single empty responses

Also, showing stats to the user builds trust. When they see "134 duplicates filtered", they know the app is working hard to show clean data.

## Alternative Approaches

### Use an LRU Cache

For items that get updated, a Map with LRU eviction maintains freshness while bounding memory:

```typescript
import LRU from 'lru-cache';
const cache = new LRU({ max: 1000 });
```

### GraphQL with Relay

Relay's connection spec handles pagination beautifully:

```graphql
query {
  items(first: 10, after: $cursor) {
    edges { node { id title } }
    pageInfo { hasNextPage endCursor }
  }
}
```

But you need a GraphQL server, so not always an option.

## Testing Ideas

Property-based tests would be perfect here:

```javascript
// Generate random API responses with:
// - Random page sizes (1-15)
// - Random overlaps (0-30% of items)
// - Random empties (5% chance)

property("Final list contains all unique items exactly once")
property("No item appears in final list if not returned by API")
property("List order is stable within a page")
```

Run 10,000 iterations with different API behaviors. If it passes, the solution is solid.
