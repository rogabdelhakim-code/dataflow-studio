from fastapi import APIRouter, HTTPException, Body
from typing import Dict, Any, Optional
from backend.app.services.ai_svc import (
    get_ai_status, fetch_available_models, save_openrouter_config,
    remove_openrouter_config, ask_openrouter
)

router = APIRouter(prefix="/ai", tags=["AI Copilot & OpenRouter"])

@router.get("/status")
def get_status():
    return get_ai_status()

@router.get("/models")
async def get_models():
    return await fetch_available_models()

@router.post("/config")
def save_config(payload: Dict[str, str] = Body(...)):
    api_key = payload.get("apiKey", "")
    model = payload.get("selectedModel", "")
    save_openrouter_config(api_key=api_key, model=model)
    return {"success": True, "message": "OpenRouter configuration saved securely."}

@router.post("/config/remove")
def delete_config():
    remove_openrouter_config()
    return {"success": True, "message": "API key removed."}

@router.post("/ask")
async def ask_ai_endpoint(payload: Dict[str, Any] = Body(...)):
    prompt = payload.get("prompt", "")
    system_prompt = payload.get("systemPrompt")
    context_data = payload.get("context")

    if not prompt.strip():
        raise HTTPException(status_code=400, detail="Prompt cannot be empty.")

    result = await ask_openrouter(prompt, system_prompt=system_prompt, context_data=context_data)
    if not result.get("success"):
        return {"success": False, "error": result.get("error"), "requiresConfig": result.get("requiresConfig", False)}
    return result
