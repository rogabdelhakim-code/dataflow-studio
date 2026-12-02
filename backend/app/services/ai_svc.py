import os
import json
from typing import Dict, Any, List, Optional
import httpx
from backend.app.config import settings
from backend.app.database.meta_db import get_app_setting, set_app_setting
from backend.app.security import encrypt_secret, decrypt_secret, mask_secret

def get_openrouter_api_key() -> Optional[str]:
    # 1. Check metadata DB
    encrypted = get_app_setting("openrouter_api_key")
    if encrypted:
        key = decrypt_secret(encrypted)
        if key.strip():
            return key.strip()
    # 2. Check environment variable
    env_key = os.getenv("OPENROUTER_API_KEY", "")
    if env_key.strip():
        return env_key.strip()
    return None

def get_selected_model() -> str:
    saved = get_app_setting("openrouter_selected_model")
    return saved or "deepseek/deepseek-chat"

def save_openrouter_config(api_key: str, model: Optional[str] = None):
    if api_key:
        set_app_setting("openrouter_api_key", encrypt_secret(api_key.strip()))
    if model:
        set_app_setting("openrouter_selected_model", model.strip())

def remove_openrouter_config():
    set_app_setting("openrouter_api_key", "")

def get_ai_status() -> Dict[str, Any]:
    key = get_openrouter_api_key()
    is_configured = bool(key and len(key) > 5)
    return {
        "isConfigured": is_configured,
        "maskedKey": mask_secret(key) if key else None,
        "selectedModel": get_selected_model(),
        "provider": "OpenRouter",
        "baseUrl": settings.OPENROUTER_BASE_URL
    }

async def fetch_available_models() -> List[Dict[str, Any]]:
    key = get_openrouter_api_key()
    headers = {
        "HTTP-Referer": "http://localhost:8000",
        "X-Title": "DataFlow Studio"
    }
    if key:
        headers["Authorization"] = f"Bearer {key}"

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{settings.OPENROUTER_BASE_URL}/models", headers=headers)
            if resp.status_code == 200:
                data = resp.json().get("data", [])
                models = []
                for m in data:
                    mid = m.get("id", "")
                    name = m.get("name", mid)
                    pricing = m.get("pricing", {})
                    prompt_price = float(pricing.get("prompt", 0) or 0)

                    # Dynamic Categorization: Fast, Balanced, Best Quality, Cheap, Custom
                    mid_lower = mid.lower()
                    if prompt_price > 0 and prompt_price < 0.000001:
                        category = "Cheap"
                    elif any(k in mid_lower for k in ["deepseek-r1", "opus", "sonnet", "gpt-4o", "405b"]):
                        category = "Best Quality"
                    elif any(k in mid_lower for k in ["flash", "mini", "turbo", "deepseek-chat", "8b"]):
                        category = "Fast"
                    elif prompt_price == 0:
                        category = "Cheap"
                    else:
                        category = "Balanced"

                    models.append({
                        "id": mid,
                        "name": name,
                        "category": category,
                        "contextLength": m.get("context_length", 8192),
                        "pricing": pricing,
                        "isDeepSeek": "deepseek" in mid_lower
                    })
                # Sort to put DeepSeek and top models at top
                models.sort(key=lambda x: (not x["isDeepSeek"], x["name"]))
                return models
    except Exception:
        pass

    # Dynamic fallback categorized list when offline or before network key fetch
    return [
        {"id": "deepseek/deepseek-chat", "name": "DeepSeek V3 (Fast & Powerful)", "category": "Fast", "contextLength": 64000, "isDeepSeek": True},
        {"id": "deepseek/deepseek-r1", "name": "DeepSeek R1 (Advanced Reasoning)", "category": "Best Quality", "contextLength": 64000, "isDeepSeek": True},
        {"id": "anthropic/claude-3.5-sonnet", "name": "Anthropic: Claude 3.5 Sonnet", "category": "Best Quality", "contextLength": 200000, "isDeepSeek": False},
        {"id": "openai/gpt-4o", "name": "OpenAI: GPT-4o", "category": "Best Quality", "contextLength": 128000, "isDeepSeek": False},
        {"id": "openai/gpt-4o-mini", "name": "OpenAI: GPT-4o Mini", "category": "Fast", "contextLength": 128000, "isDeepSeek": False},
        {"id": "meta-llama/llama-3.3-70b-instruct", "name": "Meta: Llama 3.3 70B Instruct", "category": "Balanced", "contextLength": 128000, "isDeepSeek": False},
        {"id": "google/gemini-2.0-flash-exp:free", "name": "Google: Gemini 2.0 Flash (Free)", "category": "Cheap", "contextLength": 1000000, "isDeepSeek": False},
        {"id": "custom/other", "name": "Custom Model (User Configured)", "category": "Custom", "contextLength": 32000, "isDeepSeek": False}
    ]

async def ask_openrouter(prompt: str, system_prompt: Optional[str] = None, context_data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    key = get_openrouter_api_key()
    if not key:
        return {
            "success": False,
            "error": "OpenRouter API Key is not configured. Please open Settings -> AI Providers -> OpenRouter to configure your key.",
            "requiresConfig": True
        }

    model = get_selected_model()
    default_sys = (
        "You are the DataFlow Studio AI Assistant, an expert data engineering and database intelligence copilot. "
        "You help users analyze schemas, generate ETL pipelines, convert SQL dialects, and map columns accurately. "
        "When proposing column mappings, transformations, or pipelines, always format structured JSON proposals where requested."
    )

    messages = [{"role": "system", "content": system_prompt or default_sys}]
    if context_data:
        context_str = f"\n[ACTIVE DATABASE CONTEXT]\n{json.dumps(context_data, indent=2)}\n"
        messages.append({"role": "system", "content": context_str})

    messages.append({"role": "user", "content": prompt})

    headers = {
        "Authorization": f"Bearer {key}",
        "HTTP-Referer": "http://localhost:8000",
        "X-Title": "DataFlow Studio",
        "Content-Type": "application/json"
    }

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{settings.OPENROUTER_BASE_URL}/chat/completions",
                headers=headers,
                json={"model": model, "messages": messages, "temperature": 0.2}
            )
            if resp.status_code == 200:
                body = resp.json()
                content = body["choices"][0]["message"]["content"]
                return {
                    "success": True,
                    "content": content,
                    "model": model,
                    "usage": body.get("usage", {})
                }
            else:
                return {
                    "success": False,
                    "error": f"OpenRouter API error (HTTP {resp.status_code}): {resp.text}"
                }
    except Exception as e:
        return {
            "success": False,
            "error": f"Network error communicating with OpenRouter: {str(e)}"
        }
