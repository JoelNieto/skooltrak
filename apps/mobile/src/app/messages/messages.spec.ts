import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Messages } from './messages';

// jsdom has no modal <dialog>: a small stand-in with the same open / close contract.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** MOB-005-S03, FR-MOB-005.10: *Escribir* in Mensajes opens the recipient sheet. */
describe('Messages: Escribir (FR-MOB-005.10)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Messages>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await flush();
    }
  }

  async function render(inputs: Record<string, string> = {}): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [Messages],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Messages);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await settle();
    http.expectOne('/api/v1/communication/channels').flush([]);
    http.expectOne('/api/v1/communication/direct').flush([]);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  const dialog = (el: HTMLElement) => el.querySelector('mob-new-message-sheet dialog');

  afterEach(() => {
    http.match(() => true);
  });

  it('is a button that opens the sheet "Nuevo mensaje", and nothing is requested before', async () => {
    const el = await render();
    const write = el.querySelector<HTMLButtonElement>('[data-testid="write"]');
    expect(write?.tagName).toBe('BUTTON');
    expect(write?.textContent).toContain('Escribir');
    expect(dialog(el)?.hasAttribute('open')).toBe(false);
    http.expectNone('/api/v1/home/parent/children');

    write?.click();
    await settle();
    expect(dialog(el)?.hasAttribute('open')).toBe(true);
    expect(el.querySelector('mob-new-message-sheet h2')?.textContent).toContain('Nuevo mensaje');
    http.expectOne('/api/v1/home/parent/children');
  });

  it('the old /messages/new address (?escribir=1) opens the sheet and clears the query', async () => {
    const el = await render({ escribir: '1' });
    expect(dialog(el)?.hasAttribute('open')).toBe(true);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], {
      queryParams: { escribir: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });
});
