/** Roku has no system document picker. Never manufacture a picked file or cancellation. */
export async function getDocumentAsync(): Promise<never> {
  throw Object.assign(new Error("Document selection is unavailable on Roku"), {
    code: "ERR_UNAVAILABLE",
  });
}
