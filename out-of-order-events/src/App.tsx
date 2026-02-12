import React, { useState, useEffect } from 'react';
import './App.css';

interface Event {
  id: string;
  timestamp: number;
  type: 'created' | 'updated' | 'deleted';
}

interface Item {
  id: string;
  lastUpdated: number;
  isDeleted: boolean;
  createdAt: number;
}

// This is where the magic happens - tracking what we know about each item
// We need more than just "is it in the list?" because events arrive chaotically
class EventProcessor {
  private items: Map<string, Item> = new Map();
  
  // We've seen these event IDs before - don't process them again
  private processedEvents: Set<string> = new Set();

  processEvent(event: Event): boolean {
    // Ignore duplicates - the network loves sending things twice
    const eventKey = `${event.id}-${event.timestamp}-${event.type}`;
    if (this.processedEvents.has(eventKey)) {
      console.log(`Skipping duplicate event: ${eventKey}`);
      return false;
    }
    this.processedEvents.add(eventKey);

    const existingItem = this.items.get(event.id);

    switch (event.type) {
      case 'created':
        return this.handleCreate(event, existingItem);
      case 'updated':
        return this.handleUpdate(event, existingItem);
      case 'deleted':
        return this.handleDelete(event, existingItem);
    }
  }

  private handleCreate(event: Event, existing?: Item): boolean {
    // If we already know about this item from a future event, we need to be careful
    if (existing) {
      // Don't resurrect deleted items - delete always wins
      if (existing.isDeleted) {
        console.log(`Item ${event.id} was created but later deleted, ignoring create`);
        return false;
      }
      
      // If we've seen newer updates, this create is ancient history
      if (existing.lastUpdated > event.timestamp) {
        console.log(`Ignoring old create event for ${event.id}`);
        return false;
      }
    }

    // Brand new item, let's add it
    this.items.set(event.id, {
      id: event.id,
      lastUpdated: event.timestamp,
      isDeleted: false,
      createdAt: event.timestamp,
    });
    
    console.log(`Created item ${event.id} at ${event.timestamp}`);
    return true;
  }

  private handleUpdate(event: Event, existing?: Item): boolean {
    // Can't update something that doesn't exist yet (from our perspective)
    // But we'll track it in case the create event shows up late
    if (!existing) {
      console.log(`Got update for unknown item ${event.id}, creating placeholder`);
      this.items.set(event.id, {
        id: event.id,
        lastUpdated: event.timestamp,
        isDeleted: false,
        createdAt: event.timestamp, // Best guess
      });
      return true;
    }

    // Dead items stay dead - no zombie updates allowed
    if (existing.isDeleted) {
      console.log(`Ignoring update to deleted item ${event.id}`);
      return false;
    }

    // Out-of-order update - we've already processed something newer
    if (existing.lastUpdated > event.timestamp) {
      console.log(`Ignoring stale update for ${event.id}`);
      return false;
    }

    // This is the newest info we have, update it
    existing.lastUpdated = event.timestamp;
    console.log(`Updated item ${event.id} at ${event.timestamp}`);
    return true;
  }

  private handleDelete(event: Event, existing?: Item): boolean {
    // We might get a delete before we know the item exists - that's fine
    if (!existing) {
      console.log(`Got delete for unknown item ${event.id}, marking as deleted preemptively`);
      this.items.set(event.id, {
        id: event.id,
        lastUpdated: event.timestamp,
        isDeleted: true,
        createdAt: event.timestamp,
      });
      return true;
    }

    // Already deleted - this is a duplicate delete event
    if (existing.isDeleted) {
      console.log(`Item ${event.id} already deleted`);
      return false;
    }

    // Don't let old delete events override newer updates
    // But this is tricky - if something was updated AFTER being deleted, that's weird
    // In practice, we trust the delete more than updates
    existing.isDeleted = true;
    existing.lastUpdated = Math.max(existing.lastUpdated, event.timestamp);
    console.log(`Deleted item ${event.id} at ${event.timestamp}`);
    return true;
  }

  // Get the current view of the world - only show active items
  getActiveItems(): Item[] {
    // Filter out deleted items and sort by creation time
    return Array.from(this.items.values())
      .filter(item => !item.isDeleted)
      .sort((a, b) => b.createdAt - a.createdAt); // Newest first
  }

  // Debugging - see everything including deleted
  getAllItems(): Item[] {
    return Array.from(this.items.values())
      .sort((a, b) => b.lastUpdated - a.lastUpdated);
  }

  getStats() {
    const all = Array.from(this.items.values());
    return {
      total: all.length,
      active: all.filter(item => !item.isDeleted).length,
      deleted: all.filter(item => item.isDeleted).length,
      eventsProcessed: this.processedEvents.size,
    };
  }
}

function App() {
  const [processor] = useState(() => new EventProcessor());
  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, deleted: 0, eventsProcessed: 0 });
  const [eventLog, setEventLog] = useState<Array<{event: Event, processed: boolean}>>([]);
  const [isSimulating, setIsSimulating] = useState(false);

  // Generate random events to simulate real-world chaos
  const generateRandomEvents = (): Event[] => {
    const events: Event[] = [];
    const itemIds = ['item-1', 'item-2', 'item-3', 'item-4', 'item-5'];
    const now = Date.now();

    // Create some items
    itemIds.forEach((id, index) => {
      events.push({
        id,
        timestamp: now + (index * 1000),
        type: 'created',
      });
    });

    // Update some items
    for (let i = 0; i < 8; i++) {
      events.push({
        id: itemIds[Math.floor(Math.random() * itemIds.length)],
        timestamp: now + 5000 + (i * 800),
        type: 'updated',
      });
    }

    // Delete a couple
    events.push({
      id: itemIds[1],
      timestamp: now + 12000,
      type: 'deleted',
    });

    events.push({
      id: itemIds[3],
      timestamp: now + 14000,
      type: 'deleted',
    });

    // Throw in some duplicates and late arrivals
    events.push({ ...events[0] }); // Duplicate create
    events.push({ ...events[5] }); // Duplicate update
    
    // Late event that should be ignored (update after delete)
    events.push({
      id: itemIds[1],
      timestamp: now + 11000, // Before the delete
      type: 'updated',
    });

    // Shuffle everything to simulate out-of-order delivery
    return events.sort(() => Math.random() - 0.5);
  };

  const startSimulation = () => {
    setIsSimulating(true);
    const events = generateRandomEvents();
    let index = 0;

    const interval = setInterval(() => {
      if (index >= events.length) {
        clearInterval(interval);
        setIsSimulating(false);
        return;
      }

      const event = events[index];
      const wasProcessed = processor.processEvent(event);
      
      setEventLog(prev => [...prev, { event, processed: wasProcessed }]);
      setItems(processor.getActiveItems());
      setStats(processor.getStats());
      
      index++;
    }, 500); // Process one event every 500ms so we can watch it happen
  };

  const reset = () => {
    setEventLog([]);
    setItems([]);
    setStats({ total: 0, active: 0, deleted: 0, eventsProcessed: 0 });
    // Can't reset the processor without recreating it, so just refresh the page
    window.location.reload();
  };

  return (
    <div className="App">
      <div className="container">
        <h1>Out-of-Order Event Processor</h1>
        <p className="subtitle">
          Watch how we handle events arriving in random order, with duplicates and late arrivals
        </p>

        <div className="controls">
          <button 
            onClick={startSimulation} 
            disabled={isSimulating || eventLog.length > 0}
            className="btn btn-primary"
          >
            {isSimulating ? 'Simulation Running...' : 'Start Simulation'}
          </button>
          
          <button 
            onClick={reset} 
            disabled={isSimulating || eventLog.length === 0}
            className="btn btn-secondary"
          >
            Reset
          </button>
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{stats.active}</div>
            <div className="stat-label">Active Items</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.deleted}</div>
            <div className="stat-label">Deleted Items</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.eventsProcessed}</div>
            <div className="stat-label">Events Processed</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{eventLog.length}</div>
            <div className="stat-label">Events Received</div>
          </div>
        </div>

        <div className="split-view">
          <div className="panel">
            <h2>Active Items</h2>
            {items.length === 0 ? (
              <div className="empty-state">No active items yet</div>
            ) : (
              <div className="items-list">
                {items.map(item => (
                  <div key={item.id} className="item-card">
                    <div className="item-id">{item.id}</div>
                    <div className="item-meta">
                      <span>Created: {new Date(item.createdAt).toLocaleTimeString()}</span>
                      <span>Updated: {new Date(item.lastUpdated).toLocaleTimeString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="panel">
            <h2>Event Log</h2>
            {eventLog.length === 0 ? (
              <div className="empty-state">No events yet - start the simulation</div>
            ) : (
              <div className="event-log">
                {eventLog.map((entry, index) => (
                  <div 
                    key={index} 
                    className={`event-entry ${entry.processed ? 'processed' : 'ignored'}`}
                  >
                    <div className="event-header">
                      <span className={`event-type ${entry.event.type}`}>
                        {entry.event.type}
                      </span>
                      <span className={`event-status ${entry.processed ? 'processed' : 'ignored'}`}>
                        {entry.processed ? '✓ Processed' : '✗ Ignored'}
                      </span>
                    </div>
                    <div className="event-details">
                      <span>{entry.event.id}</span>
                      <span className="timestamp">
                        {new Date(entry.event.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
