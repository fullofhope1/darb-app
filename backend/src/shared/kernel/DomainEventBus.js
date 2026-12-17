class DomainEventBus {
  constructor() {
    this.handlers = new Map();
  }

  subscribe(eventName, handler) {
    if (!this.handlers.has(eventName)) {
      this.handlers.set(eventName, []);
    }
    this.handlers.get(eventName).push(handler);
  }

  publish(eventName, payload) {
    const list = this.handlers.get(eventName) || [];
    for (const handler of list) {
      try {
        const res = handler(payload);
        if (res && typeof res.catch === 'function') {
          res.catch((err) => {
            console.error(`[DomainEventBus] Async handler error on ${eventName}:`, err.message);
          });
        }
      } catch (err) {
        console.error(`[DomainEventBus] Handler error on ${eventName}:`, err.message);
      }
    }
  }
}

const domainEventBus = new DomainEventBus();

module.exports = {
  DomainEventBus,
  domainEventBus,
};
