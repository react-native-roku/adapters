type ErrorLike = { message: string; key?: string };
type KeyValuePair = [string, string | null];

type Platform = {
  storage(section: string): {
    keys(): Promise<string[]>;
    read(key: string): Promise<string | null>;
    write(key: string, value: string | null): Promise<void>;
  };
};
type Pair = readonly [string, string];
type Done = (errors?: ErrorLike[]) => void;
type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseObject(json: string): JsonObject {
  const value: unknown = JSON.parse(json);
  if (!isObject(value))
    throw new Error("AsyncStorage can only merge JSON objects");
  return value;
}

// Native merge replaces arrays and scalars. Treat every JSON key as data.
function merge(previous: JsonObject, patch: JsonObject): JsonObject {
  const result: JsonObject = Object.assign(Object.create(null), previous);
  for (const [key, value] of Object.entries(patch)) {
    const old = result[key];
    result[key] = isObject(old) && isObject(value) ? merge(old, value) : value;
  }
  return result;
}

function toError(error: unknown): ErrorLike {
  return { message: error instanceof Error ? error.message : String(error) };
}

export default function createRNCAsyncStorage(platform: Platform) {
  // Keep the section used by existing Roku apps across provider changes.
  const store = platform.storage("preferences");
  let tail = Promise.resolve();

  // Serialize whole batches so merges cannot lose concurrent writes.
  function enqueue(work: () => Promise<void>) {
    tail = tail.then(work).catch((error) => {
      // eslint-disable-next-line no-console
      console.error("[AsyncStorage] A storage callback threw an error.", error);
    });
  }

  function batch<T extends string | Pair>(
    items: readonly T[],
    apply: (item: T) => Promise<void>,
    done: Done
  ) {
    enqueue(async () => {
      const errors: ErrorLike[] = [];
      for (const item of items) {
        try {
          await apply(item);
        } catch (error) {
          const key = typeof item === "string" ? item : item[0];
          errors.push({ ...toError(error), key });
        }
      }
      done(errors.length ? errors : undefined);
    });
  }

  async function mergeItem([key, value]: Pair) {
    const old = await store.read(key);
    const next =
      old === null
        ? value
        : JSON.stringify(merge(parseObject(old), parseObject(value)));
    await store.write(key, next);
  }

  return {
    multiGet(
      keys: readonly string[],
      done: (errors: ErrorLike[] | undefined, values: KeyValuePair[]) => void
    ) {
      const values: KeyValuePair[] = [];
      batch(
        keys,
        async (key) => {
          values.push([key, await store.read(key)]);
        },
        (errors) => done(errors, values)
      );
    },
    multiSet(entries: readonly Pair[], done: Done) {
      batch(entries, ([key, value]) => store.write(key, value), done);
    },
    multiRemove(keys: readonly string[], done: Done) {
      batch(keys, (key) => store.write(key, null), done);
    },
    multiMerge(entries: readonly Pair[], done: Done) {
      batch(entries, mergeItem, done);
    },
    getAllKeys(done: (error?: ErrorLike, keys?: string[]) => void) {
      enqueue(async () => {
        let keys;
        try {
          keys = await store.keys();
        } catch (error) {
          done(toError(error));
          return;
        }
        done(undefined, keys);
      });
    },
    clear(done: (error?: ErrorLike) => void) {
      enqueue(async () => {
        try {
          for (const key of await store.keys()) await store.write(key, null);
        } catch (error) {
          done(toError(error));
          return;
        }
        done(undefined);
      });
    },
  };
}
