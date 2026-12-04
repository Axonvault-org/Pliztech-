import JSZip from 'jszip';

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

/** Reads paragraph text from a .docx file. Formatting is dropped; the words stay in the app. */
export async function docxToParagraphs(data: ArrayBuffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(data);
  const entry = zip.file('word/document.xml');
  if (!entry) throw new Error('This document could not be read.');
  const xml = await entry.async('string');
  const paragraphs = xml.split(/<\/w:p>/).map((block) => {
    const withBreaks = block.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n');
    const parts = [...withBreaks.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((match) =>
      decodeXml(match[1] ?? '')
    );
    return parts.join('');
  });
  const text = paragraphs.map((paragraph) => paragraph.trim()).filter(Boolean);
  if (text.length === 0) throw new Error('This document has no readable text.');
  return text;
}
