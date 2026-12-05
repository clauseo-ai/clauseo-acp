// A small PDF made here for the copy review's PDF states (pdf-states.tsx): two A4 pages of a lease in Helvetica, which
// pdf.js draws from its bundled standard fonts. Built as text with its cross-reference table counted, so the repo holds
// no binary fixture.

const LINES = [
  "Lease of Unit 4, Quay Street",
  "13.3 The Tenant shall not assign or underlet the whole or any part of the Premises.",
  "14.1 This Lease continues from year to year until it is ended under this clause.",
  "14.2 Either party may end this Lease by giving the other not less than two months' notice.",
  "14.3 Notice is served when it is delivered by hand or sent by recorded post.",
];

/** One page's content: its lines down the page, the page's number at its foot. */
function content(page: number): string {
  const lines = LINES.map(
    (line, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 72 ${760 - i * 28} Td (${line}) Tj ET`,
  );
  return [...lines, `BT /F1 9 Tf 290 40 Td (${page}) Tj ET`].join("\n");
}

/** The PDF's bytes. */
export function samplePdf(): Uint8Array {
  const pages = [1, 2];
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((p) => `${2 + p * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (const p of pages) {
    const stream = content(p);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${3 + p * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const at of offsets) out += `${String(at).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
