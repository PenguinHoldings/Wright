"""Catalog routes — the Studio's Style Profiles and the furniture asset catalog."""
from fastapi import APIRouter

from config import load_assets, load_profiles

router = APIRouter(prefix="/api/catalog")


@router.get("/profiles")
def profiles() -> list[dict]:
    return load_profiles()


@router.get("/assets")
def assets() -> list[dict]:
    return load_assets()
