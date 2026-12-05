import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';

import {
  completeGoodsReceiptSchema,
  createGoodsReceiptSchema,
  goodsReceiptSchema,
  reverseStockDocumentSchema,
  supplierPaymentInputSchema,
  updateGoodsReceiptSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { GoodsReceiptsService } from './goods-receipts.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CompleteGoodsReceipt,
  CreateGoodsReceipt,
  GoodsReceipt,
  ReverseStockDocument,
  SupplierPaymentInput,
  UpdateGoodsReceipt,
} from '@fnb/contract';

/** Goods receipts of the branch in `X-Branch-Id` (INV-20 → 22, 25, M6-06). */
@Controller('inventory/goods-receipts')
export class GoodsReceiptsController {
  constructor(private readonly receipts: GoodsReceiptsService) {}

  @RequirePermission('inventory.view')
  @ZResponse(goodsReceiptSchema)
  @Get(':id')
  get(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<GoodsReceipt> {
    return this.receipts.get(auth, requireBranchId(auth), id);
  }

  @RequirePermission('inventory.receive')
  @Audited('goods_receipt.create')
  @ZResponse(goodsReceiptSchema, { summary: 'Create a draft goods receipt (PN-…)' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createGoodsReceiptSchema) body: CreateGoodsReceipt,
  ): Promise<GoodsReceipt> {
    return this.receipts.create(auth, requireBranchId(auth), body);
  }

  @RequirePermission('inventory.receive')
  @Audited('goods_receipt.update')
  @ZResponse(goodsReceiptSchema)
  @Patch(':id')
  update(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(updateGoodsReceiptSchema) body: UpdateGoodsReceipt,
  ): Promise<GoodsReceipt> {
    return this.receipts.update(auth, requireBranchId(auth), id, body);
  }

  @RequirePermission('inventory.receive')
  @Audited('goods_receipt.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<void> {
    return this.receipts.remove(auth, requireBranchId(auth), id);
  }

  @RequirePermission('inventory.receive')
  @Audited('goods_receipt.complete')
  @ZResponse(goodsReceiptSchema, { summary: 'Book the receipt into the stock (INV-21)' })
  @HttpCode(200)
  @Post(':id/complete')
  complete(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(completeGoodsReceiptSchema) body: CompleteGoodsReceipt,
  ): Promise<GoodsReceipt> {
    return this.receipts.complete(auth, requireBranchId(auth), id, body);
  }

  @RequirePermission('inventory.receive')
  @Audited('goods_receipt.pay')
  @ZResponse(goodsReceiptSchema, { summary: 'Pay the supplier from a fund (INV-22)' })
  @HttpCode(200)
  @Post(':id/pay')
  pay(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(supplierPaymentInputSchema) body: SupplierPaymentInput,
  ): Promise<GoodsReceipt> {
    return this.receipts.pay(auth, requireBranchId(auth), id, body);
  }

  @RequirePermission('inventory.adjust')
  @Audited('goods_receipt.reverse')
  @ZResponse(goodsReceiptSchema, { summary: 'Reverse a completed receipt (INV-25)' })
  @HttpCode(200)
  @Post(':id/reverse')
  reverse(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(reverseStockDocumentSchema) body: ReverseStockDocument,
  ): Promise<GoodsReceipt> {
    return this.receipts.reverse(auth, requireBranchId(auth), id, body.reason);
  }
}
