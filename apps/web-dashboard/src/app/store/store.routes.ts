import { inject } from '@angular/core';
import { CanActivateFn, Params, Router, Routes } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { withTexts } from '../core/i18n/with-texts';
import { translatedTitle } from '../core/title.strategy';
import { StoreApiService } from './store-api.service';

/** LOC-001-S14: the buyer's texts, downloaded before a store screen opens. */
export const storeTexts = () => import('./i18n/store.texts').then((m) => m.STORE_TEXTS);

/**
 * Sends a legacy `/store/:schoolSlug/admin/*` link to the store's back office. The school comes from the
 * `:schoolSlug` param (a fresh page load has no `SchoolContext` yet); a failed lookup lands on `/store/manage`.
 */
export function legacyAdminRedirect(target: (params: Params) => string): CanActivateFn {
  return (route) => {
    const router = inject(Router);
    const slug = route.paramMap.get('schoolSlug') ?? route.parent?.paramMap.get('schoolSlug');
    const fallback = router.parseUrl('/store/manage');
    if (!slug) return fallback;
    return inject(StoreApiService)
      .publicSchoolBySlug(slug)
      .pipe(
        map((school) =>
          school?.id ? router.parseUrl(`/store/manage/${encodeURIComponent(school.id)}/${target(route.params)}`) : fallback,
        ),
        catchError(() => of(fallback)),
      );
  };
}

export const STORE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/store-layout'),
    ...withTexts(storeTexts),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./pages/catalog'),
        data: translatedTitle('storeTitles.catalog'),
      },
      {
        path: 'product/:id',
        loadComponent: () => import('./pages/product-detail'),
        data: translatedTitle('storeTitles.product'),
      },
      { path: 'cart', loadComponent: () => import('./pages/cart-page'), data: translatedTitle('storeTitles.cart') },
      { path: 'checkout', loadComponent: () => import('./pages/checkout'), data: translatedTitle('storeTitles.checkout') },
      {
        path: 'order-confirmation',
        loadComponent: () => import('./pages/order-confirmation'),
        data: translatedTitle('storeTitles.confirmation'),
      },
      { path: 'orders', loadComponent: () => import('./pages/orders-list'), data: translatedTitle('storeTitles.orders') },
      {
        path: 'orders/:id',
        loadComponent: () => import('./pages/order-detail'),
        data: translatedTitle('storeTitles.order'),
      },
      {
        path: 'admin',
        // STO-001-S14: the old admin shell is gone; every page under it redirects to the store's back office.
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'products' },
          // STO-001-S05: the products table lives in the store's back office, keyed by school.
          { path: 'products', pathMatch: 'full', canActivate: [legacyAdminRedirect(() => 'productos')], children: [] },
          { path: 'products/new', pathMatch: 'full', canActivate: [legacyAdminRedirect(() => 'productos/nuevo')], children: [] },
          {
            path: 'products/:id/edit',
            pathMatch: 'full',
            canActivate: [legacyAdminRedirect((p) => `productos/${encodeURIComponent(p['id'])}`)],
            children: [],
          },
          { path: 'categories', pathMatch: 'full', canActivate: [legacyAdminRedirect(() => 'productos?categorias=1')], children: [] },
          // STO-001-S04: the orders board lives in the store's back office, keyed by school.
          { path: 'orders', pathMatch: 'full', canActivate: [legacyAdminRedirect(() => 'pedidos')], children: [] },
        ],
      },
    ],
  },
];
