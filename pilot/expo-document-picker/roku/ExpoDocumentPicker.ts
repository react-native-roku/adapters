/** Expo owns option handling. Roku has no system document picker. */
export default function createExpoDocumentPicker() {
  return {
    async getDocumentAsync(): Promise<never> {
      throw Object.assign(new Error("Document selection is unavailable on Roku"), {
        code: "ERR_UNAVAILABLE",
      });
    },
  };
}
