export interface NkeysApi {
  readonly platform: string;
}

declare global {
  interface Window {
    readonly nkeys: NkeysApi;
  }
}
