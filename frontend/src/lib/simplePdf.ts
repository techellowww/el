/**
 * Minimal text-only PDF writer (PDF 1.4, standard Helvetica fonts, no external dependencies).
 * Used for the signed proposal copy: the proposal text followed by a signature audit page.
 */

export interface PdfBlock {
  text: string;
  bold?: boolean;
  size?: number;
  spaceBefore?: number;
}

export interface PdfPage {
  blocks: PdfBlock[];
}

const PAGE_WIDTH = 595.28; // A4
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;

/** Map text to WinAnsi-safe characters and escape PDF string delimiters. */
function pdfText(value: string) {
  const mapped = value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/•/g, "-")
    .replace(/ /g, " ")
    .replace(/€/g, "EUR ")
    .replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7e¡-ÿ]/g, "?");
  return mapped.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Approximate Helvetica width (average glyph width ~0.5em) for wrapping. */
function wrap(text: string, size: number, bold: boolean) {
  const maxChars = Math.max(10, Math.floor((PAGE_WIDTH - MARGIN * 2) / (size * (bold ? 0.56 : 0.5))));
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue;
      if (word.length > maxChars) {
        if (current) lines.push(current);
        for (let i = 0; i < word.length; i += maxChars) lines.push(word.slice(i, i + maxChars));
        current = "";
        continue;
      }
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Lay out logical pages (each may overflow onto several physical pages). */
export function buildPdf(pages: PdfPage[]): Buffer {
  const physicalPages: string[] = [];
  for (const page of pages) {
    let ops: string[] = [];
    let y = PAGE_HEIGHT - MARGIN;
    const flush = () => {
      physicalPages.push(ops.join("\n"));
      ops = [];
      y = PAGE_HEIGHT - MARGIN;
    };
    for (const block of page.blocks) {
      const size = block.size || 10.5;
      const leading = size * 1.4;
      y -= block.spaceBefore || 0;
      for (const line of wrap(block.text, size, Boolean(block.bold))) {
        if (y - leading < MARGIN) flush();
        y -= leading;
        if (line) {
          ops.push(`BT /${block.bold ? "F2" : "F1"} ${size} Tf ${MARGIN} ${y.toFixed(2)} Td (${pdfText(line)}) Tj ET`);
        }
      }
    }
    flush();
  }

  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  const kids: string[] = [];
  let next = 5;
  for (const content of physicalPages) {
    const pageObj = next++;
    const contentObj = next++;
    kids.push(`${pageObj} 0 R`);
    objects[pageObj] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObj} 0 R >>`;
    const stream = Buffer.from(content, "latin1");
    objects[contentObj] = `<< /Length ${stream.length} >>\nstream\n${content}\nendstream`;
  }
  objects[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let body = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = Buffer.byteLength(body, "latin1");
    body += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/** Plain text from (sanitized) HTML, keeping paragraph and list structure. */
export function htmlToPlainText(html: string) {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n- ")
    .replace(/<\s*\/(p|div|h[1-6]|li|tr|table|section|ul|ol|blockquote)\s*>/gi, "\n")
    .replace(/<\s*(td|th)[^>]*>/gi, "  ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
