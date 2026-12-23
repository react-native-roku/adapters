import { getRandomValues, randomUUID, digestStringAsync, digest } from "react-native-roku/primitives";
import { createExpoCrypto, type CryptoSource } from "./crypto.ts";

export default function createExpoCryptoModule() {
  return createExpoCrypto({ getRandomValues, randomUUID, digestStringAsync, digest } as unknown as CryptoSource);
}
