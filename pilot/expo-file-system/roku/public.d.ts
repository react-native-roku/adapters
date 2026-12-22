// Only expose runtime values implemented by this Roku entry.
export type {
  DirectoryCreateOptions,
  DirectoryInfo,
  DownloadOptions,
  DownloadPauseState,
  DownloadProgress,
  DownloadTaskOptions,
  DownloadTaskState,
  FileCanPreviewOptions,
  FileCreateOptions,
  FileDigestAlgorithm,
  FileInfo,
  FilePreviewCollectionOptions,
  FilePreviewOptions,
  FileWriteOptions,
  InfoOptions,
  NetworkTaskSessionType,
  PathInfo,
  PickFileCanceledResult,
  PickFileGeneralOptions,
  PickFileOptions,
  PickMultipleFilesOptions,
  PickMultipleFilesResult,
  PickMultipleFilesSuccessResult,
  PickSingleFileOptions,
  PickSingleFileResult,
  PickSingleFileSuccessResult,
  RelocationOptions,
  UploadOptions,
  UploadProgress,
  UploadResult,
  UploadTaskState,
  WatchEvent,
  WatchEventType,
  WatchOptions,
  WatchSubscription,
} from "expo-file-system/next";
export { FileMode } from "expo-file-system/next";
/** Construction throws ERR_UNAVAILABLE on Roku. Shared callers can guard document access. */
export declare class File {
  constructor(uri: string);
  readonly size: number;
  open: import("expo-file-system/next").File["open"];
}
