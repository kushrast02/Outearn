// Rebuilds derived fixtures from the public PDFs:
//  - public/examples/origen-iw-2008/pages.json (page text for the public example)
//  - tests/fixtures/model-responses/<task>-<documentHash>.json (replay responses for tests)
// Replay responses are HAND-AUTHORED expected model outputs, not recordings of a live model.
// Page text is extracted exactly as src/lib/pdf/extract.ts does it.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { extractText, getDocumentProxy } from "unpdf";

const root = path.resolve(import.meta.dirname, "..");
const SOURCES = [
  { pdf: "fixtures/public/A-origen-iw-2008-asset-purchase-agreement.pdf", extract: "public/examples/origen-iw-2008/extraction.json", negotiate: "public/examples/origen-iw-2008/negotiation.json", pagesOut: "public/examples/origen-iw-2008/pages.json" },
  { pdf: "fixtures/public/B-techprecision-doerfer-2023-stock-purchase-agreement.pdf", extract: "tests/fixtures/authored/B-techprecision-doerfer-2023.extract.json", negotiate: "tests/fixtures/authored/B-techprecision-doerfer-2023.negotiate.json" },
  { pdf: "fixtures/public/C-mitek-icar-2017-share-purchase-agreement-redacted.pdf", extract: "tests/fixtures/authored/C-mitek-icar-2017.extract.json" },
];

const outDir = path.join(root, "tests/fixtures/model-responses");
fs.mkdirSync(outDir, { recursive: true });
for (const s of SOURCES) {
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(path.join(root, s.pdf))));
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = text.map((t) => t.replace(/\r\n?/g, "\n"));
  const hash = createHash("sha256").update(pages.join("\f")).digest("hex").slice(0, 16);
  if (s.pagesOut) fs.writeFileSync(path.join(root, s.pagesOut), JSON.stringify(pages));
  for (const task of ["extract", "negotiate"]) {
    if (!s[task]) continue;
    fs.copyFileSync(path.join(root, s[task]), path.join(outDir, `${task}-${hash}.json`));
  }
  console.log(`${path.basename(s.pdf)}: ${pages.length} pages, hash ${hash}`);
}
