import { auth } from '../lib/firebase';
import { GoogleAuthProvider, reauthenticateWithPopup, linkWithPopup } from 'firebase/auth';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface DriveBackup {
  id: string;
  name: string;
  modifiedTime: string;
}

export class GoogleDriveService {
  private static accessToken: string | null = null;

  private static async getAccessToken(): Promise<string> {
    if (this.accessToken) return this.accessToken;

    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    // To get the access token with the specific scope, we use Firebase's linkWithPopup or reauthenticateWithPopup
    const provider = new GoogleAuthProvider();
    provider.addScope(DRIVE_SCOPE);

    try {
      // In AI Studio, we prefer Popups. 
      // If the user already has the scope, this might be bypassed or just refresh the token.
      const result = await linkWithPopup(user, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      this.accessToken = credential?.accessToken || null;
      
      if (!this.accessToken) throw new Error('Failed to obtain Google Drive access token');
      return this.accessToken;
    } catch (error: any) {
      if (error.code === 'auth/credential-already-in-use') {
        try {
          // User already linked, try re-authenticating to get a fresh token with scopes
          const result = await reauthenticateWithPopup(user, provider);
          const credential = GoogleAuthProvider.credentialFromResult(result);
          this.accessToken = credential?.accessToken || null;
          if (!this.accessToken) throw new Error('Failed to obtain Google Drive access token');
          return this.accessToken;
        } catch (innerError: any) {
          if (innerError.code === 'auth/popup-closed-by-user' || innerError.code === 'auth/cancelled-popup-request') {
            throw new Error('Authentication window was closed. Please try again.');
          }
          throw innerError;
        }
      }
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
        throw new Error('Authentication window was closed. Please try again.');
      }
      throw error;
    }
  }

  static async listBackups(): Promise<DriveBackup[]> {
    const token = await this.getAccessToken();
    const query = encodeURIComponent("name contains 'love_world_backup_' and mimeType = 'application/json'");
    const response = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (!response.ok) throw new Error('Failed to list backups from Google Drive');
    const data = await response.json();
    return data.files;
  }

  static async isLinked(): Promise<boolean> {
    const user = auth.currentUser;
    if (!user) return false;
    return user.providerData.some(p => p.providerId === 'google.com');
  }

  static async uploadBackup(data: any): Promise<void> {
    const token = await this.getAccessToken();
    const metadata = {
      name: `family_birthday_backup_${new Date().toISOString().split('T')[0]}.json`,
      mimeType: 'application/json',
    };

    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(data)], { type: 'application/json' }));

    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });

    if (!response.ok) throw new Error('Failed to upload backup to Google Drive');
  }

  static async downloadBackup(fileId: string): Promise<any> {
    const token = await this.getAccessToken();
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (!response.ok) throw new Error('Failed to download backup from Google Drive');
    return await response.json();
  }
}
