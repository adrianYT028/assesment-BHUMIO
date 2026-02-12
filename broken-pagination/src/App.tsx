import React, { useState, useEffect } from 'react';
import './App.css';

interface Item {
  id: string;
  title: string;
  description: string;
}

interface ApiResponse {
  items: Item[];
  page: number;
}

// Simulates the broken API - this is deliberately messy like real legacy APIs
class BrokenPaginationAPI {
  private allItems: Item[];
  private pageSize = 10;

  constructor() {
    // Generate a dataset that's not perfectly divisible by page size
    this.allItems = Array.from({ length: 47 }, (_, i) => ({
      id: `item-${i + 1}`,
      title: `Item ${i + 1}`,
      description: `This is the description for item ${i + 1}. It contains some meaningful content.`,
    }));
  }

  // The API has three annoying quirks we need to handle
  async fetchPage(page: number): Promise<ApiResponse> {
    await new Promise(resolve => setTimeout(resolve, 300)); // Simulate network delay

    const startIdx = (page - 1) * this.pageSize;
    let items = this.allItems.slice(startIdx, startIdx + this.pageSize);

    // Quirk #1: Sometimes return fewer items than requested
    // Maybe the query optimizer had a bad day, who knows
    if (Math.random() > 0.6 && items.length > 5) {
      const truncateAt = Math.floor(items.length * 0.6);
      items = items.slice(0, truncateAt);
      console.log(`API quirk: Returned only ${items.length} items instead of ${this.pageSize}`);
    }

    // Quirk #2: Occasionally duplicate items across page boundaries
    // Classic off-by-one error in someone's SQL query
    if (page > 1 && Math.random() > 0.5) {
      const prevPageStart = (page - 2) * this.pageSize;
      const overlap = this.allItems.slice(
        prevPageStart + this.pageSize - 2,
        prevPageStart + this.pageSize
      );
      if (overlap.length > 0) {
        items = [...overlap, ...items];
        console.log(`API quirk: Included ${overlap.length} duplicate items from previous page`);
      }
    }

    // Quirk #3: Near the end, be extra unpredictable
    if (startIdx + items.length >= this.allItems.length - 5) {
      // Sometimes return empty even though more items exist
      if (Math.random() > 0.7) {
        console.log('API quirk: Returning empty response despite more items existing');
        return { items: [], page };
      }
    }

    return { items, page };
  }

  getTotalCount(): number {
    return this.allItems.length;
  }
}

function App() {
  const [api] = useState(() => new BrokenPaginationAPI());
  const [items, setItems] = useState<Item[]>([]);
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [emptyResponseCount, setEmptyResponseCount] = useState(0);
  const [stats, setStats] = useState({
    totalRequests: 0,
    itemsReceived: 0,
    duplicatesFiltered: 0,
  });

  // Load initial data
  useEffect(() => {
    loadMore();
  }, []); // Only run once on mount

  const loadMore = async () => {
    // Don't fire multiple requests simultaneously
    if (isLoading || !hasMore) {
      return;
    }

    setIsLoading(true);

    try {
      const response = await api.fetchPage(currentPage);
      
      setStats(prev => ({
        ...prev,
        totalRequests: prev.totalRequests + 1,
        itemsReceived: prev.itemsReceived + response.items.length,
      }));

      // Handle empty responses - but don't give up immediately
      if (response.items.length === 0) {
        const newEmptyCount = emptyResponseCount + 1;
        setEmptyResponseCount(newEmptyCount);

        // If we get 2 empty responses in a row, we're really at the end
        // One empty response might just be API flakiness
        if (newEmptyCount >= 2) {
          console.log('Got 2 consecutive empty responses, stopping pagination');
          setHasMore(false);
        } else {
          console.log('Got empty response, trying next page anyway');
          setCurrentPage(prev => prev + 1);
        }
        setIsLoading(false);
        return;
      }

      // Reset empty response counter - we got data
      setEmptyResponseCount(0);

      // Filter out duplicates using the Set
      const newItems: Item[] = [];
      let duplicateCount = 0;

      response.items.forEach(item => {
        if (!seenIds.has(item.id)) {
          newItems.push(item);
          seenIds.add(item.id);
        } else {
          duplicateCount++;
        }
      });

      if (duplicateCount > 0) {
        console.log(`Filtered out ${duplicateCount} duplicate items`);
        setStats(prev => ({
          ...prev,
          duplicatesFiltered: prev.duplicatesFiltered + duplicateCount,
        }));
      }

      // Add only the unique new items
      if (newItems.length > 0) {
        setItems(prev => [...prev, ...newItems]);
      }

      // Move to next page for subsequent loads
      setCurrentPage(prev => prev + 1);

      // Heuristic for end detection:
      // If we got items but ALL of them were duplicates, we might be at the end
      // This happens when the API is looping back on itself
      if (newItems.length === 0 && response.items.length > 0) {
        console.log('All items were duplicates - likely at the end');
        setHasMore(false);
      }

    } catch (error) {
      console.error('Failed to load page:', error);
      // On error, maybe retry? For now just stop
      setHasMore(false);
    } finally {
      setIsLoading(false);
    }
  };

  const reset = () => {
    setItems([]);
    setSeenIds(new Set());
    setCurrentPage(1);
    setHasMore(true);
    setEmptyResponseCount(0);
    setStats({ totalRequests: 0, itemsReceived: 0, duplicatesFiltered: 0 });
  };

  return (
    <div className="App">
      <div className="container">
        <h1>Broken Pagination Handler</h1>
        <p className="subtitle">
          Dealing with an API that sometimes lies about what page it's on
        </p>

        <div className="stats-banner">
          <div className="stat">
            <span className="stat-label">Items Displayed:</span>
            <span className="stat-value">{items.length}</span>
          </div>
          <div className="stat">
            <span className="stat-label">API Calls:</span>
            <span className="stat-value">{stats.totalRequests}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Items Received:</span>
            <span className="stat-value">{stats.itemsReceived}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Duplicates Filtered:</span>
            <span className="stat-value danger">{stats.duplicatesFiltered}</span>
          </div>
          <div className="stat">
            <span className="stat-label">Actual Total:</span>
            <span className="stat-value">{api.getTotalCount()}</span>
          </div>
        </div>

        <div className="items-grid">
          {items.map(item => (
            <div key={item.id} className="item-card">
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <span className="item-id">{item.id}</span>
            </div>
          ))}
        </div>

        {items.length === 0 && !isLoading && (
          <div className="empty-state">
            No items loaded yet - something went wrong
          </div>
        )}

        <div className="actions">
          {hasMore ? (
            <button
              onClick={loadMore}
              disabled={isLoading}
              className="btn btn-primary"
            >
              {isLoading ? 'Loading...' : 'Load More'}
            </button>
          ) : (
            <div className="end-message">
              ✓ You've reached the end! Loaded {items.length} unique items.
            </div>
          )}

          <button
            onClick={reset}
            className="btn btn-secondary"
            disabled={isLoading}
          >
            Reset
          </button>
        </div>

        <div className="info-box">
          <h3>What's happening behind the scenes:</h3>
          <ul>
            <li>API randomly returns fewer items than the page size (watch "Items Received" vs page size)</li>
            <li>Some items appear in multiple pages (check "Duplicates Filtered")</li>
            <li>Near the end, API might return empty even though more items exist</li>
            <li>We track every ID we've seen to prevent duplicates from appearing</li>
            <li>We only stop when we get 2 consecutive empty responses OR all items are duplicates</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default App;
