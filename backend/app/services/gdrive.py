"""Thin wrapper around the Google Drive v3 API for uploading/replacing backup files.

All calls are synchronous (google-api-python-client is not async) - callers should run
them via asyncio.to_thread so the event loop isn't blocked during upload.

Two credential styles are supported:
  - OAuth user credentials (the only option for a normal personal Google account -
    service accounts have no storage quota of their own, see scripts/gdrive_oauth_setup.py
    for the one-time setup that produces the token file this reads).
  - Service account (only works if the target folder is a Workspace Shared Drive).
"""
import io
from pathlib import Path
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials as UserCredentials
from google.auth.transport.requests import Request as AuthRequest
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseUpload, MediaFileUpload
from app.config import settings

SCOPES = ["https://www.googleapis.com/auth/drive.file"]


def _get_credentials():
    token_file = settings.gdrive_oauth_token_file
    if token_file and token_file.exists():
        creds = UserCredentials.from_authorized_user_file(str(token_file), SCOPES)
        if creds.expired and creds.refresh_token:
            creds.refresh(AuthRequest())
        return creds

    if settings.gdrive_service_account_file and settings.gdrive_service_account_file.exists():
        return service_account.Credentials.from_service_account_file(
            str(settings.gdrive_service_account_file), scopes=SCOPES
        )

    raise RuntimeError(
        "No Google Drive credentials configured - run scripts/gdrive_oauth_setup.py once "
        "(personal account) or set GDRIVE_SERVICE_ACCOUNT_FILE (Workspace Shared Drive)."
    )


def _get_service():
    return build("drive", "v3", credentials=_get_credentials(), cache_discovery=False)


def upload_or_replace_bytes(filename: str, data: bytes, mime_type: str) -> str:
    media = MediaIoBaseUpload(io.BytesIO(data), mimetype=mime_type, resumable=False)
    return _upload_or_replace(filename, media)


def upload_or_replace_file(filename: str, path: Path, mime_type: str) -> str:
    media = MediaFileUpload(str(path), mimetype=mime_type, resumable=True)
    return _upload_or_replace(filename, media)


def _upload_or_replace(filename: str, media) -> str:
    """Uploads `media` as `filename` into the configured Drive folder, replacing any
    existing file with the same name (same file id, no accumulation of old backups)."""
    service = _get_service()
    folder_id = settings.gdrive_folder_id
    query = f"name = '{filename}' and '{folder_id}' in parents and trashed = false"
    existing = service.files().list(q=query, fields="files(id)", pageSize=1).execute()
    files = existing.get("files", [])
    if files:
        file_id = files[0]["id"]
        service.files().update(fileId=file_id, media_body=media).execute()
        return file_id

    created = (
        service.files()
        .create(body={"name": filename, "parents": [folder_id]}, media_body=media, fields="id")
        .execute()
    )
    return created["id"]
