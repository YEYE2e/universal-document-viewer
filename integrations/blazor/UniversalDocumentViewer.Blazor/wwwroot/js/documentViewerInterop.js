let registrationPromise = null;
const instances = new Map();

/**
 * Ensures the standalone <document-viewer> custom element is registered once,
 * resolving assets relative to this module so subpath deployments work automatically.
 */
export async function ensureRegistered() {
  if (customElements.get('document-viewer')) {
    return;
  }
  if (!registrationPromise) {
    const entryUrl = new URL('../udv/index.js', import.meta.url).href;
    registrationPromise = import(entryUrl);
  }
  await registrationPromise;
}

export async function initialize(element, dotNetRef, options) {
  await ensureRegistered();
  await customElements.whenDefined('document-viewer');

  const workerBaseUrl = new URL('../udv/workers/', import.meta.url).href;
  element.workerBaseUrl = workerBaseUrl;

  if (options?.conversionEndpoint) {
    const providerUrl = new URL('../udv/providers/gotenberg.js', import.meta.url).href;
    const { GotenbergConversionProvider } = await import(providerUrl);
    element.conversionProvider = new GotenbergConversionProvider({
      endpointUrl: options.conversionEndpoint,
      credentials: options.conversionCredentials || 'same-origin',
    });
  }

  dispose(element);

  const forward = (eventName, methodName) => {
    const handler = (event) => {
      if (!dotNetRef) return;
      dotNetRef.invokeMethodAsync(methodName, event.detail ?? {}).catch(() => {
        // Circuit may be disconnecting during navigation
      });
    };
    element.addEventListener(eventName, handler);
    return () => element.removeEventListener(eventName, handler);
  };

  const cleanups = [
    forward('document-loading', 'NotifyLoading'),
    forward('document-loaded', 'NotifyLoaded'),
    forward('document-error', 'NotifyError'),
    forward('document-page-change', 'NotifyPageChange'),
    forward('document-zoom-change', 'NotifyZoomChange'),
    forward('document-download', 'NotifyDownload'),
    forward('document-print', 'NotifyPrint'),
    forward('document-destroyed', 'NotifyDestroyed'),
  ];

  instances.set(element, cleanups);

  if (options?.src) {
    await element.load(options.src, {
      filename: options.filename || undefined,
      mimeType: options.mimeType || undefined,
    });
  }
}

export async function loadUrl(element, url, filename, mimeType) {
  await ensureRegistered();
  await element.load(url, {
    filename: filename || undefined,
    mimeType: mimeType || undefined,
  });
}

export async function loadBytes(element, bytes, filename, mimeType) {
  await ensureRegistered();
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  await element.load(data, {
    filename: filename || undefined,
    mimeType: mimeType || undefined,
  });
}

export async function goToPage(element, page) {
  await element?.goToPage?.(page);
}

export async function setZoom(element, zoom) {
  await element?.setZoom?.(zoom);
}

export async function rotate(element, degrees) {
  await element?.rotate?.(degrees);
}

export async function printDocument(element) {
  await element?.print?.();
}

export function downloadDocument(element) {
  element?.download?.();
}

export function dispose(element) {
  if (!element) return;
  const cleanups = instances.get(element);
  if (cleanups) {
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // Ignore
      }
    }
    instances.delete(element);
  }
}
