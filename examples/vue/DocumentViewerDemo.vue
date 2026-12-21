<script setup lang="ts">
import { ref } from 'vue';
import 'universal-document-viewer';
import type { DocumentLoadedEventDetail, DocumentViewerElement } from 'universal-document-viewer';

const viewerRef = ref<DocumentViewerElement | null>(null);
const status = ref('Idle');
const theme = ref<'auto' | 'light' | 'dark'>('auto');

function onLoaded(event: Event): void {
  const detail = (event as CustomEvent<DocumentLoadedEventDetail>).detail;
  status.value = `Loaded ${detail.filename} (${detail.format})`;
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    void viewerRef.value?.load(file);
  }
}
</script>

<template>
  <section>
    <div style="display: flex; gap: 12px; margin-bottom: 12px; align-items: center">
      <button type="button" @click="theme = theme === 'dark' ? 'light' : 'dark'">
        Theme: {{ theme }}
      </button>
      <input type="file" @change="onFileChange" />
      <span>{{ status }}</span>
    </div>

    <document-viewer
      ref="viewerRef"
      src="/documents/sample.pdf"
      filename="sample.pdf"
      :theme="theme"
      toolbar="true"
      readonly
      fit-mode="width"
      style="width: 100%; height: 620px"
      @document-loaded="onLoaded"
    />
  </section>
</template>
