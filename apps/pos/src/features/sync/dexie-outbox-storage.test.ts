import { afterEach, describe, it } from 'vitest';

import { outboxStorageContract } from '@fnb/pos-core';

import { createPosDatabase } from '../../lib/db';
import { createDexieOutboxStorage } from './dexie-outbox-storage';

import type { PosDatabase } from '../../lib/db';

const opened: PosDatabase[] = [];
let counter = 0;

afterEach(async () => {
  await Promise.all(opened.splice(0).map((database) => database.delete()));
});

describe('createDexieOutboxStorage', () => {
  for (const contractCase of outboxStorageContract) {
    it(contractCase.name, async () => {
      counter += 1;
      const database = createPosDatabase(`outbox-contract-${counter}`);
      opened.push(database);
      await contractCase.run(createDexieOutboxStorage(database));
    });
  }
});
