import { createElement, forwardRef } from "react";
import { Image as Poster, type ImageProps, type ImageSourcePropType } from "react-native-roku/image";
import type { NativeViewHandle } from "react-native-roku/primitives";
import { RokuHostError } from "react-native-roku/scene";
export * from "./unsupported";

/** Keep one native poster and cache. Expo owns its fit defaults and image references. */
export const Image = Object.assign(
  forwardRef<NativeViewHandle, ImageProps>(function ExpoImage(
    { contentFit = "cover", placeholder, ...props },
    ref,
  ) {
    return createElement(Poster, {
      ...props,
      ref,
      contentFit,
      defaultSource: placeholder ?? props.defaultSource,
    });
  }),
  {
    prefetch: Poster.prefetch,
    clearMemoryCache: async () => false,
    clearDiskCache: async () => false,
    async loadAsync(
      source: ImageSourcePropType | undefined,
      _options?: unknown,
    ): Promise<{
      readonly uri: string;
      readonly width: number;
      readonly height: number;
      readonly scale: number;
      readonly mediaType: null;
      readonly isAnimated: false;
    }> {
      const chosen = source == null ? null : Poster.resolveAssetSource(source);
      if (chosen == null || typeof chosen.uri !== "string")
        throw new RokuHostError("C08_IMAGE_ASSET", "Image.loadAsync needs a source with a URI");
      const { width, height } = (await Poster.getSize(chosen.uri))!;
      return {
        uri: chosen.uri,
        width,
        height,
        scale: chosen.scale ?? 1,
        mediaType: null,
        isAnimated: false,
      };
    },
  },
);

import { View, StyleSheet } from "react-native";
import type { ReactNode } from "react";
export function ImageBackground({
  style,
  imageStyle,
  children,
  ...props
}: ImageProps & {
  imageStyle?: ImageProps["style"];
  children?: ReactNode;
}) {
  return createElement(
    View,
    { style },
    createElement(Image, { ...props, style: [StyleSheet.absoluteFill, imageStyle] }),
    children,
  );
}
