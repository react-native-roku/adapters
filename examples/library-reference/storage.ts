import storage from "@react-native-async-storage/async-storage";

const keys = ["librefA", "librefB"];
const key = keys[0];
const values = [[key, '{"a":1}'], [keys[1], "two"]];
const seed = () => storage.multiSet(values);

export const checks = {
  async "write-read-remove"() {
    await storage.setItem(key, "saved");
    const read = await storage.getItem(key);
    await storage.removeItem(key);
    return read === "saved" && await storage.getItem(key) === null;
  },
  async mergeItem() {
    await storage.setItem(key, values[0][1]);
    await storage.mergeItem(key, '{"b":2}');
    const obj = JSON.parse(await storage.getItem(key));
    return obj.a === 1 && obj.b === 2;
  },
  async multiSet() {
    await seed();
    return await storage.getItem(key) === values[0][1] && await storage.getItem(keys[1]) === "two";
  },
  async multiGet() {
    await seed();
    return JSON.stringify(await storage.multiGet(keys)) === JSON.stringify(values);
  },
  async multiMerge() {
    await seed();
    await storage.multiMerge([[key, '{"b":2}']]);
    const obj = JSON.parse(await storage.getItem(key));
    return obj.a === 1 && obj.b === 2;
  },
  async getAllKeys() {
    await seed();
    const all = await storage.getAllKeys();
    return keys.every(k => all.includes(k));
  },
  async multiRemove() {
    await seed();
    await storage.multiRemove(keys);
    return (await storage.multiGet(keys)).every(([, v]) => v === null);
  },
  async clear() {
    // The app has its own registry namespace. Refuse to clear unfamiliar data even there.
    await seed();
    if ((await storage.getAllKeys()).some(k => !keys.includes(k))) throw Error("Unexpected data");
    await storage.clear();
    return (await storage.getAllKeys()).length === 0;
  },
};
