/** Chat rules shared by the browser (ChatDrawer, client portal) and the server (services/chatShared). */

/** Maximum chat attachment size (Section 9: files up to 10 MB). */
export const CHAT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Staff may edit their own message for 5 minutes after sending (Section 9). */
export const MESSAGE_EDIT_WINDOW_MS = 5 * 60 * 1000;

/** Reads a picked file as a data: URL (how chat attachments are sent). */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}
