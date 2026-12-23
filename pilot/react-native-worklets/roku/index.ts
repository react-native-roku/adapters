import { warnOnce } from "react-native-roku/native";

/**
 * `react-native-worklets` on Roku. SceneGraph and React share one JavaScript
 * runtime, so there is no UI thread to move work to. Work that the library
 * would run "on the UI thread" or on a worker runtime runs here, one turn
 * later, in the order it was scheduled; `*Sync` and `executeOnUIRuntimeSync`
 * run it before returning. Nothing is serialized, so a function closes over
 * the same objects it was created with.
 */
type Work<TArgs extends unknown[], TResult> = (...args: TArgs) => TResult;

function warnTaskFailure() {
  warnOnce(
    "worklet-scheduled-task",
    "C32_WORKLET_TASK",
    "A scheduled worklet failed. Later work still runs.",
  );
}

/** Run `task` after the current JavaScript turn, in scheduling order. */
function later(task: () => unknown): void {
  void Promise.resolve().then(task).catch(warnTaskFailure);
}

/** The kinds of JavaScript runtime the library names; Roku has only the first. */
export const RuntimeKind = Object.freeze({ ReactNative: 1, UI: 2, Worker: 3 } as const);
export type RuntimeKind = (typeof RuntimeKind)[keyof typeof RuntimeKind];
export const UIRuntimeId = RuntimeKind.UI;
export const getRuntimeKind = (): RuntimeKind => RuntimeKind.ReactNative;
export const isRNRuntime = (): boolean => true;
export const isUIRuntime = (): boolean => false;
export const isWorkerRuntime = (): boolean => false;
export const isWorkletRuntime = (): boolean => false;
/** No function is compiled into a worklet, so none is one. */
export const isWorkletFunction = (_value?: unknown): boolean => false;
export const isBundleModeEnabled = (): boolean => false;
export const toggleSlowAnimationsOnUIRuntime = (_enable?: boolean): void => undefined;
export const getCurrentThreadId = (): string => "1";

/** SceneGraph and React share one JS runtime; these calls execute on that runtime. */
export function runOnUISync<TArgs extends unknown[], TResult>(
  work: Work<TArgs, TResult>,
  ...args: TArgs
): TResult {
  return work(...args);
}
export function executeOnUIRuntimeSync<TArgs extends unknown[], TResult>(
  work: Work<TArgs, TResult>,
): Work<TArgs, TResult> {
  return work;
}
export const runOnRNSync = runOnUISync;
export function scheduleOnRN<TArgs extends unknown[]>(
  work: (...args: TArgs) => unknown,
  ...args: TArgs
): void {
  later(() => work(...args));
}
export function runOnJS<TArgs extends unknown[], TResult>(
  work: Work<TArgs, TResult>,
): Work<TArgs, void> {
  return (...args) => scheduleOnRN(work, ...args);
}
/** Runs `work` a turn later, as the library runs it on the UI thread. */
export const scheduleOnUI = scheduleOnRN;
export const runOnUI = runOnJS;
export function runOnUIAsync<TArgs extends unknown[], TResult>(
  work: Work<TArgs, TResult>,
  ...args: TArgs
): Promise<TResult> {
  return Promise.resolve().then(() => work(...args));
}

/** A named place to run work. On Roku every runtime is the one JS runtime. */
export interface WorkletRuntime {
  readonly name: string;
  readonly id: number;
}
let nextRuntimeId = 4;
// Never retain the named runtime object or its user-supplied name.
const runtimeIds = new Set<number>();
export function createWorkletRuntime(
  config?: string | { name?: string; initializer?: () => void },
  initializer?: () => void,
): WorkletRuntime {
  const name = (typeof config === "string" ? config : config?.name) ?? "anonymous";
  const start = typeof config === "string" ? initializer : (config?.initializer ?? initializer);
  const runtime = Object.freeze({ name, id: nextRuntimeId++ });
  runtimeIds.add(runtime.id);
  if (start) scheduleOnUI(start);
  return runtime;
}
export function abortWorkletRuntime(runtimeId: number): boolean {
  return runtimeIds.delete(runtimeId);
}
export function scheduleOnRuntime<TArgs extends unknown[]>(
  _runtime: WorkletRuntime | number,
  work: (...args: TArgs) => unknown,
  ...args: TArgs
): void {
  scheduleOnUI(work, ...args);
}
export const scheduleOnRuntimeWithId = scheduleOnRuntime;
export function runOnRuntime<TArgs extends unknown[]>(
  _runtime: WorkletRuntime,
  work: (...args: TArgs) => unknown,
): (...args: TArgs) => void {
  return runOnUI(work);
}
export function runOnRuntimeSync<TArgs extends unknown[], TResult>(
  _runtime: WorkletRuntime | number,
  work: Work<TArgs, TResult>,
  ...args: TArgs
): TResult {
  return work(...args);
}
export const runOnRuntimeSyncWithId = runOnRuntimeSync;
export function runOnRuntimeAsync<TArgs extends unknown[], TResult>(
  _runtime: WorkletRuntime | number,
  work: Work<TArgs, TResult>,
  ...args: TArgs
): Promise<TResult> {
  return runOnUIAsync(work, ...args);
}
export const runOnRuntimeAsyncWithId = runOnRuntimeAsync;

/** Values are not copied between runtimes, so making one shareable returns it. */
export const makeShareable = <T>(value: T): T => value;
export const makeShareableCloneRecursive = makeShareable;
export const makeShareableCloneOnUIRecursive = makeShareable;
export const createSerializable = makeShareable;
export const createShareable = <T>(_runtime: unknown, value: T): T => value;
export const isShareable = (_value?: unknown): boolean => false;
export const isShareableRef = (_value?: unknown): boolean => false;
export const isSerializableRef = (_value?: unknown): boolean => false;
export const isSynchronizable = (value?: unknown): boolean =>
  !!value && typeof value === "object" && "getBlocking" in value;
export const callMicrotasks = (): void => undefined;

/** A value two runtimes could read and write; here it is one variable. */
export interface Synchronizable<T> {
  getDirty(): T;
  getBlocking(): T;
  setBlocking(value: T | ((previous: T) => T)): void;
  lock(): void;
  unlock(): void;
}
export function createSynchronizable<T>(initial: T): Synchronizable<T> {
  let current = initial;
  return {
    getDirty: () => current,
    getBlocking: () => current,
    setBlocking: (value) => {
      current = typeof value === "function" ? (value as (previous: T) => T)(current) : value;
    },
    lock: () => undefined,
    unlock: () => undefined,
  };
}

// Use the upstream signatures without a runtime import. A native resolver
// can select featureFlags.native.ts even for an explicit .ts request.
type Flags = typeof import("react-native-worklets");
export const getStaticFeatureFlag: Flags["getStaticFeatureFlag"] = () => false;
export const getDynamicFeatureFlag: Flags["getDynamicFeatureFlag"] = () => false;
export const setDynamicFeatureFlag: Flags["setDynamicFeatureFlag"] = () => undefined;
