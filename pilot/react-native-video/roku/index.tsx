/** Roku-only ref additions. The upstream component still normalizes props, creates
 * RCTVideo, translates its events and handles the standard ref methods. */
import React, { forwardRef, useImperativeHandle, useRef, useState } from "react";
// Use the installed library's React Native entry without re-entering our root override.
import UpstreamVideo, { type ReactVideoProps, type VideoRef } from "react-native-video/src/index";
import type { RokuVideoHandle, RokuVideoEvents, RokuVideoRef } from "./public";

export * from "react-native-video/src/index";
export { resolveRokuFormat as resolveRokuVideoFormat } from "./source";
export type { RokuVideoHandle, RokuVideoEvents, RokuVideoRef } from "./public";
export const Video = forwardRef<RokuVideoRef, ReactVideoProps & RokuVideoEvents>((props, ref) => {
  const base = useRef<VideoRef>(null);
  const native = useRef<RokuVideoHandle>(null);
  useImperativeHandle(ref, () => ({
    ...base.current!,
    hasActiveSource: () => native.current?.hasActiveSource() ?? false,
    getDownloadedTimeRanges: () => native.current?.getDownloadedTimeRanges(),
  }));
  // v6 keeps the declarative source prop when setSource changes the native stream.
  // Use the actual load event so the loader follows both kinds of replacement.
  const [loadedURI, setLoadedURI] = useState<string>();
  const loader = props.renderLoader;
  const forwarded: ReactVideoProps & { rokuHandle: typeof native } = {
    ...props,
    rokuHandle: native,
    onLoadStart(event) {
      setLoadedURI(event.uri);
      props.onLoadStart?.(event);
    },
    renderLoader:
      typeof loader === "function"
        ? (args) =>
            loader(
              loadedURI && (typeof args.source !== "object" || args.source?.uri !== loadedURI)
                ? { ...args, source: { uri: loadedURI } }
                : args,
            )
        : loader,
  };
  return <UpstreamVideo {...forwarded} ref={base} />;
});
Video.displayName = "RokuVideo";
export default Video;
