import { describe, it } from 'vitest';

import { createMemoryOutboxStorage } from './memory-storage.js';
import { outboxStorageContract } from './storage-contract.js';

describe('createMemoryOutboxStorage', () => {
  for (const contractCase of outboxStorageContract) {
    it(contractCase.name, () => contractCase.run(createMemoryOutboxStorage()));
  }
});
