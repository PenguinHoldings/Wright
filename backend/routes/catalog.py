"""Catalog routes — the Studio's Style Profiles, the furniture asset catalog, and the
graded finish price list the Bill computes against."""
from fastapi import APIRouter

from config import load_assets, load_finishes, load_looks, load_profiles

router = APIRouter(prefix="/api/catalog")


@router.get("/profiles")
def profiles() -> list[dict]:
    return load_profiles()


@router.get("/assets")
def assets() -> list[dict]:
    return load_assets()


@router.get("/finishes")
def finishes() -> list[dict]:
    return load_finishes()


@router.get("/looks")
def looks() -> list[dict]:
    return load_looks()
