from typing import Literal

from pydantic import BaseModel, Field


class AlertContext(BaseModel):
    clientName: str = Field(max_length=8000)
    riskLevel: str = Field(max_length=8000)
    churnProbability: int
    purchasePropensity: int
    customerValue: str = Field(max_length=8000)
    churnType: str = Field(max_length=8000)
    explanation: str = Field(max_length=8000)
    alertContextJson: str | None = Field(default=None, max_length=8000)
    predictedNextPurchase: str | None = Field(default=None, max_length=8000)
    lastOrderDate: str | None = Field(default=None, max_length=8000)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=8000)


class ChatRequest(BaseModel):
    alert: AlertContext
    history: list[ChatMessage] = Field(default_factory=list, max_length=40)
    question: str = Field(max_length=2000)
    lang: str = Field(default="es", max_length=32)


class ChatResponse(BaseModel):
    response: str
