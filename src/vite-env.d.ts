/// <reference types="vite/client" />

declare module 'mammoth/mammoth.browser.js' {
  const mammoth: {
    convertToHtml: (
      input: { arrayBuffer: ArrayBuffer },
      options?: Record<string, unknown>
    ) => Promise<{ value: string; messages: Array<{ type: string; message: string }> }>;
  };
  export default mammoth;
}
