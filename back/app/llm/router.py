from fastapi import APIRouter, Depends, HTTPException

from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.llm.schemas import ChatRequest, ChatResponse
from app.llm.service import get_ai_response

router = APIRouter(prefix="/ai", tags=["ai"])

_DEMO_ANSWERS = {
    "es": (
        "Esta es una respuesta de demostración, no generada por IA.\n\n"
        "Para {client}, revisa el historial de pedidos, contacta con la clínica "
        "y registra el resultado de la gestión."
    ),
    "ca": (
        "Aquesta és una resposta de demostració, no generada per IA.\n\n"
        "Per a {client}, revisa l'historial de comandes, contacta amb la clínica "
        "i registra el resultat de la gestió."
    ),
}


@router.post("/chat", response_model=ChatResponse, dependencies=[Depends(rate_limit)])
async def chat(request: ChatRequest) -> ChatResponse:
    settings = get_settings()
    if not settings.external_providers_enabled:
        answer = _DEMO_ANSWERS.get(request.lang, _DEMO_ANSWERS["es"])
        return ChatResponse(response=answer.format(client=request.alert.clientName))
    if not settings.gemini_api_key:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured on this server.",
        )
    try:
        response_text = await get_ai_response(
            alert=request.alert,
            history=request.history,
            question=request.question,
            lang=request.lang,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return ChatResponse(response=response_text)
