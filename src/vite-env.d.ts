/// <reference types="vite/client" />

declare module 'qrcode-generator' {
  interface QrInstance {
    addData(data: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, col: number): boolean;
  }
  const qrcode: (typeNumber: number, errorCorrectionLevel: string) => QrInstance;
  export default qrcode;
}

declare module 'three/examples/jsm/libs/meshopt_decoder.module.js' {
  export const MeshoptDecoder: {
    ready: Promise<void>;
    supported: boolean;
    decodeBuffer: (...args: unknown[]) => unknown;
  };
}
