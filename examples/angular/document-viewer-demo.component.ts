import { CUSTOM_ELEMENTS_SCHEMA, Component, type ElementRef, ViewChild } from '@angular/core';
import 'universal-document-viewer';
import type { DocumentLoadedEventDetail, DocumentViewerElement } from 'universal-document-viewer';

@Component({
  selector: 'app-document-viewer-demo',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <section>
      <div style="display: flex; gap: 12px; margin-bottom: 12px; align-items: center;">
        <button type="button" (click)="toggleTheme()">Theme: {{ theme }}</button>
        <input type="file" (change)="onFileSelected($event)" />
        <span>{{ status }}</span>
      </div>

      <document-viewer
        #viewerEl
        [attr.src]="src"
        [attr.filename]="filename"
        [attr.theme]="theme"
        toolbar
        readonly
        fit-mode="width"
        style="width: 100%; height: 620px;"
        (document-loaded)="onLoaded($event)"
      ></document-viewer>
    </section>
  `,
})
export class DocumentViewerDemoComponent {
  @ViewChild('viewerEl', { static: true })
  viewerRef!: ElementRef<DocumentViewerElement>;

  src = '/documents/sample.pdf';
  filename = 'sample.pdf';
  theme: 'light' | 'dark' | 'auto' = 'auto';
  status = 'Idle';

  toggleTheme(): void {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      void this.viewerRef.nativeElement.load(file);
    }
  }

  onLoaded(event: Event): void {
    const detail = (event as CustomEvent<DocumentLoadedEventDetail>).detail;
    this.status = `Loaded ${detail.filename} (${detail.pageCount}p)`;
  }
}
