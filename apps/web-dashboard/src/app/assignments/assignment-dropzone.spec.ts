import { assignmentsEn } from './i18n/assignments.en';
import { assignmentsEs } from './i18n/assignments.es';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideI18n } from '../core/i18n/i18n';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { RAW_KEY, speakEnglish } from '../testing/language';

import AssignmentDropzone from './assignment-dropzone';
import { fileOf } from '../testing/file';

describe('AssignmentDropzone', () => {
  let fixture: ComponentFixture<AssignmentDropzone>;
  const text = () => screenText(fixture.nativeElement);
  const drop = (...files: File[]) => {
    fixture.componentInstance.onDrop({
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
      dataTransfer: { files },
    } as never);
    fixture.detectChanges();
  };
  const render = (inputs: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(AssignmentDropzone);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideI18n()] }));

  afterEach(() => (document.documentElement.lang = 'es'));

  it('reads in Spanish @FR-LOC-001.7', () => {
    render({ maxSize: 50 * 1024 * 1024 });

    for (const expected of ['Arrastra y suelta archivos aquí o', 'Seleccionar archivo', 'Tamaño máximo: 50 MB'])
      expect(text()).toContain(expected);
  });

  it('refuses a file that is too big or of another type, in Spanish', () => {
    render({ maxSize: 1024 });
    drop(fileOf('grande.pdf', 2048));
    expect(text()).toContain('Archivo demasiado grande: grande.pdf. Máximo permitido: 1.0 KB');

    render({ accept: '.pdf' });
    drop(fileOf('foto.png', 3, 'image/png'));
    expect(text()).toContain('Tipo de archivo no permitido: foto.png');
  });

  it('lists the chosen file and offers more when it takes several', () => {
    render({ multiple: true });
    drop(fileOf('tarea.pdf'));

    expect(text()).toContain('tarea.pdf');
    expect(text()).toContain('Agregar más archivos');
  });

  it('reads in English, refusals and buttons included @FR-LOC-001.7', async () => {
    render({ maxSize: 1024 });
    await speakEnglish();
    fixture.detectChanges();
    expect(text()).toContain('Drag and drop files here or');
    expect(text()).toContain('Choose file');
    expect(text()).toContain('Maximum size: 1.0 KB');

    drop(fileOf('grande.pdf', 2048));
    expect(text()).toContain('File too large: grande.pdf. Maximum: 1.0 KB');
    drop(fileOf('tarea.pdf'));
    expect(text()).toContain('Remove tarea.pdf');
    expect(spanishLeft(text(), differing(assignmentsEs.dropzone, assignmentsEn.dropzone) as object)).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  });

  it('keeps a refusal on screen in the language it is switched to', async () => {
    render({ accept: '.pdf' });
    drop(fileOf('foto.png', 3, 'image/png'));
    await speakEnglish();
    fixture.detectChanges();

    expect(text()).toContain('File type not allowed: foto.png');
  });
});
