import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { E2E_API_PORT, E2E_MOBILE_PORT, E2E_EMAIL_FILE, E2E_PUSH_FILE, E2E_STORAGE_PATH, E2E_WEB_PORT, e2eDatabaseUrl } from './scripts/e2e-env';

mkdirSync(dirname(E2E_PUSH_FILE), { recursive: true });
mkdirSync(dirname(E2E_EMAIL_FILE), { recursive: true });

/**
 * The e2e stack is isolated from the dev stack:
 * - API on :3100 and web on :4300 (dev uses :3000 / :4200), so a running dev server is never reused;
 * - the API talks to the e2e database (`skooltrak-e2e` by default), which `prepare-db` rebuilds
 *   and seeds before every run (`nx e2e web-dashboard-e2e` runs it first).
 * Set BASE_URL to test a deployed environment instead (no local servers are started then).
 */
const baseURL = process.env['BASE_URL'] || `http://localhost:${E2E_WEB_PORT}`;

export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src' }),
  use: {
    baseURL,
    // LOC-001-S05: signed-out pages follow the browser's language. Specs that want English set their own.
    locale: 'es-PA',
    trace: 'on-first-retry',
  },
  // Two servers, started outside `nx serve`: Nx shares a running continuous task across processes,
  // so going through `web-dashboard:serve` (which depends on `dashboard-backend:serve`) would wait on
  // a developer's running dev API (dev database) instead of starting the isolated one.
  webServer: process.env['BASE_URL']
    ? undefined
    : [
        {
          command: 'bun nx run dashboard-backend:build --tui=false && node dist/apps/dashboard-backend/main.js',
          url: `http://localhost:${E2E_API_PORT}/api`,
          reuseExistingServer: false,
          cwd: workspaceRoot,
          timeout: 240_000,
          env: {
            // Not PORT: the Angular dev server would take it too and collide with the API.
            API_PORT: String(E2E_API_PORT),
            DATABASE_URL: e2eDatabaseUrl(),
            // MOB-001: the mobile app signs in through Better Auth from its own origin, which must be
            // trusted (on a phone: capacitor://localhost and https://localhost). The web origin is trusted
            // because a password-reset request names it as where the link returns.
            TRUSTED_ORIGINS: [
              process.env['TRUSTED_ORIGINS'],
              `http://localhost:${E2E_WEB_PORT}`,
              `http://localhost:${E2E_MOBILE_PORT}`,
            ]
              .filter(Boolean)
              .join(','),
            // MOB-002: pushes go to a file the mobile specs read, never to Firebase.
            PUSH_SENDER: 'file',
            PUSH_FILE_PATH: E2E_PUSH_FILE,
            // E2e never sends real email: messages go to a file, and the real key from `.env` is blanked.
            EMAIL_SENDER: 'file',
            EMAIL_FILE_PATH: E2E_EMAIL_FILE,
            RESEND_API_KEY: '',
            // STO-001-S15: product photos go to a folder (served by the API), never to the real R2 bucket from `.env`.
            STORAGE_DRIVER: 'file',
            STORAGE_FILE_PATH: E2E_STORAGE_PATH,
          },
        },
        {
          command: 'bun nx run web-dashboard:serve:e2e --excludeTaskDependencies --tui=false',
          url: baseURL,
          reuseExistingServer: false,
          cwd: workspaceRoot,
          timeout: 240_000,
        },
        // MOB-001: the mobile app's web layer in a phone-sized browser, proxied to the same e2e API.
        {
          command: 'bun nx run mobile:serve:e2e --excludeTaskDependencies --tui=false',
          url: `http://localhost:${E2E_MOBILE_PORT}`,
          reuseExistingServer: false,
          cwd: workspaceRoot,
          timeout: 240_000,
        },
      ],
  projects: [
    // Logs every persona in once and saves its storage state (see src/auth.setup.ts).
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
      testIgnore: [/\.after\.spec\.ts$/, /\/mobile\//],
    },
    // MOB-001: specs under src/mobile drive apps/mobile (served on its own port) as a phone would.
    // They sign in through the app itself, so they don't need the `setup` storage states.
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], baseURL: process.env['MOBILE_BASE_URL'] || `http://localhost:${E2E_MOBILE_PORT}` },
      testMatch: /\/mobile\/.*\.spec\.ts$/,
      testIgnore: [/\.after\.spec\.ts$/, /\.after-mentions\.spec\.ts$/, /\.after-store\.spec\.ts$/],
    },
    // MOB-002-S01 writes to Paula, so it runs last, after every spec that counts her messages.
    // One file at a time: these specs all write to Paula, and `notifications.after` counts her
    // unread notifications, which another spec's message would change mid-count.
    {
      name: 'mobile-after',
      workers: 1,
      use: { ...devices['Pixel 7'], baseURL: process.env['MOBILE_BASE_URL'] || `http://localhost:${E2E_MOBILE_PORT}` },
      dependencies: ['after-void'],
      testMatch: /\/mobile\/.*\.after\.spec\.ts$/,
    },
    // COM-006: these four share Tomás's conversation with Paula about Ana. One file at a time: direct-avatars
    // opens it, which marks it read while direct-list counts what is unread. `after` follows this project.
    {
      name: 'after-direct',
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['chromium'],
      testMatch: /direct(-avatars|-list|-reports)?\.after\.spec\.ts$/,
      testIgnore: [/\/mobile\//],
    },
    // Specs that add organization-wide data (e.g. ACA-001-S11 imports a student) run once every other
    // spec has finished, so the counts those specs assert (active students, group sizes) stay stable.
    // Name them `*.after.spec.ts`. Playwright skips this project when `chromium` has failures.
    {
      name: 'after',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-direct'],
      testMatch: /\.after\.spec\.ts$/,
      testIgnore: [/\/mobile\//, /direct(-avatars|-list|-reports)?\.after\.spec\.ts$/, /assignment-(channels|keys|mentions|suggestions)\.after\.spec\.ts$/, /(formatted-text|post-composer|reply-composer|channels-list|attention-panel|channel-page|family-channel-posts|admin-channel-posts|channel-members|forms-editor)\.after\.spec\.ts$/, /finance-(payments|checkout|void)\.after\.spec\.ts$/, /store-(managers|orders|summary|products|editor|photos|template|storefront|cart|child|board|print|family|owed|digital|digital-cancel)\.after\.spec\.ts$/],
    },
    // STO-001-S03 adds managers to "Colegio E2E" and a parent order there, so it runs once `after` is done:
    // `store-activation.after.spec.ts` (STO-001-S02, in `after`) renames, pauses and resets the same store, and
    // asserts that staff and teachers get 403 with no manager rows. The store specs never interleave.
    {
      name: 'after-store-managers',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after'],
      testMatch: /store-managers\.after\.spec\.ts$/,
    },
    // STO-001-S04 works the orders of "Colegio E2E" (moves, cancels one it places itself) and makes Sofía a manager
    // again, so it runs once the managers spec is done and puts T-0001 and T-0002 back to Nuevo in `afterAll`.
    {
      name: 'after-store-orders',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-managers'],
      testMatch: /store-orders\.after\.spec\.ts$/,
    },
    // STO-001-S13 reads the Resumen of "Colegio E2E" and moves T-0001 on, after the orders spec has put the store
    // back and the other specs have placed their own orders (it cancels those so the counts are the seed's).
    {
      name: 'after-store-summary',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-orders'],
      testMatch: /store-summary\.after\.spec\.ts$/,
    },
    // STO-001-S05 works the products and categories of "Colegio E2E" (hides a category, reorders them, tries to show
    // a product with no price) and restores them in `afterAll`, so it runs after the summary spec.
    {
      name: 'after-store-products',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-summary'],
      testMatch: /store-products\.after\.spec\.ts$/,
    },
    // STO-001-S14 edits Polo E2E (sizes, price, stock) and creates a product in "Colegio E2E", then puts Polo back in
    // `afterAll`, so it runs after the products spec.
    {
      name: 'after-store-editor',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-products'],
      testMatch: /store-editor\.after\.spec\.ts$/,
    },
    // STO-001-S15 uploads, changes and removes the photo of Polo E2E (files go to dist/.playwright/e2e-storage) and
    // puts it back to none in `afterAll`, so it runs after the editor spec.
    {
      name: 'after-store-photos',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-editor'],
      testMatch: /store-photos\.after\.spec\.ts$/,
    },
    // STO-001-S06 uses the starter template on the annex (a draft with no products) and on "Colegio E2E", then deletes
    // what it created in `afterAll` and puts the annex back as it found it. It runs after the photos spec.
    {
      name: 'after-store-template',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-photos'],
      testMatch: /store-template\.after\.spec\.ts$/,
    },
    // STO-001-S07 pauses and resumes "Colegio E2E" (and gives it a pickup place) to check the storefront, so it runs
    // after the template spec; its `afterAll` leaves the store open, the pickup as it was and the cart empty.
    {
      name: 'after-store-storefront',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-template'],
      testMatch: /store-storefront\.after\.spec\.ts$/,
    },
    // STO-001-S16 places its own orders in "Colegio E2E" through the UI (card, pay at pickup, a failed payment), cancels
    // or delivers them, turns card off for a while and uses Polo E2E's stock; `afterAll` puts card, the pickup place,
    // the stock (as a change) and the carts back, so it runs after the storefront spec.
    {
      name: 'after-store-cart',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-storefront'],
      testMatch: /store-cart\.after\.spec\.ts$/,
    },
    // STO-001-S08 turns classroom delivery on, buys for Ana and Beto through the UI and the API, moves an order to
    // Listo and cancels what it placed; `afterAll` puts classroom delivery, the notices, the stock and the carts back,
    // so it runs after the cart spec.
    {
      name: 'after-store-child',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-cart'],
      testMatch: /store-child\.after\.spec\.ts$/,
    },
    // STO-001-S17 places its own orders (Ana by classroom, Beto by pickup, Tomás for himself) in "Colegio E2E" through the
    // API, reads them on the board and the Resumen, and cancels them in `afterAll`, which also puts classroom delivery,
    // the stock and the carts back; so it runs after the child spec.
    {
      name: 'after-store-board',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-child'],
      testMatch: /store-board\.after\.spec\.ts$/,
    },
    // STO-001-S18 places its own orders (Ana by classroom, Beto by pickup), moves them to Listo and prints the
    // classroom list and the labels; it cancels them in `afterAll`, which also puts classroom delivery and the stock
    // back, so it runs after the board spec.
    {
      name: 'after-store-print',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-board'],
      testMatch: /store-print\.after\.spec\.ts$/,
    },
    // STO-001-S09 charges Paula's store orders to "Familia E2E", registers and voids payments against those charges
    // and cancels them; it runs after the finance specs whose balances and receipt numbers it would shift
    // (`after-void`) and after the store specs that share the store's settings and stock (`after-store-print`).
    {
      name: 'after-store-family',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-print', 'after-void'],
      testMatch: /store-family\.after\.spec\.ts$/,
    },
    // STO-001-S19 places its own family-account orders on the same account and reads the owed total, so it
    // runs after `after-store-family` (whose delivered, unpaid order stays owing) and restores the switches.
    {
      name: 'after-store-owed',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-family'],
      testMatch: /store-owed\.after\.spec\.ts$/,
    },
    // STO-001-S10 creates its own digital product ("Entrada E2E") through the admin API, buys tickets for Ana and Beto
    // (card, then the family account), moves the event to the past and hides the product at the end. The delivered
    // ticket orders stay for `after-store-digital-cancel` (S20); it restores the switches, the Polo's stock and the
    // carts in `afterAll`.
    {
      name: 'after-store-digital',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-owed'],
      testMatch: /store-digital\.after\.spec\.ts$/,
    },
    // STO-001-S20 cancels the ticket orders `after-store-digital` leaves behind (card, then family account), sets up a
    // paid family-account charge to see saldo a favor, and checks the board's Digital filter and the emails. The
    // product stays hidden with the event next week; it voids the front-desk payment and restores the switches.
    {
      name: 'after-store-digital-cancel',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-store-digital'],
      testMatch: /store-digital-cancel\.after\.spec\.ts$/,
    },
    // STO-001-S11: the store in Paula's app. It changes the stock, the status and the orders of "Colegio E2E", so it
    // runs after the last desktop store spec; and it notifies Paula, so also after `mobile-after`, which counts her
    // unread notifications. STO-001-S12 buys there too; one worker keeps the two specs apart.
    {
      name: 'after-store-mobile',
      workers: 1,
      use: { ...devices['Pixel 7'], baseURL: process.env['MOBILE_BASE_URL'] || `http://localhost:${E2E_MOBILE_PORT}` },
      dependencies: ['after-store-digital-cancel', 'mobile-after'],
      testMatch: /\/mobile\/.*\.after-store\.spec\.ts$/,
    },
    // COM-003-S02 creates assignment Q&A channels on the teacher's course, which the course page's
    // Canales tab counts (ACA-001 FR .29); it runs once `after` is done so those counts stay stable.
    // ACA-003-S01's assignment-keys.after creates assignments too (and so their channels).
    {
      name: 'after-assignments',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after'],
      testMatch: /assignment-(channels|keys)\.after\.spec\.ts$/,
    },
    // FIN-001-S03 pays charges whose balances the FIN-001-S01/S02 specs assert, so it runs once
    // `after` is done.
    {
      name: 'after-finance',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after'],
      testMatch: /finance-payments\.after\.spec\.ts$/,
    },
    // FIN-001-S04 continues S03's receipt numbers and pays the family's remaining charge.
    {
      name: 'after-checkout',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-finance'],
      testMatch: /finance-checkout\.after\.spec\.ts$/,
    },
    // FIN-001-S05 voids the payments S03/S04 made and cancels a charge they paid.
    {
      name: 'after-void',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-checkout'],
      testMatch: /finance-void\.after\.spec\.ts$/,
    },
    // ACA-003-S02 writes messages and channels (and a direct message from Paula, whom the mobile
    // specs count), so it runs once everything else, mobile-after included, is done. ACA-003-S03's
    // suggestions spec creates channels only (no direct messages), and lives here with it.
    {
      name: 'after-mentions',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-assignments', 'mobile-after'],
      testMatch: /assignment-(mentions|suggestions)\.after\.spec\.ts$/,
    },
    // COM-005-S01's formatted-text spec creates a channel the student lists; it runs with the other
    // specs that write messages.
    {
      name: 'after-formatted-text',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-assignments'],
      testMatch: /formatted-text\.after\.spec\.ts$/,
    },
    // COM-005-S02's post-composer spec publishes in channels the course's students list, so it runs after
    // the other message writers.
    {
      name: 'after-post-composer',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-formatted-text'],
      testMatch: /post-composer\.after\.spec\.ts$/,
    },
    // COM-005-S03's reply-composer spec writes replies in two channels of its own and opens the direct and
    // inbox conversations the other specs leave, so it runs after the post composer one.
    {
      name: 'after-reply-composer',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-post-composer'],
      testMatch: /reply-composer\.after\.spec\.ts$/,
    },
    // COM-005-S04's channels-list spec adds a group, a course, an assignment and an archived channel that
    // the teacher and Paula list, so it runs after the other message writers.
    {
      name: 'after-channels-list',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-reply-composer'],
      testMatch: /channels-list\.after\.spec\.ts$/,
    },
    // COM-005-S05's attention-panel spec adds a waiting reply and an unconfirmed post to the teacher's panel,
    // so it runs after the channels-list spec that lists the teacher's channels.
    {
      name: 'after-attention-panel',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-channels-list'],
      testMatch: /attention-panel\.after\.spec\.ts$/,
    },
    // COM-005-S06's channel-page spec adds a waiting reply to the teacher's channels, so it runs after the
    // attention-panel spec, whose panel lists the oldest waiting replies.
    {
      name: 'after-channel-page',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-attention-panel'],
      testMatch: /channel-page\.after\.spec\.ts$/,
    },
    // COM-005-S07's family-home spec posts a confirmation in a group channel Paula's and Ana's homes list, so it
    // runs after the channel-page spec, the last one that writes confirmation posts for them.
    {
      name: 'after-family-channel-posts',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-channel-page'],
      testMatch: /family-channel-posts\.after\.spec\.ts$/,
    },
    // COM-005-S08's admin-home spec posts a confirmation in a group channel and has Paula confirm it, so it runs
    // after the family-home spec, the last one that writes confirmation posts Paula's homes list.
    {
      name: 'after-admin-channel-posts',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-family-channel-posts'],
      testMatch: /admin-channel-posts\.after\.spec\.ts$/,
    },
    // COM-005-S10's members spec creates a channel on the teacher's group; it runs once the channel-page spec is done.
    {
      name: 'after-channel-members',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-channel-page'],
      testMatch: /channel-members\.after\.spec\.ts$/,
    },
    // COM-005-S09's forms-editor spec publishes an assignment (and so its Q&A channel) on the teacher's
    // course, so it runs once the specs that count those are done, at the end of the channel chain.
    {
      name: 'after-forms-editor',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['after-channel-page'],
      testMatch: /forms-editor\.after\.spec\.ts$/,
    },
    // ACA-003-S04: Paula's app shows the chips of a direct message the teacher writes to her. Paula's
    // messages are counted by the other mobile specs, so it runs after `mobile-after` and the
    // ACA-003-S02 spec (which writes to her too).
    {
      name: 'after-mentions-mobile',
      workers: 1,
      use: { ...devices['Pixel 7'], baseURL: process.env['MOBILE_BASE_URL'] || `http://localhost:${E2E_MOBILE_PORT}` },
      dependencies: ['after-mentions'],
      testMatch: /\/mobile\/.*\.after-mentions\.spec\.ts$/,
    },
  ],
});
