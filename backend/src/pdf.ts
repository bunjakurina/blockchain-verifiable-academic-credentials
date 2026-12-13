// The human-readable diploma: an A4 page with the QR code, carrying the sealed credential
// (diploma-vc.json) and the anchoring receipt (ankorimi.json) as embedded files, the way
// PDF/A-3 attaches machine-readable sources. Production adds PDF/A-3 conformance (embedded
// fonts, XMP, output intent) and a PAdES seal made with the same HSM.
import { AFRelationship, PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import { RECEIPT_ATTACHMENT, VC_ATTACHMENT, formatDate, type AnchorReceipt, type SignedDiplomaCredential } from "@academic/shared";

const NAVY = rgb(0.059, 0.176, 0.322);
const GOLD = rgb(0.69, 0.553, 0.18);
const INK = rgb(0.12, 0.12, 0.14);
const MUTED = rgb(0.38, 0.4, 0.45);

const LEVEL_TEXT: Record<string, string> = {
  Bachelor: "themelore (Bachelor)",
  Master: "master (Master)",
  "Doktoraturë": "e doktoratës",
};

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color: RGB, cx = page.getWidth() / 2) {
  page.drawText(text, { x: cx - font.widthOfTextAtSize(text, size) / 2, y, size, font, color });
}

/** Draws wrapped, centred text and returns the y below it. */
function paragraph(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color: RGB, maxWidth: number, leading = size * 1.35) {
  for (const line of wrap(text, font, size, maxWidth)) {
    centered(page, line, y, font, size, color);
    y -= leading;
  }
  return y;
}

export async function renderDiplomaPdf(input: { vc: SignedDiplomaCredential; receipt: AnchorReceipt; verifyUrl: string }): Promise<Uint8Array> {
  const { vc, receipt } = input;
  const s = vc.credentialSubject;
  const a = s.achievement;
  const fullName = `${s.givenName} ${s.familyName}`;
  const issued = new Date(receipt.anchoredAt);

  const doc = await PDFDocument.create();
  doc.setTitle(`Diplomë - ${fullName} - ${a.diplomaNumber}`);
  doc.setAuthor(vc.issuer.name);
  doc.setSubject(vc.name);
  doc.setKeywords(["KADIS", "diplomë", "W3C Verifiable Credential", a.diplomaNumber]);
  doc.setCreator("KADIS");
  doc.setProducer("KADIS (pdf-lib)");
  doc.setLanguage("sq-AL");
  doc.setCreationDate(issued);
  doc.setModificationDate(issued);

  const page = doc.addPage([841.89, 595.28]);
  const { width, height } = page.getSize();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const times = await doc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const timesBoldItalic = await doc.embedFont(StandardFonts.TimesRomanBoldItalic);

  page.drawRectangle({ x: 18, y: 18, width: width - 36, height: height - 36, borderColor: NAVY, borderWidth: 3 });
  page.drawRectangle({ x: 26, y: 26, width: width - 52, height: height - 52, borderColor: GOLD, borderWidth: 0.8 });

  let y = height - 66;
  centered(page, "REPUBLIKA E KOSOVËS", y, helv, 9.5, MUTED);
  y -= 21;
  centered(page, vc.issuer.name.toUpperCase(), y, helvBold, 15, NAVY);
  y -= 17;
  centered(page, a.faculty, y, helv, 11, INK);
  y -= 10;
  page.drawLine({ start: { x: width / 2 - 70, y }, end: { x: width / 2 + 70, y }, thickness: 0.8, color: GOLD });
  y -= 40;
  centered(page, "DIPLOMË", y, timesBold, 38, NAVY);
  y -= 30;
  centered(page, "Kjo diplomë i lëshohet", y, times, 13, INK);
  y -= 33;
  centered(page, fullName, y, timesBoldItalic, 27, INK);
  y -= 19;
  centered(page, `Data dhe vendi i lindjes: ${formatDate(s.birthDate)}, ${s.birthPlace}`, y, times, 11.5, MUTED);
  y -= 26;
  const grade = a.averageGrade.toFixed(2).replace(".", ",");
  y = paragraph(
    page,
    `për përfundimin e studimeve ${LEVEL_TEXT[a.level] ?? a.level} në programin “${a.programme}”, me ${a.ects} ECTS dhe notë mesatare ${grade}, dhe i jepet titulli`,
    y,
    times,
    12.5,
    INK,
    600,
  );
  y -= 6;
  y = paragraph(page, a.title, y, timesBold, 15.5, NAVY, 640, 19);
  y -= 8;
  centered(page, `Data e diplomimit: ${formatDate(a.completionDate)}      Nr. i diplomës: ${a.diplomaNumber}      ID e studentit: ${s.studentId}`, y, helv, 9.5, INK);
  y -= 14;
  centered(page, `Programi i akredituar nga ${a.accreditation.agency}, vendimi ${a.accreditation.decision}, i vlefshëm deri më ${formatDate(a.accreditation.validUntil)}`, y, helv, 8.5, MUTED);

  // Signatures and seal
  const signature = (cx: number, label: string) => {
    page.drawLine({ start: { x: cx - 85, y: 96 }, end: { x: cx + 85, y: 96 }, thickness: 0.6, color: INK });
    centered(page, label, 83, helv, 9, INK, cx);
  };
  signature(165, "Dekani i Fakultetit");
  signature(545, "Rektori i Universitetit");
  page.drawCircle({ x: 355, y: 104, size: 36, borderColor: GOLD, borderWidth: 1.4 });
  page.drawCircle({ x: 355, y: 104, size: 31, borderColor: GOLD, borderWidth: 0.5 });
  centered(page, "VULË", 109, helvBold, 8, GOLD, 355);
  centered(page, "ELEKTRONIKE", 99, helvBold, 6.5, GOLD, 355);
  centered(page, "P-256", 90, helv, 6, GOLD, 355);

  // QR code with the verification link (the key sits in the fragment, after #)
  const qr = await doc.embedPng(await QRCode.toBuffer(input.verifyUrl, { errorCorrectionLevel: "M", margin: 1, scale: 8 }));
  const qrSize = 92;
  const qrX = width - 40 - qrSize;
  centered(page, "Skano për verifikim", 50 + qrSize + 7, helvBold, 7.5, NAVY, qrX + qrSize / 2);
  page.drawImage(qr, { x: qrX, y: 50, width: qrSize, height: qrSize });
  centered(page, `${new URL(input.verifyUrl).host}/verifiko`, 40, helv, 6.5, MUTED, qrX + qrSize / 2);

  const footer =
    `Diplomë digjitale e lëshuar përmes KADIS më ${formatDate(vc.validFrom)}. E vulosur elektronikisht (${vc.proof.verificationMethod}, ecdsa-jcs-2019) ` +
    `dhe e regjistruar në blockchain-in privat KADIS (Hyperledger Besu · QBFT, chainId ${receipt.chainId}), blloku #${receipt.blockNumber}. ` +
    `Gjurma SHA-256: ${receipt.digest}. Kredenciali W3C VC 2.0 dhe dëftesa e ankorimit janë të bashkëngjitura në këtë PDF.`;
  let fy = 58;
  for (const line of wrap(footer, helv, 6.6, 610)) {
    page.drawText(line, { x: 48, y: fy, size: 6.6, font: helv, color: MUTED });
    fy -= 8.5;
  }

  const encoder = new TextEncoder();
  await doc.attach(encoder.encode(JSON.stringify(vc, null, 2)), VC_ATTACHMENT, {
    mimeType: "application/vc",
    description: "Kredenciali i verifikueshëm (W3C VC 2.0) i diplomës, i vulosur me ecdsa-jcs-2019",
    creationDate: issued,
    modificationDate: issued,
    afRelationship: AFRelationship.Alternative,
  });
  await doc.attach(encoder.encode(JSON.stringify(receipt, null, 2)), RECEIPT_ATTACHMENT, {
    mimeType: "application/json",
    description: "Dëftesa e ankorimit në blockchain-in privat KADIS",
    creationDate: issued,
    modificationDate: issued,
    afRelationship: AFRelationship.Supplement,
  });
  return doc.save();
}
