import type { BindingEdit, EditOutcome, ManagerApp, ManagerLook } from '../shared/managerTypes';

export interface NkeysManagerApi {
  readonly platform: string;
  /** Every app's shortcuts, merged across layers, with where each one comes from. */
  apps(): Promise<ManagerApp[]>;
  /** The overlay's theme and accent, so this window matches. */
  look(): Promise<ManagerLook>;
  /** Save a change to the user's shortcut folder; applies to the overlay at once. */
  edit(appId: string, edit: BindingEdit): Promise<EditOutcome>;
  /** Open the user's shortcut folder in Explorer / Finder / the file manager. */
  openFolder(): Promise<void>;
  /** Called when shortcuts or the look change (another edit, a file edited by hand, an import). */
  onChanged(callback: () => void): () => void;
}

declare global {
  interface Window {
    readonly nkeysManager: NkeysManagerApi;
  }
}
