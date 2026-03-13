import base64
import fal_client
from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel
from typing import Literal

load_dotenv()

app = FastAPI(title="Wright API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

google_client = genai.Client()


class GenerateRequest(BaseModel):
    prompt: str
    reference_image_urls: list[str] = []
    provider: Literal["fal", "google"] = "fal"


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/generate")
def generate(req: GenerateRequest):
    if req.provider == "google":
        return _generate_google(req.prompt)
    return _generate_fal(req.prompt, req.reference_image_urls)


def _generate_fal(prompt: str, reference_image_urls: list[str]) -> dict:
    args: dict = {
        "prompt": prompt,
        "image_size": "landscape_16_9",
        "num_images": 1,
    }

    if reference_image_urls:
        args["reference_image_url"] = reference_image_urls[0]
        args["reference_strength"] = 0.65
        model = "fal-ai/flux-general"
    else:
        model = "fal-ai/flux/dev"

    result = fal_client.subscribe(model, arguments=args)
    image = result["images"][0]
    return {"image_url": image["url"]}


def _generate_google(prompt: str) -> dict:
    response = google_client.models.generate_images(
        model="imagen-4.0-generate-001",
        prompt=prompt,
        config=types.GenerateImagesConfig(
            number_of_images=1,
            aspect_ratio="16:9",
        ),
    )
    image_bytes = response.generated_images[0].image.image_bytes
    b64 = base64.b64encode(image_bytes).decode("utf-8")
    return {"image_url": f"data:image/png;base64,{b64}"}


@app.post("/api/upload")
async def upload_image(file: UploadFile = File(...)):
    contents = await file.read()
    url = fal_client.upload(contents, content_type=file.content_type or "image/jpeg")
    return {"url": url}
