import { SharedRef, UnavailabilityError } from "expo-modules-core";
import { Image as Poster, type ImageSourcePropType } from "react-native-roku/image";
import { RokuHostError } from "react-native-roku/scene";

// Expo passes a numeric ID to the view. Its hooks release references, but
// callers of loadAsync can also let them be garbage collected.
let nextID = 0;
const sources = new Map<number, WeakRef<{ uri: string }> | string>();
export function sourceForView(value: ImageSourcePropType | undefined) {
  if (typeof value !== "number") return value;
  const entry = sources.get(value);
  return typeof entry === "string" ? entry : entry?.deref()?.uri;
}

class ImageRef extends SharedRef<"image"> {
  nativeRefType = "image";
  readonly __expo_shared_object_id__ = ++nextID;
  readonly mediaType = null;
  readonly #source: { uri: string };
  constructor(uri: string, readonly width: number, readonly height: number, readonly scale: number) {
    super();
    this.#source = { uri };
    const id = this.__expo_shared_object_id__;
    // Some hosts lack finalizers. Reclaim dead IDs in batches.
    if (id % 32 === 0) {
      for (const [key, entry] of sources)
        if (typeof entry !== "string" && !entry.deref()) sources.delete(key);
    }
    sources.set(id, typeof WeakRef === "function" ? new WeakRef(this.#source) : uri);
  }
  release() {
    sources.delete(this.__expo_shared_object_id__);
    super.release();
  }
}

const unavailable = (method: string) => async () => {
  throw new UnavailabilityError("ExpoImage", method);
};

export default function createExpoImage() {
  return {
    Image: ImageRef,
    async loadAsync(source: ImageSourcePropType) {
      const resolved = Poster.resolveAssetSource(source);
      if (!resolved?.uri)
        throw new RokuHostError("C08_IMAGE_ASSET", "Image.loadAsync needs a source with a URI");
      const { width, height } = (await Poster.getSize(resolved.uri))!;
      return new ImageRef(resolved.uri, width, height, resolved.scale);
    },
    prefetch: Poster.prefetch,
    clearMemoryCache: async () => false,
    clearDiskCache: async () => false,
    getCachePathAsync: async () => null,
    readFromCacheAsync: async () => null,
    writeToCacheAsync: unavailable("writeToCacheAsync"),
    generateBlurhashAsync: unavailable("generateBlurhashAsync"),
    generateThumbhashAsync: unavailable("generateThumbhashAsync"),
    configureCache() { throw new UnavailabilityError("ExpoImage", "configureCache"); },
    ViewPrototypes: {
      ExpoImage: {
        startAnimating: unavailable("startAnimating"),
        stopAnimating: unavailable("stopAnimating"),
        lockResourceAsync: unavailable("lockResourceAsync"),
        unlockResourceAsync: unavailable("unlockResourceAsync"),
        reloadAsync: unavailable("reloadAsync"),
      },
    },
  };
}
