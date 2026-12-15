/** What the server read from a file or link: a title and the trip facts it found. */
export type Attachment = { title: string; details: string[] };

const HEADING = "Attached: ";
/** The saved message holds at most this many characters, attachments included. */
export const MESSAGE_LIMIT = 4000;

/** Attachments travel inside the message, so they are saved with the chat and later questions can use them. */
export const withAttachments = (text: string, attached: Attachment[]) =>
  [text, ...attached.map((a) => `${HEADING}${a.title}\n${a.details.map((d) => `- ${d}`).join("\n")}`)].join("\n\n");

export function splitAttachments(message: string): { text: string; attached: Attachment[] } {
  const blocks = message.split("\n\n");
  const attached: Attachment[] = [];
  while (blocks.length > 1) {
    const [first, ...lines] = blocks[blocks.length - 1].split("\n");
    if (!first.startsWith(HEADING) || !lines.length || !lines.every((l) => l.startsWith("- "))) break;
    attached.unshift({ title: first.slice(HEADING.length), details: lines.map((l) => l.slice(2)) });
    blocks.pop();
  }
  return { text: blocks.join("\n\n"), attached };
}

/** Shrink a picture before upload. Redrawing it also drops hidden data such as where a photo was taken. */
export async function preparePicture(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("This browser can't open that picture. Try a JPG or PNG."); }
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't open that picture.");
  context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("This browser can't open that picture.");
  return blob;
}
