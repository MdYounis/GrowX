import fs from 'node:fs';
import path from 'node:path';
import type { NormalizedFamilySheetPayload } from '../src/utils/studentProfileFormValidation';

interface StoredFamilyProfile {
  familyId: string;
  receivedAt: string;
  syncedToGoogleSheets: boolean;
  payload: NormalizedFamilySheetPayload;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'family-profiles.json');

function ensureStorageDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStoredProfiles(): StoredFamilyProfile[] {
  ensureStorageDir();
  if (!fs.existsSync(PROFILES_FILE)) return [];
  try {
    const raw = fs.readFileSync(PROFILES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredFamilyProfile[]) : [];
  } catch {
    return [];
  }
}

function writeStoredProfiles(records: StoredFamilyProfile[]) {
  ensureStorageDir();
  fs.writeFileSync(PROFILES_FILE, JSON.stringify(records, null, 2), 'utf8');
}

function formatFamilyId(sequenceNumber: number): string {
  return `GRX-FAM-${String(sequenceNumber).padStart(4, '0')}`;
}

export function isValidGoogleAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export async function saveFamilyProfileSubmission(
  payload: NormalizedFamilySheetPayload,
): Promise<{
  success: boolean;
  familyId: string;
  syncedToGoogleSheets: boolean;
}> {
  const existing = readStoredProfiles();
  let familyId = formatFamilyId(existing.length + 1);
  let syncedToGoogleSheets = false;

  const webAppUrl = process.env.GOOGLE_SHEETS_WEBAPP_URL?.trim() || '';
  if (webAppUrl && isValidGoogleAppsScriptUrl(webAppUrl)) {
    const response = await fetch(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    if (response.ok) {
      const json = (await response.json()) as {
        success?: boolean;
        familyId?: string;
      };
      if (json.success && json.familyId) {
        familyId = json.familyId;
        syncedToGoogleSheets = true;
      }
    }
  }

  existing.push({
    familyId,
    receivedAt: new Date().toISOString(),
    syncedToGoogleSheets,
    payload,
  });
  writeStoredProfiles(existing);

  return {
    success: true,
    familyId,
    syncedToGoogleSheets,
  };
}
