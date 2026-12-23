import { isRunningInExpoGo } from "expo";
import { Asset } from "expo-asset";
import Constants from "expo-constants";
import { randomUUID, AESEncryptionKey } from "expo-crypto";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { getLoadedFonts } from "expo-font";
import { parse } from "expo-linking";
import { EventEmitter } from "expo-modules-core";
import * as secure from "expo-secure-store";
import * as splash from "expo-splash-screen";
import { openAuthSessionAsync } from "expo-web-browser";
import { makeMutable } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { checks as storage } from "./storage";

export const still = "pkg:/still.png";

function unavailable(run, code = "ERR_UNAVAILABLE") {
  return async () => {
    try { await run(); }
    catch (error) {
      if (error.code === code) return { unsupported: code };
      throw error;
    }
    return false;
  };
}

export const checks = {
  ...storage,
  isRunningInExpoGo: () => isRunningInExpoGo() === false,
  async downloadAsync() {
    const asset = Asset.fromURI(still);
    await asset.downloadAsync();
    return asset.localUri === still;
  },
  executionEnvironment: () => Constants.executionEnvironment === "bare",
  randomUUID: () => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(randomUUID()),
  "AES.generate": unavailable(() => AESEncryptionKey.generate()),
  getDocumentAsync: unavailable(() => getDocumentAsync()),
  File: unavailable(() => new File("file:///document")),
  getLoadedFonts: () => Array.isArray(getLoadedFonts()),
  parse: () => parse("libref://app/details?id=42").queryParams?.id === "42",
  emit() {
    const emitter = new EventEmitter();
    const seen = [];
    const subscription = emitter.addListener("sample", n => seen.push(n));
    emitter.emit("sample", 42);
    subscription.remove();
    emitter.emit("sample", 7);
    return seen.length === 1 && seen[0] === 42;
  },
  async "write-read-delete"() {
    const key = "librefSample";
    await secure.setItemAsync(key, "sample");
    const read = await secure.getItemAsync(key);
    await secure.deleteItemAsync(key);
    return read === "sample" && await secure.getItemAsync(key) === null;
  },
  getItem: unavailable(() => secure.getItem("librefSample")),
  async "hold-hide"() {
    const held = await splash.preventAutoHideAsync();
    await splash.hideAsync();
    return held === true;
  },
  openAuthSessionAsync: unavailable(() => openAuthSessionAsync("libref://login", "libref://return"), "ERR_WEB_BROWSER_UNAVAILABLE"),
  makeMutable() {
    const shared = makeMutable(2);
    shared.value += 3;
    return shared.value === 5;
  },
  scheduleOnRN: () => new Promise(resolve => scheduleOnRN(value => resolve(value === 42), 42)),
};
