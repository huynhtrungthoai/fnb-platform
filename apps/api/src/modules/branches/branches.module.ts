import { Module } from '@nestjs/common';

import { BranchesController } from './branches.controller.js';
import { BranchesRepository } from './branches.repository.js';
import { BranchesService } from './branches.service.js';
import { DocumentNumbersService } from './document-numbers.service.js';

/** Branches, branch settings (CORE-01, CORE-02) and the document counters of a branch (M3-41). */
@Module({
  controllers: [BranchesController],
  providers: [BranchesRepository, BranchesService, DocumentNumbersService],
  exports: [BranchesService, DocumentNumbersService],
})
export class BranchesModule {}
