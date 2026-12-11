import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { SchoolContext } from '#/shared';
import { manageStoreGuard } from './guards/manage-store.guard';

/** `/store/manage/:schoolId/productos` for the current school; `categories` opens the *Categorías* sheet there. */
function productsTableUrl(categories = false) {
  const schoolId = inject(SchoolContext).currentSchoolId();
  const router = inject(Router);
  if (!schoolId) return router.parseUrl('/store/manage');
  return router.parseUrl(`/store/manage/${schoolId}/productos${categories ? '?categorias=1' : ''}`);
}

export const STORE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/store-layout'),
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./pages/catalog') },
      { path: 'product/:id', loadComponent: () => import('./pages/product-detail') },
      { path: 'cart', loadComponent: () => import('./pages/cart-page') },
      { path: 'checkout', loadComponent: () => import('./pages/checkout') },
      { path: 'order-confirmation/:id', loadComponent: () => import('./pages/order-confirmation') },
      { path: 'orders', loadComponent: () => import('./pages/orders-list') },
      { path: 'orders/:id', loadComponent: () => import('./pages/order-detail') },
      {
        path: 'admin',
        canActivate: [manageStoreGuard],
        loadComponent: () => import('./admin/store-admin'),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'products' },
          // STO-001-S05: the products table lives in the store's back office, keyed by school.
          { path: 'products', pathMatch: 'full', redirectTo: () => productsTableUrl() },
          { path: 'products/new', loadComponent: () => import('./admin/product-form') },
          { path: 'products/:id/edit', loadComponent: () => import('./admin/product-form') },
          { path: 'categories', pathMatch: 'full', redirectTo: () => productsTableUrl(true) },
          {
            // STO-001-S04: the orders board lives in the store's back office, keyed by school.
            path: 'orders',
            pathMatch: 'full',
            redirectTo: () => {
              const schoolId = inject(SchoolContext).currentSchoolId();
              return inject(Router).parseUrl(schoolId ? `/store/manage/${schoolId}/pedidos` : '/store/manage');
            },
          },
        ],
      },
    ],
  },
];
