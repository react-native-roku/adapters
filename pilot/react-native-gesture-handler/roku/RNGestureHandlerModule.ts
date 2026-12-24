/** The remote delivers focus and Select to React Native. No touch stream
 * exists to recognise gestures, and there is no separate UI runtime. */
export default function createGestureHandlerModule() {
  const views = new Map<number, number | null>();
  return {
    createGestureHandler(_name: string, tag: number) {
      views.set(tag, null);
    },
    attachGestureHandler(tag: number, view: number) {
      if (views.has(tag)) views.set(tag, view);
    },
    dropGestureHandler(tag: number) {
      views.delete(tag);
    },
    setGestureHandlerConfig() {},
    updateGestureHandlerConfig() {},
    configureRelations() {},
    flushOperations() {},
    installUIRuntimeBindings: () => false,
  };
}
