import { createStore } from '../../lib/store';

/** How a printer is reached (18 "Đường truyền theo nền tảng"). */
export type PrinterConnection = 'preview' | 'lan' | 'bluetooth';

/** Why sending to a printer failed. */
export type TransportErrorCode = 'not_supported' | 'not_connected' | 'send_failed';

/** An error of a transport, with a stable code the screens translate. */
export class TransportError extends Error {
  constructor(readonly code: TransportErrorCode) {
    super(code);
    this.name = 'TransportError';
  }
}

/** Sends bytes to one printer (PRINT-04, 05). Each platform has its own implementations (D-24). */
export interface PrintTransport {
  readonly connection: PrinterConnection;
  /** Opens the link; PRINT-16 calls it again to reconnect. */
  connect(): Promise<void>;
  send(bytes: Uint8Array): Promise<void>;
}

/** What the preview transport received, newest last (PRINT-14 test print without hardware). */
export const previewOutput = createStore<{ printerId: string; bytes: number; at: string }[]>([]);

/**
 * A printer that prints on screen: jobs succeed and are recorded, so the queue, test print and
 * status can be used and tested without hardware (M3-26, until the spike M3-00).
 */
export function createPreviewTransport(printerId: string): PrintTransport {
  return {
    connection: 'preview',
    connect: () => Promise.resolve(),
    send: (bytes) => {
      previewOutput.set((current) => [
        ...current.slice(-19),
        { printerId, bytes: bytes.length, at: new Date().toISOString() },
      ]);
      return Promise.resolve();
    },
  };
}

/**
 * LAN printing from the web needs a bridge the browser may call from an HTTPS page (O-18).
 * TODO(M3-00): implement once the spike picks localhost bridge, TLS bridge or POS Android.
 */
export function createLanTransport(): PrintTransport {
  return {
    connection: 'lan',
    connect: () => Promise.reject(new TransportError('not_supported')),
    send: () => Promise.reject(new TransportError('not_supported')),
  };
}

/**
 * Web Bluetooth only reaches BLE printers; classic Bluetooth needs Web Serial or a bridge (18).
 * TODO(M3-00): implement after testing the shop's printer (O-03).
 */
export function createBluetoothTransport(): PrintTransport {
  return {
    connection: 'bluetooth',
    connect: () => Promise.reject(new TransportError('not_supported')),
    send: () => Promise.reject(new TransportError('not_supported')),
  };
}
