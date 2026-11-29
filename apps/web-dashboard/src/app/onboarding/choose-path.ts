import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandLogo, Card, CardBody, CardTitle, Icon } from '#/ui';

/** Where Skooltrak takes requests from schools that want to join (IAM-001 FR .17). */
export const DEMO_REQUEST_MAILTO =
  'mailto:info@skooltrak.com?subject=' + encodeURIComponent('Quiero llevar Skooltrak a mi institución');

/**
 * Onboarding entry for someone who signed up without an invitation (IAM-001 FR .17).
 * Organizations are created by platform admins with an invitation, so there is no
 * "create a school" path here: people join an existing school or link a child.
 */
@Component({
  selector: 'app-choose-path',
  imports: [Card, CardBody, CardTitle, BrandLogo, RouterLink, Icon],
  template: `
    <div class="min-h-screen flex flex-col bg-surface-0">
      <header class="p-4 md:p-6 flex items-center justify-between">
        <ui-brand-logo class="h-8 md:h-10" />
      </header>

      <main class="flex-1 flex flex-col items-center justify-center p-6">
        <div class="w-full max-w-xl space-y-8 animate-fade-in">
          <div class="space-y-2 text-center">
            <h1 class="text-2xl md:text-3xl font-bold text-ink-strong">Encuentra tu escuela</h1>
            <p class="text-ink-muted">Únete como docente, estudiante o acudiente de una escuela que ya usa Skooltrak.</p>
          </div>

          <div class="flex flex-col gap-4">
            <a uiCard routerLink="/onboarding/join-school">
              <div uiCardBody class="flex-row items-center gap-4">
                <span class="w-12 h-12 shrink-0 rounded-full bg-action-subtle flex items-center justify-center">
                  <ui-icon name="building-2" class="text-2xl text-primary" />
                </span>
                <span class="flex-1 flex flex-col gap-1">
                  <h2 uiCardTitle>Unirme a una escuela</h2>
                  <span class="text-sm text-ink-muted">Busca tu escuela y elige tu rol.</span>
                </span>
                <ui-icon name="chevron-right" class="text-xl text-ink-muted" />
              </div>
            </a>

            <a uiCard routerLink="/onboarding/verify-parent">
              <div uiCardBody class="flex-row items-center gap-4">
                <span class="w-12 h-12 shrink-0 rounded-full bg-action-subtle flex items-center justify-center">
                  <ui-icon name="key-round" class="text-2xl text-primary" />
                </span>
                <span class="flex-1 flex flex-col gap-1">
                  <h2 uiCardTitle>Tengo un código de mi hijo</h2>
                  <span class="text-sm text-ink-muted">Vincula a tu hijo con el código de matrícula.</span>
                </span>
                <ui-icon name="chevron-right" class="text-xl text-ink-muted" />
              </div>
            </a>
          </div>

          <section
            aria-labelledby="demo-title"
            class="rounded-box border border-dashed border-line-strong p-5 flex flex-col gap-1"
          >
            <h2 id="demo-title" class="font-semibold text-ink-strong">¿Quieres llevar Skooltrak a tu institución?</h2>
            <p class="text-sm text-ink-body">
              Las escuelas nuevas se activan con nuestro equipo. Escríbenos y te enviaremos la invitación de
              administrador.
            </p>
            <a [href]="demoRequestHref" class="link link-primary self-start mt-1 text-sm font-semibold">
              Solicitar una demostración
            </a>
          </section>
        </div>
      </main>

      <footer class="p-4 md:p-6 flex justify-center border-t border-line bg-surface-1/80 backdrop-blur-sm">
        <p class="text-sm text-ink-muted">
          ¿Necesitas ayuda?
          <a href="mailto:soporte@skooltrak.com" class="link link-primary">Contactar soporte</a>
        </p>
      </footer>
    </div>
  `,
  styles: `
    .animate-fade-in {
      animation: fadeIn 0.3s ease-out;
    }
    @keyframes fadeIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `,
})
export default class ChoosePath {
  protected readonly demoRequestHref = DEMO_REQUEST_MAILTO;
}
