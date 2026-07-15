"""Backend tests import from backend/ root (same layout uvicorn uses)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
