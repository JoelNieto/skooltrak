import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AddToCartInput } from './dto/add-to-cart.input';
import { CheckoutStoreInput } from './dto/checkout-store.input';
import { CreateStoreCategoryInput } from './dto/create-store-category.input';
import { CreateStoreProductInput } from './dto/create-store-product.input';
import { ProcessStorePaymentInput } from './dto/process-store-payment.input';
import { UpdateCartItemInput } from './dto/update-cart-item.input';
import { UpdateStoreCategoryInput } from './dto/update-store-category.input';
import { UpdateStoreOrderStatusInput } from './dto/update-store-order-status.input';
import { UpdateStoreProductInput } from './dto/update-store-product.input';
import { StoreProductAdminRow, StoreProductStats } from './entities/store-product.entity';
import { StoreCheckoutOptions } from './entities/store-checkout-options.entity';
import { StoreClassroomList } from './entities/store-classroom-list.entity';
import { StoreReopenState } from './entities/store-school-summary.entity';
import { BOARD_STAGES, BoardStage } from './store-orders';
import { UploadedPhoto } from './store-product-photo';
import { StoreService } from './store.service';

@ApiTags('store')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@Controller('v1/store')
export class StoreController {
  constructor(private readonly storeService: StoreService) {}

  @Get('categories')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Store categories' })
  storeCategories(@Query('schoolId') schoolId: string) {
    return this.storeService.storeCategories(schoolId);
  }

  @Get('products')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Store products' })
  storeProducts(
    @Query('schoolId') schoolId: string,
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.storeService.storeProducts(schoolId, search, categoryId);
  }

  @Get('cart')
  // @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'My cart' })
  myStoreCart(@Query('schoolId') schoolId: string) {
    return this.storeService.myCart(schoolId);
  }

  @Get('orders')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'My orders' })
  myStoreOrders(@Query('schoolId') schoolId: string) {
    return this.storeService.myOrders(schoolId);
  }

  @Post('orders/:id/cancel')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Cancel my own order while it is new (no reason)' })
  cancelMyStoreOrder(@Param('id') id: string) {
    return this.storeService.cancelMyOrder(id);
  }

  @Get('orders/:id')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Order by id' })
  storeOrder(@Param('id') id: string) {
    return this.storeService.storeOrder(id);
  }

  @Get('products/:id')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Product by id' })
  storeProduct(@Param('id') id: string) {
    return this.storeService.storeProduct(id);
  }

  @Post('cart/items')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Add to cart' })
  addToStoreCart(@Body() input: AddToCartInput) {
    return this.storeService.addToCart(input);
  }

  @Patch('cart/items')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Update cart item' })
  updateStoreCartItem(@Body() input: UpdateCartItemInput) {
    return this.storeService.updateCartItem(input);
  }

  @Delete('cart/items/:cartItemId')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Remove cart item' })
  removeStoreCartItem(@Param('cartItemId') cartItemId: string) {
    return this.storeService.removeFromCart(cartItemId);
  }

  @Post('cart/clear')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Clear cart' })
  clearStoreCart(@Body() body: { schoolId: string }) {
    return this.storeService.clearCart(body.schoolId);
  }

  @Get('checkout/options')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Payment methods offered to me in this store' })
  @ApiOkResponse({ type: StoreCheckoutOptions })
  storeCheckoutOptions(
    @Query('schoolId') schoolId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // BR-LOC-001.11: the reason is in the request's language. Appended, so CORS's `Vary: Origin` stays.
    res.vary('Accept-Language');
    return this.storeService.checkoutOptions(schoolId, req.headers['accept-language']);
  }

  @Post('checkout')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Checkout' })
  checkoutStore(@Body() input: CheckoutStoreInput) {
    return this.storeService.checkout(input);
  }

  @Post('payments/process')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Process payment' })
  processStorePayment(@Body() input: ProcessStorePaymentInput) {
    return this.storeService.processPayment(input);
  }

  @Post('schools/:schoolId/reopen-subscription')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Ask to be told when the paused store opens again (not for students)' })
  @ApiOkResponse({ type: StoreReopenState })
  subscribeStoreReopen(@Param('schoolId') schoolId: string) {
    return this.storeService.subscribeReopen(schoolId);
  }

  @Delete('schools/:schoolId/reopen-subscription')
  @RequirePermissions(Perm.VIEW_STORE)
  @ApiOperation({ summary: 'Cancel the notice for when the paused store opens' })
  @ApiOkResponse({ type: StoreReopenState })
  unsubscribeStoreReopen(@Param('schoolId') schoolId: string) {
    return this.storeService.unsubscribeReopen(schoolId);
  }

  @Get('admin/categories')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Admin categories' })
  storeCategoriesAdmin(@Query('schoolId') schoolId: string) {
    return this.storeService.storeCategoriesAdmin(schoolId);
  }

  @Post('admin/categories')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Create category' })
  createStoreCategory(@Body() input: CreateStoreCategoryInput) {
    return this.storeService.createCategory(input);
  }

  @Patch('admin/categories')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Update category' })
  updateStoreCategory(@Body() input: UpdateStoreCategoryInput) {
    return this.storeService.updateCategory(input);
  }

  @Delete('admin/categories/:id')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Delete category' })
  deleteStoreCategory(@Param('id') id: string) {
    return this.storeService.deleteCategory(id);
  }

  @Get('admin/products')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Admin products' })
  @ApiOkResponse({ type: [StoreProductAdminRow] })
  storeProductsAdmin(@Query('schoolId') schoolId: string) {
    return this.storeService.storeProductsAdmin(schoolId);
  }

  @Post('admin/products')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Create product' })
  createStoreProduct(@Body() input: CreateStoreProductInput) {
    return this.storeService.createProduct(input);
  }

  @Patch('admin/products')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Update product' })
  updateStoreProduct(@Body() input: UpdateStoreProductInput) {
    return this.storeService.updateProduct(input);
  }

  @Get('admin/products/:id/stats')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Product stats for the editor side panel' })
  @ApiOkResponse({ type: StoreProductStats })
  storeProductStats(@Param('id') id: string) {
    return this.storeService.productStats(id);
  }

  @Post('admin/products/:id/photo')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  // The 2 MB rule answers 400 in the service; this only stops absurd uploads early.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: "Upload the product's photo: JPEG, PNG or WebP, at most 2 MB (FR-STO-001.13)" })
  @ApiOkResponse({ type: StoreProductAdminRow })
  uploadStoreProductPhoto(@Param('id') id: string, @UploadedFile() file?: UploadedPhoto) {
    return this.storeService.uploadProductPhoto(id, file);
  }

  @Delete('admin/products/:id/photo')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: "Remove the product's photo (FR-STO-001.13)" })
  @ApiOkResponse({ type: StoreProductAdminRow })
  removeStoreProductPhoto(@Param('id') id: string) {
    return this.storeService.removeProductPhoto(id);
  }

  @Delete('admin/products/:id')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Delete product' })
  deleteStoreProduct(@Param('id') id: string) {
    return this.storeService.deleteProduct(id);
  }

  @Get('admin/orders')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Orders board: one stage, 50 per page' })
  @ApiQuery({ name: 'stage', enum: BOARD_STAGES })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'delivery', required: false, enum: ['CLASSROOM', 'PICKUP', 'DIGITAL'] })
  @ApiQuery({ name: 'group', required: false })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'take', required: false, type: Number })
  storeOrdersAdmin(
    @Query('schoolId') schoolId: string,
    @Query('stage') stage: BoardStage,
    @Query('q') q?: string,
    @Query('skip') skip?: string,
    @Query('take') take?: string,
    @Query('delivery') delivery?: string,
    @Query('group') group?: string,
  ) {
    return this.storeService.storeOrdersAdmin(schoolId, stage, q, Number(skip) || 0, Number(take) || undefined, {
      delivery,
      group,
    });
  }

  @Get('admin/orders/groups')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: "Group names in this store's orders, for the board filter (FR-STO-001.10)" })
  @ApiQuery({ name: 'schoolId' })
  @ApiOkResponse({ type: [String] })
  storeOrderGroups(@Query('schoolId') schoolId: string) {
    return this.storeService.storeOrderGroups(schoolId);
  }

  @Get('admin/orders/classroom-list')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Classroom delivery list: ready classroom orders by group (FR-STO-001.10, S18)' })
  @ApiQuery({ name: 'schoolId' })
  @ApiQuery({ name: 'group', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiOkResponse({ type: StoreClassroomList })
  classroomList(@Query('schoolId') schoolId: string, @Query('group') group?: string, @Query('q') q?: string) {
    return this.storeService.classroomList(schoolId, group, q);
  }

  @Patch('admin/orders/status')
  @RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
  @ApiOperation({ summary: 'Update order status' })
  updateStoreOrderStatus(@Body() input: UpdateStoreOrderStatusInput) {
    return this.storeService.updateOrderStatus(input);
  }
}
