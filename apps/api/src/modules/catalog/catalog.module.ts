import { Module, RequestMethod } from '@nestjs/common';
import { raw } from 'express';

import { MAX_MENU_IMPORT_BYTES, XLSX_MEDIA_TYPE } from '@fnb/contract';

import { AppError } from '../../common/errors/app-error.js';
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
import { MenuExcelController } from './menu-excel.controller.js';
import { MenuExcelService } from './menu-excel.service.js';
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

import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import type { NextFunction } from 'express';
import type { IncomingMessage, ServerResponse } from 'node:http';

const readWorkbookBody = raw({ type: XLSX_MEDIA_TYPE, limit: MAX_MENU_IMPORT_BYTES });

/** Reads the raw workbook of a menu import; over the limit becomes `413 IMPORT_FILE_TOO_LARGE`. */
function rawWorkbookBody(
  request: IncomingMessage,
  response: ServerResponse,
  next: NextFunction,
): void {
  // The request is the IncomingMessage Node created; the rule cannot see through the middleware type.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  readWorkbookBody(request, response, (error?: unknown) => {
    if (error) {
      next(
        new AppError('IMPORT_FILE_TOO_LARGE', 'Workbook too large', {
          params: { maxBytes: MAX_MENU_IMPORT_BYTES },
          cause: error,
        }),
      );
      return;
    }
    next();
  });
}

/** The menu: categories, products, options and branch prices (plans/11-menu.md). */
@Module({
  imports: [BranchesModule, MediaModule, RbacModule, RealtimeModule],
  controllers: [
    BranchMenuController,
    CategoriesController,
    MenuExcelController,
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
    MenuExcelService,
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
export class CatalogModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Imports are raw workbook bytes; the global parser only reads JSON.
    consumer.apply(rawWorkbookBody).forRoutes({ path: 'menu/import', method: RequestMethod.POST });
  }
}
