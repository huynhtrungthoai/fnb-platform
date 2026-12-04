import { Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';

import {
  createKitchenStationSchema,
  kitchenRoutingSchema,
  kitchenStationSchema,
  replaceKitchenRoutesSchema,
  updateKitchenStationSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { KitchenStationsService } from './kitchen-stations.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateKitchenStation,
  KitchenRouting,
  KitchenStation,
  ReplaceKitchenRoutes,
  UpdateKitchenStation,
} from '@fnb/contract';

/** Kitchen stations and routing of the branch in `X-Branch-Id` (KDS-01 → 03, M4-07). */
@Controller('kitchen')
export class KitchenStationsController {
  constructor(private readonly stations: KitchenStationsService) {}

  @RequirePermission('kitchen.view')
  @ZResponse(kitchenRoutingSchema, { summary: 'Stations of the branch and their routes' })
  @Get('routing')
  routing(@Auth() auth: AuthContext): Promise<KitchenRouting> {
    return this.stations.routing(requireBranchId(auth));
  }

  @RequirePermission('kitchen.manage_stations')
  @Audited('kitchen_station.create')
  @ZResponse(kitchenStationSchema, { summary: 'Add a station, last in the list' })
  @Post('stations')
  create(
    @Auth() auth: AuthContext,
    @ZBody(createKitchenStationSchema) body: CreateKitchenStation,
  ): Promise<KitchenStation> {
    return this.stations.create(requireBranchId(auth), body, auth.userId);
  }

  @RequirePermission('kitchen.manage_stations')
  @Audited('kitchen_station.update')
  @ZResponse(kitchenStationSchema)
  @Patch('stations/:id')
  update(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(updateKitchenStationSchema) body: UpdateKitchenStation,
  ): Promise<KitchenStation> {
    return this.stations.update(requireBranchId(auth), id, body);
  }

  @RequirePermission('kitchen.manage_stations')
  @Audited('kitchen_station.delete')
  @HttpCode(204)
  @Delete('stations/:id')
  remove(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<void> {
    return this.stations.remove(requireBranchId(auth), id);
  }

  @RequirePermission('kitchen.manage_stations')
  @Audited('kitchen_routing.update')
  @ZResponse(kitchenRoutingSchema, { summary: 'Replace every route of the branch (KDS-02)' })
  @Put('routes')
  replaceRoutes(
    @Auth() auth: AuthContext,
    @ZBody(replaceKitchenRoutesSchema) body: ReplaceKitchenRoutes,
  ): Promise<KitchenRouting> {
    return this.stations.replaceRoutes(requireBranchId(auth), body);
  }
}
