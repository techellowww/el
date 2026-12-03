import fs from 'fs';
import { findAccountSetting } from "@/services/accountSettings";
import path from 'path';
import os from 'os';
import { prisma } from '@/lib/prisma';
import { logAuditEvent } from './audit';

export interface BackupOptions {
  ids?: string[];
  projectId?: string;
  startDate?: string;
  endDate?: string;
  destinationPath?: string;
  userId?: string;
}

export interface BackupResult {
  success: boolean;
  backedUpCount: number;
  totalBytes: number;
  destinationPath: string;
  projectFolders: string[];
  files: Array<{
    id: string;
    fileName: string;
    filePath: string;
    projectName: string;
    employeeName: string;
    capturedAt: string;
    fileSize: number;
  }>;
  message?: string;
  isServerless?: boolean;
  fallbackUsed?: boolean;
}

export const DEFAULT_BACKUP_DRIVE_PATH = 'C:/Agency screenshot';

export function getDefaultBackupDrivePath(agencyName: string = 'Agency'): string {
  const folderName = getAgencyFolderName(agencyName);
  return `C:/${folderName}`;
}

/**
 * Retrieves the agency name from database, defaulting to 'Agency' if not found.
 */
export async function getAgencyName(userId?: string): Promise<string> {
  try {
    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          account: { select: { name: true } },
        },
      });
      if (user?.account?.name?.trim()) {
        return user.account.name.trim();
      }
    }

    const defaultAccount = await prisma.account.findFirst({
      select: { name: true },
      orderBy: { createdAt: 'asc' },
    });
    if (defaultAccount?.name?.trim()) {
      return defaultAccount.name.trim();
    }
  } catch (err) {
    console.warn('[ScreenshotBackup] Failed to query agency name:', err);
  }
  return 'Agency';
}

/**
 * Returns the folder name conforming to requirement: Agency Name + screenshot
 */
export function getAgencyFolderName(agencyName: string = 'Agency'): string {
  const cleanName = sanitizeFileSystemName(agencyName || 'Agency');
  return `${cleanName} screenshot`;
}

/**
 * Verifies whether the local disk / drive (e.g. C:, D:, F:, G:) physically exists on Windows.
 */
export function isLocalDiskAvailable(targetPath: string): boolean {
  if (process.platform !== 'win32') {
    return true;
  }
  try {
    const match = targetPath.match(/^([a-zA-Z]):/);
    if (match) {
      const driveLetter = match[1].toUpperCase();
      const driveRoot = `${driveLetter}:` + path.sep;
      try {
        const stat = fs.statSync(driveRoot);
        return stat.isDirectory();
      } catch {
        return false;
      }
    }
    const parsed = path.parse(path.resolve(targetPath));
    if (parsed.root && /^[a-zA-Z]:[/\\]?$/.test(parsed.root)) {
      try {
        const stat = fs.statSync(parsed.root);
        return stat.isDirectory();
      } catch {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Finds a guaranteed safe storage path:
 * 1. Inside C:\ with Agency Name + screenshot as folder name
 * 2. If C:\ is not available or restricted, in Downloads with Agency Name + screenshot
 * 3. If Downloads is restricted, in os.tmpdir()
 */
export function getFallbackStoragePath(agencyFolderName: string): string {
  if (process.platform === 'win32') {
    // 1. Default of C drive with Agency Name + screenshot as folder name
    const sysDrive = (process.env.SystemDrive || 'C:').replace(/\\$/, '');
    const cDriveCandidate = path.join(sysDrive + path.sep, agencyFolderName);
    try {
      if (!fs.existsSync(cDriveCandidate)) {
        fs.mkdirSync(cDriveCandidate, { recursive: true });
      }
      return cDriveCandidate;
    } catch (cErr) {
      console.warn(`[ScreenshotBackup] Cannot write directly to ${cDriveCandidate}:`, cErr);
    }

    // 2. If C:\ is not available or write-protected, store in Downloads
    const downloadsCandidate = path.join(os.homedir(), 'Downloads', agencyFolderName);
    try {
      if (!fs.existsSync(downloadsCandidate)) {
        fs.mkdirSync(downloadsCandidate, { recursive: true });
      }
      return downloadsCandidate;
    } catch (dlErr) {
      console.warn(`[ScreenshotBackup] Cannot write to Downloads\\${agencyFolderName}:`, dlErr);
    }
  } else {
    // On POSIX / Linux / macOS
    const downloadsCandidate = path.join(os.homedir(), 'Downloads', agencyFolderName);
    try {
      if (!fs.existsSync(downloadsCandidate)) {
        fs.mkdirSync(downloadsCandidate, { recursive: true });
      }
      return downloadsCandidate;
    } catch {}
  }

  // 3. Fallback to temp directory
  const tempCandidate = path.join(os.tmpdir(), agencyFolderName);
  if (!fs.existsSync(tempCandidate)) {
    try {
      fs.mkdirSync(tempCandidate, { recursive: true });
    } catch {}
  }
  return tempCandidate;
}

/**
 * Detects whether the current runtime is a serverless or read-only container environment (e.g. Vercel, AWS Lambda).
 */
export function isServerlessEnvironment(): boolean {
  return Boolean(
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT ||
    (typeof process.cwd === 'function' && process.cwd().startsWith('/var/task'))
  );
}

/**
 * Safely resolves destination backup paths across Windows, Linux, macOS, and serverless environments.
 * If there is no local disk like F, G, it automatically routes to C:\ with Agency Name + screenshot as folder name.
 */
export function resolveSafeBackupPath(
  rawInputPath?: string,
  agencyName: string = 'Agency'
): {
  resolvedPath: string;
  isServerless: boolean;
  missingDisk: boolean;
  diskLetter?: string;
} {
  const isServerless = isServerlessEnvironment();
  const defaultPath = getDefaultBackupDrivePath(agencyName);
  const input = (rawInputPath || '').trim();
  const effectiveInput = (!input || input === 'D:/el/backups/screenshots') ? defaultPath : input;
  const agencyFolderName = getAgencyFolderName(agencyName);

  // Check if input has a Windows drive pattern like "F:/", "G:\", "C:\", etc.
  const windowsDriveMatch = effectiveInput.match(/^([a-zA-Z]):[/\\]?(.*)$/);

  if (isServerless) {
    const relativePart = windowsDriveMatch ? windowsDriveMatch[2] : effectiveInput.replace(/^[/\\]+/, '');
    const cleanRelative = relativePart ? path.normalize(relativePart).replace(/^(\.\.[/\\])+/, '') : agencyFolderName;
    const target = path.join(os.tmpdir(), cleanRelative);
    return { resolvedPath: target, isServerless: true, missingDisk: false };
  }

  if (process.platform === 'win32') {
    // Check if the drive is a missing local disk like F, G
    if (windowsDriveMatch) {
      const driveLetter = windowsDriveMatch[1].toUpperCase();
      const driveRoot = `${driveLetter}:` + path.sep;
      if (!isLocalDiskAvailable(driveRoot)) {
        // Disk like F, G does not exist on this machine!
        // Requirement: if no drive existed store in C as a default of C drive with Agency Name + screenshot as folder name
        const sysDrive = (process.env.SystemDrive || 'C:').replace(/\\$/, '');
        const cDefaultPath = path.join(sysDrive + path.sep, agencyFolderName);
        return {
          resolvedPath: cDefaultPath,
          isServerless: false,
          missingDisk: true,
          diskLetter: driveLetter,
        };
      }
    }
    return { resolvedPath: path.resolve(effectiveInput), isServerless: false, missingDisk: false };
  }

  // On POSIX (Linux/macOS) non-serverless:
  if (windowsDriveMatch) {
    const relativePart = windowsDriveMatch[2].replace(/^[/\\]+/, '');
    const cleanRelative = relativePart ? path.normalize(relativePart).replace(/^(\.\.[/\\])+/, '') : agencyFolderName;
    return { resolvedPath: path.resolve(process.cwd(), cleanRelative), isServerless: false, missingDisk: false };
  }

  return { resolvedPath: path.resolve(effectiveInput), isServerless: false, missingDisk: false };
}

/**
 * Checks every time whether there is a directory. If there, returns it; if not, creates one recursively.
 * If local disk like F, G does not exist, safely stores in C:\ with Agency Name + screenshot as folder name.
 */
export function ensureDirectory(
  dirPath: string,
  agencyName: string = 'Agency'
): { actualPath: string; fallbackUsed: boolean; reason?: string } {
  const agencyFolderName = getAgencyFolderName(agencyName);

  // Check if disk exists on Windows (e.g. F:, G:)
  // Requirement: if no drive existed store in C as a default of C drive with Agency Name + screenshot as folder name
  if (process.platform === 'win32' && !isLocalDiskAvailable(dirPath)) {
    const match = dirPath.match(/^([a-zA-Z]):/);
    const missingLetter = match ? match[1].toUpperCase() : 'requested';
    const fallbackDir = getFallbackStoragePath(agencyFolderName);
    // Requirement: if there is no path existed create one
    if (!fs.existsSync(fallbackDir)) {
      try {
        fs.mkdirSync(fallbackDir, { recursive: true });
      } catch {}
    }
    return {
      actualPath: fallbackDir,
      fallbackUsed: true,
      reason: `Local disk ${missingLetter}: does not exist. Stored inside ${fallbackDir}`,
    };
  }

  try {
    // Requirement: if there is no path existed create one
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    // Verify writable
    fs.accessSync(dirPath, fs.constants.W_OK);
    return { actualPath: dirPath, fallbackUsed: false };
  } catch (err: any) {
    console.warn(`[ScreenshotBackup] Failed to create or access "${dirPath}": ${err?.message || err}. Falling back.`);
    const fallbackDir = getFallbackStoragePath(agencyFolderName);
    try {
      if (!fs.existsSync(fallbackDir)) {
        fs.mkdirSync(fallbackDir, { recursive: true });
      }
      return {
        actualPath: fallbackDir,
        fallbackUsed: true,
        reason: `Directory "${dirPath}" could not be created or accessed (${err?.message || 'error'}). Stored inside ${fallbackDir}`,
      };
    } catch (fallbackErr: any) {
      console.error(`[ScreenshotBackup] Critical: Failed to create fallback directory:`, fallbackErr);
      const tempDir = path.join(os.tmpdir(), agencyFolderName);
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      return {
        actualPath: tempDir,
        fallbackUsed: true,
        reason: `Fallback to temporary storage ${tempDir}`,
      };
    }
  }
}

/**
 * Safely writes a file, checking every time whether the parent directory exists.
 * If there is a directory, saves it; if not, creates one recursively and saves it.
 * Completely eliminates "ENOENT: no such file or directory" errors.
 */
export function safeWriteFile(
  filePath: string,
  data: Buffer | string,
  agencyName: string = 'Agency'
): string {
  const dir = path.dirname(filePath);
  const fileName = path.basename(filePath);

  // If local disk like F, G is missing on Windows
  // Requirement: if no drive existed store in C as a default of C drive with Agency Name + screenshot as folder name
  if (process.platform === 'win32' && !isLocalDiskAvailable(dir)) {
    const agencyFolderName = getAgencyFolderName(agencyName);
    const fallbackDir = getFallbackStoragePath(agencyFolderName);
    const fallbackPath = path.join(fallbackDir, fileName);
    if (!fs.existsSync(fallbackDir)) {
      try {
        fs.mkdirSync(fallbackDir, { recursive: true });
      } catch {}
    }
    fs.writeFileSync(fallbackPath, data);
    return fallbackPath;
  }

  // Requirement: if there is no path existed create one
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (mkdirErr: any) {
      console.warn(`[ScreenshotBackup] Initial mkdir failed at "${dir}":`, mkdirErr?.message || mkdirErr);
    }
  }

  try {
    fs.writeFileSync(filePath, data);
    return filePath;
  } catch (err: any) {
    console.warn(`[ScreenshotBackup] Write error at "${filePath}": ${err?.message || err}. Re-checking directory...`);

    // If ENOENT occurred, force-create directory recursively and retry
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, data);
      return filePath;
    } catch (retryErr: any) {
      // Final fallback to C:\<Agency Name> screenshot
      const agencyFolderName = getAgencyFolderName(agencyName);
      const fallbackDir = getFallbackStoragePath(agencyFolderName);
      const fallbackPath = path.join(fallbackDir, fileName);
      if (!fs.existsSync(fallbackDir)) {
        try {
          fs.mkdirSync(fallbackDir, { recursive: true });
        } catch {}
      }
      fs.writeFileSync(fallbackPath, data);
      return fallbackPath;
    }
  }
}

/**
 * Sanitizes folder and file names to be safe across Windows, Linux, and macOS filesystems.
 */
export function sanitizeFileSystemName(name: string): string {
  if (!name) return 'General';
  return name
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

/**
 * Decodes a base64 Data URL or base64 string to a Buffer and file extension.
 */
export function decodeImageToBuffer(imageUrl: string): { buffer: Buffer; extension: string } {
  if (!imageUrl) {
    return { buffer: Buffer.alloc(0), extension: 'jpg' };
  }

  const match = imageUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([\s\S]+)$/);
  if (match) {
    const sub = match[1].toLowerCase();
    const ext = sub.includes('svg') ? 'svg' : (sub === 'jpeg' || sub === 'jpg' ? 'jpg' : (sub === 'png' ? 'png' : (sub === 'webp' ? 'webp' : 'jpg')));
    return { buffer: Buffer.from(match[2], 'base64'), extension: ext };
  }

  if (imageUrl.startsWith('data:image/svg+xml')) {
    const commaIndex = imageUrl.indexOf(',');
    const rawSvg = commaIndex !== -1 ? decodeURIComponent(imageUrl.slice(commaIndex + 1)) : imageUrl;
    return { buffer: Buffer.from(rawSvg, 'utf8'), extension: 'svg' };
  }

  if (imageUrl.trim().startsWith('<svg')) {
    return { buffer: Buffer.from(imageUrl, 'utf8'), extension: 'svg' };
  }

  // If it's pure base64 without data URI prefix or general base64
  try {
    const cleanBase64 = imageUrl.replace(/^data:[^;]+;base64,/, '').trim();
    return { buffer: Buffer.from(cleanBase64, 'base64'), extension: 'jpg' };
  } catch {
    return { buffer: Buffer.alloc(0), extension: 'jpg' };
  }
}

/**
 * Retrieves the current screenshot backup settings from database.
 */
export async function getScreenshotBackupConfig(userId?: string): Promise<{
  autoBackupEnabled: boolean;
  backupDrivePath: string;
  retentionDays: number;
}> {
  try {
    const agencyName = await getAgencyName(userId);
    const defaultDrivePath = getDefaultBackupDrivePath(agencyName);

    const owner = userId
      ? await prisma.user.findUnique({ where: { id: userId }, select: { accountId: true } })
      : null;
    const setting = owner?.accountId
      ? await findAccountSetting('screenshot', owner.accountId)
      : await prisma.screenshotSetting.findUnique({ where: { id: 'default-screenshot-setting' } });

    let autoBackupEnabled = true;
    let backupDrivePath = defaultDrivePath;
    const retentionDays = setting?.retentionDays ?? 30;

    if (setting?.consentNotice && setting.consentNotice.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(setting.consentNotice);
        if (typeof parsed.autoBackupEnabled === 'boolean') {
          autoBackupEnabled = parsed.autoBackupEnabled;
        }
        if (parsed.backupDrivePath && typeof parsed.backupDrivePath === 'string' && parsed.backupDrivePath.trim()) {
          const rawPath = parsed.backupDrivePath.trim();
          backupDrivePath = (rawPath === 'D:/el/backups/screenshots') ? defaultDrivePath : rawPath;
        }
      } catch {}
    }

    return { autoBackupEnabled, backupDrivePath, retentionDays };
  } catch (err) {
    console.error('Error fetching screenshot backup config:', err);
    return {
      autoBackupEnabled: true,
      backupDrivePath: DEFAULT_BACKUP_DRIVE_PATH,
      retentionDays: 30,
    };
  }
}

/**
 * Core engine: Backs up screenshots to the designated drive location, organized cleanly by Project and Date.
 */
export async function backupScreenshotsToDrive(options: BackupOptions): Promise<BackupResult> {
  const config = await getScreenshotBackupConfig(options.userId);
  const agencyName = await getAgencyName(options.userId);
  const defaultDrivePath = getDefaultBackupDrivePath(agencyName);
  const rawDestPath = (options.destinationPath || config.backupDrivePath || defaultDrivePath).trim();
  const { resolvedPath, isServerless, missingDisk, diskLetter } = resolveSafeBackupPath(rawDestPath, agencyName);

  // Ensure root destination folder exists: checks every time whether there is a directory; if not creates one
  const { actualPath: destinationPath, fallbackUsed, reason } = ensureDirectory(resolvedPath, agencyName);

  // Build where clause (restricted to the requesting admin's account)
  let ownerAccountId: string | null = null;
  if (options.userId) {
    const owner = await prisma.user.findUnique({ where: { id: options.userId }, select: { accountId: true } });
    ownerAccountId = owner?.accountId || null;
  }
  const andConditions: any[] = [
    ...(ownerAccountId ? [{ user: { accountId: ownerAccountId } }] : [{ id: '__no_account__' }]),
    { imageUrl: { not: '' } },
    {
      OR: [
        { metadata: null },
        { metadata: { not: { contains: '"isDeleted":true' } } },
      ],
    },
  ];

  if (options.ids && options.ids.length > 0) {
    andConditions.push({ id: { in: options.ids } });
  }

  if (options.projectId && options.projectId !== 'ALL') {
    andConditions.push({
      timeEntry: {
        projectId: options.projectId,
      },
    });
  }

  if (options.startDate || options.endDate) {
    const capturedAtFilter: Record<string, Date> = {};
    if (options.startDate) {
      const [year, month, day] = options.startDate.split('-').map(Number);
      const start = !isNaN(year) && !isNaN(month) && !isNaN(day)
        ? new Date(year, month - 1, day, 0, 0, 0, 0)
        : new Date(options.startDate);
      capturedAtFilter.gte = start;
    }
    if (options.endDate) {
      const [year, month, day] = options.endDate.split('-').map(Number);
      const end = !isNaN(year) && !isNaN(month) && !isNaN(day)
        ? new Date(year, month - 1, day, 23, 59, 59, 999)
        : new Date(options.endDate);
      capturedAtFilter.lte = end;
    }
    andConditions.push({ capturedAt: capturedAtFilter });
  }

  const screenshots = await prisma.screenshotRecord.findMany({
    where: { AND: andConditions },
    include: {
      user: { select: { id: true, name: true, email: true } },
      timeEntry: {
        select: {
          id: true,
          project: { select: { id: true, name: true } },
          client: { select: { id: true, name: true, company: true } },
        },
      },
    },
    orderBy: { capturedAt: 'asc' },
  });

  if (screenshots.length === 0) {
    return {
      success: true,
      backedUpCount: 0,
      totalBytes: 0,
      destinationPath,
      projectFolders: [],
      files: [],
      message: 'No matching screenshots found for backup criteria. Target directory created and ready.',
      isServerless,
      fallbackUsed,
    };
  }

  const projectFoldersSet = new Set<string>();
  const backedUpFiles: BackupResult['files'] = [];
  const projectManifestsMap = new Map<string, any[]>();
  let totalBytes = 0;

  for (const s of screenshots) {
    const { buffer, extension } = decodeImageToBuffer(s.imageUrl);
    if (!buffer || buffer.length === 0) continue;

    const projectName = s.timeEntry?.project?.name || 'General Workstation';
    const safeProjectFolderName = sanitizeFileSystemName(projectName);

    const captureDate = new Date(s.capturedAt);
    const dateFolderName = `${captureDate.getFullYear()}-${String(captureDate.getMonth() + 1).padStart(2, '0')}-${String(captureDate.getDate()).padStart(2, '0')}`;

    const projectFolderPath = path.join(/*turbopackIgnore: true*/ destinationPath, safeProjectFolderName);
    const targetDateFolderPath = path.join(/*turbopackIgnore: true*/ projectFolderPath, dateFolderName);

    // Check every time whether there is a directory; if there save it, if not create one and save it
    if (!fs.existsSync(targetDateFolderPath)) {
      try {
        fs.mkdirSync(targetDateFolderPath, { recursive: true });
      } catch (mkdirErr: any) {
        console.warn(`[ScreenshotBackup] Failed to create folder ${targetDateFolderPath}:`, mkdirErr);
      }
    }
    projectFoldersSet.add(safeProjectFolderName);

    // Format file name: EmployeeName_HH-MM-SS_interval_id.jpg
    const safeEmpName = sanitizeFileSystemName(s.user.name || 'Staff');
    const timeStr = `${String(captureDate.getHours()).padStart(2, '0')}-${String(captureDate.getMinutes()).padStart(2, '0')}-${String(captureDate.getSeconds()).padStart(2, '0')}`;
    const shortId = s.id.slice(0, 8);
    const fileName = `${safeEmpName}_${timeStr}_${shortId}.${extension}`;
    const filePath = path.join(/*turbopackIgnore: true*/ targetDateFolderPath, fileName);

    // Safe write: checks directory existence every time, creates if missing, prevents any ENOENT error
    const savedFilePath = safeWriteFile(filePath, buffer, agencyName);
    totalBytes += buffer.length;

    const fileMeta = {
      id: s.id,
      fileName,
      filePath: savedFilePath,
      projectName,
      employeeName: s.user.name,
      employeeId: s.user.email || s.user.id,
      capturedAt: s.capturedAt.toISOString(),
      fileSize: buffer.length,
    };

    backedUpFiles.push(fileMeta);

    // Group for project manifest
    if (!projectManifestsMap.has(safeProjectFolderName)) {
      projectManifestsMap.set(safeProjectFolderName, []);
    }
    projectManifestsMap.get(safeProjectFolderName)!.push(fileMeta);
  }

  // Write a manifest.json inside each project folder
  for (const [projectFolder, filesList] of projectManifestsMap.entries()) {
    try {
      const manifestDir = path.join(destinationPath, projectFolder);
      if (!fs.existsSync(manifestDir)) {
        fs.mkdirSync(manifestDir, { recursive: true });
      }
      const manifestPath = path.join(manifestDir, 'manifest.json');
      let existingManifest: any = { files: [] };
      if (fs.existsSync(manifestPath)) {
        try {
          existingManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        } catch {}
      }

      const mergedFilesMap = new Map<string, any>();
      (existingManifest.files || []).forEach((f: any) => mergedFilesMap.set(f.id, f));
      filesList.forEach((f) => mergedFilesMap.set(f.id, f));

      const updatedManifest = {
        projectName: filesList[0]?.projectName || projectFolder,
        lastBackupAt: new Date().toISOString(),
        backupRoot: destinationPath,
        totalCaptures: mergedFilesMap.size,
        files: Array.from(mergedFilesMap.values()),
      };

      safeWriteFile(manifestPath, JSON.stringify(updatedManifest, null, 2), agencyName);
    } catch (err) {
      console.warn(`[ScreenshotBackup] Could not write manifest for ${projectFolder}:`, err);
    }
  }

  // Write top-level backup_index.json
  try {
    if (!fs.existsSync(destinationPath)) {
      fs.mkdirSync(destinationPath, { recursive: true });
    }
    const indexPath = path.join(destinationPath, 'backup_index.json');
    const indexData = {
      lastBackupAt: new Date().toISOString(),
      driveLocation: destinationPath,
      totalScreenshots: backedUpFiles.length,
      totalBytes,
      projects: Array.from(projectFoldersSet),
    };
    safeWriteFile(indexPath, JSON.stringify(indexData, null, 2), agencyName);
  } catch {}

  // Log audit event if user is provided
  if (options.userId) {
    try {
      await logAuditEvent({
        userId: options.userId,
        action: 'SCREENSHOT_BACKUP_EXECUTED',
        targetEntity: 'ScreenshotRecord',
        targetId: options.projectId || 'BULK_SELECTION',
        mandatoryReason: 'Administrator executed screenshot backup to Drive',
        details: {
          backedUpCount: backedUpFiles.length,
          totalBytes,
          destinationPath,
          projects: Array.from(projectFoldersSet),
        },
      });
    } catch {}
  }

  let note = '';
  if (isServerless) {
    note = ' (Serverless cloud storage: to download directly to your local PC, use "Download ZIP")';
  } else if (missingDisk) {
    note = ` (Local disk ${diskLetter}: was not found; saved inside ${destinationPath})`;
  } else if (fallbackUsed) {
    note = ` (Directory redirected: ${reason || destinationPath})`;
  }

  return {
    success: true,
    backedUpCount: backedUpFiles.length,
    totalBytes,
    destinationPath,
    projectFolders: Array.from(projectFoldersSet),
    files: backedUpFiles,
    message: `Successfully backed up ${backedUpFiles.length} screenshot(s) across ${projectFoldersSet.size} project(s) into: ${destinationPath}${note}`,
    isServerless,
    fallbackUsed,
  };
}

/**
 * Retrieves the current Drive backup configuration for an account.
 */
export async function getBackupConfiguration(accountId?: string): Promise<{
  autoBackupEnabled: boolean;
  backupDrivePath: string;
}> {
  try {
    let agencyName = 'Agency';
    if (accountId) {
      const acc = await prisma.account.findUnique({
        where: { id: accountId },
        select: { name: true },
      });
      if (acc?.name?.trim()) agencyName = acc.name.trim();
    } else {
      agencyName = await getAgencyName();
    }
    const defaultDrivePath = getDefaultBackupDrivePath(agencyName);

    const setting = await prisma.screenshotSetting.findFirst({
      where: accountId ? { accountId } : undefined,
    });

    if (!setting) {
      return {
        autoBackupEnabled: true,
        backupDrivePath: defaultDrivePath,
      };
    }

    let autoBackupEnabled = true;
    let backupDrivePath = defaultDrivePath;

    if (setting.consentNotice) {
      try {
        const parsed = JSON.parse(setting.consentNotice);
        if (typeof parsed.autoBackupEnabled === 'boolean') {
          autoBackupEnabled = parsed.autoBackupEnabled;
        }
        if (typeof parsed.backupDrivePath === 'string' && parsed.backupDrivePath.trim()) {
          const rawPath = parsed.backupDrivePath.trim();
          backupDrivePath = (rawPath === 'D:/el/backups/screenshots') ? defaultDrivePath : rawPath;
        }
      } catch {}
    }

    return { autoBackupEnabled, backupDrivePath };
  } catch (err) {
    console.error('Error fetching backup configuration:', err);
    return {
      autoBackupEnabled: true,
      backupDrivePath: DEFAULT_BACKUP_DRIVE_PATH,
    };
  }
}
