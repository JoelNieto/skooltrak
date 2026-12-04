import { bootstrapApplication } from '@angular/platform-browser';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { enablePressedStates } from './app/core/pressed';

enablePressedStates();

bootstrapApplication(App, appConfig)
  // FR-MOB-001.10: tell Capgo this web bundle started. A bundle that never gets here is rolled back
  // to the previous working one automatically.
  .then(() => CapacitorUpdater.notifyAppReady())
  .catch((err) => console.error(err));
