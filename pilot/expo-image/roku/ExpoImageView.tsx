import { forwardRef } from "react";
import { Image as Poster, type ImageProps, type ImageLoadEvent } from "react-native-roku/image";
import type { NativeViewHandle } from "react-native-roku/primitives";
import { sourceForView } from "./ExpoImage";

type Props = Omit<ImageProps, "onLoad" | "contentPosition"> & {
  contentPosition?: { top?: string | number; left?: string | number };
  onLoad?: (event: { nativeEvent: {
    cacheType: "none"; source: ImageLoadEvent["source"] & { mediaType: null };
  } }) => void;
};

export default function createImageView() {
  return forwardRef<NativeViewHandle, Props>(function ExpoImageView(
    { source, placeholder, contentPosition, onLoad, onLoadEnd: _end, ...props }, ref,
  ) {
    // ExpoImage.js ends the load itself after either onLoad or onError.
    const centered = contentPosition?.top === "50%" && contentPosition.left === "50%";
    return <Poster {...props} ref={ref}
      source={sourceForView(source)} placeholder={sourceForView(placeholder)}
      contentPosition={centered ? "center" : contentPosition}
      onLoad={event => onLoad?.({ nativeEvent: {
        cacheType: "none", source: { ...event.source, mediaType: null },
      } })}
    />;
  });
}
