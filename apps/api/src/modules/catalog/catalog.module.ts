import { Module } from '@nestjs/common';

import { BranchesModule } from '../branches/branches.module.js';
import { MediaModule } from '../media/media.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { BranchMenuController } from './branch-menu.controller.js';
import { BranchMenuRepository } from './branch-menu.repository.js';
import { BranchMenuService } from './branch-menu.service.js';
import { CatalogEvents } from './catalog-events.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesRepository } from './categories.repository.js';
import { CategoriesService } from './categories.service.js';
import { MenuSnapshotRepository } from './menu-snapshot.repository.js';
import { MenuSnapshotService } from './menu-snapshot.service.js';
import { ModifierGroupsController } from './modifier-groups.controller.js';
import { ModifierGroupsRepository } from './modifier-groups.repository.js';
import { ModifierGroupsService } from './modifier-groups.service.js';
import { NotePresetsController } from './note-presets.controller.js';
import { NotePresetsRepository } from './note-presets.repository.js';
import { NotePresetsService } from './note-presets.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsRepository } from './products.repository.js';
import { ProductsService } from './products.service.js';

/** The menu: categories, products, options and branch prices (plans/11-menu.md). */
@Module({
  imports: [BranchesModule, MediaModule, RbacModule, RealtimeModule],
  controllers: [
    BranchMenuController,
    CategoriesController,
    ModifierGroupsController,
    NotePresetsController,
    ProductsController,
  ],
  providers: [
    BranchMenuRepository,
    BranchMenuService,
    CatalogEvents,
    CategoriesRepository,
    CategoriesService,
    MenuSnapshotRepository,
    MenuSnapshotService,
    ModifierGroupsRepository,
    ModifierGroupsService,
    NotePresetsRepository,
    NotePresetsService,
    ProductsRepository,
    ProductsService,
  ],
  exports: [MenuSnapshotService],
})
export class CatalogModule {}
