// Expo 58 declares two classes in Image.types.d.ts but emits an empty
// Image.types.js. Preserve the types without promising runtime constructors.
export type * from "#expo-image-types";
export type { ImageNativeModule, ImageRef } from "#expo-image-types";
export { Image, ImageBackground, useImage } from "#expo-image-types";
