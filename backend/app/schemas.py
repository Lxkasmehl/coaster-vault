from __future__ import annotations
from datetime import datetime
from typing import Optional, Literal
from pydantic import BaseModel, field_validator


# --- Auth ---

class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


# --- Brewery ---

class BreweryCreate(BaseModel):
    name: str
    country: Optional[str] = None
    description: Optional[str] = None
    legacy_count: int = 0


class BreweryUpdate(BaseModel):
    name: Optional[str] = None
    country: Optional[str] = None
    description: Optional[str] = None


class BreweryOut(BaseModel):
    id: int
    name: str
    name_normalized: str
    country: Optional[str]
    description: Optional[str]
    legacy_count: int
    scanned_count: int
    effective_count: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class BreweryListResponse(BaseModel):
    items: list[BreweryOut]
    total: int
    page: int
    page_size: int


# --- Coaster ---

class CoasterCreate(BaseModel):
    brewery_id: int
    shape: Optional[Literal["E", "R", "X", "O"]] = None
    country: Optional[str] = None
    description: Optional[str] = None
    notes: Optional[str] = None


class CoasterUpdate(BaseModel):
    brewery_id: Optional[int] = None
    shape: Optional[Literal["E", "R", "X", "O"]] = None
    country: Optional[str] = None
    description: Optional[str] = None
    notes: Optional[str] = None


class CoasterOut(BaseModel):
    id: int
    brewery_id: int
    brewery_name: Optional[str] = None
    shape: Optional[str]
    country: Optional[str]
    description: Optional[str]
    front_image: Optional[str]
    back_image: Optional[str]
    source: str
    notes: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class CoasterListResponse(BaseModel):
    items: list[CoasterOut]
    total: int
    page: int
    page_size: int


# --- Scan ---

class DetectedFields(BaseModel):
    brewery_name: Optional[str] = None
    shape: Optional[Literal["E", "R", "X", "O"]] = None
    country: Optional[str] = None
    description: Optional[str] = None


class MatchedBrewery(BaseModel):
    id: int
    name: str


class ScanResult(BaseModel):
    status: Literal["duplicate", "existing_brewery", "new_brewery"]
    confidence: float
    duplicate_coaster_id: Optional[int] = None
    matched_brewery: Optional[MatchedBrewery] = None
    detected: DetectedFields
    scan_token: str
    match_source: Optional[Literal["clip_full", "clip_partial", "ocr", "none"]] = None


class ScanConfirmOverrides(BaseModel):
    shape: Optional[Literal["E", "R", "X", "O"]] = None
    country: Optional[str] = None
    description: Optional[str] = None
    notes: Optional[str] = None
    brewery_name: Optional[str] = None


class ScanConfirm(BaseModel):
    scan_token: str
    action: Literal["mark_duplicate", "add_to_brewery", "create_brewery"]
    brewery_id: Optional[int] = None
    brewery_name: Optional[str] = None
    overrides: Optional[ScanConfirmOverrides] = None


# --- Import ---

class ImportResult(BaseModel):
    inserted: int
    updated: int
    skipped: int
    errors: list[str] = []


# --- Activity ---

class ActivityLogOut(BaseModel):
    id: int
    entity_type: Literal["coaster", "brewery"]
    entity_id: int
    action: Literal["create", "update", "delete"]
    summary: str
    undone_at: Optional[datetime]
    created_at: datetime
    undoable: bool

    class Config:
        from_attributes = True


class ActivityListResponse(BaseModel):
    items: list[ActivityLogOut]
    total: int
    page: int
    page_size: int


# --- Backup ---

class BackupStatus(BaseModel):
    enabled: bool
    last_run_at: Optional[datetime] = None
    last_status: Optional[Literal["success", "error"]] = None
    last_detail: Optional[str] = None
    next_run_at: Optional[datetime] = None
    include_images: bool
