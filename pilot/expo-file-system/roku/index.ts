// The package root resolves here. Keep the five values in sync with Expo's enum
// without importing the native entry or reaching into its private files.
export const FileMode = {
  ReadWrite: "rw",
  ReadOnly: "r",
  WriteOnly: "w",
  Append: "wa",
  Truncate: "wt",
} as const;
type FileMode = (typeof FileMode)[keyof typeof FileMode];


function unavailable(): never {
  throw Object.assign(new Error("Opening a user document is unavailable on Roku"), {
    code: "ERR_UNAVAILABLE",
  });
}

/** Shared imports are safe. A channel cannot open user documents by URI. */
export class File {
  constructor(_uri: string) {
    unavailable();
  }

  get size(): never {
    return unavailable();
  }

  open(_mode?: FileMode): never {
    return unavailable();
  }
}
