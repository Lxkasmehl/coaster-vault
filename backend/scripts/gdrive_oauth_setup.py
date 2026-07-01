"""One-time setup for the Google Drive backup on a personal Google account.

Run this locally, in a browser-capable environment (your own machine is fine even if the
app itself runs on a headless server - you can copy the resulting token file over
afterwards):

    python scripts/gdrive_oauth_setup.py

It opens a browser for you to log into the Google account that should receive the
backups, then writes a token file (containing a refresh token) that app/services/gdrive.py
reads for every future backup run. No browser interaction is needed after this.

Prerequisites (Google Cloud Console, https://console.cloud.google.com):
  1. Create a project (or reuse one) and enable the "Google Drive API".
  2. APIs & Services > OAuth consent screen: User type "External", fill in the required
     fields, add the scope ".../auth/drive.file". Then under "Publishing status", click
     "Publish App" and keep it unverified - you'll see an "unverified app" warning when
     logging in below (click "Advanced" > "Go to <app> (unsafe)"), which is expected and
     fine for personal use. This step matters: apps left in "Testing" status get refresh
     tokens that expire after 7 days, which would silently break weekly backups.
  3. APIs & Services > Credentials > Create Credentials > OAuth client ID > application
     type "Desktop app". Download the JSON and save it as gdrive-oauth-client.json next
     to .env in the project root (see GDRIVE_OAUTH_CLIENT_FILE in .env.example).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from google_auth_oauthlib.flow import InstalledAppFlow  # noqa: E402
from app.config import settings  # noqa: E402
from app.services.gdrive import SCOPES  # noqa: E402


def main():
    client_file = settings.gdrive_oauth_client_file
    if not client_file or not client_file.exists():
        print(
            "GDRIVE_OAUTH_CLIENT_FILE is not set or the file doesn't exist "
            f"(looked for: {client_file}). See the docstring at the top of this script."
        )
        sys.exit(1)

    token_file = settings.gdrive_oauth_token_file
    flow = InstalledAppFlow.from_client_secrets_file(str(client_file), SCOPES)
    creds = flow.run_local_server(port=0)

    token_file.write_text(creds.to_json(), encoding="utf-8")
    print(f"Saved token to {token_file} - backups can now run unattended.")


if __name__ == "__main__":
    main()
