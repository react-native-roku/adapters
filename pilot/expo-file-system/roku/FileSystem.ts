import { UnavailabilityError } from "expo-modules-core";

function unavailable(name: string): never {
  throw new UnavailabilityError("expo-file-system", name);
}

function unavailableClass(name: string) {
  return class {
    constructor() { unavailable(name); }
  };
}

/** Expo owns its path utilities, enums and public classes. The channel has
 * no user filesystem, so opening a resource fails at the native boundary. */
export default function createFileSystem() {
  return {
    FileSystemFile: class extends unavailableClass("File") {
      get size() { return unavailable("File.size"); }
      open() { return unavailable("File.open"); }
    },
    FileSystemDirectory: unavailableClass("Directory"),
    FileSystemWatcher: unavailableClass("watch"),
    FileSystemDownloadTask: unavailableClass("DownloadTask"),
    FileSystemUploadTask: unavailableClass("UploadTask"),
    get documentDirectory() { return unavailable("Paths.document"); },
    get cacheDirectory() { return unavailable("Paths.cache"); },
    get bundleDirectory() { return unavailable("Paths.bundle"); },
    get totalDiskSpace() { return unavailable("Paths.totalDiskSpace"); },
    get availableDiskSpace() { return unavailable("Paths.availableDiskSpace"); },
    info: () => unavailable("Paths.info"),
    pickFileAsync: async () => unavailable("pickFileAsync"),
    pickDirectoryAsync: async () => unavailable("pickDirectoryAsync"),
    downloadFileAsync: async () => unavailable("downloadFileAsync"),
    cancelDownloadAsync: () => unavailable("cancelDownloadAsync"),
    canPreview: async () => false,
    preview: async () => unavailable("preview"),
  };
}
