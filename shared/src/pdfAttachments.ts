// Reads the files embedded in a diploma PDF (diploma-vc.json and ankorimi.json).
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from "pdf-lib";

export const VC_ATTACHMENT = "diploma-vc.json";
export const RECEIPT_ATTACHMENT = "ankorimi.json";

export async function extractPdfAttachments(pdf: Uint8Array): Promise<Record<string, Uint8Array>> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const out: Record<string, Uint8Array> = {};
  const embedded = doc.catalog.lookupMaybe(PDFName.of("Names"), PDFDict)?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  const walk = (node: PDFDict, depth: number) => {
    if (depth > 16) return;
    const names = node.lookupMaybe(PDFName.of("Names"), PDFArray);
    if (names) {
      for (let i = 0; i + 1 < names.size(); i += 2) {
        const name = names.lookup(i);
        const spec = names.lookup(i + 1);
        if (!(spec instanceof PDFDict) || !(name instanceof PDFString || name instanceof PDFHexString)) continue;
        const file = spec.lookupMaybe(PDFName.of("EF"), PDFDict)?.lookup(PDFName.of("F"));
        if (file instanceof PDFRawStream) out[name.decodeText()] = decodePDFRawStream(file).decode();
      }
    }
    const kids = node.lookupMaybe(PDFName.of("Kids"), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) {
      const kid = kids.lookup(i);
      if (kid instanceof PDFDict) walk(kid, depth + 1);
    }
  };
  if (embedded) walk(embedded, 0);
  return out;
}

/** Pulls the credential and the receipt out of a diploma PDF. */
export async function readDiplomaPdf(pdf: Uint8Array): Promise<{ vc: unknown; receipt?: unknown }> {
  const files = await extractPdfAttachments(pdf);
  const text = (name: string) => (files[name] ? new TextDecoder().decode(files[name]) : undefined);
  const vc = text(VC_ATTACHMENT);
  if (!vc) throw new Error(`PDF-ja nuk ka të bashkëngjitur ${VC_ATTACHMENT}; nuk është diplomë KADIS.`);
  const receipt = text(RECEIPT_ATTACHMENT);
  return { vc: JSON.parse(vc), receipt: receipt ? JSON.parse(receipt) : undefined };
}
